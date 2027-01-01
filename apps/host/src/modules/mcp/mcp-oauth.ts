import { createHash, randomBytes } from 'node:crypto'
import { CredentialError } from '../../storage/index.ts'
import type { CredentialStore } from '../../storage/index.ts'
import { McpError } from './mcp.errors.ts'
import type { SqliteMcpStore } from './mcp.store.ts'

const pendingStateTtlMs = 600_000
const discoveryTimeoutMs = 10_000
const tokenTimeoutMs = 15_000
const maxJsonBytes = 256 * 1024

export interface McpProtectedResourceMetadata {
  readonly resource?: string
  readonly authorizationServers: readonly string[]
  readonly scopesSupported?: readonly string[]
}

export interface McpAuthorizationServerMetadata {
  readonly issuer: string
  readonly authorizationEndpoint: string
  readonly tokenEndpoint: string
  readonly registrationEndpoint?: string
  readonly scopesSupported?: readonly string[]
  readonly codeChallengeMethodsSupported?: readonly string[]
}

export interface McpOAuthClientRegistration {
  readonly clientId: string
  readonly clientSecretRef?: string
  readonly cacheKey: string
  readonly fromCache: boolean
}

export interface McpPendingAuthorization {
  readonly serverId: string
  readonly serverUrl: string
  readonly redirectUri: string
  readonly codeVerifier: string
  readonly clientId: string
  readonly clientSecretRef?: string
  readonly tokenEndpoint: string
  readonly authorizationEndpoint: string
  readonly resource: string
  readonly scope?: string
  readonly cacheKey: string
  readonly createdAt: number
  readonly expiresAt: number
}

export type McpPendingAuthorizationInput = Omit<McpPendingAuthorization, 'createdAt' | 'expiresAt'>

export interface PendingAuthCacheOptions {
  readonly ttlMs?: number
  readonly now?: () => number
  readonly sweepIntervalMs?: number
}

export class PendingAuthCache {
  readonly ttlMs: number
  private readonly entries = new Map<string, McpPendingAuthorization>()
  private readonly now: () => number
  private readonly timer: ReturnType<typeof setInterval> | undefined

  constructor(options: PendingAuthCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? pendingStateTtlMs
    this.now = options.now ?? Date.now
    if (options.sweepIntervalMs !== 0) {
      const interval = options.sweepIntervalMs ?? 60_000
      this.timer = setInterval(() => this.sweep(), interval)
      this.timer.unref?.()
    }
  }

  set(state: string, entry: McpPendingAuthorizationInput): McpPendingAuthorization {
    const now = this.now()
    const stored: McpPendingAuthorization = { ...entry, createdAt: now, expiresAt: now + this.ttlMs }
    this.entries.set(state, stored)
    return stored
  }

  /** One-shot read: removes the entry before checking expiry so a replay never succeeds. */
  consume(state: string): McpPendingAuthorization | null {
    const entry = this.entries.get(state)
    if (!entry) return null
    this.entries.delete(state)
    if (entry.expiresAt <= this.now()) return null
    return entry
  }

  size(): number {
    return this.entries.size
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.entries.clear()
  }

  private sweep(): void {
    const now = this.now()
    for (const [state, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(state)
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase()
}

function isLoopbackHostname(hostname: string): boolean {
  const host = normalizeHost(hostname)
  return host === '127.0.0.1' || host === 'localhost' || host === '::1'
}

function isLoopbackUrl(value: string): boolean {
  try {
    return isLoopbackHostname(new URL(value).hostname)
  } catch {
    return false
  }
}

function allowedEndpoint(value: string, allowLoopbackHttp: boolean): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.username || url.password || url.hash) return false
  if (url.protocol === 'https:') return true
  return url.protocol === 'http:' && allowLoopbackHttp && isLoopbackHostname(url.hostname)
}

async function readBoundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const declared = response.headers.get('content-length')
  if (declared !== null && Number(declared) > maxBytes) {
    await response.body?.cancel().catch(() => {})
    throw new Error('TOO_LARGE')
  }
  if (!response.body) {
    const text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('TOO_LARGE')
    return JSON.parse(text) as unknown
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error('TOO_LARGE')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const text = Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8')
  return JSON.parse(text) as unknown
}

async function fetchJson(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxBytes: number,
): Promise<unknown> {
  const response = await fetcher(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error('HTTP_STATUS')
  }
  return readBoundedJson(response, maxBytes)
}

function authServerWellKnownUrls(issuer: string): readonly string[] {
  const url = new URL(issuer)
  const origin = url.origin
  const path = url.pathname.replace(/\/+$/, '')
  const suffix = path === '' ? '' : path
  const candidates = [
    `${origin}/.well-known/oauth-authorization-server${suffix}`,
    `${origin}/.well-known/openid-configuration${suffix}`,
    `${origin}/.well-known/oauth-authorization-server`,
    `${origin}/.well-known/openid-configuration`,
  ]
  const unique: string[] = []
  for (const candidate of candidates) {
    if (!unique.includes(candidate)) unique.push(candidate)
  }
  return unique
}

function stringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) return undefined
  return value.map(item => String(item))
}

