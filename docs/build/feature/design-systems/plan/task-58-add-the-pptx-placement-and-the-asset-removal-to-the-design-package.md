# Task 58: Add the PPTX placement and the asset removal to the design package

Read this file to learn how Task 58 adds the PPTX logo placement and the asset removal to the design package.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the types `BrandReading`, `BrandAsset`, `LogoPlacement`, `BrandSource`)
- `packages/presentation/design/src/brand-reading.ts` (the functions `withBrandAssets`, `brandFontValue`, the constant `SYSTEM_FONT`)
- `packages/presentation/design/src/index.ts` (the exports)
- `packages/presentation/design/tests/logo-placement.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/design/tests/brand-asset-changes.test.mjs`
- Change: `packages/presentation/design/src/contracts.ts` (new types `PptxPicture`, `PptxPictureFile`, `PptxLogoPlacement`)
- Change: `packages/presentation/design/src/brand-reading.ts` (new functions `logoPlacementFromPictures`, `removeBrandAsset`; the parameter `logo` of `withBrandAssets`)
- Change: `packages/presentation/design/src/index.ts` (the exports)
- Change: `package.json` (the script `test:design-systems`)

**Interfaces:**
- Produces:
  - `interface PptxPicture { readonly hash: string; readonly part: 'master' | 'layout' | 'slide'; readonly index: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number }`. `hash` is the SHA-256 hex of the picture bytes. The values `x`, `y`, `width` and `height` are fractions of the slide size.
  - `interface PptxPictureFile { readonly name: string; readonly pictures: readonly PptxPicture[] }`
  - `type PptxLogoPlacement = { readonly kind: 'placed'; readonly placement: LogoPlacement; readonly from: BrandSource } | { readonly kind: 'unclear'; readonly from: BrandSource }`
  - `logoPlacementFromPictures(files: readonly PptxPictureFile[], logoId: string): PptxLogoPlacement | null`
  - `removeBrandAsset(from: DesignSystem, reading: BrandReading, brandAssets: readonly BrandAsset[], assetId: string): { readonly reading: BrandReading; readonly brandAssets: readonly BrandAsset[] } | null`
  - `withBrandAssets(from, reading, uses, logo)`: `logo` can also be `'none'`. `'none'` gives no placement, also when the starting logo has one, and `logoPlacementFrom: null`.

**STOP when:** Task protocol only

