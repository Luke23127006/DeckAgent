# Task 50: Add the logo placement to the design package

Read this file to add the logo placement to the brand assets, the snapshots and the reading of `@deckagent/design` (Task 50).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/design/src/contracts.ts` (the types `BrandAsset` and `BrandReading`)
- `packages/presentation/design/src/brand-reading.ts` (the functions `applyBrandReading` and `withBrandAssets`)
- `packages/presentation/design/src/index.ts` (the function `validBrandAssets` and the exports)
- `packages/presentation/design/tests/brand-assets.test.mjs` (the constants and the first two tests)

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`
- Change: `packages/presentation/design/src/brand-reading.ts`
- Change: `packages/presentation/design/src/index.ts`
- Create: `packages/presentation/design/tests/logo-placement.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the new test file at the end)

**Interfaces:**
- Produces in `packages/presentation/design/src/contracts.ts`:
  - `export interface LogoPlacement { readonly corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; readonly size: 'small' | 'medium' | 'large' }`
  - `BrandAsset` adds `readonly placement?: LogoPlacement`.
  - `BrandReading` adds `readonly logoPlacementFrom: 'kept' | 'words' | 'file' | null` and `readonly logoPlacementFile: BrandSource | null`.
- Produces in `packages/presentation/design/src/brand-reading.ts` (and exports from `index.ts`):
  - `export function readLogoPlacement(reading: unknown, files: readonly string[]): { readonly placement: LogoPlacement; readonly from: BrandSource | null } | null`
  - `withBrandAssets(from, reading, uses, logo: { readonly placement: LogoPlacement; readonly from: BrandSource | null } | null = null)`.
- `export type { LogoPlacement }` from `index.ts`.

Rules:

| Part | Rule |
| --- | --- |
| `validBrandAssets` | Accepts the optional key `placement` on a logo only. `corner` and `size` have the values of `LogoPlacement`, and the placement has no other key. The output copies `placement` only when the input has it |
| `applyBrandReading` | Accepts the six keys of before, and also the optional seventh key `logo`. The output has `logoPlacementFrom: null` and `logoPlacementFile: null` |
| `readLogoPlacement` | `logo` absent or `null` gives `null`. Else `logo` has exactly the keys `corner`, `size` and `from`, and `from` is `null` or a `{ file, location }` with a file of `files`. Any other value throws `DesignError('DESIGN_READING_INVALID')`, the same error as a reading that is not valid |

The final placement in `withBrandAssets`, where the final logo is the logo of the output `brandAssets`:

| Signal | Placement of the final logo | `logoPlacementFrom` | `logoPlacementFile` |
| --- | --- | --- | --- |
| The output has no logo | none | `null` | `null` |
| `logo` is not `null` | `logo.placement` | `'file'` when `logo.from` is not `null`, else `'words'` | `logo.from` |
| The logo of `from` has `placement` | that placement | `'kept'` | `null` |
| No row matches | none | `null` | `null` |

Use the first row that matches. "None" means that the final logo has no key `placement`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/design/tests/logo-placement.test.mjs`:

```js
/**
 * Tests: the placement of the logo of a design system, of a snapshot and of a reading.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/logo-placement.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.h) and the Decisions of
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
  readLogoPlacement,
  resolveDesign,
  withBrandAssets,
} from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const placement = { corner: 'bottom-left', size: 'large' }
const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const placed = { ...logo, placement }
const custom = { id: 'ds-1', version: 1, name: 'Acme', theme: neutral.theme, rules: [], brandAssets: [placed] }
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const invalid = code => error => error instanceof DesignError && error.code === code
const newLogo = { ...logo, id: `ba-${'2'.repeat(64)}`, name: 'new.png' }

test('A design system and a snapshot keep the placement of the logo', () => {
  const catalog = createDesignCatalog([custom])
  assert.deepEqual(catalog.designSystems.find(item => item.id === 'ds-1').brandAssets, [placed])
  const snapshot = resolveDesign({ designSystem: { id: 'ds-1', version: 1 } }, catalog)
  assert.deepEqual(snapshot.brandAssets, [placed])
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot)
  const old = createDesignCatalog([{ ...custom, brandAssets: [logo] }])
  assert.deepEqual(old.designSystems.find(item => item.id === 'ds-1').brandAssets, [logo])
  for (const brandAssets of [
    [{ ...logo, placement: { corner: 'middle', size: 'large' } }],
    [{ ...logo, placement: { ...placement, x: 1 } }],
    [
      {
        id: `ba-${'a'.repeat(64)}`,
        kind: 'font',
        name: 'B.ttf',
        mediaType: 'font/ttf',
        role: 'font.body',
        placement,
      },
    ],
  ])
    assert.throws(() => createDesignCatalog([{ ...custom, brandAssets }]), invalid('DESIGN_CATALOG_INVALID'))
})

test('A reading can give the placement of the logo, with the file that it comes from', () => {
  assert.equal(readLogoPlacement(base, []), null)
  assert.equal(readLogoPlacement({ ...base, logo: null }, []), null)
  assert.deepEqual(readLogoPlacement({ ...base, logo: { corner: 'top-left', size: 'small', from: null } }, []), {
    placement: { corner: 'top-left', size: 'small' },
    from: null,
  })
  const from = { file: 'brand.pdf', location: 'p. 2' }
  assert.deepEqual(readLogoPlacement({ ...base, logo: { ...placement, from } }, ['brand.pdf']), { placement, from })
  for (const value of [
    { ...placement },
    { ...placement, from: { file: 'other.pdf', location: 'p. 1' } },
    { corner: 'top-left', size: 'tiny', from: null },
  ])
    assert.throws(() => readLogoPlacement({ ...base, logo: value }, ['brand.pdf']), invalid('DESIGN_READING_INVALID'))
  const reading = applyBrandReading(neutral, { ...base, logo: { ...placement, from: null } }, [])
  assert.equal(reading.logoPlacementFrom, null)
  assert.equal(reading.logoPlacementFile, null)
})

test('The placement of the reading, then the placement of the start, goes to the final logo', () => {
  const from = createDesignCatalog([custom]).designSystems.find(item => item.id === 'ds-1')
  const reading = applyBrandReading(from, base, ['brand.pdf'])
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const read = withBrandAssets(from, reading, [newLogo], { placement: { corner: 'top-right', size: 'small' }, from: file })
  assert.deepEqual(read.brandAssets, [{ ...newLogo, placement: { corner: 'top-right', size: 'small' } }])
  assert.equal(read.reading.logoPlacementFrom, 'file')
  assert.deepEqual(read.reading.logoPlacementFile, file)
  const words = withBrandAssets(from, reading, [], { placement, from: null })
  assert.equal(words.reading.logoPlacementFrom, 'words')
  const kept = withBrandAssets(from, reading, [newLogo])
  assert.deepEqual(kept.brandAssets, [{ ...newLogo, placement }])
  assert.equal(kept.reading.logoPlacementFrom, 'kept')
  assert.equal(kept.reading.logoPlacementFile, null)
  const none = withBrandAssets(neutral, applyBrandReading(neutral, base, []), [newLogo])
  assert.deepEqual(none.brandAssets, [newLogo])
  assert.equal(none.reading.logoPlacementFrom, null)
  const noLogo = withBrandAssets(neutral, applyBrandReading(neutral, base, []), [], { placement, from: null })
  assert.deepEqual(noLogo.brandAssets, [])
  assert.equal(noLogo.reading.logoPlacementFrom, null)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/logo-placement.test.mjs`
Expected: FAIL. The output contains `readLogoPlacement`.

- [x] **Step 3: Implement the placement in the design package**

Use the rules tables.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/design/tests/*.test.mjs"`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: `ℹ fail 0`. On this machine, run it with `TEMP` and `TMP` set to the long path of the temporary folder when a renderer test gives `ARTIFACT_RENDERER_UNAVAILABLE`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
