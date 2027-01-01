/**
 * Tests: Host-managed MCP OAuth 2.1: RFC 9728 protected-resource discovery with fallback, RFC 8414/OIDC
 * authorization-server discovery and HTTPS-only remote endpoints, RFC 7591 Dynamic Client Registration cached in
 * SQLite with client secret only in CredentialStore, RFC 7636 PKCE S256, RFC 8707 resource indicator, one-shot
 * 32-byte CSRF state with 10 minute TTL, static zero-script escaped callback HTML, manual paste-back with server
 * matching, concurrent single-flight refresh 60 seconds before expiry rotating credential refs, failed refresh
 * expiry, disconnect cleanup, and loopback-only HTTP endpoints.
 * Environment: real node:sqlite web.sqlite in temporary folders, in-memory CredentialStore, fake fetch boundary
 * and a real loopback Host HTTP server for the public callback route; no external network.
 * Fault check: writing client_secret or tokens to SQLite, skipping discovery fallback, accepting a remote HTTP
 * endpoint, reusing a consumed or expired state, skipping PKCE/resource, failing manual server matching, calling
 * refresh twice under concurrency, returning a stale token after failure, or leaving token refs after disconnect
 * makes assertions below fail.
 * Run: `pnpm build && node --test tests/unit/host/mcp-oauth.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Gap 7.6 OAuth specification and the literal fixtures below.
 */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { SettingsDatabase } from '../../../apps/host/lib/types/db/index.js'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import {
  McpError,
  McpService,
  PendingAuthCache,
  SqliteMcpStore,
  createMcpRoutes,
  discoverAuthServer,
  discoverProtectedResource,
  renderOAuthCallbackHtml,
} from '../../../apps/host/lib/types/modules/mcp/index.js'
import { CredentialError } from '../../../apps/host/lib/types/storage/index.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

class MemoryCredentials {
  persistent = true
  values = new Map()

  async save(secret) {
    const ref = `cred-${randomUUID()}`
    this.values.set(ref, secret)
    return ref
  }

  async read(ref) {
    if (!this.values.has(ref)) throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    return this.values.get(ref)
  }

