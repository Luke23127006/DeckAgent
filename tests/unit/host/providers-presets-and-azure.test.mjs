/**
 * Tests: built-in provider presets, keyless local presets with LAN allowlisting, built-in base URL overrides,
 * custom protocol changes, legacy OpenAI chat-completions preservation, Azure catalog/test requests, first-model
 * selection callback, and utility provider resolution in ProviderService.
 * Environment: Node test runner against compiled Host modules; in-memory provider store and credential doubles;
 * one loopback HTTP server for Azure endpoint requests. No external network is used.
 * Fault check: removing a preset, skipping the LAN allowlist check, forcing PROTOCOL_IMMUTABLE, mutating a legacy
 * OpenAI row on load, omitting Azure api-key/api-version, firing the first-model callback more than once, or
 * recursively attaching utilityProvider makes the matching assertion fail.
 * Run: `pnpm build && node --test tests/unit/host/providers-presets-and-azure.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 03 provider presets, Azure endpoint, and utility model requirements.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { builtInProviders } from '../../../apps/host/lib/types/modules/providers/built-in-providers.js'
import {
  ProviderCheckError,
  listModelDescriptors,
  testProviderConnection,
  validBaseUrl,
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

function fakeStore(initialRows = []) {
  let version = 0
  const rows = new Map(initialRows.map(row => [row.id, row]))
  const upgrades = []
  return {
    rows: () => [...rows.values()],
    version: () => version,
    put: row => {
      rows.set(row.id, row)
      version += 1
      return version
    },
    upgrade: row => {
      upgrades.push(row.id)
      rows.set(row.id, row)
    },
    upgrades,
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

test('case 1: twelve built-in provider presets include Azure, OpenAI responses, and three keyless local services', () => {
  assert.equal(builtInProviders.length, 12)
  assert.deepEqual(
    builtInProviders.map(template => template.id),
    [
      'openai',
      'anthropic',
      'google',
      'deepseek',
      'openrouter',
      'azure',
      'ollama',
      'lmstudio',
      'vllm',
      'xai',
      'mistral',
      'groq',
    ],
  )
  const byId = new Map(builtInProviders.map(template => [template.id, template]))
  assert.deepEqual(byId.get('openai'), {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'responses',
    baseUrl: 'https://api.openai.com/v1',
    needs: ['key'],
  })
  assert.deepEqual(byId.get('azure'), {
    id: 'azure',
    displayName: 'Azure OpenAI',
    protocol: 'azure',
    baseUrl: 'https://your-resource.openai.azure.com/openai',
    apiVersion: '2024-10-21',
    needs: ['key', 'baseUrl', 'apiVersion'],
  })
  assert.deepEqual(byId.get('ollama'), {
    id: 'ollama',
    displayName: 'Ollama',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:11434/v1',
    needs: [],
    keyless: true,
  })
  assert.deepEqual(byId.get('lmstudio'), {
    id: 'lmstudio',
    displayName: 'LM Studio',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:1234/v1',
    needs: [],
    keyless: true,
  })
  assert.deepEqual(byId.get('vllm'), {
    id: 'vllm',
    displayName: 'vLLM',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:8000/v1',
    needs: [],
    keyless: true,
  })
  assert.equal(byId.get('anthropic').protocol, 'anthropic-messages')
  assert.equal(byId.get('google').protocol, 'gemini')
  assert.equal(byId.get('openrouter').baseUrl, 'https://openrouter.ai/api/v1')
  assert.equal(byId.get('xai').baseUrl, 'https://api.x.ai/v1')
  assert.equal(byId.get('mistral').baseUrl, 'https://api.mistral.ai/v1')
  assert.equal(byId.get('groq').baseUrl, 'https://api.groq.com/openai/v1')
  for (const id of ['openai', 'anthropic', 'google', 'deepseek', 'openrouter', 'xai', 'mistral', 'groq'])
    assert.deepEqual(byId.get(id).needs, ['key'])
})

test('case 2: keyless Ollama accepts LAN HTTP only with an exact allowlist entry and still needs no key', async () => {
  assert.equal(validBaseUrl('http://192.168.1.50:11434/v1'), false)
  assert.equal(validBaseUrl('http://192.168.1.50:11434/v1', ['192.168.1.50']), true)
  assert.equal(validBaseUrl('http://192.168.1.50:11434/v1', ['*']), false)
  assert.equal(validBaseUrl('http://192.168.1.50:11434/v1', ['192.168.1.51']), false)
  assert.equal(validBaseUrl('http://[::1]:11434/v1'), true)
  assert.equal(validBaseUrl('http://10.0.0.7:8000/v1', ['[10.0.0.7]']), false)
  assert.equal(validBaseUrl('http://[fd00::1]:8000/v1', ['fd00::1']), true)
  assert.equal(validBaseUrl('http://192.168.1.50/v1?x=1', ['192.168.1.50']), false)
  assert.equal(validBaseUrl('http://user:pass@192.168.1.50/v1', ['192.168.1.50']), false)
  assert.equal(validBaseUrl(`https://example.com/${'x'.repeat(2048)}`), false)

  const allowedChecks = []
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const allowed = new ProviderService(store, credentials, {
    readAllowedLocalHosts: () => ['192.168.1.50'],
    check: async (endpoint, key) => {
      allowedChecks.push({ endpoint, key })
    },
  })
  await allowed.load()
  await allowed.save(
    'ollama',
    {
      displayName: 'Ollama LAN',
      protocol: 'chat-completions',
      baseUrl: 'http://192.168.1.50:11434/v1',
      models: ['llama3.2'],
      new: true,
    },
    0,
  )
  assert.deepEqual(allowedChecks, [
    { endpoint: { protocol: 'chat-completions', baseUrl: 'http://192.168.1.50:11434/v1' }, key: undefined },
  ])
  const saved = allowed.providerSettings().find(provider => provider.id === 'ollama')
  assert.equal(saved.baseUrl, 'http://192.168.1.50:11434/v1')
  assert.equal(saved.defaultBaseUrl, 'http://127.0.0.1:11434/v1')
  assert.equal(saved.keyless, true)
  assert.equal(saved.hasKey, false)
  assert.equal(saved.keyAvailable, false)
  assert.equal(saved.builtIn, true)

  const denied = new ProviderService(fakeStore(), new MemoryCredentials(), { check: async () => {} })
  await denied.load()
  await assert.rejects(
    denied.save(
      'ollama',
      {
        displayName: 'Ollama LAN',
        protocol: 'chat-completions',
        baseUrl: 'http://192.168.1.50:11434/v1',
        models: ['llama3.2'],
        new: true,
      },
      0,
    ),
    error => error instanceof ProviderError && error.code === 'INVALID_PROVIDER' && error.detail?.field === 'baseUrl',
  )
  await denied.save(
    'lmstudio',
    {
      displayName: 'LM Studio',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:1234/v1',
      models: ['local-model'],
      new: true,
    },
    0,
  )
  await assert.rejects(
    denied.save(
      'xai',
      {
        displayName: 'xAI',
        protocol: 'chat-completions',
        baseUrl: 'https://api.x.ai/v1',
        models: ['grok-4'],
        new: true,
      },
      1,
    ),
    error =>
      error instanceof ProviderError && error.code === 'PROVIDER_KEY_REQUIRED' && error.detail?.missing === 'key',
  )
})

test('case 3: Anthropic base URL override reports defaultBaseUrl and rejects endpoint changes without a key', async () => {
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const checks = []
  const service = new ProviderService(store, credentials, {
    check: async (endpoint, key) => {
      checks.push({ endpoint, key })
    },
  })
  await service.load()
  await service.save(
    'anthropic',
    {
      displayName: 'Anthropic',
      protocol: 'anthropic-messages',
      baseUrl: 'https://proxy.example.com/v1',
      models: ['claude-sonnet-4-5'],
      key: 'sk-anthropic-key-123',
      new: true,
    },
    0,
  )
  const settings = service.providerSettings().find(provider => provider.id === 'anthropic')
  assert.equal(settings.baseUrl, 'https://proxy.example.com/v1')
  assert.equal(settings.defaultBaseUrl, 'https://api.anthropic.com/v1')
  assert.equal(settings.builtIn, true)
  assert.equal(settings.hasKey, true)

  await assert.rejects(
    service.save(
      'anthropic',
      {
        displayName: 'Anthropic',
        protocol: 'anthropic-messages',
        baseUrl: 'https://proxy2.example.com/v1',
        models: ['claude-sonnet-4-5'],
        new: false,
      },
      1,
    ),
    error => error instanceof ProviderError && error.code === 'NEW_ENDPOINT_REQUIRES_KEY',
  )
  await assert.rejects(
    service.save(
      'anthropic',
      {
        displayName: 'Anthropic',
        protocol: 'anthropic-messages',
        baseUrl: 'https://proxy2.example.com/v1',
        models: ['claude-sonnet-4-5'],
        key: '',
        new: false,
      },
      1,
    ),
    error => error instanceof ProviderError && error.code === 'NEW_ENDPOINT_REQUIRES_KEY',
  )
  assert.equal(store.version(), 1, 'Refused endpoint changes write nothing')

  await service.save(
    'anthropic',
    {
      displayName: 'Anthropic',
      protocol: 'anthropic-messages',
      baseUrl: 'https://proxy2.example.com/v1',
      models: ['claude-sonnet-4-5'],
      key: 'sk-anthropic-key-456',
      new: false,
    },
    1,
  )
  assert.deepEqual(checks.at(-1), {
    endpoint: { protocol: 'anthropic-messages', baseUrl: 'https://proxy2.example.com/v1' },
    key: 'sk-anthropic-key-456',
  })
  assert.equal(
    service.providerSettings().find(provider => provider.id === 'anthropic').baseUrl,
    'https://proxy2.example.com/v1',
  )
  assert.deepEqual([...credentials.values.values()], ['sk-anthropic-key-456'])
})

test('case 4: custom providers can change protocol and still require a key away from chat-completions', async () => {
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const checks = []
  const service = new ProviderService(store, credentials, {
    check: async (endpoint, key) => {
      checks.push({ endpoint, key })
    },
  })
  await service.load()
  await service.save(
    'custom',
    {
      displayName: 'Custom',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['model-a'],
      key: 'sk-custom-key-123',
      new: true,
    },
    0,
  )
  await service.save(
    'custom',
    {
      displayName: 'Custom',
      protocol: 'anthropic-messages',
      baseUrl: 'https://example.com/v1',
      models: ['model-a'],
      new: false,
    },
    1,
  )
  assert.equal(service.providerSettings()[0].protocol, 'anthropic-messages')
  assert.equal(checks.length, 1, 'Changing protocol alone does not resend the saved key to another endpoint')

  await service.save(
    'local-chat',
    {
      displayName: 'Local Chat',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:9/v1',
      models: ['local-model'],
      new: true,
    },
    2,
  )
  await assert.rejects(
    service.save(
      'local-chat',
      {
        displayName: 'Local Chat',
        protocol: 'responses',
        baseUrl: 'http://127.0.0.1:9/v1',
        models: ['local-model'],
        new: false,
      },
      3,
    ),
    error =>
      error instanceof ProviderError && error.code === 'PROVIDER_KEY_REQUIRED' && error.detail?.missing === 'key',
  )
  await service.save(
    'local-chat',
    {
      displayName: 'Local Chat',
      protocol: 'responses',
      baseUrl: 'http://127.0.0.1:9/v1',
      models: ['local-model'],
      key: 'sk-local-key-789',
      new: false,
    },
    3,
  )
  const updated = service.providerSettings().find(provider => provider.id === 'local-chat')
  assert.equal(updated.protocol, 'responses')
  assert.equal(updated.hasKey, true)
})

test('case 5: a saved legacy OpenAI chat-completions row loads unchanged and can switch to responses', async () => {
  const credentials = new MemoryCredentials()
  credentials.values.set('cred-legacy', 'sk-legacy-key-123')
  const legacyRow = {
    id: 'openai',
    payload: JSON.stringify({
      displayName: 'OpenAI',
      protocol: 'chat-completions',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-4.1'],
      credentialRef: 'cred-legacy',
    }),
  }
  const store = fakeStore([legacyRow])
  const service = new ProviderService(store, credentials, { check: async () => {} })
  await service.load()

  const loaded = service.providerSettings().find(provider => provider.id === 'openai')
  assert.equal(loaded.protocol, 'chat-completions')
  assert.equal(loaded.baseUrl, 'https://api.openai.com/v1')
  assert.equal(loaded.defaultBaseUrl, 'https://api.openai.com/v1')
  assert.equal(loaded.hasKey, true)
  assert.equal(loaded.keyAvailable, true)
  assert.deepEqual(loaded.models, ['gpt-4.1'])
  assert.deepEqual(store.upgrades, [])
  assert.equal(JSON.parse(store.rows()[0].payload).protocol, 'chat-completions')

  await service.save(
    'openai',
    {
      displayName: 'OpenAI',
      protocol: 'chat-completions',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-4.1'],
      new: false,
    },
    0,
  )
  assert.equal(service.providerSettings()[0].protocol, 'chat-completions')
  await service.save(
    'openai',
    {
      displayName: 'OpenAI',
      protocol: 'responses',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-4.1', 'gpt-4o'],
      new: false,
    },
    1,
  )
  const switched = service.providerSettings().find(provider => provider.id === 'openai')
  assert.equal(switched.protocol, 'responses')
  assert.deepEqual(switched.models, ['gpt-4.1', 'gpt-4o'])
})

test('case 6: Azure catalog and connection requests use api-key and api-version with the deployment endpoint', async t => {
  const seen = []
  const server = await startServer(async (req, res) => {
    const body = await readBody(req)
    seen.push({ method: req.method, url: req.url, headers: req.headers, body })
    if (req.method === 'GET' && req.url.startsWith('/openai/models?')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }))
      return
    }
    if (req.method === 'POST' && req.url.includes('/chat/completions?')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"choices":[]}')
      return
    }
    res.writeHead(404).end('{}')
  })
  t.after(() => server.close())

  const descriptors = await listModelDescriptors(
    {
      protocol: 'azure',
      baseUrl: `${server.origin}/openai`,
      apiVersion: '2024-10-21',
    },
    'azure-secret-key',
  )
  assert.deepEqual(
    descriptors.map(descriptor => descriptor.id),
    ['gpt-4o-mini'],
  )
  assert.equal(seen[0].method, 'GET')
  assert.equal(seen[0].url, '/openai/models?api-version=2024-10-21')
  assert.equal(seen[0].headers['api-key'], 'azure-secret-key')
  assert.equal(seen[0].headers.authorization, undefined)

  const tested = await testProviderConnection(
    {
      protocol: 'azure',
      baseUrl: `${server.origin}/openai`,
      apiVersion: '2024-06-01',
    },
    'azure-secret-key',
    'deploy/one',
  )
  assert.equal(tested.ok, true)
  assert.equal(tested.kind, 'ok')
  assert.equal(seen[1].method, 'POST')
  assert.equal(seen[1].url, '/openai/deployments/deploy%2Fone/chat/completions?api-version=2024-06-01')
  assert.equal(seen[1].headers['api-key'], 'azure-secret-key')
  assert.equal(seen[1].headers.authorization, undefined)
  assert.equal(seen[1].headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(seen[1].body), {
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    max_tokens: 16,
  })

  const defaulted = await testProviderConnection(
    { protocol: 'azure', baseUrl: `${server.origin}/openai` },
    'azure-secret-key',
    'gpt-4o-mini',
  )
  assert.equal(defaulted.ok, true)
  assert.equal(seen[2].url, '/openai/deployments/gpt-4o-mini/chat/completions?api-version=2024-10-21')

  const checks = []
  const service = new ProviderService(fakeStore(), new MemoryCredentials(), {
    check: async (endpoint, key) => {
      checks.push({ endpoint, key })
    },
  })
  await service.load()
  await service.save(
    'azure',
    {
      displayName: 'Azure OpenAI',
      protocol: 'azure',
      baseUrl: 'https://resource.openai.azure.com/openai',
      apiVersion: '2024-10-21',
      models: ['gpt-4o'],
      key: 'sk-azure-secret-123',
      new: true,
    },
    0,
  )
  assert.deepEqual(checks, [
    {
      endpoint: {
        protocol: 'azure',
        baseUrl: 'https://resource.openai.azure.com/openai',
        apiVersion: '2024-10-21',
      },
      key: 'sk-azure-secret-123',
    },
  ])
  const saved = service.providerSettings().find(provider => provider.id === 'azure')
  assert.equal(saved.apiVersion, '2024-10-21')
  assert.equal(saved.defaultBaseUrl, 'https://your-resource.openai.azure.com/openai')
  assert.deepEqual(service.runSettings({ provider: 'azure', model: 'gpt-4o' }), {
    provider: 'azure',
    protocol: 'azure',
    baseUrl: 'https://resource.openai.azure.com/openai',
    apiVersion: '2024-10-21',
    model: 'gpt-4o',
    key: 'sk-azure-secret-123',
    auth: { kind: 'api-key', key: 'sk-azure-secret-123' },
    capabilities: service.runSettings({ provider: 'azure', model: 'gpt-4o' }).capabilities,
  })
})

test('case 7: onFirstModelAdded fires once on an empty-to-non-empty transition and runSettings attaches utilityProvider once', async () => {
  const credentials = new MemoryCredentials()
  const store = fakeStore()
  const added = []
  let utilityModel = null
  const service = new ProviderService(store, credentials, {
    check: async () => {},
    onFirstModelAdded: selection => added.push(selection),
    readUtilityModel: () => utilityModel,
  })
  await service.load()

  await service.save(
    'first',
    {
      displayName: 'First',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: [],
      key: 'sk-first-key-123',
      new: true,
    },
    0,
  )
  assert.deepEqual(added, [])
  await service.save(
    'first',
    {
      displayName: 'First',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['model-a', 'model-b'],
      new: false,
    },
    1,
  )
  assert.deepEqual(added, [{ runtimeId: 'opencode', provider: 'first', model: 'model-a' }])
  await service.save(
    'second',
    {
      displayName: 'Second',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['model-c'],
      key: 'sk-second-key-123',
      new: true,
    },
    2,
  )
  await service.save(
    'first',
    {
      displayName: 'First',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['model-b'],
      new: false,
    },
    3,
  )
  assert.equal(added.length, 1, 'Later model additions do not fire the first-model callback again')

  await service.save(
    'main',
    {
      displayName: 'Main',
      protocol: 'anthropic-messages',
      baseUrl: 'https://api.anthropic.com/v1',
      models: ['big-model'],
      key: 'sk-main-key-1234',
      new: true,
    },
    4,
  )
  await service.save(
    'util',
    {
      displayName: 'Util',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:9/v1',
      models: ['small-model'],
      key: 'sk-util-key-1234',
      new: true,
    },
    5,
  )
  utilityModel = { runtimeId: 'opencode', provider: 'util', model: 'small-model' }
  const withUtility = service.runSettings({ provider: 'main', model: 'big-model' })
  assert.equal(withUtility.utilityProvider.provider, 'util')
  assert.equal(withUtility.utilityProvider.model, 'small-model')
  assert.equal(withUtility.utilityProvider.key, 'sk-util-key-1234')
  assert.deepEqual(withUtility.utilityProvider.auth, { kind: 'api-key', key: 'sk-util-key-1234' })
  assert.equal('utilityProvider' in withUtility.utilityProvider, false, 'Nested utilityProvider never recurses')

  utilityModel = { runtimeId: 'claude-code', provider: 'util', model: 'small-model' }
  assert.equal(service.runSettings({ provider: 'main', model: 'big-model' }).utilityProvider, undefined)
  utilityModel = { runtimeId: 'opencode', provider: 'util', model: 'missing-model' }
  assert.equal(service.runSettings({ provider: 'main', model: 'big-model' }).utilityProvider, undefined)

  const failedAdds = []
  const failing = new ProviderService(fakeStore(), new MemoryCredentials(), {
    check: async () => {
      throw new ProviderCheckError('PROVIDER_REFUSED_KEY', 401)
    },
    onFirstModelAdded: selection => failedAdds.push(selection),
  })
  await failing.load()
  await assert.rejects(
    failing.save(
      'refused',
      {
        displayName: 'Refused',
        protocol: 'chat-completions',
        baseUrl: 'https://example.com/v1',
        models: ['model-x'],
        key: 'sk-refused-key-123',
        new: true,
      },
      0,
    ),
    error => error instanceof ProviderError && error.code === 'PROVIDER_KEY_REFUSED',
  )
  assert.deepEqual(failedAdds, [])
})
