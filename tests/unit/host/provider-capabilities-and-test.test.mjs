/**
 * Tests model capability metadata, descriptor catalog discovery, live provider connection tests, and
 * provider settings persistence behavior.
 * Environment: Node test runner with compiled host modules, local HTTP fixture servers, and in-memory
 * credential/store doubles for direct ProviderService checks. No external network is used.
 * Fault check: removing model-family metadata, status mapping, key redaction, key trimming, or the
 * custom-endpoint 404 tolerance makes the corresponding assertions fail.
 * Run: node --test tests/unit/host/provider-capabilities-and-test.test.mjs
 * Expected values: the Wave 1 Task 03 contract for capabilities, catalog descriptors, provider test kinds,
 * redaction, key sanitization, keyless consistency, and enriched provider settings.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startLocalWeb } from '../../../apps/host/lib/server.js'
import { resolveModelCapabilities } from '../../../apps/host/lib/types/modules/providers/model-capabilities.js'
import {
  ProviderCheckError,
  listModelDescriptors,
  testProviderConnection,
} from '../../../apps/host/lib/types/modules/providers/provider-catalog.js'
import { ProviderService } from '../../../apps/host/lib/types/modules/providers/providers.service.js'
import { ProviderError } from '../../../apps/host/lib/types/modules/providers/providers.errors.js'

class MemoryCredentials {
  persistent = true
  values = new Map()
  counter = 0

  async save(secret) {
    this.counter += 1
    const ref = `cred-${this.counter}`
    this.values.set(ref, secret)
    return ref
  }

  async read(ref) {
    if (!this.values.has(ref)) throw new Error('CREDENTIAL_UNAVAILABLE')
    return this.values.get(ref)
  }

  async remove(ref) {
    this.values.delete(ref)
  }
}

function fakeStore(options = {}) {
  let version = 0
  const rows = new Map()
  return {
    rows: () => [...rows.values()],
    version: () => version,
    put: row => {
      if (options.failPut) throw new Error('database write failed')
      rows.set(row.id, row)
      version += 1
      return version
    },
    upgrade: row => rows.set(row.id, row),
  }
}

async function startServer(handler) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise(resolve => {
        server.closeAllConnections()
        server.close(resolve)
      }),
  }
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function startApp(t, extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-provider-capabilities-'))
  const app = await startLocalWeb({ dataDir: join(dir, 'data'), credentials: new MemoryCredentials(), ...extra })
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const call = async (path, method = 'GET', value) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    })
    return { status: response.status, data: await response.json() }
  }
  return { app, call, dir }
}

test('resolveModelCapabilities returns vendored metadata for major families and honors explicit overrides', () => {
  const claude = resolveModelCapabilities('anthropic-messages', 'claude-sonnet-4-5')
  assert.ok(claude.contextWindow >= 200_000)
  assert.ok(claude.maxOutputTokens >= 64_000)
  assert.equal(claude.supportsVision, true)
  assert.equal(claude.supportsReasoning, true)
  assert.ok(Array.isArray(claude.reasoningOptions) && claude.reasoningOptions.length > 0)
  assert.equal(claude.costTier, 'medium')

  const claude35 = resolveModelCapabilities('anthropic-messages', 'claude-3-5-sonnet-20241022')
  assert.equal(claude35.contextWindow, 200_000)
  assert.equal(claude35.maxOutputTokens, 8_192)
  assert.equal(claude35.supportsReasoning, false)

  assert.equal(resolveModelCapabilities('anthropic-messages', 'claude-opus-4-1').costTier, 'high')
  assert.equal(resolveModelCapabilities('anthropic-messages', 'claude-haiku-4-5').costTier, 'low')

  const gpt5 = resolveModelCapabilities('chat-completions', 'gpt-5')
  assert.equal(gpt5.contextWindow, 400_000)
  assert.equal(gpt5.supportsReasoning, true)

  const gpt41 = resolveModelCapabilities('chat-completions', 'gpt-4.1')
  assert.equal(gpt41.contextWindow, 1_000_000)
  assert.equal(gpt41.maxOutputTokens, 32_768)
  assert.equal(gpt41.supportsVision, true)
  assert.equal(gpt41.supportsReasoning, false)

  const gemini20 = resolveModelCapabilities('gemini', 'gemini-2.0-flash')
  assert.equal(gemini20.contextWindow, 1_000_000)
  assert.equal(gemini20.maxOutputTokens, 65_536)
  assert.equal(gemini20.supportsVision, true)
  assert.equal(gemini20.supportsReasoning, false)

  const gemini25 = resolveModelCapabilities('gemini', 'gemini-2.5-pro')
  assert.equal(gemini25.supportsReasoning, true)
  assert.ok(gemini25.reasoningOptions.includes('high'))

  const reasoner = resolveModelCapabilities('chat-completions', 'deepseek-reasoner')
  assert.equal(reasoner.contextWindow, 128_000)
  assert.equal(reasoner.maxOutputTokens, 64_000)
  assert.equal(reasoner.supportsVision, false)
  assert.equal(reasoner.supportsReasoning, true)

  const chat = resolveModelCapabilities('chat-completions', 'deepseek-chat')
  assert.equal(chat.maxOutputTokens, 32_768)
  assert.equal(chat.supportsReasoning, false)

  const discovered = resolveModelCapabilities('chat-completions', 'claude-sonnet-4-5', {
    contextWindow: 777_777,
    maxOutputTokens: 0,
    supportsVision: false,
    supportsReasoning: true,
  })
  assert.equal(discovered.contextWindow, 777_777)
  assert.ok(discovered.maxOutputTokens >= 64_000, 'Non-positive discovered values do not override vendored metadata')
  assert.equal(discovered.supportsVision, false)
  assert.equal(discovered.supportsReasoning, true)
})

test('resolveModelCapabilities falls back for unknown models and is case-insensitive', () => {
  const fallback = resolveModelCapabilities('chat-completions', 'custom/unknown-model')
  assert.equal(fallback.contextWindow, 128_000)
  assert.equal(fallback.maxOutputTokens, 16_384)
  assert.equal(fallback.supportsVision, false)
  assert.equal(fallback.supportsReasoning, false)

  const empty = resolveModelCapabilities('chat-completions', '')
  assert.deepEqual(empty, {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsVision: false,
    supportsReasoning: false,
  })

  const upper = resolveModelCapabilities('anthropic-messages', 'CLAUDE-SONNET-4-5')
  assert.equal(upper.supportsVision, true)
  assert.equal(upper.supportsReasoning, true)
})

test('listModelDescriptors accepts a 2500-model catalog and preserves discovered context windows', async t => {
  const models = Array.from({ length: 2_500 }, (_, index) => ({
    id: `org/model-${index}`,
    displayName: `Model ${index}`,
    context_length: 77_000 + index,
    description: 'x'.repeat(700),
  }))
  const server = await startServer((req, res) => {
    assert.equal(req.url, '/v1/models')
    assert.equal(req.headers.authorization, 'Bearer catalog-key')
    const body = JSON.stringify({ data: models })
    assert.ok(body.length > 1024 * 1024, 'Fixture body is larger than the old 1 MiB cap')
    res.writeHead(200, { 'content-type': 'application/json' }).end(body)
  })
  t.after(() => server.close())

  const descriptors = await listModelDescriptors(
    { protocol: 'chat-completions', baseUrl: `${server.origin}/v1` },
    'catalog-key',
  )
  assert.equal(descriptors.length, 2_500)
  assert.equal(descriptors[0].id, 'org/model-0')
  assert.equal(descriptors[0].label, 'Model 0')
  assert.equal(descriptors[0].capabilities.contextWindow, 77_000)
  assert.equal(descriptors[2_499].capabilities.contextWindow, 79_499)
})

test('listModelDescriptors rejects more than 5000 model IDs', async t => {
  const models = Array.from({ length: 5_001 }, (_, index) => ({ id: `model-${index}` }))
  const server = await startServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: models }))
  })
  t.after(() => server.close())

  await assert.rejects(
    listModelDescriptors({ protocol: 'chat-completions', baseUrl: `${server.origin}/v1` }, undefined),
    error => error instanceof ProviderCheckError && error.code === 'PROVIDER_PROTOCOL',
  )
})

test('POST /api/providers/catalog probes an unsaved draft without saving the provider', async t => {
  const models = [
    {
      id: 'claude-sonnet-4-5',
      displayName: 'Claude Sonnet 4.5',
      context_length: 321_000,
    },
    { id: 'custom/no-metadata' },
  ]
  const server = await startServer((req, res) => {
    assert.equal(req.url, '/v1/models')
    assert.equal(req.headers.authorization, 'Bearer draft-secret')
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: models }))
  })
  t.after(() => server.close())
  const { call } = await startApp(t)

  const result = await call('providers/catalog', 'POST', {
    protocol: 'chat-completions',
    baseUrl: `${server.origin}/v1`,
    key: 'draft-secret',
  })
  assert.equal(result.status, 200)
  assert.deepEqual(
    result.data.models.map(item => item.id),
    ['claude-sonnet-4-5', 'custom/no-metadata'],
  )
  assert.equal(result.data.models[0].label, 'Claude Sonnet 4.5')
  assert.equal(result.data.models[0].capabilities.contextWindow, 321_000)
  assert.equal(result.data.models[0].capabilities.supportsVision, true)
  assert.equal(result.data.models[1].capabilities.contextWindow, 128_000)

  const settings = await call('settings')
  assert.deepEqual(settings.data.providers, [], 'Draft catalog probe must not save a provider')
})

test('POST /api/providers/test maps HTTP outcomes, scrubs keys from detail, and returns latency', async t => {
  const secret = 'sk-live-secret-1234567890'
  const seen = []
  const server = await startServer(async (req, res) => {
    const body = await readBody(req)
    seen.push({ url: req.url, body, headers: req.headers })
    if (req.url === '/ok/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"choices":[]}')
      return
    }
    if (req.url === '/ok/v1/models' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[]}')
      return
    }
    if (req.url === '/auth/v1/chat/completions') {
      res
        .writeHead(401, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: { message: `invalid key ${secret} and Bearer ${secret}` } }))
      return
    }
    if (req.url === '/forbidden/v1/chat/completions') {
      res.writeHead(403, { 'content-type': 'application/json' }).end('{"error":"forbidden"}')
      return
    }
    if (req.url === '/missing/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"model missing"}')
      return
    }
    if (req.url === '/quota/v1/chat/completions') {
      res.writeHead(402, { 'content-type': 'application/json' }).end('{"error":"insufficient credits"}')
      return
    }
    if (req.url === '/limited/v1/chat/completions') {
      res.writeHead(429, { 'content-type': 'application/json' }).end('{"error":"slow down"}')
      return
    }
    if (req.url === '/upstream/v1/chat/completions') {
      res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"overloaded"}')
      return
    }
    if (req.url === '/bad/v1/chat/completions') {
      res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"bad request"}')
      return
    }
    if (req.url === '/models-404/v1/models') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}')
      return
    }
    res.writeHead(404).end('{"error":"missing route"}')
  })
  t.after(() => server.close())
  const { call } = await startApp(t)

  const probe = (path, model = 'test-model', protocol = 'chat-completions') =>
    call('providers/test', 'POST', {
      protocol,
      baseUrl: `${server.origin}/${path}/v1`,
      key: secret,
      ...(model === null ? {} : { model }),
    })

  const ok = await probe('ok')
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.data, {
    ok: true,
    kind: 'ok',
    latencyMs: ok.data.latencyMs,
    httpStatus: 200,
    resolvedModel: 'test-model',
  })
  assert.ok(Number.isInteger(ok.data.latencyMs) && ok.data.latencyMs >= 0)
  const sent = seen.find(entry => entry.url === '/ok/v1/chat/completions')
  assert.equal(sent.headers.authorization, `Bearer ${secret}`)
  const sentBody = JSON.parse(sent.body)
  assert.equal(sentBody.model, 'test-model')
  assert.equal(sentBody.max_tokens, 16)
  assert.deepEqual(sentBody.messages, [{ role: 'user', content: 'Reply with OK.' }])

  const auth = await probe('auth')
  assert.equal(auth.data.ok, false)
  assert.equal(auth.data.kind, 'auth_failed')
  assert.equal(auth.data.httpStatus, 401)
  assert.ok(auth.data.latencyMs >= 0)
  assert.equal(typeof auth.data.detail, 'string')
  assert.equal(auth.data.detail.includes(secret), false)
  assert.equal(auth.data.detail.includes('sk-live'), false)
  assert.ok(auth.data.detail.length <= 240)

  assert.equal((await probe('forbidden')).data.kind, 'forbidden')
  assert.equal((await probe('missing')).data.kind, 'model_not_found')
  assert.equal((await probe('quota')).data.kind, 'quota_exceeded')
  assert.equal((await probe('limited')).data.kind, 'rate_limited')
  assert.equal((await probe('upstream')).data.kind, 'upstream_error')
  assert.equal((await probe('bad')).data.kind, 'protocol_error')

  const keylessProbe = await probe('models-404', null)
  assert.equal(keylessProbe.data.kind, 'protocol_error', '404 on /models without a model is a protocol error')

  const reachable = await call('providers/test', 'POST', {
    protocol: 'chat-completions',
    baseUrl: `${server.origin}/ok/v1`,
    key: secret,
  })
  assert.equal(reachable.data.ok, true)
  assert.equal(reachable.data.kind, 'ok')
  assert.equal(reachable.data.httpStatus, 200)
  assert.equal(reachable.data.resolvedModel, undefined)
})

test('testProviderConnection sends minimal requests for every protocol and maps transport failures', async t => {
  const seen = []
  const server = await startServer(async (req, res) => {
    const body = await readBody(req)
    seen.push({ url: req.url, method: req.method, headers: req.headers, body })
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
  })
  t.after(() => server.close())

  const base = `${server.origin}/v1`
  const results = await Promise.all([
    testProviderConnection({ protocol: 'responses', baseUrl: base }, 'responses-key', 'gpt-5'),
    testProviderConnection({ protocol: 'anthropic-messages', baseUrl: base }, 'anthropic-key', 'claude-sonnet-4-5'),
    testProviderConnection({ protocol: 'gemini', baseUrl: base }, 'gemini-key', 'gemini-2.5-pro'),
  ])
  for (const result of results) {
    assert.equal(result.ok, true)
    assert.equal(result.kind, 'ok')
    assert.ok(result.latencyMs >= 0)
  }
  const responses = seen.find(entry => entry.url === '/v1/responses')
  assert.equal(JSON.parse(responses.body).max_output_tokens, 16)
  assert.equal(JSON.parse(responses.body).input, 'Reply with OK.')
  const anthropic = seen.find(entry => entry.url === '/v1/messages')
  assert.equal(anthropic.headers['anthropic-version'], '2023-06-01')
  assert.equal(anthropic.headers['x-api-key'], 'anthropic-key')
  assert.equal(JSON.parse(anthropic.body).max_tokens, 16)
  const gemini = seen.find(entry => entry.url === '/v1/models/gemini-2.5-pro:generateContent')
  assert.equal(gemini.headers['x-goog-api-key'], 'gemini-key')
  assert.equal(JSON.parse(gemini.body).generationConfig.maxOutputTokens, 16)

  await assert.rejects(
    testProviderConnection({ protocol: 'chat-completions', baseUrl: 'ftp://example.com' }, undefined, undefined),
    error => error instanceof ProviderCheckError && error.code === 'INVALID_PROVIDER',
  )

  const aborted = new AbortController()
  aborted.abort()
  const timeout = await testProviderConnection(
    { protocol: 'chat-completions', baseUrl: base },
    'key',
    'model',
    aborted.signal,
  )
  assert.equal(timeout.kind, 'timeout')
  assert.ok(timeout.latencyMs >= 0)

  const unreachable = await testProviderConnection(
    { protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:1/v1' },
    'key',
    'model',
  )
  assert.equal(unreachable.kind, 'network_error')
})

test('ProviderService.save trims pasted keys, tolerates custom 404 /models, and enforces keyless consistency', async () => {
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const checks = []
  const service = new ProviderService(store, credentials, {
    check: async (endpoint, key) => {
      checks.push({ endpoint, key })
      throw new ProviderCheckError('PROVIDER_HTTP', 404)
    },
  })
  await service.load()

  await service.save(
    'custom-chat',
    {
      displayName: 'Custom Chat',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['claude-sonnet-4-5'],
      key: '  sk-test-123\r\n',
      new: true,
    },
    0,
  )
  assert.deepEqual(checks, [
    { endpoint: { protocol: 'chat-completions', baseUrl: 'https://example.com/v1' }, key: 'sk-test-123' },
  ])
  assert.deepEqual([...credentials.values.values()], ['sk-test-123'])

  await assert.rejects(
    service.save(
      'custom-anthropic',
      {
        displayName: 'Custom Anthropic',
        protocol: 'anthropic-messages',
        baseUrl: 'https://example.com/v1',
        models: ['claude-sonnet-4-5'],
        new: true,
      },
      1,
    ),
    error => error instanceof ProviderError && error.code === 'PROVIDER_KEY_REQUIRED',
  )
  assert.equal(store.rows().length, 1, 'Rejected keyless provider saves nothing')

  await assert.rejects(
    service.testConnection({ protocol: 'chat-completions', baseUrl: 'ftp://example.com/v1' }),
    error => error instanceof ProviderError && error.code === 'INVALID_PROVIDER',
  )
  await assert.rejects(
    service.catalogDescriptors({ protocol: 'chat-completions', baseUrl: 'https://user:pass@example.com/v1' }),
    error => error instanceof ProviderError && error.code === 'INVALID_PROVIDER',
  )
  await assert.rejects(
    service.testConnection({ providerId: 'missing-provider' }),
    error => error instanceof ProviderError && error.code === 'PROVIDER_NOT_FOUND',
  )
  await assert.rejects(
    service.catalogDescriptors({ providerId: 'missing-provider' }),
    error => error instanceof ProviderError && error.code === 'PROVIDER_NOT_FOUND',
  )
})

test('POST /api/providers/test and /api/providers/catalog resolve a saved provider credential', async t => {
  const server = await startServer((req, res) => {
    if (req.url === '/v1/models' && req.method === 'GET') {
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ data: [{ id: 'saved-model', context_length: 200_000 }] }))
      return
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      if (req.headers.authorization !== 'Bearer saved-secret-key') {
        res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"invalid key"}')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"choices":[]}')
      return
    }
    res.writeHead(404).end('{}')
  })
  t.after(() => server.close())
  const { call } = await startApp(t)

  const saved = await call('providers/saved', 'PUT', {
    displayName: 'Saved',
    protocol: 'chat-completions',
    baseUrl: `${server.origin}/v1`,
    models: ['saved-model'],
    key: 'saved-secret-key',
    new: true,
    expectedVersion: 0,
  })
  assert.equal(saved.status, 200)

  const tested = await call('providers/test', 'POST', { providerId: 'saved', model: 'saved-model' })
  assert.equal(tested.status, 200)
  assert.equal(tested.data.ok, true)
  assert.equal(tested.data.kind, 'ok')
  assert.equal(tested.data.resolvedModel, 'saved-model')

  const catalog = await call('providers/catalog', 'POST', { providerId: 'saved' })
  assert.equal(catalog.status, 200)
  assert.deepEqual(
    catalog.data.models.map(item => item.id),
    ['saved-model'],
  )
  assert.equal(catalog.data.models[0].capabilities.contextWindow, 200_000)
})

test('inline provider test and catalog trim whitespace and zero-width characters from the draft key', async t => {
  const seen = []
  const server = await startServer((req, res) => {
    seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization })
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'model-a' }] }))
      return
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"choices":[]}')
      return
    }
    res.writeHead(404).end('{}')
  })
  t.after(() => server.close())
  const { call } = await startApp(t)
  const tested = await call('providers/test', 'POST', {
    protocol: 'chat-completions',
    baseUrl: `${server.origin}/v1`,
    key: '  sk-test-123\u200B ',
    model: 'model-a',
  })
  assert.equal(tested.status, 200, JSON.stringify(tested.data))
  assert.equal(tested.data.ok, true)
  const catalog = await call('providers/catalog', 'POST', {
    protocol: 'chat-completions',
    baseUrl: `${server.origin}/v1`,
    key: '\uFEFF sk-test-123\u200D ',
  })
  assert.equal(catalog.status, 200, JSON.stringify(catalog.data))
  assert.deepEqual(
    catalog.data.models.map(model => model.id),
    ['model-a'],
  )
  assert.equal(seen.length, 2)
  for (const request of seen) assert.equal(request.authorization, 'Bearer sk-test-123')
})

test('ProviderService.save removes a newly stored credential when the store write fails', async () => {
  const credentials = new MemoryCredentials()
  const service = new ProviderService(fakeStore({ failPut: true }), credentials, { check: async () => {} })
  await service.load()

  await assert.rejects(
    service.save(
      'custom-chat',
      {
        displayName: 'Custom Chat',
        protocol: 'chat-completions',
        baseUrl: 'https://example.com/v1',
        models: ['model-a'],
        key: 'sk-cleanup-key',
      },
      0,
    ),
    error => error instanceof ProviderError && error.code === 'SETTINGS_STORAGE',
  )
  assert.equal(credentials.values.size, 0)
  assert.equal(service.list().length, 0)
})

test('ProviderService.list exposes modelDescriptors and resolve exposes reasoningEffort and capabilities', async () => {
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const service = new ProviderService(store, credentials, { check: async () => {} })
  await service.load()

  await service.save(
    'custom-claude',
    {
      displayName: 'Custom Claude',
      protocol: 'anthropic-messages',
      baseUrl: 'https://example.com/v1',
      models: ['claude-sonnet-4-5', 'unknown-model'],
      key: 'sk-claude-key',
      new: true,
    },
    0,
  )
  const listed = service.list()
  assert.equal(listed.length, 1)
  assert.deepEqual(
    listed[0].modelDescriptors.map(item => item.id),
    ['claude-sonnet-4-5', 'unknown-model'],
  )
  assert.equal(listed[0].modelDescriptors[0].capabilities.contextWindow, 200_000)
  assert.equal(listed[0].modelDescriptors[0].capabilities.supportsVision, true)
  assert.equal(listed[0].modelDescriptors[1].capabilities.contextWindow, 128_000)
  assert.equal(listed[0].modelDescriptors[1].capabilities.supportsReasoning, false)
  assert.deepEqual(service.providerSettings()[0].modelDescriptors, listed[0].modelDescriptors)

  const resolved = service.resolve({
    provider: 'custom-claude',
    model: 'claude-sonnet-4-5',
    reasoningEffort: 'high',
  })
  assert.equal(resolved.provider, 'custom-claude')
  assert.equal(resolved.model, 'claude-sonnet-4-5')
  assert.equal(resolved.key, 'sk-claude-key')
  assert.equal(resolved.reasoningEffort, 'high')
  assert.ok(resolved.capabilities.contextWindow >= 200_000)
  assert.ok(resolved.capabilities.maxOutputTokens >= 64_000)
  assert.equal(resolved.capabilities.supportsVision, true)
  assert.equal(resolved.capabilities.supportsReasoning, true)

  const plain = service.runSettings({ provider: 'custom-claude', model: 'unknown-model' })
  assert.equal(plain.reasoningEffort, undefined)
  assert.equal(plain.capabilities.contextWindow, 128_000)
  assert.equal(plain.capabilities.supportsReasoning, false)
})