  async remove(ref) {
    this.values.delete(ref)
  }
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function createOAuthFixture(config = {}) {
  const mcpUrl = config.mcpUrl ?? 'https://mcp.example.test/mcp'
  const issuer = config.issuer ?? 'https://auth.example.test'
  const issuerUrl = new URL(issuer)
  const authorizationEndpoint = config.authorizationEndpoint ?? `${issuerUrl.origin}/authorize`
  const tokenEndpoint = config.tokenEndpoint ?? `${issuerUrl.origin}/token`
  const registrationEndpoint =
    config.registrationEndpoint === null ? undefined : (config.registrationEndpoint ?? `${issuerUrl.origin}/register`)
  const authMetadata = {
    issuer,
    authorization_endpoint: authorizationEndpoint,
    token_endpoint: tokenEndpoint,
    ...(registrationEndpoint === undefined ? {} : { registration_endpoint: registrationEndpoint }),
    code_challenge_methods_supported: ['S256'],
    ...config.authMetadata,
  }
  const discovery = {
    authorization_servers: [issuer],
    scopes_supported: ['mcp:read', 'mcp:write'],
    ...config.discovery,
  }
  const requests = []
  const registrationRequests = []
  const tokenRequests = []

  const fetchFn = async (url, init = {}) => {
    const href = String(url)
    const method = init.method ?? 'GET'
    const bodyText = typeof init.body === 'string' ? init.body : undefined
    const headers = new Headers(init.headers ?? {})
    const request = {
      url: href,
      method,
      headers,
      body: bodyText,
      redirect: init.redirect,
      hasSignal: init.signal instanceof AbortSignal,
    }
    requests.push(request)
    if (config.onRequest) {
      const custom = await config.onRequest(request)
      if (custom) return custom
    }
    const mcp = new URL(mcpUrl)
    const serverPath = mcp.pathname.replace(/\/+$/, '')
    const firstResource = `${mcp.origin}/.well-known/oauth-protected-resource${serverPath === '' ? '' : serverPath}`
    const rootResource = `${mcp.origin}/.well-known/oauth-protected-resource`
    if (method === 'GET' && href === firstResource) {
      return config.protectedResourceOnPath ? jsonResponse(discovery) : new Response(null, { status: 404 })
    }
    if (method === 'GET' && href === rootResource) return jsonResponse(discovery)
    if (method === 'GET' && href.startsWith(`${issuerUrl.origin}/.well-known/oauth-authorization-server`)) {
      return jsonResponse(authMetadata)
    }
    if (method === 'GET' && href.startsWith(`${issuerUrl.origin}/.well-known/openid-configuration`)) {
      if (config.openidMetadata) return jsonResponse(config.openidMetadata)
      return new Response(null, { status: 404 })
    }
    if (method === 'POST' && authMetadata.registration_endpoint && href === authMetadata.registration_endpoint) {
      const parsed = JSON.parse(bodyText)
      registrationRequests.push({ ...request, parsed })
      if (config.registrationHandler) return await config.registrationHandler(request, parsed)
      return jsonResponse({
        client_id: config.clientId ?? 'client-123',
        ...(config.clientSecret === null ? {} : { client_secret: config.clientSecret ?? 'client-secret-456' }),
        redirect_uris: parsed.redirect_uris,
      })
    }
    if (method === 'POST' && href === authMetadata.token_endpoint) {
      const params = new URLSearchParams(bodyText)
      const entry = { ...request, params, authorization: headers.get('authorization') }
      tokenRequests.push(entry)
      if (params.get('grant_type') === 'refresh_token') {
        if (config.refreshHandler) return await config.refreshHandler(entry)
        return jsonResponse(
          config.refreshResponse ?? { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 },
        )
      }
      if (config.exchangeHandler) return await config.exchangeHandler(entry)
      return jsonResponse(
        config.tokenResponse ?? {
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 30,
          token_type: 'Bearer',
        },
      )
    }
    return new Response(null, { status: 404 })
  }
  return { fetch: fetchFn, requests, registrationRequests, tokenRequests, mcpUrl, issuer }
}

async function setup(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-mcp-oauth-'))
  const database = new SettingsDatabase(join(dir, 'web.sqlite'))
  const store = new SqliteMcpStore(database.db)
  const credentials = options.credentials ?? new MemoryCredentials()
  const notices = []
  const service = new McpService(store, credentials, {
    publish: notice => notices.push(notice),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.now === undefined ? {} : { now: options.now }),
    oauth: {
      origin: () => 'http://127.0.0.1:4321',
      ...options.oauth,
    },
  })
  t.after(async () => {
    await service.close()
    database.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { dir, database, store, credentials, service, notices }
}

function oauthServerBody(url, expectedVersion, overrides = {}) {
  return {
    transport: 'http',
    label: 'OAuth server',
    enabled: true,
    timeoutMs: 10_000,
    expectedVersion,
    url,
    authMode: 'oauth',
    ...overrides,
  }
}

test('OAuth discovery registers and caches a client, uses PKCE S256 and resource, and returns a safe callback page', async t => {
  const fixture = createOAuthFixture()
  const { database, store, credentials, service } = await setup(t, { fetch: fixture.fetch })
  await service.save('notion-probe', oauthServerBody(fixture.mcpUrl, 0))

  const start = await service.startOAuth('notion-probe')
  assert.equal(start.redirectUri, 'http://127.0.0.1:4321/api/mcp/oauth/callback')
  assert.equal(Buffer.from(start.state, 'base64url').length, 32)
  const authorize = new URL(start.authorizeUrl)
  assert.equal(authorize.origin, 'https://auth.example.test')
  assert.equal(authorize.pathname, '/authorize')
  assert.equal(authorize.searchParams.get('response_type'), 'code')
  assert.equal(authorize.searchParams.get('client_id'), 'client-123')
  assert.equal(authorize.searchParams.get('redirect_uri'), start.redirectUri)
  assert.equal(authorize.searchParams.get('state'), start.state)
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256')
  assert.match(authorize.searchParams.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/)
  assert.equal(authorize.searchParams.get('resource'), fixture.mcpUrl)
  assert.equal(authorize.searchParams.get('scope'), 'mcp:read mcp:write')

  assert.equal(fixture.registrationRequests.length, 1)
  const registration = fixture.registrationRequests[0]
  assert.equal(registration.redirect, 'error')
  assert.equal(registration.hasSignal, true)
  assert.deepEqual(registration.parsed.redirect_uris, [start.redirectUri])
  assert.deepEqual(registration.parsed.grant_types, ['authorization_code', 'refresh_token'])
  assert.deepEqual(registration.parsed.response_types, ['code'])
  assert.equal(registration.parsed.token_endpoint_auth_method, 'none')
  assert.equal(registration.parsed.application_type, 'web')

  const cachedClient = database.db.prepare('SELECT payload FROM mcp_oauth_clients').get()
  assert.equal(cachedClient.payload.includes('client-123'), true)
  assert.match(cachedClient.payload, /clientSecretRef/)
  assert.equal(cachedClient.payload.includes('client-secret-456'), false)
  assert.equal([...credentials.values.values()].includes('client-secret-456'), true)

  const host = await startHost({
    routes: [createMcpRoutes(service)],
    publicCallbackPaths: ['/api/mcp/oauth/callback'],
  })
  t.after(() => host.close())
  const response = await fetch(
    `${host.origin}/api/mcp/oauth/callback?code=auth-code&state=${encodeURIComponent(start.state)}`,
  )
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/)
  assert.match(response.headers.get('content-security-policy') ?? '', /script-src 'self'/)
  const html = await response.text()
  assert.equal(/<script/i.test(html), false)
  assert.match(html, /Close this tab and return to DeckAgent\./)

  assert.equal(fixture.tokenRequests.length, 1)
  const token = fixture.tokenRequests[0]
  assert.equal(token.method, 'POST')
  assert.equal(token.redirect, 'error')
  assert.equal(token.hasSignal, true)
  assert.equal(token.authorization, `Basic ${Buffer.from('client-123:client-secret-456').toString('base64')}`)
  assert.match(token.headers.get('content-type') ?? '', /^application\/x-www-form-urlencoded/)
  assert.equal(token.params.get('grant_type'), 'authorization_code')
  assert.equal(token.params.get('code'), 'auth-code')
  assert.equal(token.params.get('redirect_uri'), start.redirectUri)
  assert.equal(token.params.get('client_id'), 'client-123')
  assert.equal(token.params.get('resource'), fixture.mcpUrl)
  const verifier = token.params.get('code_verifier')
  assert.match(verifier ?? '', /^[A-Za-z0-9_-]{43,128}$/)
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), authorize.searchParams.get('code_challenge'))

