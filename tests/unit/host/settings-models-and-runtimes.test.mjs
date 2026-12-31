/**
 * Tests: persistent utilityModel, allowedLocalHosts, and favoriteModels preferences; defaultModel precedence in
 * resolveInitialSelection; multi-runtime settings read/check projections; and optional runtimeId validation on
 * POST /api/settings/runtime/check.
 * Environment: real SQLite settings databases in temporary directories, compiled Host modules, loopback HTTP host
 * with fake runtime registry doubles. No external network is used.
 * Fault check: omitting a preference field, skipping stale-version checks, preferring lastSelection over
 * defaultModel, not probing auth/listModels, or rejecting a valid runtimeId body makes the matching assertion fail.
 * Run: `pnpm build && node --test tests/unit/host/settings-models-and-runtimes.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 03 settings and multi-runtime requirements.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { decodePreferences, decodeSettings } from '@deckagent/host-contracts'
import { SettingsDatabase } from '../../../apps/host/lib/types/db/index.js'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import {
  SettingsService,
  SqliteSettingsStore,
  createSettingsRoutes,
  mapSettingsError,
} from '../../../apps/host/lib/types/modules/settings/index.js'

function providersStub(selectable = () => true) {
  return {
    selectable,
    providerSettings: () => [],
    version: () => 0,
    persistentKeys: true,
    builtIns: [],
  }
}

const research = { provider: 'tavily', configured: false, environmentKey: false, freeOnly: true }

function fakeRegistry(runtimes, defaultId = 'opencode') {
  return {
    defaultId,
    get: runtimeId => runtimes.find(runtime => runtime.name === (runtimeId ?? defaultId)),
    list: () => runtimes,
  }
}

function makeRuntime(name, options = {}) {
  const calls = { availability: 0, authProbe: 0, listModels: 0, rescan: 0 }
  let available = options.available ?? true
  const runtime = {
    name,
    kind: options.kind ?? 'byok',
    label: options.label ?? name,
    calls,
    async availability() {
      calls.availability += 1
      if (options.availabilityError) throw new Error(options.availabilityError)
      if (available)
        return {
          available: true,
          detail: options.detail ?? { executablePath: `${name}.exe`, version: '1.0.0' },
        }
      return {
        available: false,
        code: options.reason ?? 'RUNTIME_UNAVAILABLE',
        ...(options.detail === undefined ? {} : { detail: options.detail }),
      }
    },
    ...(options.authProbe
      ? {
          async authProbe() {
            calls.authProbe += 1
            if (options.authProbeError) throw new Error(options.authProbeError)
            return options.authProbe
          },
        }
      : {}),
    ...(options.listModels
      ? {
          async listModels() {
            calls.listModels += 1
            if (options.listModelsError) throw new Error(options.listModelsError)
            return options.listModels
          },
        }
      : {}),
    ...(options.rescan
      ? {
          async rescan() {
            calls.rescan += 1
            if (options.rescanError) throw new Error(options.rescanError)
            available = true
            return {
              available: true,
              detail: options.rescannedDetail ?? { executablePath: `${name}.exe`, version: '2.0.0' },
            }
          },
        }
      : {}),
  }
  return runtime
}

async function startHttp(t, routes) {
  const host = await startHost({ routes, mapApplicationFailure: mapSettingsError })
  t.after(() => host.close())
  const request = async (method, path, rawBody, headers = {}) => {
    const response = await fetch(`${host.origin}${path}`, {
      method,
      headers: { authorization: `Bearer ${host.token}`, ...headers },
      ...(rawBody === undefined ? {} : { body: rawBody }),
    })
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
    return { status: response.status, body }
  }
  return { ...host, request }
}

test('case 1: settings store persists utilityModel, allowedLocalHosts, favoriteModels and refuses stale writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-settings-models-'))
  const path = join(dir, 'web.sqlite')
  let db = new SettingsDatabase(path)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const notices = []
  const store = new SqliteSettingsStore(db.db, version => notices.push(version))

  const initial = decodePreferences(store.preferences())
  assert.equal(initial.utilityModel, null)
  assert.deepEqual(initial.allowedLocalHosts, [])
  assert.deepEqual(initial.favoriteModels, [])
  assert.equal(initial.version, 0)

  const utilityModel = { runtimeId: 'opencode', provider: 'openai', model: 'gpt-4o-mini', reasoningEffort: 'low' }
  const favoriteModels = [
    { provider: 'openai', model: 'gpt-4o' },
    { runtimeId: 'opencode', provider: 'anthropic', model: 'claude-sonnet-4-5', reasoningEffort: 'high' },
  ]
  const saved = decodePreferences(
    store.savePreferences(
      {
        utilityModel,
        allowedLocalHosts: ['192.168.1.50', 'nas.local'],
        favoriteModels,
        defaultModel: { provider: 'openai', model: 'gpt-4o' },
      },
      0,
    ),
  )
  assert.deepEqual(saved.utilityModel, utilityModel)
  assert.deepEqual(saved.allowedLocalHosts, ['192.168.1.50', 'nas.local'])
  assert.deepEqual(saved.favoriteModels, favoriteModels)
  assert.deepEqual(saved.defaultModel, { provider: 'openai', model: 'gpt-4o' })
  assert.equal(saved.version, 1)
  assert.deepEqual(notices, [1])

  const tooManyHosts = Array.from({ length: 21 }, (_, index) => `192.168.1.${index + 1}`)
  assert.throws(() => store.savePreferences({ allowedLocalHosts: tooManyHosts }, 1), /Invalid preference value/)
  assert.throws(() => store.savePreferences({ allowedLocalHosts: ['*'] }, 1), /Invalid preference value/)
  assert.throws(
    () =>
      store.savePreferences(
        {
          favoriteModels: Array.from({ length: 51 }, (_, index) => ({ provider: 'openai', model: `m-${index}` })),
        },
        1,
      ),
    /Invalid preference value/,
  )
  assert.throws(
    () => store.savePreferences({ utilityModel: { provider: 'bad provider', model: 'm' } }, 1),
    /Invalid preference value/,
  )

  let stale
  try {
    store.savePreferences({ favoriteModels: [] }, 0)
  } catch (error) {
    stale = error
  }
  assert.deepEqual(mapSettingsError(stale), { status: 409, code: 'PREFERENCES_STALE' })
  assert.equal(store.preferences().version, 1)

  db.close()
  db = new SettingsDatabase(path)
  const reopened = new SqliteSettingsStore(db.db)
  const persisted = decodePreferences(reopened.preferences())
  assert.deepEqual(persisted.utilityModel, utilityModel)
  assert.deepEqual(persisted.allowedLocalHosts, ['192.168.1.50', 'nas.local'])
  assert.deepEqual(persisted.favoriteModels, favoriteModels)
  assert.equal(persisted.version, 1)

  const cleared = decodePreferences(reopened.savePreferences({ utilityModel: null, allowedLocalHosts: [] }, 1))
  assert.equal(cleared.utilityModel, null)
  assert.deepEqual(cleared.allowedLocalHosts, [])
  assert.deepEqual(cleared.favoriteModels, favoriteModels)
  assert.equal(cleared.version, 2)
  assert.equal(db.db.prepare("SELECT value FROM preferences WHERE key = 'utilityModel'").get(), undefined)
  assert.equal(db.db.prepare("SELECT value FROM preferences WHERE key = 'allowedLocalHosts'").get().value, '[]')

  db.db.prepare("UPDATE preferences SET value = '{bad' WHERE key = 'favoriteModels'").run()
  db.db.prepare("UPDATE preferences SET value = '{bad' WHERE key = 'allowedLocalHosts'").run()
  db.db.prepare("UPDATE preferences SET value = '{bad' WHERE key = 'utilityModel'").run()
  const damaged = decodePreferences(reopened.preferences())
  assert.deepEqual(damaged.favoriteModels, [])
  assert.deepEqual(damaged.allowedLocalHosts, [])
  assert.equal(damaged.utilityModel, null)
})

test('case 2: resolveInitialSelection prefers a selectable defaultModel over lastSelection', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-settings-initial-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db)
  const selectableModels = new Set(['model-b'])
  const service = new SettingsService(store, {
    providers: providersStub(value => value.provider === 'fixture' && selectableModels.has(value.model)),
    readResearch: () => research,
    runtimeAvailability: async () => ({ available: true }),
  })

  service.rememberSelection({ provider: 'fixture', model: 'model-b' })
  assert.deepEqual(service.resolveInitialSelection(), { provider: 'fixture', model: 'model-b' })
  assert.deepEqual(service.lastSelection(), { provider: 'fixture', model: 'model-b' })

  service.savePreferences({ defaultModel: { provider: 'fixture', model: 'model-a' } }, 0)
  assert.deepEqual(service.resolveInitialSelection(), { provider: 'fixture', model: 'model-b' })

  selectableModels.add('model-a')
  assert.deepEqual(service.resolveInitialSelection(), { provider: 'fixture', model: 'model-a' })
  assert.deepEqual(service.lastSelection(), { provider: 'fixture', model: 'model-a' })
  assert.deepEqual(
    service.resolveInitialSelection(value => value.model === 'model-b'),
    {
      provider: 'fixture',
      model: 'model-b',
    },
  )

  selectableModels.delete('model-b')
  assert.deepEqual(service.resolveInitialSelection(), { provider: 'fixture', model: 'model-a' })
  selectableModels.clear()
  assert.equal(service.resolveInitialSelection(), undefined)

  service.savePreferences({ defaultModel: null }, 1)
  assert.equal(service.resolveInitialSelection(), undefined)
})

test('case 3: SettingsService.read and checkRuntime probe every registered runtime and mirror the default one', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-settings-runtimes-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db)
  store.savePreferences({ allowedLocalHosts: ['192.168.1.50'] }, 0)

  const opencode = makeRuntime('opencode', {
    kind: 'byok',
    label: 'OpenCode (API Keys)',
    detail: { executablePath: 'C:/opencode.exe', version: '1.19.5' },
    authProbe: { status: 'not-applicable' },
    listModels: [{ id: 'model-a', label: 'Model A' }],
    rescan: true,
    rescannedDetail: { executablePath: 'C:/opencode.exe', version: '1.20.0' },
  })
  const claude = makeRuntime('claude', {
    kind: 'cli-subscription',
    label: 'Claude Code',
    available: false,
    reason: 'AUTH_REQUIRED',
    detail: { fixHint: 'Sign in to Claude' },
    authProbe: { status: 'missing', hint: 'Sign in', executablePath: 'C:/claude.exe', version: '2.0.0' },
    listModels: [],
    listModelsError: 'unsupported',
    rescan: true,
    rescannedDetail: { executablePath: 'C:/claude.exe', version: '2.1.0' },
  })
  const service = new SettingsService(store, {
    providers: providersStub(),
    readResearch: () => research,
    runtimeAvailability: async () => {
      throw new Error('runtimeAvailability must not be called with a registry')
    },
    runtimes: fakeRegistry([opencode, claude]),
    readMcpSummary: () => ({ configuredCount: 2, enabledCount: 1, version: 5 }),
  })

  const settings = decodeSettings(await service.read())
  assert.deepEqual(settings.allowedLocalHosts, ['192.168.1.50'])
  assert.deepEqual(settings.mcpSummary, { configuredCount: 2, enabledCount: 1, version: 5 })
  assert.equal(settings.runtimes.length, 2)
  assert.deepEqual(settings.runtimes[0], {
    id: 'opencode',
    label: 'OpenCode (API Keys)',
    kind: 'byok',
    available: true,
    authStatus: 'not-applicable',
    detail: { executablePath: 'C:/opencode.exe', version: '1.19.5' },
    models: [{ id: 'model-a', label: 'Model A' }],
  })
  assert.deepEqual(settings.runtimes[1], {
    id: 'claude',
    label: 'Claude Code',
    kind: 'cli-subscription',
    available: false,
    authStatus: 'missing',
    authHint: 'Sign in',
    reason: 'AUTH_REQUIRED',
    detail: { fixHint: 'Sign in to Claude', executablePath: 'C:/claude.exe', version: '2.0.0' },
  })
  assert.deepEqual(settings.runtime, {
    available: true,
    detail: { executablePath: 'C:/opencode.exe', version: '1.19.5' },
  })
  assert.equal(opencode.calls.availability, 1)
  assert.equal(opencode.calls.authProbe, 1)
  assert.equal(opencode.calls.listModels, 1)
  assert.equal(claude.calls.availability, 1)
  assert.equal(claude.calls.authProbe, 1)
  assert.equal(claude.calls.listModels, 1)

  const targetCheck = await service.checkRuntime('claude')
  assert.equal(claude.calls.rescan, 1)
  assert.equal(opencode.calls.rescan, 0)
  assert.equal(targetCheck.runtime.available, true)
  assert.equal(targetCheck.runtime.detail.version, '1.19.5')
  assert.equal(targetCheck.runtimes.find(view => view.id === 'claude').available, true)
  assert.equal('models' in targetCheck.runtimes.find(view => view.id === 'claude'), false)
  assert.equal(targetCheck.runtimes.find(view => view.id === 'claude').authStatus, 'missing')

  const allCheck = await service.checkRuntime()
  assert.equal(claude.calls.rescan, 2)
  assert.equal(opencode.calls.rescan, 1)
  assert.equal(allCheck.runtime.detail.version, '1.20.0')
  assert.equal(allCheck.runtimes.length, 2)
  assert.equal(allCheck.runtimes.find(view => view.id === 'opencode').detail.version, '1.20.0')
})

test('case 4: read tolerates a failing runtime probe, and runtime/check validates optional runtimeId JSON', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-settings-runtime-route-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db)
  const broken = makeRuntime('broken', {
    availabilityError: 'disk unavailable',
    authProbe: { status: 'ok' },
    authProbeError: 'auth failed',
    rescan: true,
    rescanError: 'rescan failed',
  })
  const healthy = makeRuntime('healthy', {
    kind: 'cli-subscription',
    label: 'Healthy CLI',
    detail: { version: '3.0.0' },
    authProbe: { status: 'ok', hint: 'Signed in' },
    listModels: [{ id: 'm-1' }],
    rescan: true,
    rescannedDetail: { version: '3.1.0' },
  })
  const service = new SettingsService(store, {
    providers: providersStub(),
    readResearch: () => research,
    runtimeAvailability: async () => ({ available: true }),
    runtimes: fakeRegistry([broken, healthy], 'healthy'),
  })

  const read = decodeSettings(await service.read())
  assert.deepEqual(read.runtimes[0], {
    id: 'broken',
    label: 'broken',
    kind: 'byok',
    available: false,
    authStatus: 'unknown',
    reason: 'RUNTIME_UNAVAILABLE',
  })
  assert.equal(read.runtime.available, true)
  assert.equal(read.runtime.detail.version, '3.0.0')

  const host = await startHttp(t, [createSettingsRoutes(service)])
  const all = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(all.status, 200)
  assert.equal(all.body.runtime.available, true)
  assert.equal(all.body.runtime.detail.version, '3.1.0')
  assert.equal(all.body.runtimes.length, 2)
  assert.equal(healthy.calls.rescan, 1)

  const targeted = await host.request('POST', '/api/settings/runtime/check', JSON.stringify({ runtimeId: 'broken' }), {
    'content-type': 'application/json',
  })
  assert.equal(targeted.status, 200)
  assert.equal(broken.calls.rescan, 2)
  assert.equal(healthy.calls.rescan, 1)
  assert.equal(targeted.body.runtimes.find(view => view.id === 'broken').available, false)

  for (const invalid of [
    JSON.stringify({ runtimeId: 'bad id' }),
    JSON.stringify({ runtimeId: 'healthy', extra: true }),
    JSON.stringify({ runtimeId: 4 }),
    'null',
    '[1]',
    '{bad-json',
  ]) {
    const response = await host.request('POST', '/api/settings/runtime/check', invalid, {
      'content-type': 'application/json',
    })
    assert.equal(response.status, 400, invalid)
    assert.equal(response.body.error.code, 'INVALID_REQUEST', invalid)
  }
  assert.equal(healthy.calls.rescan, 1)
})

test('case 5: PUT /api/preferences persists and validates the new preference fields', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-settings-preferences-http-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db)
  const service = new SettingsService(store, {
    providers: providersStub(),
    readResearch: () => research,
    runtimeAvailability: async () => ({ available: true }),
  })
  const host = await startHttp(t, [createSettingsRoutes(service)])
  const json = { 'content-type': 'application/json' }

  const utilityModel = { runtimeId: 'opencode', provider: 'openai', model: 'gpt-4o-mini' }
  const favoriteModels = [{ provider: 'openai', model: 'gpt-4o' }]
  const saved = await host.request(
    'PUT',
    '/api/preferences',
    JSON.stringify({ utilityModel, allowedLocalHosts: ['192.168.1.50'], favoriteModels, expectedVersion: 0 }),
    json,
  )
  assert.equal(saved.status, 200)
  assert.equal(saved.body.version, 1)
  assert.deepEqual(saved.body.utilityModel, utilityModel)
  assert.deepEqual(saved.body.allowedLocalHosts, ['192.168.1.50'])
  assert.deepEqual(saved.body.favoriteModels, favoriteModels)

  const cleared = await host.request(
    'PUT',
    '/api/preferences',
    JSON.stringify({ utilityModel: null, expectedVersion: 1 }),
    json,
  )
  assert.equal(cleared.status, 200)
  assert.equal(cleared.body.utilityModel, null)
  assert.equal(cleared.body.version, 2)

  const invalid = await host.request(
    'PUT',
    '/api/preferences',
    JSON.stringify({
      allowedLocalHosts: Array.from({ length: 21 }, (_, index) => `192.168.1.${index + 1}`),
      expectedVersion: 2,
    }),
    json,
  )
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error.code, 'INVALID_REQUEST')

  const stale = await host.request(
    'PUT',
    '/api/preferences',
    JSON.stringify({ favoriteModels: [], expectedVersion: 1 }),
    json,
  )
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'PREFERENCES_STALE')
})
