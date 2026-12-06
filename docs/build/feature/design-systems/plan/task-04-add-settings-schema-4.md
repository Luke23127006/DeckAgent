# Task 4: Add schema version 4 of the settings database

Read this file to learn the steps of Task 4, which adds the table `design_systems` and its change version to `web.sqlite`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/db/settings.migrations.ts`
- `apps/host/src/db/settings-database.ts`

**Files:**
- Change: `apps/host/src/db/settings.migrations.ts` (the function `migrateSettingsDatabase`, the constants `schemaVersion` and `changeVersionsTable`)
- Change: `apps/host/src/db/settings-database.ts` (the class comment only: add `design-systems` to the list of stores)
- Test: `apps/host/tests/design-systems.test.mjs`
- Change: `e2e/local-foundation.test.mjs` (the expected schema version of `web.sqlite` in the upgrade tests, Step 4)

**Interfaces:**
- Produces, in `web.sqlite` with `PRAGMA user_version=4`:
  - the table `design_systems (id TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK (version >= 1), name TEXT NOT NULL, payload TEXT NOT NULL) STRICT`.
  - the row `('design-systems', 'host', 0)` of the table `change_versions`.

**STOP when:** A test of `apps/host/tests/settings-and-error-handler.test.mjs` fails after the change.

**Forbidden:** Do not change the tables `providers` and `preferences`, or the rows of `change_versions` that exist.

- [x] **Step 1: Write the failing tests**

Create `apps/host/tests/design-systems.test.mjs` with this code:

```js
/**
 * Tests: custom design systems in `web.sqlite` (schema version 4 of `SettingsDatabase`).
 * Environment: real SQLite files in temporary directories. No fake. Each test closes its databases in `t.after`;
 * the module hook `after` deletes the root folder at the end, because Windows cannot delete an open file.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs
 * Expected values source: docs/architecture/30-decisions.md (ADR-004),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { after } from 'node:test'
import { SettingsDatabase } from '../lib/types/db/index.js'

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
  Number(settings.db.prepare('SELECT version FROM change_versions WHERE topic = ? AND key = ?').get(topic, 'host').version)
const designSystemCount = settings => Number(settings.db.prepare('SELECT count(*) AS n FROM design_systems').get().n)

test('An upgrade from schema version 3 keeps the saved rows', async t => {
  const path = join(await tempDir(), 'web.sqlite')
  writeOldSettingsFile(path, 3)
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  assert.equal(userVersion(settings), 4)
  assert.equal(settings.db.prepare("SELECT payload FROM providers WHERE id = 'openai'").get().payload, '{"kept":true}')
  assert.equal(settings.db.prepare("SELECT value FROM preferences WHERE key = 'theme'").get().value, 'dark')
  assert.equal(changeVersion(settings, 'providers'), 7)
  assert.equal(changeVersion(settings, 'preferences'), 2)
  assert.equal(changeVersion(settings, 'design-systems'), 0)
  assert.equal(designSystemCount(settings), 0)
})

test('Upgrades from schema versions 1 and 2 and a new file reach schema version 4', async () => {
  const dir = await tempDir()
  for (const start of [1, 2]) {
    const path = join(dir, `web-${start}.sqlite`)
    writeOldSettingsFile(path, start)
    const settings = new SettingsDatabase(path)
    assert.equal(userVersion(settings), 4, `start ${start}`)
    assert.equal(changeVersion(settings, 'design-systems'), 0, `start ${start}`)
    assert.equal(designSystemCount(settings), 0, `start ${start}`)
    settings.close()
  }
  const fresh = new SettingsDatabase(join(dir, 'web-new.sqlite'))
  assert.equal(userVersion(fresh), 4)
  assert.equal(changeVersion(fresh, 'design-systems'), 0)
  assert.equal(designSystemCount(fresh), 0)
  fresh.close()
})

test('A schema version 4 file opens again with its rows', async t => {
  const path = join(await tempDir(), 'web.sqlite')
  new SettingsDatabase(path).close()
  const raw = new DatabaseSync(path)
  raw.prepare('INSERT INTO design_systems (id, version, name, payload) VALUES (?, ?, ?, ?)').run('custom-a1', 2, 'Acme', '{}')
  raw.close()
  const settings = new SettingsDatabase(path)
  t.after(() => settings.close())
  assert.equal(userVersion(settings), 4)
  assert.equal(designSystemCount(settings), 1)
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the migration**

In `settings.migrations.ts`:

- `schemaVersion` becomes 4. Accept the start versions 1, 2, 3 and 4.
- `changeVersionsTable` also inserts `('design-systems', 'host', 0)`.
- A start from version 2 or 3 runs `INSERT OR IGNORE INTO change_versions (topic, key, version) VALUES ('design-systems', 'host', 0)`.
- Each start that is not 4 sets `PRAGMA user_version=4`.
- After the step that creates `preferences`, run `CREATE TABLE IF NOT EXISTS design_systems (id TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK (version >= 1), name TEXT NOT NULL, payload TEXT NOT NULL) STRICT`.
- Add `SELECT id, version, name, payload FROM design_systems LIMIT 0` to the shape checks.

- [x] **Step 4: Change the expected schema version in the upgrade tests**

The tests of `e2e/local-foundation.test.mjs` that upgrade `web.sqlite` expect schema version 3. Schema version 4 changes these expected values. Make only these changes in that file:

- Each `assert.equal(check.prepare('PRAGMA user_version').get().user_version, 3)` becomes `assert.equal(check.prepare('PRAGMA user_version').get().user_version, 4)`.
- In the `assert.deepEqual` of the rows `SELECT topic, key, version FROM change_versions`, add `{ topic: 'design-systems', key: 'host', version: 0 }` as the last item of the expected list.
- `future.exec('PRAGMA user_version=4')` becomes `future.exec('PRAGMA user_version=5')`.

- [x] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs apps/host/tests/settings-and-error-handler.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