  const connected = service.list().find(server => server.id === 'notion-probe')
  assert.equal(connected.oauthStatus, 'connected')
  const row = JSON.parse(store.get('notion-probe').payload)
  assert.match(row.oauthTokenRef, /^cred-/)
  assert.equal(store.get('notion-probe').payload.includes('access-1'), false)
  const bundle = JSON.parse(credentials.values.get(row.oauthTokenRef))
  assert.equal(bundle.accessToken, 'access-1')
  assert.equal(bundle.refreshToken, 'refresh-1')
  assert.equal(bundle.tokenEndpoint, 'https://auth.example.test/token')
  assert.equal(bundle.clientId, 'client-123')

  const secondStart = await service.startOAuth('notion-probe')
  assert.equal(fixture.registrationRequests.length, 1)
  assert.equal(new URL(secondStart.authorizeUrl).searchParams.get('client_id'), 'client-123')
  assert.notEqual(secondStart.state, start.state)

  const escaped = renderOAuthCallbackHtml({
    ok: false,
    message: '<script>alert(1)</script>',
    code: 'MCP_OAUTH_INVALID_STATE',
    detail: '"><img src=x onerror=1>',
  })
  assert.equal(/<script/i.test(escaped), false)
  assert.match(escaped, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(escaped, /MCP_OAUTH_INVALID_STATE/)
  assert.match(escaped, /&quot;&gt;&lt;img src=x onerror=1&gt;/)
  assert.match(escaped, /Close this tab and return to DeckAgent\./)
})