**Forbidden:** Change the behavior of `withBrandAssets` for a `logo` that is not `'none'`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/design/tests/brand-asset-changes.test.mjs`:

```js
/**
 * Tests: the logo placement from the pictures of a sample PPTX, and the removal of a logo or a font from a proposal.
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-asset-changes.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-096.f, FR-099.h) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Corner of a picture, Placement from a PPTX, Remove an asset).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyBrandReading,
  builtInDesignCatalog,
  logoPlacementFromPictures,
  removeBrandAsset,
  withBrandAssets,
} from '../lib/index.js'

const hex = 'a'.repeat(64)
const logoId = `ba-${hex}`
const pic = (part, index, x, y, width, height, hash = hex) => ({ hash, part, index, x, y, width, height })
const file = (name, pictures) => ({ name, pictures })

test('A logo in the same corner of a sample PPTX gives the placement of the first picture', () => {
  const pictures = [
    pic('slide', 1, 0.9, 0.03, 0.075, 0.055),
    pic('slide', 2, 0.4, 0.4, 0.2, 0.2, 'b'.repeat(64)),
    pic('master', 1, 0.9, 0.03, 0.075, 0.035),
  ]
  assert.deepEqual(logoPlacementFromPictures([file('brand.pptx', pictures)], logoId), {
    kind: 'placed',
    placement: { corner: 'top-right', size: 'small' },
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
  assert.deepEqual(logoPlacementFromPictures([file('b.pptx', [pic('layout', 2, 0.05, 0.9, 0.1, 0.05)])], logoId), {
    kind: 'placed',
    placement: { corner: 'bottom-left', size: 'medium' },
    from: { file: 'b.pptx', location: 'slide layout 2' },
  })
  assert.equal(
    logoPlacementFromPictures([file('c.pptx', [pic('slide', 3, 0.85, 0.85, 0.1, 0.055)])], logoId).placement.size,
    'large',
  )
})

test('A logo in two corners or in no corner is unclear, and no logo picture gives nothing', () => {
  const twoCorners = [pic('master', 1, 0.9, 0.03, 0.075, 0.05), pic('slide', 1, 0.05, 0.9, 0.075, 0.05)]
  assert.deepEqual(logoPlacementFromPictures([file('brand.pptx', twoCorners)], logoId), {
    kind: 'unclear',
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
  assert.equal(logoPlacementFromPictures([file('d.pptx', [pic('slide', 1, 0.45, 0.45, 0.1, 0.1)])], logoId).kind, 'unclear')
  const other = [file('a.pptx', [pic('slide', 1, 0.9, 0.03, 0.075, 0.05)]), file('b.pptx', [pic('slide', 1, 0.05, 0.03, 0.075, 0.05)])]
  assert.equal(logoPlacementFromPictures(other, logoId).kind, 'unclear')
  assert.equal(logoPlacementFromPictures([file('e.pptx', [pic('slide', 1, 0.9, 0.03, 0.1, 0.05, 'c'.repeat(64))])], logoId), null)
  assert.equal(logoPlacementFromPictures([], logoId), null)
})

const neutral = builtInDesignCatalog.designSystems[0]
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const bodyFont = { id: `ba-${'1'.repeat(64)}`, kind: 'font', name: 'Body.ttf', mediaType: 'font/ttf', role: 'font.body' }
const headingFont = { id: `ba-${'2'.repeat(64)}`, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' }
const logo = { id: logoId, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const from = {
  id: 'ds-1',
  version: 1,
  name: 'Acme',
  theme: { ...neutral.theme, 'font.heading': 'Georgia, serif', 'font.body': '"da-1111111111111111", system-ui, sans-serif' },
  rules: [],
  brandAssets: [{ ...logo, placement: { corner: 'top-left', size: 'small' } }, bodyFont],
}

test('A removed font gives its role the starting value or the system font', () => {
  const proposed = withBrandAssets(from, applyBrandReading(from, base, []), [headingFont])
  assert.equal(proposed.reading.theme['font.heading'], '"da-2222222222222222", system-ui, sans-serif')
  const heading = removeBrandAsset(from, proposed.reading, proposed.brandAssets, headingFont.id)
  assert.equal(heading.reading.theme['font.heading'], 'Georgia, serif')
  assert.equal(heading.reading.sources['font.heading'], 'kept')
  assert.equal(heading.reading.fileSources['font.heading'], undefined)
  assert.deepEqual(heading.brandAssets.map(asset => asset.id), [logoId, bodyFont.id])
  const body = removeBrandAsset(from, heading.reading, heading.brandAssets, bodyFont.id)
  assert.equal(body.reading.theme['font.body'], 'system-ui, sans-serif')
  assert.equal(body.reading.sources['font.body'], 'kept')
  assert.deepEqual(body.brandAssets.map(asset => asset.id), [logoId])
  assert.equal(removeBrandAsset(from, body.reading, body.brandAssets, `ba-${'9'.repeat(64)}`), null)
})

test('A removed logo takes away the placement source, and none takes away the kept placement', () => {
  const proposed = withBrandAssets(from, applyBrandReading(from, base, []), [])
  assert.equal(proposed.reading.logoPlacementFrom, 'kept')
  const removed = removeBrandAsset(from, proposed.reading, proposed.brandAssets, logoId)
  assert.deepEqual(removed.brandAssets.map(asset => asset.id), [bodyFont.id])
  assert.equal(removed.reading.logoPlacementFrom, null)
  assert.equal(removed.reading.logoPlacementFile, null)
  const none = withBrandAssets(from, applyBrandReading(from, base, []), [], 'none')
  assert.deepEqual(none.brandAssets[0], logo)
  assert.equal(none.reading.logoPlacementFrom, null)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/brand-asset-changes.test.mjs`
Expected: FAIL. The output contains `logoPlacementFromPictures`.

- [x] **Step 3: Implement the types and the functions**

`logoPlacementFromPictures`: keep the pictures whose `hash` is `logoId` without `ba-`. Sort the pictures of each file by part (`master`, `layout`, `slide`), then by `index`. Keep the file order. Use the corner and size rules of the Decisions `Corner of a picture` and `Placement from a PPTX`. `from.location` is `slide master N`, `slide layout N` or `slide N`.

`removeBrandAsset`: return `null` when no asset has `assetId`. Use the rules of the Decision `Remove an asset`.

- [x] **Step 4: Add the test to the script and run the checks**

In `package.json`, add ` packages/presentation/design/tests/brand-asset-changes.test.mjs` to the end of the file list of the script `test:design-systems`.

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/design/tests/*.test.mjs"`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
