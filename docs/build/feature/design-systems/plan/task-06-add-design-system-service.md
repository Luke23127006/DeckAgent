# Task 6: Add the design system service

Read this file to learn the steps of Task 6, which adds `DesignSystemService` with the catalog, the list and the delete rules.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/host/src/modules/design-systems/design-systems.store.ts`
- `apps/host/src/modules/design-systems/design-systems.errors.ts`
- `apps/host/src/modules/settings/settings.service.ts` (the class shape only)
- `packages/presentation/design/src/index.ts` (the exports `builtInDesignCatalog`, `createDesignCatalog`, `DesignError`)
- `packages/host/contracts/src/design-systems.ts`
- `apps/host/tests/design-systems.test.mjs` (the functions `tempDir` and `seededStore`)

**Files:**
- Create: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `apps/host/src/modules/design-systems/index.ts` (add the export `DesignSystemService`)
- Test: `apps/host/tests/design-systems.test.mjs`

**Interfaces:**
- Uses, from `@deckagent/design`: `builtInDesignCatalog: DesignCatalog`, `createDesignCatalog(custom: readonly unknown[]): DesignCatalog`, which throws `DesignError('DESIGN_CATALOG_INVALID')`.
- Uses, from `@deckagent/host-contracts`: `DesignSystemView`, `DesignSystemList`.
- Uses: `DesignSystemError` with the code `'DESIGN_SYSTEMS_UNREADABLE'` (status 409) and `'DESIGN_SYSTEM_BUILT_IN'` (status 409), from `design-systems.errors.ts`.
- Uses: `SqliteDesignSystemStore` with `version(): number`, `rows(): readonly DesignSystemRow[]`, `deleteDesignSystem(id: string, expectedVersion: number): number`. `DesignSystemRow` is `{ id, version, name, payload }`. `payload` is the JSON text `{"theme":{...},"rules":[...],"brandAssets":[]}`.
- Produces, in `apps/host/src/modules/design-systems/design-systems.service.ts`:
  - `class DesignSystemService { constructor(store: SqliteDesignSystemStore); version(): number; catalog(): DesignCatalog; list(): DesignSystemList; deleteDesignSystem(id: string, expectedVersion: number): DesignSystemList }`

**STOP when:** Task protocol only.

**Forbidden:** Do not keep the catalog in a field of the service. Each call of `catalog()` and `list()` reads the store again.

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/design-systems.test.mjs`, change the import from `'../lib/types/modules/design-systems/index.js'` to import `DesignSystemService` and `SqliteDesignSystemStore`. Add `docs/UCs/design-systems.md (FR-112.c)` to the sources in the comment at the top of the file. Add this code to the end of the file:

```js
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
    [
      ['deckagent-neutral', 1, 'DeckAgent Neutral', 'built-in'],
      ['custom-a1', 2, 'Acme', 'custom'],
    ],
  )
  assert.equal(list.designSystems[1].theme['color.accent'], '#F26B1D')
  assert.deepEqual(list.designSystems[1].rules, ['Put the logo in the bottom-right corner.'])
})

test('The catalog of the service contains the stored design systems of this moment', async t => {
  const { service } = await seededService(t, [{ id: 'custom-a1', version: 2, name: 'Acme' }])
  assert.deepEqual(
    service.catalog().designSystems.map(item => [item.id, item.version]),
    [
      ['deckagent-neutral', 1],
      ['custom-a1', 2],
    ],
  )
  service.deleteDesignSystem('custom-a1', 0)
  assert.deepEqual(
    service.catalog().designSystems.map(item => item.id),
    ['deckagent-neutral'],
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
    ['deckagent-neutral'],
  )
})

test('A stored design system that breaks a rule makes the list and the catalog fail', async t => {
  for (const payload of ['not json', '{"theme":{},"rules":[],"brandAssets":[]}']) {
    const { service } = await seededService(t, [{ id: 'custom-a1', version: 1, name: 'Acme', payload }])
    assert.throws(() => service.list(), { code: 'DESIGN_SYSTEMS_UNREADABLE' }, payload)
    assert.throws(() => service.catalog(), { code: 'DESIGN_SYSTEMS_UNREADABLE' }, payload)
  }
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test apps/host/tests/design-systems.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement `DesignSystemService`**

- `catalog()`: for each row of `store.rows()`, parse `payload` with `JSON.parse` and make `{ id, version, name, theme, rules, brandAssets }`. Give the list to `createDesignCatalog`. When `JSON.parse` throws, when the parsed value is not an object, or when `createDesignCatalog` throws `DesignError`, throw `DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')`.
- `list()`: `{ version: store.version(), designSystems }`. Each item of `catalog().designSystems` becomes a `DesignSystemView` with all fields of the item and `origin`. `origin` is `'built-in'` when `builtInDesignCatalog.designSystems` has an item with the same `id`, and `'custom'` in all other cases.
- `deleteDesignSystem(id, expectedVersion)`: when `builtInDesignCatalog.designSystems` has an item with the same `id`, throw `DesignSystemError('DESIGN_SYSTEM_BUILT_IN')` and do not call the store. Otherwise call `store.deleteDesignSystem(id, expectedVersion)` and return `list()`.
- `version()`: returns `store.version()`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