test('OAuth state is one-shot and expires after 10 minutes with MCP_OAUTH_INVALID_STATE', async t => {
  const clock = { now: 1_000_000 }
  const pending = new PendingAuthCache({ now: () => clock.now })
  const fixture = createOAuthFixture()
  const { service } = await setup(t, {
    fetch: fixture.fetch,
    now: () => clock.now,
    oauth: { pending },
  })
  await service.save('state-server', oauthServerBody(fixture.mcpUrl, 0))

  const start = await service.startOAuth('state-server')
  assert.equal(pending.size(), 1)
  const denied = await service.completeOAuthCallback({
    error: 'access_denied',
    errorDescription: 'The user denied access',
    state: start.state,
  })
  assert.equal(denied.ok, false)
  assert.equal(denied.code, 'MCP_OAUTH_FAILED')
  assert.equal(pending.size(), 0)
  const replayed = await service.completeOAuthCallback({ code: 'late-code', state: start.state })
  assert.equal(replayed.ok, false)
  assert.equal(replayed.code, 'MCP_OAUTH_INVALID_STATE')
  assert.equal(fixture.tokenRequests.length, 0)

  const missing = await service.completeOAuthCallback({ code: 'code-without-state' })
  assert.equal(missing.ok, false)
  assert.equal(missing.code, 'MCP_OAUTH_INVALID_STATE')
  const unknown = await service.completeOAuthCallback({ code: 'code', state: 'not-issued-state' })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.code, 'MCP_OAUTH_INVALID_STATE')

  const second = await service.startOAuth('state-server')
  clock.now += 600_000
  const expired = await service.completeOAuthCallback({ code: 'expired-code', state: second.state })
  assert.equal(expired.ok, false)
  assert.equal(expired.code, 'MCP_OAUTH_INVALID_STATE')
  assert.equal(pending.size(), 0)
  assert.equal(fixture.tokenRequests.length, 0)
})

test('manual OAuth completion requires the matching server and consumes the state', async t => {
  const fixture = createOAuthFixture()
  const { service, credentials, store, notices } = await setup(t, { fetch: fixture.fetch })
  await service.save('srv-match', oauthServerBody(fixture.mcpUrl, 0, { label: 'Match' }))
  await service.save('srv-other', oauthServerBody(fixture.mcpUrl, 1, { label: 'Other' }))

  const firstStart = await service.startOAuth('srv-match')
  await assert.rejects(
    () => service.completeOAuthManual('srv-other', { code: 'manual-code', state: firstStart.state }),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_INVALID_STATE',
  )
  assert.equal(fixture.tokenRequests.length, 0)
  await assert.rejects(
    () => service.completeOAuthManual('srv-match', { code: 'manual-code', state: firstStart.state }),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_INVALID_STATE',
  )

  const secondStart = await service.startOAuth('srv-match')
  const authorize = new URL(secondStart.authorizeUrl)
  const view = await service.completeOAuthManual('srv-match', {
    code: 'manual-code',
    state: secondStart.state,
  })
  assert.equal(view.id, 'srv-match')
  assert.equal(view.oauthStatus, 'connected')
  assert.equal(fixture.tokenRequests.length, 1)
  const tokenRequest = fixture.tokenRequests[0]
  assert.equal(tokenRequest.params.get('code'), 'manual-code')
  assert.equal(
    createHash('sha256').update(tokenRequest.params.get('code_verifier')).digest('base64url'),
    authorize.searchParams.get('code_challenge'),
  )
  assert.equal(tokenRequest.params.get('resource'), fixture.mcpUrl)
  const row = JSON.parse(store.get('srv-match').payload)
  assert.match(row.oauthTokenRef, /^cred-/)
  assert.equal(credentials.values.has(row.oauthTokenRef), true)
  assert.equal(notices.at(-1).topic, 'mcp')
  await assert.rejects(
    () => service.completeOAuthManual('srv-match', { code: 'again', state: secondStart.state }),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_INVALID_STATE',
  )

  await service.save('srv-plain', {
    transport: 'http',
    label: 'Plain',
    enabled: true,
    timeoutMs: 10_000,
    expectedVersion: service.version(),
    url: fixture.mcpUrl,
    authMode: 'none',
  })
  await assert.rejects(
    () => service.startOAuth('srv-plain'),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_UNAVAILABLE',
  )
})

