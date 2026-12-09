# Task 42: Add brand assets to the design package

Read this file to add the brand assets to `@deckagent/design` (Task 42).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/design/src/contracts.ts` (the interfaces `DesignSystem`, `DesignSnapshot`, `BrandReading`)
- `packages/presentation/design/src/index.ts` (the functions `validDesignSystem`, `createDesignCatalog`, `validateTheme`, `resolveDesign`, `decodeDesignSnapshot`)
- `packages/presentation/design/src/brand-reading.ts` (the function `applyBrandReading`)
- `packages/presentation/design/tests/brand-reading.test.mjs` (the imports and the constants)

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`
- Change: `packages/presentation/design/src/index.ts`
- Change: `packages/presentation/design/src/brand-reading.ts`
- Create: `packages/presentation/design/tests/brand-assets.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add `packages/presentation/design/tests/brand-assets.test.mjs` after `packages/presentation/design/tests/brand-reading.test.mjs`)

**Interfaces:**
- Produces in `contracts.ts`: `export interface BrandAsset { readonly id: string; readonly kind: 'logo' | 'font'; readonly name: string; readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'; readonly role: 'font.heading' | 'font.body' | null }`. `DesignSystem.brandAssets` and `DesignSnapshot.brandAssets` become `readonly BrandAsset[]`.
- Produces in `brand-reading.ts`, exported from `index.ts`:
  - `brandFontFamily(asset: BrandAsset): string`. It gives `da-` and the characters 4 to 19 of `asset.id` (the first 16 hex characters of the hash).
  - `brandFontValue(asset: BrandAsset): string`. It gives `"<family>", system-ui, sans-serif` with the family of `brandFontFamily`.
  - `withBrandAssets(from: DesignSystem, reading: BrandReading, uses: readonly BrandAsset[]): { readonly reading: BrandReading; readonly brandAssets: readonly BrandAsset[] }`.
- Changes in `index.ts`: `validateTheme(value: unknown, assets: readonly BrandAsset[] = []): ThemeValues`. `index.ts` exports the type `BrandAsset`.

Rules:

| Part | Rule |
| --- | --- |
| A font value in `validateTheme` | `system-ui, sans-serif`, or `brandFontValue(asset)` of an asset with `kind: 'font'` and the same role. Else `DesignError('DESIGN_FONT_UNAVAILABLE')` |
| `brandAssets` of a custom design system and of a snapshot | The rules of one asset and of the list in the Decisions of `README.md` (Brand asset). A list that breaks a rule gives `DESIGN_CATALOG_INVALID` for a design system and `DESIGN_SNAPSHOT_INVALID` for a snapshot |
| `resolveDesign` | The snapshot has the `brandAssets` of the chosen design system. `validateTheme` checks the theme with those assets. The fingerprint comes from the snapshot with its `brandAssets`, so a snapshot with `brandAssets: []` keeps its old fingerprint |
| `withBrandAssets` | The result `brandAssets` starts from `from.brandAssets`. Each item of `uses` takes the place of the item of the same `kind` and `role`. The order is: the logo, the font of `font.heading`, the font of `font.body`. For each font of `uses`: the theme role is `brandFontValue(asset)`, `sources[role]` is `file`, `fileSources[role]` is `{ file: asset.name, location: 'font file' }`, and `notUsed` loses each item with `kind: 'font'` and that role |

**STOP when:** Task protocol only.

**Forbidden:** Do not change the test file `brand-reading.test.mjs`.

- [x] **Step 1: Write the failing tests**

Create `packages/presentation/design/tests/brand-assets.test.mjs`:

```js
/**
 * Tests: the brand assets of a design system and of a design snapshot, and the fonts of the files in a reading.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-assets.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V2, BR-017.V7, FR-099.e, FR-099.f) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  createDesignCatalog,
  decodeDesignSnapshot,
  DesignError,
  resolveDesign,
  validateTheme,
  withBrandAssets,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const heading = { id: `ba-0123456789abcdef${'0'.repeat(48)}`, kind: 'font', name: 'Head.woff2', mediaType: 'font/woff2', role: 'font.heading' }
const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.svg', mediaType: 'image/svg+xml', role: null }
const headingValue = '"da-0123456789abcdef", system-ui, sans-serif'
const custom = {
  id: 'ds-1',
  version: 2,
  name: 'Acme',
  theme: { ...neutral.theme, 'font.heading': headingValue },
  rules: [],
  brandAssets: [logo, heading],
}
const invalid = code => error => error instanceof DesignError && error.code === code
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

test('A font value needs a font asset with the same role and hash', () => {
  assert.equal(validateTheme(custom.theme, [heading])['font.heading'], headingValue)
  assert.throws(() => validateTheme(custom.theme), invalid('DESIGN_FONT_UNAVAILABLE'))
  assert.throws(
    () => validateTheme({ ...neutral.theme, 'font.body': headingValue }, [heading]),
    invalid('DESIGN_FONT_UNAVAILABLE'),
  )
  assert.throws(
    () => validateTheme({ ...neutral.theme, 'font.heading': 'Bahnschrift, sans-serif' }, [heading]),
    invalid('DESIGN_FONT_UNAVAILABLE'),
  )
})

test('A custom design system keeps its assets, and a snapshot copies them into its fingerprint', () => {
  const catalog = createDesignCatalog([custom])
  const system = catalog.designSystems.find(item => item.id === 'ds-1')
  assert.deepEqual(system.brandAssets, [logo, heading])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-1', version: 2 } }, catalog)
  assert.deepEqual(snapshot.brandAssets, [logo, heading])
  assert.equal(snapshot.theme['font.heading'], headingValue)
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot)
  assert.throws(
    () => decodeDesignSnapshot({ ...JSON.parse(JSON.stringify(snapshot)), brandAssets: [logo] }),
    invalid('DESIGN_SNAPSHOT_INVALID'),
  )
  const old = resolveDesign({})
  assert.deepEqual(old.brandAssets, [])
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(old))), old)
  for (const brandAssets of [[logo, { ...logo, id: `ba-${'e'.repeat(64)}` }], [{ ...heading, role: null }], []])
    assert.throws(() => createDesignCatalog([{ ...custom, brandAssets }]), invalid('DESIGN_CATALOG_INVALID'))
})

test('The fonts of the files set their roles, and a use takes the place of the old asset', () => {
  const from = createDesignCatalog([custom]).designSystems.find(item => item.id === 'ds-1')
  const reading = applyBrandReading(
    from,
    { ...base, theme: { 'font.heading': 'Bahnschrift SemiBold' } },
    ['brand.md'],
  )
  const body = { id: `ba-fedcba9876543210${'1'.repeat(48)}`, kind: 'font', name: 'Body.ttf', mediaType: 'font/ttf', role: 'font.body' }
  const newLogo = { ...logo, id: `ba-${'2'.repeat(64)}`, name: 'new.png', mediaType: 'image/png' }
  const result = withBrandAssets(from, reading, [body, newLogo])
  assert.deepEqual(result.brandAssets, [newLogo, heading, body])
  assert.equal(result.reading.theme['font.body'], '"da-fedcba9876543210", system-ui, sans-serif')
  assert.equal(result.reading.sources['font.body'], 'file')
  assert.deepEqual(result.reading.fileSources['font.body'], { file: 'Body.ttf', location: 'font file' })
  assert.equal(result.reading.theme['font.heading'], headingValue)
  const replaced = withBrandAssets(neutral, applyBrandReading(neutral, { ...base, theme: { 'font.heading': 'Bahnschrift' } }, []), [heading])
  assert.equal(replaced.reading.theme['font.heading'], headingValue)
  assert.deepEqual(
    replaced.reading.notUsed.filter(item => item.kind === 'font'),
    [],
  )
})
```

The test `A custom design system keeps its assets` refuses the empty list `[]` because the theme of `custom` names the font asset `heading`.

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-assets.test.mjs`
Expected: FAIL. The output contains `withBrandAssets`. The build can fail in `apps/` because of Task 41. Then run `npx tsc -b packages/presentation/design && node scripts/build-workspace.mjs` before `node --test`.

- [x] **Step 3: Implement the changes**

Change the files by the Interfaces and the rules above. `validDesignSystem` checks the theme with `validateTheme(value.theme, assets)` after it checks the assets.

- [x] **Step 4: Run the checks**

Run: `npx tsc -b packages/presentation/design && node scripts/build-workspace.mjs && node --test "packages/presentation/design/tests/*.test.mjs"`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
