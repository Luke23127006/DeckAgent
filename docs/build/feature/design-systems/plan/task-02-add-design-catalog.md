# Task 2: Add the design catalog

Read this file to learn the steps of Task 2, which adds a design catalog with built-in and custom design systems to `@deckagent/design`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`
- `packages/presentation/design/src/contracts.ts` (the interfaces `CatalogRef`, `ThemeValues`, `DesignSystem`, `DesignSnapshot`)
- `packages/presentation/design/src/index.ts` (the constant `system`, the functions `listDesignSystems`, `reference`, `validateTheme`, `resolveDesign`, `decodeDesignSnapshot`)
- `packages/presentation/design/tests/design-catalog.test.mjs`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts` (add the interface `DesignCatalog`)
- Change: `packages/presentation/design/src/index.ts` (the functions `listDesignSystems` and `resolveDesign`, and the new exports)
- Test: `packages/presentation/design/tests/design-catalog.test.mjs`

**Interfaces:**
- Produces, from `@deckagent/design`:
  - `interface DesignCatalog { readonly designSystems: readonly DesignSystem[] }`
  - `const builtInDesignCatalog: DesignCatalog`: contains only `deckagent-neutral` version 1.
  - `function createDesignCatalog(custom: readonly unknown[]): DesignCatalog`: the built-in design system first, then `custom` in the input order. It throws `DesignError('DESIGN_CATALOG_INVALID')` when one item of `custom` breaks one rule in Step 3.
  - `function listDesignSystems(catalog: DesignCatalog = builtInDesignCatalog): readonly DesignSystem[]`
  - `function resolveDesign(value: unknown = {}, catalog: DesignCatalog = builtInDesignCatalog): DesignSnapshot`

**STOP when:** A test that existed before this task fails.

**Forbidden:**
- Change the type `DesignSystem`, the values of `deckagent-neutral`, or the fields of `DesignSnapshot`.
- Change `decodeDesignSnapshot` or `validateTheme`.

- [x] **Step 1: Write the failing tests**

Add this code to the end of `packages/presentation/design/tests/design-catalog.test.mjs`. Add `builtInDesignCatalog`, `createDesignCatalog`, `listDesignSystems` and `resolveDesign` to the import from `'../lib/index.js'` at the top of the file when they are not there. In the comment at the top of the file, add `docs/UCs/design-systems.md (BR-017, FR-106)` and `docs/UCs/deck.md (BR-003.V1)` to the sources of the expected values.

