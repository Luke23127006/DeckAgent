/**
 * Tests: extended WebPreferences persistence, redacted DiagnosticsLogBuffer, GET /api/system/info,
 * GET /api/diagnostics/export support bundle, and runtime diagnostic detail mapping.
 * Environment: real SQLite settings databases and temporary folders with compiled Host modules;
 * fake credentials/provider/research boundaries and loopback HTTP servers. No external network is used.
 * Run: node --test tests/unit/host/diagnostics-and-preferences.test.mjs
 * Expected values source: Wave 2 Task 08 host diagnostics and preferences specification.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from '../../../apps/host/node_modules/@zip.js/zip.js/index.js'
import { decodePreferences, decodeSystemInfoResponse, decodeSettings } from '@deckagent/host-contracts'
import { SettingsDatabase } from '../../../apps/host/lib/types/db/index.js'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import {
  DiagnosticsLogBuffer,
  DiagnosticsService,
  SettingsService,
  SqliteSettingsStore,
  createDiagnosticsRoutes,
  createSettingsRoutes,
  mapSettingsError,
} from '../../../apps/host/lib/types/modules/settings/index.js'
import { startLocalWeb } from '../../../apps/host/lib/server.js'

class MemoryCredentials {
  persistent = true
  values = new Map()

  async save(secret) {
    const reference = `cred-${randomUUID()}`
    this.values.set(reference, secret)
    return reference
  }

  async read(reference) {
    if (!this.values.has(reference)) throw new Error('CREDENTIAL_UNAVAILABLE')
    return this.values.get(reference)
  }

  async remove(reference) {
    this.values.delete(reference)
  }
}

function settingsService(store, options = {}) {
  return new SettingsService(store, {
    providers: {
      selectable: () => true,
      providerSettings: () => [],
      version: () => 0,
      persistentKeys: true,
      builtIns: [],
    },
    readResearch: () => ({ provider: 'tavily', configured: false, environmentKey: false, freeOnly: true }),
    runtimeAvailability: async () => ({ available: true }),
    ...options,
  })
}

async function startHttpHost(t, routes, mapApplicationFailure = mapSettingsError) {
  const host = await startHost({ routes, mapApplicationFailure })
  t.after(() => host.close())
  const request = async (method, path, body) => {
    const response = await fetch(`${host.origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${host.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
    return { status: response.status, body: parsed }
  }
  return { ...host, request }
}

async function readZipEntries(bytes) {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false })
  const entries = new Map()
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      if (entry.directory) continue
      entries.set(entry.filename, Buffer.from(await entry.getData(new Uint8ArrayWriter())))
    }
  } finally {
    await reader.close()
  }
  return entries
}

test('case 1: SqliteSettingsStore persists extended preferences, deletes null defaultModel, and refuses stale writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-preferences-'))
  const path = join(dir, 'web.sqlite')
  const notices = []
  let db = new SettingsDatabase(path)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db, version => notices.push(version))

  assert.deepEqual(decodePreferences(store.preferences()), {
    theme: 'system',
    background: 'none',
    sendKey: 'enter',
    notifications: { desktop: false, sound: false },
    defaultModel: null,
    utilityModel: null,
    allowedLocalHosts: [],
    favoriteModels: [],
    onboardingDismissed: false,
    version: 0,
  })

  const saved = store.savePreferences(
    {
      sendKey: 'mod-enter',
      notifications: { desktop: true, sound: true },
      defaultModel: { provider: 'openai', model: 'gpt-4.1', reasoningEffort: 'high' },
      onboardingDismissed: true,
    },
    0,
  )
  assert.deepEqual(decodePreferences(saved), {
    theme: 'system',
    background: 'none',
    sendKey: 'mod-enter',
    notifications: { desktop: true, sound: true },
    defaultModel: { provider: 'openai', model: 'gpt-4.1', reasoningEffort: 'high' },
    utilityModel: null,
    allowedLocalHosts: [],
    favoriteModels: [],
    onboardingDismissed: true,
    version: 1,
  })
  assert.deepEqual(notices, [1])

  assert.throws(() => store.savePreferences({ sendKey: 'ctrl-enter' }, 1), /Invalid preference value/)
  assert.throws(() => store.savePreferences({ notifications: { desktop: 'yes' } }, 1), /Invalid preference value/)

  let stale
  try {
    store.savePreferences({ theme: 'dark' }, 0)
  } catch (error) {
    stale = error
  }
  assert.deepEqual(mapSettingsError(stale), { status: 409, code: 'PREFERENCES_STALE' })
  assert.throws(() => store.savePreferences({ theme: 'dark' }, 999), /PREFERENCES_STALE/)

  db.close()
  db = new SettingsDatabase(path)
  const reopened = new SqliteSettingsStore(db.db)
  assert.deepEqual(decodePreferences(reopened.preferences()), {
    theme: 'system',
    background: 'none',
    sendKey: 'mod-enter',
    notifications: { desktop: true, sound: true },
    defaultModel: { provider: 'openai', model: 'gpt-4.1', reasoningEffort: 'high' },
    utilityModel: null,
    allowedLocalHosts: [],
    favoriteModels: [],
    onboardingDismissed: true,
    version: 1,
  })

  const cleared = reopened.savePreferences({ defaultModel: null, onboardingDismissed: false }, 1)
  assert.equal(cleared.defaultModel, null)
  assert.equal(cleared.onboardingDismissed, false)
  assert.equal(cleared.version, 2)
  assert.equal(cleared.sendKey, 'mod-enter')
  assert.equal(cleared.notifications.desktop, true)
  const rawRow = db.db.prepare("SELECT value FROM preferences WHERE key = 'defaultModel'").get()
  assert.equal(rawRow, undefined)
})

test('case 1: PUT /api/preferences rejects invalid sendKey and stale versions and accepts defaultModel null', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-preferences-http-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const store = new SqliteSettingsStore(db.db)
  const host = await startHttpHost(t, [createSettingsRoutes(settingsService(store))])

  const initial = await host.request('GET', '/api/preferences')
  assert.equal(initial.status, 200)
  assert.equal(decodePreferences(initial.body).sendKey, 'enter')

  const invalid = await host.request('PUT', '/api/preferences', { sendKey: 'ctrl-enter', expectedVersion: 0 })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error.code, 'INVALID_REQUEST')

  const stale = await host.request('PUT', '/api/preferences', { sendKey: 'mod-enter', expectedVersion: 7 })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'PREFERENCES_STALE')

  const saved = await host.request('PUT', '/api/preferences', {
    defaultModel: { provider: 'openai', model: 'gpt-4.1' },
    notifications: { desktop: true, sound: false },
    expectedVersion: 0,
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.version, 1)
  assert.deepEqual(saved.body.defaultModel, { provider: 'openai', model: 'gpt-4.1' })

  const cleared = await host.request('PUT', '/api/preferences', { defaultModel: null, expectedVersion: 1 })
  assert.equal(cleared.status, 200)
  assert.equal(cleared.body.defaultModel, null)
  assert.equal(cleared.body.version, 2)
})

test('case 2: DiagnosticsLogBuffer keeps the latest 1,000 entries and scrubs every secret shape', () => {
  const log = new DiagnosticsLogBuffer()
  log.registerSecret('live-provider-key-xyz')
  const secrets = [
    'sk-secret-123',
    'tok-999',
    'tvly-abc',
    'header-secret-2',
    'foo-key',
    'bar-token',
    'baz-secret',
    'live-provider-key-xyz',
  ]
  for (let index = 0; index < 1_250; index++) {
    const secretMessage =
      index % 100 === 0
        ? 'sk-secret-123 Bearer tok-999 tvly-abc authorization: Bearer header-secret-2 x-api-key: header-secret-2 apiKey=foo-key token=bar-token secret=baz-secret live-provider-key-xyz'
        : `entry-${index}`
    log.push({
      timestamp: new Date(1_700_000_000_000 + index).toISOString(),
      level: index % 3 === 0 ? 'error' : 'info',
      scope: 'test',
      message: secretMessage,
      ...(index % 100 === 0 ? { detail: 'detail tvly-abc live-provider-key-xyz' } : {}),
    })
  }
  const entries = log.entries()
  assert.equal(entries.length, 1_000)
  assert.equal(entries.at(0).message, 'entry-250')
  assert.equal(entries.at(-1).message, 'entry-1249')
  const serialized = JSON.stringify(entries)
  for (const secret of secrets) assert.ok(!serialized.includes(secret), `secret leaked: ${secret}`)
  assert.ok(serialized.includes('[REDACTED]'))

  const copied = log.entries()
  copied[0].message = 'mutated'
  assert.equal(log.entries()[0].message, 'entry-250')
  assert.equal(log.scrub('value extra-secret-999', ['extra-secret-999']), 'value [REDACTED]')
  assert.equal(log.scrub('value extra-secret-999', 'extra-secret-999'), 'value [REDACTED]')

  log.push('warn', 'scope', 'plain tvly-other9', 'detail sk-detail-1234')
  const last = log.entries().at(-1)
  assert.equal(last.message, 'plain [REDACTED]')
  assert.equal(last.detail, 'detail [REDACTED]')
})

test('case 3: system info reports storage bytes strictly inside dataRoot and skips missing folders and symlinks', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-system-info-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'data')
  await mkdir(join(root, 'db'), { recursive: true })
  await mkdir(join(root, 'files', 'attachments'), { recursive: true })
  await mkdir(join(root, 'files', 'decks'), { recursive: true })
  await mkdir(join(root, 'files', 'runtime'), { recursive: true })
  await writeFile(join(root, 'db', 'main.sqlite'), Buffer.alloc(100, 1))
  await writeFile(join(root, 'files', 'attachments', 'note.bin'), Buffer.alloc(200, 2))
  await writeFile(join(root, 'files', 'decks', 'deck.bin'), Buffer.alloc(300, 3))
  await writeFile(join(root, 'files', 'runtime', 'runtime.bin'), Buffer.alloc(400, 4))

  const outside = join(dir, 'outside')
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, 'large.bin'), Buffer.alloc(5_000, 5))
  let linked = true
  try {
    await symlink(outside, join(root, 'files', 'attachments', 'linked'), 'junction')
  } catch {
    linked = false
  }

  const log = new DiagnosticsLogBuffer()
  const service = new DiagnosticsService(log, {
    dataRoot: root,
    readSettingsSummary: () => ({ providers: [] }),
    readWorkspacesSummary: () => ({ workspaces: [] }),
    readRuntimeAvailability: async () => ({
      available: false,
      code: 'RUNTIME_UNAVAILABLE',
      detail: {
        executablePath: 'C:\\tools\\opencode.exe',
        version: '1.19.5',
        searchedLocations: ['C:\\tools', 'C:\\PATH'],
        fixHint: 'Install the OpenCode runtime',
      },
    }),
  })
  const info = decodeSystemInfoResponse(await service.systemInfo())
  assert.equal(info.dataRoot, root)
  assert.equal(info.runtime.reason, 'RUNTIME_UNAVAILABLE')
  assert.deepEqual(info.runtime.detail, {
    executablePath: 'C:\\tools\\opencode.exe',
    version: '1.19.5',
    searchedLocations: ['C:\\tools', 'C:\\PATH'],
    fixHint: 'Install the OpenCode runtime',
  })
  assert.deepEqual(info.storageBytes, {
    databases: 100,
    attachments: 200,
    decks: 300,
    runtime: 400,
    total: 1_000,
  })
  assert.equal(linked, true, 'the test must create the symlink to prove it is skipped')

  const emptyRoot = join(dir, 'empty')
  await mkdir(emptyRoot)
  const emptyService = new DiagnosticsService(new DiagnosticsLogBuffer(), {
    dataRoot: emptyRoot,
    readSettingsSummary: () => ({ providers: [] }),
    readWorkspacesSummary: () => ({ workspaces: [] }),
    readRuntimeAvailability: async () => ({ available: true }),
  })
  const emptyInfo = decodeSystemInfoResponse(await emptyService.systemInfo())
  assert.deepEqual(emptyInfo.storageBytes, {
    databases: 0,
    attachments: 0,
    decks: 0,
    runtime: 0,
    total: 0,
  })
  assert.deepEqual(emptyInfo.runtime, { available: true })
})

test('case 3: system info skips a top-level storage folder that is a symlink outside dataRoot', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-system-info-top-link-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'data')
  await mkdir(join(root, 'db'), { recursive: true })
  await mkdir(join(root, 'files'), { recursive: true })
  const outside = join(dir, 'outside-attachments')
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, 'large.bin'), Buffer.alloc(5_000, 7))
  try {
    await symlink(outside, join(root, 'files', 'attachments'), process.platform === 'win32' ? 'junction' : 'dir')
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EPERM') {
      t.skip('Creating a directory symlink requires extra privileges on this machine')
      return
    }
    throw error
  }
  await writeFile(join(root, 'db', 'main.sqlite'), Buffer.alloc(100, 1))
  const service = new DiagnosticsService(new DiagnosticsLogBuffer(), {
    dataRoot: root,
    readSettingsSummary: () => ({ providers: [] }),
    readWorkspacesSummary: () => ({ workspaces: [] }),
    readRuntimeAvailability: async () => ({ available: true }),
  })
  const info = decodeSystemInfoResponse(await service.systemInfo())
  assert.deepEqual(info.storageBytes, {
    databases: 100,
    attachments: 0,
    decks: 0,
    runtime: 0,
    total: 100,
  })
})

test('case 3: GET /api/system/info requires auth, rejects query strings, and reports accurate bytes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-system-info-http-'))
  const app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    openCode: { executable: join(dir, 'missing-opencode.exe') },
  })
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })

  assert.equal((await fetch(`${app.origin}/api/system/info`)).status, 401)
  const wrongOrigin = await fetch(`${app.origin}/api/system/info`, {
    headers: { authorization: `Bearer ${app.token}`, origin: 'http://127.0.0.1:1' },
  })
  assert.equal(wrongOrigin.status, 403)

  const headers = { authorization: `Bearer ${app.token}` }
  const queried = await fetch(`${app.origin}/api/system/info?detail=1`, { headers })
  assert.equal(queried.status, 400)

  const before = decodeSystemInfoResponse(await (await fetch(`${app.origin}/api/system/info`, { headers })).json())
  assert.equal(before.dataRoot, app.dataDir)
  assert.equal(before.appVersion.length > 0, true)
  assert.equal(before.nodeVersion, process.version)
  assert.equal(before.platform, process.platform)
  assert.equal(before.runtime.available, false)
  assert.equal(
    before.storageBytes.total,
    before.storageBytes.databases +
      before.storageBytes.attachments +
      before.storageBytes.decks +
      before.storageBytes.runtime,
  )

  await mkdir(join(app.dataDir, 'files', 'attachments'), { recursive: true })
  await writeFile(join(app.dataDir, 'files', 'attachments', 'probe.bin'), Buffer.alloc(256, 9))
  const after = decodeSystemInfoResponse(await (await fetch(`${app.origin}/api/system/info`, { headers })).json())
  assert.equal(after.storageBytes.attachments - before.storageBytes.attachments, 256)
  assert.equal(after.storageBytes.total - before.storageBytes.total, 256)
})

test('case 4: support bundle export contains 4 redacted entries, bounded size, and required HTTP headers', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-diagnostics-http-'))
  const providerKey = 'sk-provider-secret-123456'
  const tavilyKey = 'tvly-tavily-secret-123456'
  const credentials = new MemoryCredentials()
  const app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    openCode: { executable: join(dir, 'missing-opencode.exe') },
    credentials,
    researchAccess: { key: tavilyKey, fetch: async () => new Response('{}', { status: 500 }) },
    providerAccess: { check: async () => {}, catalog: async () => ['model-a'] },
  })
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const headers = { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' }
  const savedProvider = await fetch(`${app.origin}/api/providers/fixture`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      displayName: 'Fixture provider',
      protocol: 'chat-completions',
      baseUrl: 'https://example.com/v1',
      models: ['model-a'],
      key: providerKey,
      expectedVersion: 0,
    }),
  })
  assert.equal(savedProvider.status, 200)
  const failed = await fetch(`${app.origin}/api/sessions/missing/history`, {
    headers: { authorization: `Bearer ${app.token}` },
  })
  assert.notEqual(failed.status, 200)

  assert.equal((await fetch(`${app.origin}/api/diagnostics/export`)).status, 401)
  const wrongOrigin = await fetch(`${app.origin}/api/diagnostics/export`, {
    headers: { authorization: `Bearer ${app.token}`, origin: 'http://127.0.0.1:1' },
  })
  assert.equal(wrongOrigin.status, 403)
  assert.equal(
    (await fetch(`${app.origin}/api/diagnostics/export?x=1`, { headers: { authorization: `Bearer ${app.token}` } }))
      .status,
    400,
  )

  const response = await fetch(`${app.origin}/api/diagnostics/export`, {
    headers: { authorization: `Bearer ${app.token}` },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/zip')
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="deckagent-diagnostics.zip"')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const bytes = Buffer.from(await response.arrayBuffer())
  assert.ok(bytes.length <= 2 * 1024 * 1024)

  const entries = await readZipEntries(bytes)
  assert.deepEqual([...entries.keys()].toSorted(), [
    'logs.jsonl',
    'settings-summary.json',
    'system-info.json',
    'workspaces-summary.json',
  ])
  const decoded = decodeSystemInfoResponse(JSON.parse(entries.get('system-info.json').toString('utf8')))
  assert.equal(decoded.dataRoot, app.dataDir)
  const settingsSummary = JSON.parse(entries.get('settings-summary.json').toString('utf8'))
  assert.equal(settingsSummary.providers.length, 1)
  assert.equal(settingsSummary.providers[0].id, 'fixture')
  assert.equal(settingsSummary.providers[0].protocol, 'chat-completions')
  assert.equal(settingsSummary.providers[0].modelCount, 1)
  assert.equal(settingsSummary.providers[0].hasKey, true)
  assert.equal(settingsSummary.providers[0].keyAvailable, true)
  assert.equal(settingsSummary.research.configured, true)
  const workspacesSummary = JSON.parse(entries.get('workspaces-summary.json').toString('utf8'))
  assert.equal(workspacesSummary.count >= 1, true)
  assert.equal(
    workspacesSummary.workspaces.some(workspace => typeof workspace.folder === 'string'),
    false,
  )

  const allBytes = Buffer.concat([...entries.values()])
  const allText = allBytes.toString('utf8')
  for (const secret of [providerKey, tavilyKey, app.token]) {
    assert.ok(!allText.includes(secret), `bundle leaked ${secret}`)
  }
  const lineCount = entries.get('logs.jsonl').toString('utf8').split('\n').filter(Boolean).length
  assert.ok(lineCount >= 1 && lineCount <= 1_000)
})

test('case 4: export truncates oldest logs to stay within 2 MiB and scrubs secrets in error strings', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-diagnostics-cap-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'data')
  await mkdir(root, { recursive: true })
  const providerKey = 'custom-provider-key-nine-nine'
  const tavilyKey = 'tvly-cap-secret'
  const bearer = 'Bearer host-bearer-token-999'
  const log = new DiagnosticsLogBuffer()
  log.registerSecret(providerKey)
  for (let index = 0; index < 1_000; index++) {
    log.push('info', 'test', `${index} ${'x'.repeat(5_000)}`)
  }
  log.push('error', 'http', `provider rejected ${providerKey}`, `authorization: ${bearer} tvly-cap-secret`)
  const service = new DiagnosticsService(log, {
    dataRoot: root,
    readSettingsSummary: () => ({ providers: [] }),
    readWorkspacesSummary: () => ({ workspaces: [] }),
    readRuntimeAvailability: async () => ({ available: true }),
    liveSecrets: async () => [providerKey, tavilyKey],
  })
  const bytes = await service.exportBundle()
  assert.ok(bytes.length <= 2 * 1024 * 1024)
  const entries = await readZipEntries(bytes)
  assert.equal(entries.size, 4)
  assert.ok(entries.get('logs.jsonl').length < 2 * 1024 * 1024)
  const logText = entries.get('logs.jsonl').toString('utf8')
  for (const secret of [providerKey, tavilyKey, 'host-bearer-token-999']) {
    assert.ok(!logText.includes(secret), `bundle leaked ${secret}`)
  }
  assert.ok(!logText.includes('provider rejected custom'))
  const lines = logText.split('\n').filter(Boolean)
  assert.ok(lines.length > 0 && lines.length < 1_000, 'oldest logs must be dropped first')
  assert.ok(
    lines.some(line => line.includes('999 ')),
    'newest log entry must survive truncation',
  )
  assert.match(lines.at(-1), /provider rejected \[REDACTED\]/)
  assert.match(lines.at(-1), /\[REDACTED\]/)
})

test('case 5: POST /api/settings/runtime/check maps missing and present runtime diagnostic details', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-runtime-detail-'))
  const db = new SettingsDatabase(join(dir, 'web.sqlite'))
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  let availability = {
    available: false,
    code: 'RUNTIME_UNAVAILABLE',
    detail: {
      searchedLocations: ['C:\\DeckAgent\\resources\\opencode', 'C:\\tools\\opencode.exe'],
      fixHint: 'Install OpenCode or set DECKAGENT_OPENCODE',
    },
  }
  const settings = settingsService(new SqliteSettingsStore(db.db), {
    runtimeAvailability: async () => availability,
    rescanRuntime: async () => availability,
  })
  const host = await startHttpHost(t, [createSettingsRoutes(settings)])

  const missing = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(missing.status, 200)
  assert.deepEqual(decodeSettings(await settings.read()).runtime, missing.body.runtime)
  assert.deepEqual(missing.body, {
    runtime: {
      available: false,
      reason: 'RUNTIME_UNAVAILABLE',
      detail: {
        searchedLocations: ['C:\\DeckAgent\\resources\\opencode', 'C:\\tools\\opencode.exe'],
        fixHint: 'Install OpenCode or set DECKAGENT_OPENCODE',
      },
    },
    runtimes: [],
  })

  availability = {
    available: true,
    detail: { executablePath: 'C:\\tools\\opencode.exe', version: '1.19.5' },
  }
  const present = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(present.status, 200)
  assert.deepEqual(present.body, {
    runtime: {
      available: true,
      detail: { executablePath: 'C:\\tools\\opencode.exe', version: '1.19.5' },
    },
    runtimes: [],
  })
  assert.deepEqual(decodeSettings(await settings.read()).runtime, present.body.runtime)

  availability = { available: false, code: 'RUNTIME_VERSION_UNSUPPORTED', detail: { version: '0.0.1' } }
  const unsupported = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(unsupported.status, 200)
  assert.deepEqual(unsupported.body, {
    runtime: {
      available: false,
      reason: 'RUNTIME_VERSION_UNSUPPORTED',
      detail: { version: '0.0.1' },
    },
    runtimes: [],
  })

  availability = { available: false, code: 'RUNTIME_UNAVAILABLE' }
  const plain = await host.request('POST', '/api/settings/runtime/check')
  assert.equal(plain.status, 200)
  assert.deepEqual(plain.body, {
    runtime: { available: false, reason: 'RUNTIME_UNAVAILABLE' },
    runtimes: [],
  })
})

test('case 3/4 seam: createDiagnosticsRoutes serves system info and export without query strings', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-diagnostics-route-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const log = new DiagnosticsLogBuffer()
  log.info('host', 'started')
  const service = new DiagnosticsService(log, {
    dataRoot: dir,
    readSettingsSummary: () => ({ providers: [] }),
    readWorkspacesSummary: () => ({ workspaces: [] }),
    readRuntimeAvailability: async () => ({ available: true }),
  })
  const host = await startHttpHost(t, [createDiagnosticsRoutes(service)], () => undefined)
  const info = await host.request('GET', '/api/system/info')
  assert.equal(info.status, 200)
  assert.equal(decodeSystemInfoResponse(info.body).dataRoot, dir)
  const exported = await fetch(`${host.origin}/api/diagnostics/export`, {
    headers: { authorization: `Bearer ${host.token}` },
  })
  assert.equal(exported.status, 200)
  const entries = await readZipEntries(Buffer.from(await exported.arrayBuffer()))
  assert.deepEqual([...entries.keys()].toSorted(), [
    'logs.jsonl',
    'settings-summary.json',
    'system-info.json',
    'workspaces-summary.json',
  ])
  assert.match(entries.get('logs.jsonl').toString('utf8'), /started/)
})
