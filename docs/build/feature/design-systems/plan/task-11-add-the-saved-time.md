# Task 11: Add the saved time

Read this file to learn the steps of Task 11, which keeps the saved time of each custom design system (FR-097.e).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/db/settings.migrations.ts` (the table `design_systems` and the shape check)
- `apps/host/src/modules/design-systems/design-systems.store.ts`
- `apps/host/src/modules/design-systems/design-systems.service.ts`
- `packages/host/contracts/src/design-systems.ts` and `packages/host/contracts/src/design-system-validation.ts`
- `apps/host/tests/fixtures/design-system-rows.mjs`

**Files:**
- Change: `apps/host/src/db/settings.migrations.ts` (the table `design_systems` and the shape check)
- Change: `apps/host/src/modules/design-systems/design-systems.store.ts` (`DesignSystemRow`, `rows`)
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (`list`)
- Change: `packages/host/contracts/src/design-systems.ts` (`DesignSystemView`)
- Change: `packages/host/contracts/src/design-system-validation.ts` (the view schema)
- Change: `apps/host/tests/fixtures/design-system-rows.mjs` (`insertDesignSystemRow`)
- Test: `apps/host/tests/design-systems.test.mjs`
- Test: `packages/host/contracts/tests/validation.test.mjs`
- Test: `e2e/design-systems-http.test.mjs`

**Interfaces:**
- Produces: the column `saved_at TEXT NOT NULL` of `design_systems`, `DesignSystemRow.savedAt: string` and `DesignSystemView.savedAt: string | null`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `DesignSystem`, `createDesignCatalog` or `DesignSystemService.catalog`. Do not add schema version 5.

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/fixtures/design-system-rows.mjs`, change the `INSERT` of `insertDesignSystemRow` to `INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, ?, ?, ?, ?)` and add the value `row.savedAt ?? '2026-11-28T09:00:00.000Z'` as the last argument of `run`.

In `apps/host/tests/design-systems.test.mjs`, in the test `A schema version 4 file opens again with its rows`, change the `INSERT` to `INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, ?, ?, ?, ?)` and add the value `'2026-11-28T09:00:00.000Z'` as the last argument of `run`.

Add this code to the end of `apps/host/tests/design-systems.test.mjs`, and add `docs/UCs/design-systems.md (FR-097.e)` to the sources in the comment at the top of the file:

```js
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
    [
      ['deckagent-neutral', null],
      ['custom-a1', '2026-11-28T09:30:00.000Z'],
    ],
  )
})
```

In `packages/host/contracts/tests/validation.test.mjs`, add `savedAt: null,` after `brandAssets: [],` in the constant `neutralView`. Add this code to the end of the file:

```js
test('A design system view has a saved time only when it is custom', () => {
  const acmeView = { ...neutralView, id: 'custom-a1', name: 'Acme', origin: 'custom', savedAt: '2026-11-28T09:30:00.000Z' }
  assert.equal(
    decodeDesignSystemList({ version: 1, designSystems: [neutralView, acmeView] }).designSystems[1].savedAt,
    '2026-11-28T09:30:00.000Z',
  )
  for (const view of [
    { ...neutralView, savedAt: '2026-11-28T09:30:00.000Z' },
    { ...acmeView, savedAt: null },
    { ...acmeView, savedAt: 'yesterday' },
  ])
    assert.throws(() => decodeDesignSystemList({ version: 1, designSystems: [view] }), { message: 'INVALID_RESPONSE' })
})
```

In `e2e/design-systems-http.test.mjs`, in the test `GET /api/design-systems lists the built-in design system first, then the custom ones`, add this assertion after the first `assert.deepEqual`:

```js
  assert.deepEqual(
    list.designSystems.map(item => item.savedAt),
    [null, '2026-11-28T09:00:00.000Z'],
  )
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test apps/host/tests/design-systems.test.mjs packages/host/contracts/tests/validation.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the saved time**

- `settings.migrations.ts`: add `saved_at TEXT NOT NULL` as the last column of `CREATE TABLE IF NOT EXISTS design_systems`. Change the shape check to `SELECT id, version, name, payload, saved_at FROM design_systems LIMIT 0`.
- `design-systems.store.ts`: add `readonly savedAt: string` to `DesignSystemRow`. `rows()` selects `saved_at` and maps it with `String(row.saved_at)`. The order does not change.
- `design-systems.service.ts`: `list()` reads `this.store.rows()` once into a `Map` from `id` to `savedAt`. Each view gets `savedAt` from the map, or `null` for a built-in design system.
- `design-systems.ts`: add `readonly savedAt: string | null` to `DesignSystemView`.
- `design-system-validation.ts`: add `savedAt: z.iso.datetime().nullable()` to the view schema. Add a `.refine` to the view schema that accepts a view only when `(view.origin === 'built-in') === (view.savedAt === null)`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs packages/host/contracts/tests/validation.test.mjs`
Expected: PASS. Exit code 0 and `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0 and `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: `ℹ fail 4`.

Run: `corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
