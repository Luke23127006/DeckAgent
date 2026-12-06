# Task 5: Add the design systems store

Read this file to learn the steps of Task 5, which adds `SqliteDesignSystemStore` and the errors of the module `design-systems`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/settings/settings.store.ts` (the methods `preferencesVersion` and `savePreferences`)
- `apps/host/src/modules/settings/settings.errors.ts`
- `apps/host/tests/design-systems.test.mjs` (the function `tempDir` and the imports)

**Files:**
- Create: `apps/host/src/modules/design-systems/design-systems.errors.ts`
- Create: `apps/host/src/modules/design-systems/design-systems.store.ts`
- Create: `apps/host/src/modules/design-systems/index.ts`
- Create: `apps/host/tests/fixtures/design-system-rows.mjs`
- Change: `scripts/check-boundaries.mjs` (the constant `ROLE_FILE_MODULES`: add `'design-systems'` as the last item)
- Test: `apps/host/tests/design-systems.test.mjs`

**Interfaces:**
- Uses: the table `design_systems (id, version, name, payload)` and the row `('design-systems', 'host', <version>)` of `change_versions` in `web.sqlite`.
- Produces, in `design-systems.errors.ts`:
  - `type DesignSystemErrorCode = 'DESIGN_SYSTEM_NOT_FOUND' | 'DESIGN_SYSTEM_BUILT_IN' | 'DESIGN_SYSTEMS_STALE' | 'DESIGN_SYSTEMS_UNREADABLE'`
  - `class DesignSystemError extends Error { constructor(readonly code: DesignSystemErrorCode) }`, with `name = 'DesignSystemError'`.
  - `function mapDesignSystemError(error: unknown): HttpFailureResponse | undefined`. The status table has the type `Readonly<Record<DesignSystemErrorCode, number>>` and the values `DESIGN_SYSTEM_NOT_FOUND: 404`, `DESIGN_SYSTEM_BUILT_IN: 409`, `DESIGN_SYSTEMS_STALE: 409`, `DESIGN_SYSTEMS_UNREADABLE: 409`.
- Produces, in `design-systems.store.ts`:
  - `interface DesignSystemRow { readonly id: string; readonly version: number; readonly name: string; readonly payload: string }`
  - `class SqliteDesignSystemStore { constructor(db: DatabaseSync, onChanged?: (version: number) => void); version(): number; rows(): readonly DesignSystemRow[]; deleteDesignSystem(id: string, expectedVersion: number): number }`
- `index.ts` exports only `SqliteDesignSystemStore` in this task.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the fixture**

Create `apps/host/tests/fixtures/design-system-rows.mjs`:

```js
import { DatabaseSync } from 'node:sqlite'

export const acmePayload = JSON.stringify({
  theme: {
    'color.background': '#FFFFFF',
    'color.surface': '#FFF4EC',
    'color.text': '#1E1B18',
    'color.muted': '#6B625A',
    'color.accent': '#F26B1D',
    'color.onAccent': '#FFFFFF',
    'color.border': '#E8DDD3',
    'font.heading': 'system-ui, sans-serif',
    'font.body': 'system-ui, sans-serif',
    'type.display': 52,
    'type.heading': 36,
    'type.body': 22,
    'type.caption': 14,
    'space.unit': 8,
    'type.lineHeight': 1.4,
  },
  rules: ['Put the logo in the bottom-right corner.'],
  brandAssets: [],
})

/** Seeds one custom design system into a closed `web.sqlite` file. No Host route creates one in Revision 1. */
export function insertDesignSystemRow(path, row) {
  const db = new DatabaseSync(path)
  try {
    db.prepare('INSERT INTO design_systems (id, version, name, payload) VALUES (?, ?, ?, ?)').run(
      row.id,
      row.version,
      row.name,
      row.payload,
    )
  } finally {
    db.close()
  }
}
```

- [x] **Step 2: Write the failing tests**

In `apps/host/tests/design-systems.test.mjs`, add these imports, and add `docs/UCs/design-systems.md (FR-098)` to the sources in the comment at the top of the file:

```js
import { SqliteDesignSystemStore } from '../lib/types/modules/design-systems/index.js'
import { acmePayload, insertDesignSystemRow } from './fixtures/design-system-rows.mjs'
```

Add this code to the end of the file:

```js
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
```

- [x] **Step 3: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test apps/host/tests/design-systems.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 4: Implement the store and the errors**

- `design-systems.errors.ts`: as in the Interfaces block. Import `HttpFailureResponse` from `../../http/route-helpers.ts`.
- `scripts/check-boundaries.mjs`: add `'design-systems'` to the end of `ROLE_FILE_MODULES`.
- `version()` reads `change_versions` for the topic `design-systems` and the key `host`.
- `rows()` runs `SELECT id, version, name, payload FROM design_systems ORDER BY name COLLATE NOCASE, id` and returns plain objects.
- `deleteDesignSystem(id, expectedVersion)` runs in `BEGIN IMMEDIATE`:
  1. Throw `DesignSystemError('DESIGN_SYSTEMS_STALE')` when `version()` is not `expectedVersion`.
  2. Throw `DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')` when no row has the `id`.
  3. Delete the row, add 1 to the version, and run `COMMIT`.
  4. Call `onChanged` with the new version after the commit, and return the new version.

  On an error, run `ROLLBACK` and throw the error again.

- [x] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
