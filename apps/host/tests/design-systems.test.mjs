/**
 * Tests: custom design systems in `web.sqlite` (schema version 5 of `SettingsDatabase`).
 * Environment: real SQLite files in temporary directories. No fake. Each test closes its databases in `t.after`;
 * the module hook `after` deletes the root folder at the end, because Windows cannot delete an open file.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-097.e, FR-098, FR-112.c), docs/architecture/30-decisions.md (ADR-004),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { after } from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { SettingsDatabase } from '../lib/types/db/index.js'
import { DesignSystemService, SqliteDesignSystemStore } from '../lib/types/modules/design-systems/index.js'
import { acmePayload, insertDesignSystemRow } from './fixtures/design-system-rows.mjs'

const builtIns = builtInDesignCatalog.designSystems

const root = await mkdtemp(join(tmpdir(), 'deckagent-design-systems-'))
after(() => rm(root, { recursive: true, force: true }))

async function tempDir() {
  return mkdtemp(join(root, 'case-'))
}

function writeOldSettingsFile(path, schemaVersion) {
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE providers (id TEXT PRIMARY KEY, payload TEXT NOT NULL) STRICT;
    INSERT INTO providers (id, payload) VALUES ('openai', '{"kept":true}');`)
  if (schemaVersion >= 2)
    db.exec(`CREATE TABLE change_versions (topic TEXT NOT NULL, key TEXT NOT NULL,
      version INTEGER NOT NULL CHECK (version >= 0), PRIMARY KEY (topic, key)) STRICT;
      INSERT INTO change_versions (topic, key, version) VALUES ('providers', 'host', 7);`)
  if (schemaVersion >= 3)
    db.exec(`INSERT INTO change_versions (topic, key, version) VALUES ('preferences', 'host', 2);
      CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      INSERT INTO preferences (key, value) VALUES ('theme', 'dark');`)
  db.exec(`PRAGMA application_id=1145132866; PRAGMA user_version=${schemaVersion};`)
  db.close()
}

const userVersion = settings => Number(settings.db.prepare('PRAGMA user_version').get().user_version)

const changeVersion = (settings, topic) =>
  Number(
    settings.db.prepare('SELECT version FROM change_versions WHERE topic = ? AND key = ?').get(topic, 'host').version,
  )

const designSystemCount = settings => Number(settings.db.prepare('SELECT count(*) AS n FROM design_systems').get().n)

test('An upgrade from schema version 3 keeps the saved rows', async t => {
  const path = join(await tempDir(), 'web.sqlite')
  writeOldSettingsFile(path, 3)
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  assert.equal(userVersion(settings), 5)
  assert.equal(settings.db.prepare("SELECT payload FROM providers WHERE id = 'openai'").get().payload, '{"kept":true}')
  assert.equal(settings.db.prepare("SELECT value FROM preferences WHERE key = 'theme'").get().value, 'dark')
  assert.equal(changeVersion(settings, 'providers'), 7)
  assert.equal(changeVersion(settings, 'preferences'), 2)
  assert.equal(changeVersion(settings, 'design-systems'), 0)
  assert.equal(designSystemCount(settings), 0)
})

test('Upgrades from schema versions 1 and 2 and a new file reach schema version 5', async () => {
  const dir = await tempDir()
  for (const start of [1, 2]) {
    const path = join(dir, `web-${start}.sqlite`)
    writeOldSettingsFile(path, start)
    const settings = new SettingsDatabase(path)
    assert.equal(userVersion(settings), 5, `start ${start}`)
    assert.equal(changeVersion(settings, 'design-systems'), 0, `start ${start}`)
    assert.equal(designSystemCount(settings), 0, `start ${start}`)
    settings.close()
  }
  const fresh = new SettingsDatabase(join(dir, 'web-new.sqlite'))
  assert.equal(userVersion(fresh), 5)
  assert.equal(changeVersion(fresh, 'design-systems'), 0)
  assert.equal(designSystemCount(fresh), 0)
  fresh.close()
})

test('A schema version 5 file opens again with its rows', async t => {
  const path = join(await tempDir(), 'web.sqlite')
  new SettingsDatabase(path).close()
  const raw = new DatabaseSync(path)
  raw
    .prepare('INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, ?, ?, ?, ?)')
    .run('custom-a1', 2, 'Acme', '{}', '2026-11-28T09:00:00.000Z')
  raw.close()
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  assert.equal(userVersion(settings), 5)
  assert.equal(designSystemCount(settings), 1)
})

test('An upgrade from schema version 4 removes the deck kind and the preferred layouts of saved design systems', async t => {
  const path = join(await tempDir(), 'web.sqlite')
  new SettingsDatabase(path).close()
  const raw = new DatabaseSync(path)
  const old = { ...JSON.parse(acmePayload), deckKind: 'pitch', preferredLayouts: ['cover', 'quote'] }
  raw
    .prepare('INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, ?, ?, ?, ?)')
    .run('ds-1', 3, 'Acme', JSON.stringify(old), '2026-12-11T09:00:00.000Z')
  raw.exec('PRAGMA user_version=4')
  raw.close()
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  assert.equal(userVersion(settings), 5)
  const row = settings.db.prepare("SELECT version, payload, saved_at FROM design_systems WHERE id = 'ds-1'").get()
  assert.deepEqual(JSON.parse(row.payload), JSON.parse(acmePayload))
  assert.equal(row.version, 3)
  assert.equal(row.saved_at, '2026-12-11T09:00:00.000Z')
})

async function seededStore(t, rows) {
  const path = join(await tempDir(), 'web.sqlite')
  new SettingsDatabase(path).close()
  for (const row of rows) insertDesignSystemRow(path, { payload: acmePayload, ...row })
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  const published = []
  return { store: new SqliteDesignSystemStore(settings.db, version => published.push(version)), published }
}

test('The store lists the rows by name without case, then by id', async t => {
  const { store } = await seededStore(t, [
    { id: 'custom-b', version: 1, name: 'beta' },
    { id: 'custom-a2', version: 3, name: 'Acme' },
    { id: 'custom-a1', version: 1, name: 'acme' },
  ])
  assert.equal(store.version(), 0)
  assert.deepEqual(
    store.rows().map(row => [row.id, row.version, row.name, row.payload]),
    [
      ['custom-a1', 1, 'acme', acmePayload],
      ['custom-a2', 3, 'Acme', acmePayload],
      ['custom-b', 1, 'beta', acmePayload],
    ],
  )
})

test('A delete removes the row, adds 1 to the version and publishes the version once', async t => {
  const { store, published } = await seededStore(t, [{ id: 'custom-a1', version: 1, name: 'Acme' }])
  assert.equal(store.deleteDesignSystem('custom-a1', 0), 1)
  assert.deepEqual(store.rows(), [])
  assert.equal(store.version(), 1)
  assert.deepEqual(published, [1])
})

test('A delete with an old version or an unknown id changes nothing', async t => {
  const { store, published } = await seededStore(t, [{ id: 'custom-a1', version: 1, name: 'Acme' }])
  assert.throws(() => store.deleteDesignSystem('custom-a1', 5), { code: 'DESIGN_SYSTEMS_STALE' })
  assert.throws(() => store.deleteDesignSystem('custom-missing', 0), { code: 'DESIGN_SYSTEM_NOT_FOUND' })
  assert.equal(store.rows().length, 1)
  assert.equal(store.version(), 0)
  assert.deepEqual(published, [])
})

async function seededService(t, rows) {
  const { store, published } = await seededStore(t, rows)
  return { service: new DesignSystemService(store), published }
}

test('The list shows the built-in design system first, then the custom ones', async t => {
  const { service } = await seededService(t, [{ id: 'custom-a1', version: 2, name: 'Acme' }])
  const list = service.list()
  assert.equal(list.version, 0)
  assert.deepEqual(
    list.designSystems.map(item => [item.id, item.version, item.name, item.origin]),
    [...builtIns.map(item => [item.id, 1, item.name, 'built-in']), ['custom-a1', 2, 'Acme', 'custom']],
  )
  assert.equal(list.designSystems.at(-1).theme['color.accent'], '#F26B1D')
  assert.deepEqual(list.designSystems.at(-1).rules, ['Put the logo in the bottom-right corner.'])
})

test('The catalog of the service contains the stored design systems of this moment', async t => {
  const { service } = await seededService(t, [{ id: 'custom-a1', version: 2, name: 'Acme' }])
  assert.deepEqual(
    service.catalog().designSystems.map(item => [item.id, item.version]),
    [...builtIns.map(item => [item.id, 1]), ['custom-a1', 2]],
  )
  service.deleteDesignSystem('custom-a1', 0)
  assert.deepEqual(
    service.catalog().designSystems.map(item => item.id),
    builtIns.map(item => item.id),
  )
})

test('The built-in design system is never deleted', async t => {
  const { service, published } = await seededService(t, [])
  assert.throws(() => service.deleteDesignSystem('deckagent-neutral', 0), { code: 'DESIGN_SYSTEM_BUILT_IN' })
  assert.throws(() => service.deleteDesignSystem('deckagent-neutral', 9), { code: 'DESIGN_SYSTEM_BUILT_IN' })
  assert.equal(service.version(), 0)
  assert.deepEqual(published, [])
})

test('A delete of a custom design system returns the new list', async t => {
  const { service } = await seededService(t, [{ id: 'custom-a1', version: 2, name: 'Acme' }])
  const list = service.deleteDesignSystem('custom-a1', 0)
  assert.equal(list.version, 1)
  assert.deepEqual(
    list.designSystems.map(item => item.id),
    builtIns.map(item => item.id),
  )
})

test('A stored design system that breaks a rule makes the list and the catalog fail', async t => {
  for (const payload of ['not json', '{"theme":{},"rules":[],"brandAssets":[]}']) {
    const { service } = await seededService(t, [{ id: 'custom-a1', version: 1, name: 'Acme', payload }])
    assert.throws(() => service.list(), { code: 'DESIGN_SYSTEMS_UNREADABLE' }, payload)
    assert.throws(() => service.catalog(), { code: 'DESIGN_SYSTEMS_UNREADABLE' }, payload)
  }
})

test('The store and the list give the saved time of each custom design system', async t => {
  const { store } = await seededStore(t, [
    { id: 'custom-a1', version: 2, name: 'Acme', savedAt: '2026-11-28T09:30:00.000Z' },
  ])
  assert.deepEqual(
    store.rows().map(row => [row.id, row.savedAt]),
    [['custom-a1', '2026-11-28T09:30:00.000Z']],
  )
  assert.deepEqual(
    new DesignSystemService(store).list().designSystems.map(item => [item.id, item.savedAt]),
    [...builtIns.map(item => [item.id, null]), ['custom-a1', '2026-11-28T09:30:00.000Z']],
  )
})