function parseProtectedResource(value: unknown, allowLoopbackHttp: boolean): McpProtectedResourceMetadata {
  if (!isRecord(value)) throw new McpError('MCP_OAUTH_FAILED')
  const servers = stringArray(value.authorization_servers)
  if (!servers || servers.length === 0 || servers.some(server => !allowedEndpoint(server, allowLoopbackHttp))) {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  const scopes = stringArray(value.scopes_supported)
  return {
    ...(typeof value.resource === 'string' && value.resource.length > 0 ? { resource: value.resource } : {}),
    authorizationServers: servers,
    ...(scopes && scopes.length > 0 ? { scopesSupported: scopes } : {}),
  }
}

export async function discoverProtectedResource(
  serverUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<McpProtectedResourceMetadata> {
  let url: URL
  try {
    url = new URL(serverUrl)
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  const allowLoopbackHttp = isLoopbackHostname(url.hostname)
  const serverPath = url.pathname.replace(/\/+$/, '')
  const suffix = serverPath === '' ? '' : serverPath
  const candidates: string[] = []
  const add = (candidate: string) => {
    if (!candidates.includes(candidate)) candidates.push(candidate)
  }
  add(`${url.origin}/.well-known/oauth-protected-resource${suffix}`)
  add(`${url.origin}/.well-known/oauth-protected-resource`)
  for (const candidate of candidates) {
    let value: unknown
    try {
      value = await fetchJson(
        fetcher,
        candidate,
        { method: 'GET', headers: { accept: 'application/json' } },
        discoveryTimeoutMs,
        maxJsonBytes,
      )
    } catch {
      continue
    }
    return parseProtectedResource(value, allowLoopbackHttp)
  }
  throw new McpError('MCP_OAUTH_FAILED')
}

export async function discoverAuthServer(
  issuer: string,
  fetcher: typeof fetch = fetch,
  options: { readonly allowLoopback?: boolean } = {},
): Promise<McpAuthorizationServerMetadata> {
  let url: URL
  try {
    url = new URL(issuer)
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  const allowLoopbackHttp = options.allowLoopback ?? isLoopbackHostname(url.hostname)
  for (const candidate of authServerWellKnownUrls(issuer)) {
    let value: unknown
    try {
      value = await fetchJson(
        fetcher,
        candidate,
        { method: 'GET', headers: { accept: 'application/json' } },
        discoveryTimeoutMs,
        maxJsonBytes,
      )
    } catch {
      continue
    }
    if (!isRecord(value)) throw new McpError('MCP_OAUTH_FAILED')
    const authorizationEndpoint = value.authorization_endpoint
    const tokenEndpoint = value.token_endpoint
    if (typeof authorizationEndpoint !== 'string' || typeof tokenEndpoint !== 'string') continue
    if (
      !allowedEndpoint(authorizationEndpoint, allowLoopbackHttp) ||
      !allowedEndpoint(tokenEndpoint, allowLoopbackHttp)
    )
      throw new McpError('MCP_OAUTH_FAILED')
    const registrationEndpoint = value.registration_endpoint
    if (registrationEndpoint !== undefined) {
      if (typeof registrationEndpoint !== 'string' || !allowedEndpoint(registrationEndpoint, allowLoopbackHttp))
        throw new McpError('MCP_OAUTH_FAILED')
    }
    const scopes = stringArray(value.scopes_supported)
    const challenges = stringArray(value.code_challenge_methods_supported)
    return {
      issuer,
      authorizationEndpoint,
      tokenEndpoint,
      ...(typeof registrationEndpoint === 'string' ? { registrationEndpoint } : {}),
      ...(scopes && scopes.length > 0 ? { scopesSupported: scopes } : {}),
      ...(challenges && challenges.length > 0 ? { codeChallengeMethodsSupported: challenges } : {}),
    }
  }
  throw new McpError('MCP_OAUTH_FAILED')
}

function credentialError(error: unknown): McpError {
  if (error instanceof CredentialError) {
    return new McpError(
      error.code === 'CREDENTIAL_STORE_UNAVAILABLE' ? 'MCP_CREDENTIAL_STORE_UNAVAILABLE' : 'MCP_CREDENTIAL_UNAVAILABLE',
    )
  }
  return new McpError('MCP_CREDENTIAL_UNAVAILABLE')
}

interface CachedOAuthClient {
  readonly clientId: string
  readonly clientSecretRef?: string
}

function parseCachedOAuthClient(payload: string | undefined): CachedOAuthClient | undefined {
  if (payload === undefined) return undefined
  try {
    const value: unknown = JSON.parse(payload)
    if (!isRecord(value) || typeof value.clientId !== 'string' || value.clientId.length === 0) return undefined
    const ref =
      typeof value.clientSecretRef === 'string' && /^cred-[0-9a-z-]{1,64}$/i.test(value.clientSecretRef)
        ? value.clientSecretRef
        : undefined
    return { clientId: value.clientId, ...(ref === undefined ? {} : { clientSecretRef: ref }) }
  } catch {
    return undefined
  }
}

export async function getOrRegisterClient(
  store: SqliteMcpStore,
  credentials: CredentialStore,
  authServer: McpAuthorizationServerMetadata,
  redirectUri: string,
  fetcher: typeof fetch = fetch,
): Promise<McpOAuthClientRegistration> {
  const cacheKey = `${authServer.issuer}\0${redirectUri}`
  let cached: string | undefined
  try {
    cached = store.readOAuthClient(cacheKey)
  } catch {
    throw new McpError('MCP_STORAGE')
  }
  const previous = parseCachedOAuthClient(cached)
  if (previous) {
    let readable = true
    if (previous.clientSecretRef) {
      try {
        await credentials.read(previous.clientSecretRef)
      } catch {
        readable = false
      }
    }
    if (readable) {
      return {
        clientId: previous.clientId,
        ...(previous.clientSecretRef ? { clientSecretRef: previous.clientSecretRef } : {}),
        cacheKey,
        fromCache: true,
      }
    }
  }
  if (!authServer.registrationEndpoint) throw new McpError('MCP_OAUTH_UNAVAILABLE')
  if (!allowedEndpoint(authServer.registrationEndpoint, isLoopbackUrl(authServer.issuer)))
    throw new McpError('MCP_OAUTH_FAILED')

  let value: unknown
  try {
    value = await fetchJson(
      fetcher,
      authServer.registrationEndpoint,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          client_name: 'DeckAgent',
          redirect_uris: [redirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          application_type: 'web',
        }),
      },
      tokenTimeoutMs,
      maxJsonBytes,
    )
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  if (!isRecord(value) || typeof value.client_id !== 'string' || value.client_id.length === 0)
    throw new McpError('MCP_OAUTH_FAILED')
  const clientSecret =
    typeof value.client_secret === 'string' && value.client_secret.length > 0 ? value.client_secret : undefined
  let clientSecretRef: string | undefined
  if (clientSecret) {
    if (!credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
    try {
      clientSecretRef = await credentials.save(clientSecret)
    } catch (error) {
      throw credentialError(error)
    }
  }
  try {
    store.saveOAuthClient(
      cacheKey,
      JSON.stringify({ clientId: value.client_id, ...(clientSecretRef ? { clientSecretRef } : {}) }),
    )
  } catch {
    if (clientSecretRef) await credentials.remove(clientSecretRef).catch(() => {})
    throw new McpError('MCP_STORAGE')
  }
  if (previous?.clientSecretRef && previous.clientSecretRef !== clientSecretRef)
    await credentials.remove(previous.clientSecretRef).catch(() => {})
  return {
    clientId: value.client_id,
    ...(clientSecretRef ? { clientSecretRef } : {}),
    cacheKey,
    fromCache: false,
  }
}

export interface McpOAuthBeginInput {
  readonly serverId: string
  readonly serverUrl: string
  readonly redirectUri: string
  readonly store: SqliteMcpStore
  readonly credentials: CredentialStore
  readonly pending: PendingAuthCache
  readonly fetcher?: typeof fetch
  readonly scope?: string
}

export interface McpOAuthBeginResult {
  readonly authorizeUrl: string
  readonly state: string
  readonly redirectUri: string
  readonly cacheKey: string
}

export async function beginMcpOAuth(input: McpOAuthBeginInput): Promise<McpOAuthBeginResult> {
  if (!input.credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
  const fetcher = input.fetcher ?? fetch
  const resource = await discoverProtectedResource(input.serverUrl, fetcher)
  let authServer: McpAuthorizationServerMetadata | undefined
  for (const issuer of resource.authorizationServers) {
    try {
      authServer = await discoverAuthServer(issuer, fetcher, {
        allowLoopback: isLoopbackUrl(input.serverUrl),
      })
      break
    } catch (error) {
      if (!(error instanceof McpError)) throw error
    }
  }
  if (!authServer) throw new McpError('MCP_OAUTH_FAILED')
  const client = await getOrRegisterClient(input.store, input.credentials, authServer, input.redirectUri, fetcher)
  const state = randomBytes(32).toString('base64url')
  const codeVerifier = randomBytes(64).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  const scope =
    input.scope?.trim() ||
    resource.scopesSupported?.join(' ').trim() ||
    authServer.scopesSupported?.join(' ').trim() ||
    undefined
  const authorizeUrl = new URL(authServer.authorizationEndpoint)
  authorizeUrl.searchParams.set('response_type', 'code')
  authorizeUrl.searchParams.set('client_id', client.clientId)
  authorizeUrl.searchParams.set('redirect_uri', input.redirectUri)
  authorizeUrl.searchParams.set('state', state)
  authorizeUrl.searchParams.set('code_challenge', codeChallenge)
  authorizeUrl.searchParams.set('code_challenge_method', 'S256')
  if (scope) authorizeUrl.searchParams.set('scope', scope)
  authorizeUrl.searchParams.set('resource', input.serverUrl)
  input.pending.set(state, {
    serverId: input.serverId,
    serverUrl: input.serverUrl,
    redirectUri: input.redirectUri,
    codeVerifier,
    clientId: client.clientId,
    ...(client.clientSecretRef ? { clientSecretRef: client.clientSecretRef } : {}),
    tokenEndpoint: authServer.tokenEndpoint,
    authorizationEndpoint: authServer.authorizationEndpoint,
    resource: input.serverUrl,
    ...(scope ? { scope } : {}),
    cacheKey: client.cacheKey,
  })
  return { authorizeUrl: authorizeUrl.toString(), state, redirectUri: input.redirectUri, cacheKey: client.cacheKey }
}

export interface McpTokenSet {
  readonly accessToken: string
  readonly refreshToken?: string
  readonly expiresAt?: number
  readonly scope?: string
}

export interface McpTokenExchangeInput {
  readonly tokenEndpoint: string
  readonly code: string
  readonly redirectUri: string
  readonly clientId: string
  readonly codeVerifier: string
  readonly clientSecret?: string
  readonly resource?: string
  readonly fetcher?: typeof fetch
  readonly now?: () => number
}

export interface McpTokenRefreshInput {
  readonly tokenEndpoint: string
  readonly clientId: string
  readonly refreshToken: string
  readonly clientSecret?: string
  readonly resource?: string
  readonly scope?: string
  readonly fetcher?: typeof fetch
  readonly now?: () => number
}

function parseTokenSet(value: unknown, now: number, previousRefreshToken?: string): McpTokenSet {
  if (!isRecord(value) || typeof value.access_token !== 'string' || value.access_token.length === 0)
    throw new Error('INVALID_TOKEN_RESPONSE')
  const refreshToken =
    typeof value.refresh_token === 'string' && value.refresh_token.length > 0
      ? value.refresh_token
      : previousRefreshToken
  let expiresAt: number | undefined
  const expiresIn = value.expires_in
  const seconds =
    typeof expiresIn === 'number' ? expiresIn : typeof expiresIn === 'string' ? Number(expiresIn) : Number.NaN
  if (Number.isFinite(seconds) && seconds >= 0) expiresAt = now + Math.round(seconds * 1000)
  const scope = typeof value.scope === 'string' && value.scope.length > 0 ? value.scope : undefined
  return {
    accessToken: value.access_token,
    ...(refreshToken ? { refreshToken } : {}),
    ...(expiresAt === undefined ? {} : { expiresAt }),
    ...(scope ? { scope } : {}),
  }
}

async function postTokenRequest(input: {
  readonly tokenEndpoint: string
  readonly params: URLSearchParams
  readonly clientId: string
  readonly clientSecret?: string
  readonly fetcher: typeof fetch
  readonly now: () => number
  readonly previousRefreshToken?: string
}): Promise<McpTokenSet> {
  if (!allowedEndpoint(input.tokenEndpoint, isLoopbackUrl(input.tokenEndpoint))) throw new McpError('MCP_OAUTH_FAILED')
  const headers: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
    accept: 'application/json',
  }
  if (input.clientSecret !== undefined) {
    headers.authorization = `Basic ${Buffer.from(`${input.clientId}:${input.clientSecret}`).toString('base64')}`
  }
  let response: Response
  try {
    response = await input.fetcher(input.tokenEndpoint, {
      method: 'POST',
      headers,
      body: input.params.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(tokenTimeoutMs),
    })
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new McpError('MCP_OAUTH_FAILED')
  }
  let value: unknown
  try {
    value = await readBoundedJson(response, maxJsonBytes)
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
  try {
    return parseTokenSet(value, input.now(), input.previousRefreshToken)
  } catch {
    throw new McpError('MCP_OAUTH_FAILED')
  }
}

export async function exchangeCodeForToken(input: McpTokenExchangeInput): Promise<McpTokenSet> {
  const params = new URLSearchParams()
  params.set('grant_type', 'authorization_code')
  params.set('code', input.code)
  params.set('redirect_uri', input.redirectUri)
  params.set('client_id', input.clientId)
  params.set('code_verifier', input.codeVerifier)
  if (input.resource) params.set('resource', input.resource)
  return postTokenRequest({
    tokenEndpoint: input.tokenEndpoint,
    params,
    clientId: input.clientId,
    ...(input.clientSecret === undefined ? {} : { clientSecret: input.clientSecret }),
    fetcher: input.fetcher ?? fetch,
    now: input.now ?? Date.now,
  })
}

export async function refreshAccessToken(input: McpTokenRefreshInput): Promise<McpTokenSet> {
  const params = new URLSearchParams()
  params.set('grant_type', 'refresh_token')
  params.set('refresh_token', input.refreshToken)
  params.set('client_id', input.clientId)
  if (input.resource) params.set('resource', input.resource)
  if (input.scope) params.set('scope', input.scope)
  return postTokenRequest({
    tokenEndpoint: input.tokenEndpoint,
    params,
    clientId: input.clientId,
    ...(input.clientSecret === undefined ? {} : { clientSecret: input.clientSecret }),
    fetcher: input.fetcher ?? fetch,
    now: input.now ?? Date.now,
    previousRefreshToken: input.refreshToken,
  })
}

export interface McpOAuthCallbackView {
  readonly ok: boolean
  readonly title?: string
  readonly message?: string
  readonly code?: string
  readonly detail?: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Static callback page with no inline script; the Host CSP allows only self-hosted scripts. */
export function renderOAuthCallbackHtml(result: McpOAuthCallbackView): string {
  const title = escapeHtml(result.title ?? (result.ok ? 'DeckAgent connected' : 'DeckAgent connection failed'))
  const message = escapeHtml(
    result.message ?? (result.ok ? 'The MCP server is connected.' : 'DeckAgent could not connect the MCP server.'),
  )
  const code = result.code ? `<p class="code">${escapeHtml(result.code)}</p>` : ''
  const detail = result.detail ? `<p class="detail">${escapeHtml(result.detail)}</p>` : ''
  const status = result.ok ? 'Connected' : 'Not connected'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { margin: 0; font-family: system-ui, sans-serif; background: #f6f7f9; color: #1d2433; }
main { max-width: 32rem; margin: 12vh auto; padding: 2rem; background: #fff; border: 1px solid #d9dee8; border-radius: 12px; }
h1 { margin: 0 0 0.75rem; font-size: 1.4rem; }
p { margin: 0.5rem 0; line-height: 1.5; }
.status { font-weight: 600; }
.code { font-family: ui-monospace, monospace; color: #8a1c1c; }
</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p class="status">${escapeHtml(status)}</p>
<p>${message}</p>
${code}
${detail}
<p>Close this tab and return to DeckAgent.</p>
</main>
</body>
</html>
`
}