test('concurrent token refresh runs once, rotates credential refs, and reuses the refreshed token', async t => {
  let refreshCalls = 0
  let releaseRefresh
  const refreshGate = new Promise(resolve => {
    releaseRefresh = resolve
  })
  const fixture = createOAuthFixture({
    refreshHandler: async () => {
      refreshCalls += 1
      await refreshGate
      return jsonResponse({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 })
    },
  })
  const { service, credentials, store, notices } = await setup(t, { fetch: fixture.fetch })
  await service.save('refresh-server', oauthServerBody(fixture.mcpUrl, 0))
  const start = await service.startOAuth('refresh-server')
  await service.completeOAuthManual('refresh-server', { code: 'initial-code', state: start.state })
  const beforeRow = JSON.parse(store.get('refresh-server').payload)
  const oldRef = beforeRow.oauthTokenRef
  assert.equal(credentials.values.has(oldRef), true)
  assert.equal(JSON.parse(credentials.values.get(oldRef)).accessToken, 'access-1')

  const first = service.resolveBearerToken('refresh-server')
  const second = service.resolveBearerToken('refresh-server')
  await waitFor(
    () => fixture.tokenRequests.filter(request => request.params.get('grant_type') === 'refresh_token').length === 1,
  )
  await new Promise(resolve => setImmediate(resolve))
  releaseRefresh()
  const [firstToken, secondToken] = await Promise.all([first, second])
  assert.equal(firstToken, 'access-2')
  assert.equal(secondToken, 'access-2')
  assert.equal(refreshCalls, 1)

  const refreshRequests = fixture.tokenRequests.filter(request => request.params.get('grant_type') === 'refresh_token')
  assert.equal(refreshRequests.length, 1)
  const refreshRequest = refreshRequests[0]
  assert.equal(refreshRequest.redirect, 'error')
  assert.equal(refreshRequest.hasSignal, true)
  assert.equal(refreshRequest.params.get('refresh_token'), 'refresh-1')
  assert.equal(refreshRequest.params.get('client_id'), 'client-123')
  assert.equal(refreshRequest.params.get('resource'), fixture.mcpUrl)
  assert.equal(refreshRequest.authorization, `Basic ${Buffer.from('client-123:client-secret-456').toString('base64')}`)

  const afterRow = JSON.parse(store.get('refresh-server').payload)
  assert.notEqual(afterRow.oauthTokenRef, oldRef)
  assert.equal(afterRow.oauthStatus, 'connected')
  assert.equal(credentials.values.has(oldRef), false)
  assert.equal(credentials.values.has(afterRow.oauthTokenRef), true)
  const bundle = JSON.parse(credentials.values.get(afterRow.oauthTokenRef))
  assert.equal(bundle.accessToken, 'access-2')
  assert.equal(bundle.refreshToken, 'refresh-2')
  assert.equal(service.list().find(server => server.id === 'refresh-server').oauthStatus, 'connected')
  assert.equal(notices.at(-1).topic, 'mcp')

  const reused = await service.resolveBearerToken('refresh-server')
  assert.equal(reused, 'access-2')
  assert.equal(refreshCalls, 1)
})

test('failed refresh marks OAuth expired, publishes a notice, and throws MCP_AUTH_REQUIRED', async t => {
  const fixture = createOAuthFixture({
    refreshHandler: async () => jsonResponse({ error: 'invalid_grant' }, 400),
  })
  const { service, notices } = await setup(t, { fetch: fixture.fetch })
  await service.save('refresh-fail', oauthServerBody(fixture.mcpUrl, 0))
  const start = await service.startOAuth('refresh-fail')
  await service.completeOAuthManual('refresh-fail', { code: 'initial-code', state: start.state })
  const noticeCount = notices.length
  await assert.rejects(
    () => service.resolveBearerToken('refresh-fail'),
    error => error instanceof McpError && error.code === 'MCP_AUTH_REQUIRED',
  )
  assert.equal(service.list().find(server => server.id === 'refresh-fail').oauthStatus, 'expired')
  assert.equal(notices.length > noticeCount, true)
  assert.equal(notices.at(-1).topic, 'mcp')
  assert.equal(fixture.tokenRequests.filter(request => request.params.get('grant_type') === 'refresh_token').length, 1)

  const noRefreshFixture = createOAuthFixture({
    tokenResponse: { access_token: 'access-no-refresh', expires_in: 30 },
  })
  const secondSetup = await setup(t, { fetch: noRefreshFixture.fetch })
  await secondSetup.service.save('no-refresh', oauthServerBody(noRefreshFixture.mcpUrl, 0))
  const secondStart = await secondSetup.service.startOAuth('no-refresh')
  await secondSetup.service.completeOAuthManual('no-refresh', {
    code: 'initial-code',
    state: secondStart.state,
  })
  await assert.rejects(
    () => secondSetup.service.resolveBearerToken('no-refresh'),
    error => error instanceof McpError && error.code === 'MCP_AUTH_REQUIRED',
  )
  assert.equal(secondSetup.service.list().find(server => server.id === 'no-refresh').oauthStatus, 'expired')
  assert.equal(noRefreshFixture.tokenRequests.length, 1)
})