```js
const acmeTheme = {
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
}
const acme = {
  id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e',
  version: 2,
  name: 'Acme',
  theme: acmeTheme,
  rules: ['Put the logo in the bottom-right corner.'],
  brandAssets: [],
}

test('A custom design system resolves into a snapshot with its own theme and rules', () => {
  const snapshot = resolveDesign({ designSystem: { id: acme.id, version: 2 } }, createDesignCatalog([acme]))
  assert.deepEqual(snapshot.designSystem, { id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e', version: 2 })
  assert.equal(snapshot.theme['color.accent'], '#F26B1D')
  assert.deepEqual(snapshot.rules, ['Put the logo in the bottom-right corner.'])
})

test('A snapshot of a custom design system decodes after the design system leaves the catalog', () => {
  const snapshot = resolveDesign({ designSystem: { id: acme.id, version: 2 } }, createDesignCatalog([acme]))
  const decoded = decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot)))
  assert.equal(decoded.theme['color.accent'], '#F26B1D')
  assert.deepEqual(decoded.rules, ['Put the logo in the bottom-right corner.'])
})

test('A version that the catalog does not contain is not found', () => {
  assert.throws(() => resolveDesign({ designSystem: { id: acme.id, version: 1 } }, createDesignCatalog([acme])), {
    code: 'DESIGN_SYSTEM_NOT_FOUND',
  })
})

test('The built-in catalog contains only DeckAgent Neutral', () => {
  assert.throws(() => resolveDesign({ designSystem: { id: acme.id, version: 2 } }), {
    code: 'DESIGN_SYSTEM_NOT_FOUND',
  })
  assert.deepEqual(
    listDesignSystems().map(item => item.id),
    ['deckagent-neutral'],
  )
  assert.deepEqual(
    builtInDesignCatalog.designSystems.map(item => item.id),
    ['deckagent-neutral'],
  )
})

test('The catalog lists the built-in design system first, then the custom ones in input order', () => {
  const beta = { ...acme, id: 'custom-beta', name: 'Beta' }
  assert.deepEqual(
    listDesignSystems(createDesignCatalog([beta, acme])).map(item => item.id),
    ['deckagent-neutral', 'custom-beta', 'custom-0f8fad5b-d9cb-469f-a165-70867728950e'],
  )
})

test('Without a selection, a catalog with custom design systems still uses DeckAgent Neutral', () => {
  const snapshot = resolveDesign({}, createDesignCatalog([acme]))
  assert.deepEqual(snapshot.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.equal(snapshot.theme['color.accent'], '#2563EB')
})

test('The catalog rejects a custom design system that breaks a rule', () => {
  const cases = [
    [{ ...acme, id: 'deckagent-neutral' }],
    [acme, { ...acme, name: 'Acme copy' }],
    [{ ...acme, id: 'Custom_Upper' }],
    [{ ...acme, version: 0 }],
    [{ ...acme, version: 1.5 }],
    [{ ...acme, name: '   ' }],
    [{ ...acme, theme: { ...acmeTheme, 'color.accent': 'orange' } }],
    [{ ...acme, theme: { ...acmeTheme, 'font.body': 'Segoe UI' } }],
    [{ ...acme, rules: [''] }],
    [{ ...acme, brandAssets: ['logo.svg'] }],
  ]
  for (const custom of cases)
    assert.throws(() => createDesignCatalog(custom), { code: 'DESIGN_CATALOG_INVALID' }, JSON.stringify(custom.at(-1)))
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build; node --test packages/presentation/design/tests/design-catalog.test.mjs`
Expected: FAIL. The exit code is not 0.

- [x] **Step 3: Implement the catalog**

In `packages/presentation/design/src/contracts.ts`, add `export interface DesignCatalog { readonly designSystems: readonly DesignSystem[] }`. Export the type from `index.ts` with the other types.

In `packages/presentation/design/src/index.ts`:

- Add `export const builtInDesignCatalog: DesignCatalog`, frozen with `immutable`, with `designSystems: [system]`.
- Add `createDesignCatalog(custom)`. It returns a frozen catalog with `[system, ...custom]`. Each item of `custom` must obey all these rules, or the function throws `new DesignError('DESIGN_CATALOG_INVALID')`:
  - Its keys are `id`, `version`, `name`, `theme`, `rules` and `brandAssets` only.
  - `id` matches `/^[a-z0-9-]{1,100}$/`, is not `deckagent-neutral`, and no other item has the same `id`.
  - `version` is a safe integer of 1 or more.
  - `name` is a string that is not empty after `trim()`.
  - `validateTheme(theme)` does not throw. Catch its `DesignError` and throw `DESIGN_CATALOG_INVALID`.
  - `rules` is an array, and each item is a string that is not empty after `trim()`.
  - `brandAssets` is an empty array.
- Change `listDesignSystems` to `listDesignSystems(catalog = builtInDesignCatalog)`. It returns `catalog.designSystems`.
- Change `resolveDesign` to `resolveDesign(value = {}, catalog = builtInDesignCatalog)`. When `value.designSystem` is `undefined`, use `system`. Otherwise use the item of `catalog.designSystems` that has the same `id` and the same `version`. Throw `new DesignError('DESIGN_SYSTEM_NOT_FOUND')` when no item matches. Also throw it when `value.designSystem` has a key that is not `id` or `version`. Use the theme and the rules of that item in the snapshot. Keep all other checks of `resolveDesign` as they are.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/design-catalog.test.mjs`
Expected: PASS. The output contains `# fail 0`.

- [x] **Step 5: Run the regression tests of the brief, the review, the generation and the layouts**

Run: `corepack pnpm@11.28.5 test:brief-foundation && corepack pnpm@11.28.5 test:deck-review && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:layouts`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
