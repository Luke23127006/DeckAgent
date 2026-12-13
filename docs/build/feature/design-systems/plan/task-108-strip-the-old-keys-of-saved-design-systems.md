# Task 108: Strip the old keys of saved design systems

Read this file to learn the steps of Task 108, which adds version 5 of the settings database.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/db/settings.migrations.ts`
- `apps/host/tests/design-systems.test.mjs` (the tests before `seededStore`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/db/settings.migrations.ts` (the constant `schemaVersion` and the function `migrateSettingsDatabase`)
- Change: `apps/host/tests/design-systems.test.mjs` (the header comment, the expected version 4 becomes 5, the name of the test `A schema version 4 file opens again with its rows` becomes `A schema version 5 file opens again with its rows`, and one new test)

**Interfaces:**
- Produces: settings database `user_version` 5.

**STOP when:** Task protocol only

**Forbidden:** Change a table or a column of the settings database.

Rules of the migration:

1. `schemaVersion` is 5. `migrateSettingsDatabase` accepts a file at version 1, 2, 3, 4 or 5.
2. A file at version 4 gets `PRAGMA user_version=5`. The branches of versions 1, 2 and 3 do not change. They already set `schemaVersion`.
3. After the statement `CREATE TABLE IF NOT EXISTS design_systems`, and only when the start version is 1 to 4, run:

```sql
UPDATE design_systems SET payload = json_remove(payload, '$.deckKind', '$.preferredLayouts')
WHERE json_type(payload, '$.deckKind') IS NOT NULL OR json_type(payload, '$.preferredLayouts') IS NOT NULL
```

- [x] **Step 1: Write the failing test**

Add this test to `apps/host/tests/design-systems.test.mjs`, after the test `A schema version 5 file opens again with its rows`:

```js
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
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs`
Expected: FAIL. The output contains `4 !== 5`.

- [x] **Step 3: Implement the rules in `apps/host/src/db/settings.migrations.ts`**

Change the expected version 4 to 5 in the other tests of the file, and `schema version 4` to `schema version 5` in its header comment.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `git grep -n -E "user_version, 4\b|userVersion\(.*\), 4\b" -- apps/host/tests e2e`
Expected: no line.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0 and `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