test('disconnectOAuth removes the stored token, marks disconnected, and requires authorization again', async t => {
  const fixture = createOAuthFixture()
  const { service, credentials, store, notices } = await setup(t, { fetch: fixture.fetch })
  await service.save('disconnect-server', oauthServerBody(fixture.mcpUrl, 0))
  const start = await service.startOAuth('disconnect-server')
  await service.completeOAuthManual('disconnect-server', { code: 'initial-code', state: start.state })
  const row = JSON.parse(store.get('disconnect-server').payload)
  const tokenRef = row.oauthTokenRef
  assert.equal(credentials.values.has(tokenRef), true)

  const noticeCount = notices.length
  const view = await service.disconnectOAuth('disconnect-server')
  assert.equal(view.id, 'disconnect-server')
  assert.equal(view.oauthStatus, 'disconnected')
  assert.equal(credentials.values.has(tokenRef), false)
  const afterRow = JSON.parse(store.get('disconnect-server').payload)
  assert.equal(afterRow.oauthTokenRef, undefined)
  assert.equal(afterRow.oauthStatus, 'disconnected')
  assert.equal(notices.length > noticeCount, true)
  assert.equal(notices.at(-1).topic, 'mcp')
  await assert.rejects(
    () => service.resolveBearerToken('disconnect-server'),
    error => error instanceof McpError && error.code === 'MCP_AUTH_REQUIRED',
  )
  const again = await service.disconnectOAuth('disconnect-server')
  assert.equal(again.oauthStatus, 'disconnected')
})

test('non-HTTPS remote OAuth endpoints are rejected while loopback MCP servers may use loopback HTTP', async t => {
  const remoteHttpFixture = createOAuthFixture({
    authMetadata: { token_endpoint: 'http://auth.example.test/token' },
  })
  await assert.rejects(
    () => discoverAuthServer('https://auth.example.test', remoteHttpFixture.fetch),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_FAILED',
  )
  const remoteSetup = await setup(t, { fetch: remoteHttpFixture.fetch })
  await remoteSetup.service.save('remote-http', oauthServerBody(remoteHttpFixture.mcpUrl, 0))
  await assert.rejects(
    () => remoteSetup.service.startOAuth('remote-http'),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_FAILED',
  )
  assert.equal(remoteHttpFixture.registrationRequests.length, 0)
  assert.equal(remoteHttpFixture.tokenRequests.length, 0)

  const hugeFetch = async url => {
    if (String(url).includes('/.well-known/oauth-protected-resource')) {
      return jsonResponse({
        authorization_servers: ['https://auth.example.test'],
        padding: 'x'.repeat(300 * 1024),
      })
    }
    return new Response(null, { status: 404 })
  }
  await assert.rejects(
    () => discoverProtectedResource('https://mcp.example.test/mcp', hugeFetch),
    error => error instanceof McpError && error.code === 'MCP_OAUTH_FAILED',
  )

  const loopbackFixture = createOAuthFixture({
    mcpUrl: 'http://127.0.0.1:3333/mcp',
    issuer: 'http://127.0.0.1:4444',
    protectedResourceOnPath: true,
  })
  const loopbackSetup = await setup(t, { fetch: loopbackFixture.fetch })
  await loopbackSetup.service.save('loopback-oauth', oauthServerBody(loopbackFixture.mcpUrl, 0))
  const start = await loopbackSetup.service.startOAuth('loopback-oauth')
  assert.equal(new URL(start.authorizeUrl).origin, 'http://127.0.0.1:4444')
  assert.equal(start.redirectUri, 'http://127.0.0.1:4321/api/mcp/oauth/callback')
  assert.equal(loopbackFixture.registrationRequests.length, 1)
  assert.equal(
    loopbackFixture.requests.some(
      request => request.url === 'http://127.0.0.1:3333/.well-known/oauth-protected-resource/mcp',
    ),
    true,
  )
  assert.equal(
    loopbackFixture.requests.some(
      request => request.url === 'http://127.0.0.1:3333/.well-known/oauth-protected-resource',
    ),
    false,
  )
})
