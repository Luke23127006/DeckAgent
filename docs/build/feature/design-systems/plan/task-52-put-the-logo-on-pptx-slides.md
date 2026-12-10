# Task 52: Put the logo on PPTX slides

Read this file to add the logo of a design snapshot to each PPTX slide and to its preview (Task 52).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `packages/presentation/pptx/src/index.ts` (the class `PptxFormatAdapter` and the function `inspectPptx`)
- `packages/presentation/pptx/src/svg-preview.ts` (the function `renderSolvedSlideToSvgDataUrl`)
- `packages/presentation/pptx/tests/pptx-adapter.test.mjs` (the imports and the first test)
- `apps/host/src/modules/deck/deck-store.ts` (the function `createDeckStore`)

**Files:**
- Create: `packages/presentation/pptx/src/logo.ts`
- Change: `packages/presentation/pptx/src/index.ts`
- Change: `packages/presentation/pptx/src/svg-preview.ts`
- Change: `apps/host/src/modules/deck/deck-store.ts`
- Create: `packages/presentation/pptx/tests/pptx-logo.test.mjs`
- Change: `package.json` (the script `test:design-systems`: add the new test file at the end)

**Interfaces:**
- Uses: `LogoPlacement` and `BrandAsset.placement?: LogoPlacement` from `@deckagent/design`. `DeckStoreDependencies.brandAsset` of `deck-store.ts`.
- Produces in `logo.ts` (and exports from `index.ts`):
  - `export interface PptxLogo { readonly mediaType: 'image/png' | 'image/jpeg'; readonly base64: string; readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } }`
  - `export function placeLogo(placement: LogoPlacement, mediaType: string, bytes: Uint8Array): PptxLogo | undefined`
- Produces in `index.ts`: the constructor `PptxFormatAdapter(fonts, readAsset?: (id: string) => { readonly mediaType: string; readonly bytes: Uint8Array } | undefined)`.
- `renderSolvedSlideToSvgDataUrl(solved, logo?: PptxLogo)`.
- `createDeckStore` creates `new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' }, deps.brandAsset)`.

Rules of `placeLogo`. All values are in px of the 1280 x 720 stage:

| Part | Rule |
| --- | --- |
| Media type | `image/png` and `image/jpeg` only. `image/svg+xml` gives `undefined` |
| Image size | PNG: width is the big-endian 32-bit number at byte 16, height at byte 20. JPEG: read the segments from byte 2. Each segment starts with `FF` and a marker byte. A marker from `C0` to `CF`, except `C4`, `C8` and `CC`, is a start of frame. Its height is the big-endian 16-bit number at segment start + 5. Its width is at segment start + 7. For each other marker, go to segment start + 2 + the 16-bit length at segment start + 2 |
| Not valid | Bytes with no size, or a width or height of 0, throw `FormatError('ARTIFACT_ASSET_INVALID')` |
| Height | `H` is 24 for `small`, 32 for `medium` and 40 for `large`. Top corners: `height = min(H, 40)`. Bottom corners: `height = min(H, 56)` |
| Width | `min(height * 4, height * imageWidth / imageHeight)` |
| x | Left corners: 64. Right corners: `1216 - width` |
| y | Top corners: `(48 - height) / 2`. Bottom corners: `656 + (64 - height) / 2` |

Rules of the adapter:

| Part | Rule |
| --- | --- |
| Which logo | The logo asset of `design.brandAssets` that has `placement`. A logo without `placement` gives no logo |
| Bytes | No reader, or no bytes, gives `FormatError('ARTIFACT_ASSET_INVALID')` |
| `build` | After the elements, `slide.addImage({ data: '<media type>;base64,<base64>', x, y, w, h })` with the bounds in inches (`pxToInches`). The logo does not count in the capacity check |
| Preview | `build` and `readPreview` pass the logo to `renderSolvedSlideToSvgDataUrl`. It adds `<image href="data:<media type>;base64,<base64>" x y width height preserveAspectRatio="xMidYMid meet"/>` after the other elements |
| `inspectPptx` | `imageCount` also counts `.jpg` and `.jpeg` files in `ppt/media/` |

**STOP when:** Task protocol only.

**Forbidden:** Do not change `layout-solver.ts`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/pptx/tests/pptx-logo.test.mjs`:

```js
/**
 * Tests: the PPTX slide and its preview show the logo of the design snapshot in the margin, at its corner and size.
 * Environment: the built packages in `lib/`. A fake reader of asset bytes.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-logo.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8, FR-099.g) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Logo box).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { encodePng } from '../../../../scripts/lib/png.mjs'
import { inspectPptx, placeLogo, PptxFormatAdapter } from '../lib/index.js'

const png = (width, height) => encodePng({ width, height, data: Buffer.alloc(width * height * 4, 255) })
const jpeg = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x03,
])

test('The logo box is in the margin, keeps the image ratio and is at most four times as wide as high', () => {
  assert.deepEqual(placeLogo({ corner: 'top-right', size: 'medium' }, 'image/png', png(200, 100)).bounds, {
    x: 1152,
    y: 8,
    width: 64,
    height: 32,
  })
  assert.deepEqual(placeLogo({ corner: 'bottom-left', size: 'large' }, 'image/png', png(50, 50)).bounds, {
    x: 64,
    y: 668,
    width: 40,
    height: 40,
  })
  assert.deepEqual(placeLogo({ corner: 'top-left', size: 'small' }, 'image/jpeg', jpeg).bounds, {
    x: 64,
    y: 12,
    width: 48,
    height: 24,
  })
  assert.equal(placeLogo({ corner: 'bottom-right', size: 'small' }, 'image/png', png(1000, 10)).bounds.width, 96)
  assert.equal(placeLogo({ corner: 'top-left', size: 'small' }, 'image/svg+xml', Uint8Array.from([60])), undefined)
  assert.throws(
    () => placeLogo({ corner: 'top-left', size: 'small' }, 'image/jpeg', Uint8Array.from([0xff, 0xd8])),
    error => error.code === 'ARTIFACT_ASSET_INVALID',
  )
})

const neutral = builtInDesignCatalog.designSystems[0]
const id = `ba-${'e'.repeat(64)}`
const logo = { id, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const system = (sid, brandAssets) => ({ id: sid, version: 1, name: sid, theme: neutral.theme, rules: [], brandAssets })
const catalog = createDesignCatalog([
  system('ds-none', []),
  system('ds-unplaced', [logo]),
  system('ds-top', [{ ...logo, placement: { corner: 'top-right', size: 'medium' } }]),
])
const document = {
  schemaVersion: 1,
  slideId: 'slide-logo',
  title: 'Environment',
  layoutIntent: 'title-body',
  nodes: [{ id: 'body', kind: 'bullets', items: ['Forest'] }],
  provenance: [],
}
const context = sid => ({
  design: resolveDesign({ format: 'pptx', designSystem: { id: sid, version: 1 } }, catalog),
  layoutId: 'title-body',
  document,
  assets: [],
})
const bytes = png(200, 100)
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' }, key =>
  key === id ? { mediaType: 'image/png', bytes } : undefined,
)
const build = async sid => adapter.build(adapter.context(context(sid)).starter, context(sid))

test('A PPTX slide and its preview show a placed logo, and a slide without a placement has no logo', async () => {
  const none = await inspectPptx((await build('ds-none')).bytes)
  const unplaced = await inspectPptx((await build('ds-unplaced')).bytes)
  assert.equal(none.imageCount, 0)
  assert.deepEqual(unplaced.slideXml, none.slideXml)
  const top = await build('ds-top')
  assert.equal((await inspectPptx(top.bytes)).imageCount, 1)
  const svg = Buffer.from(top.previewPayload.dataUrl.split(',')[1], 'base64').toString('utf8')
  assert.ok(svg.includes(`href="data:image/png;base64,${Buffer.from(bytes).toString('base64')}"`))
  assert.ok(svg.includes('x="1152" y="8" width="64" height="32"'))
  await assert.rejects(
    async () => new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' }).build('', context('ds-top')),
    error => error.code === 'ARTIFACT_ASSET_INVALID',
  )
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-logo.test.mjs`
Expected: FAIL. The output contains `placeLogo`.

The preview payload can have a field other than `dataUrl`, or an SVG that is not base64. Then change only the line that decodes `svg` in the test. Use the field and the encoding of `renderSolvedSlideToSvgDataUrl`. Write the change in the report.

- [x] **Step 3: Implement `placeLogo`, the logo of the adapter and the logo of the preview**

Use the rules tables.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/pptx/tests/*.test.mjs"`
Expected: PASS. The output contains `ℹ fail 0`, or the fail count of the table `Fail counts before Revision 7` of the report of Task 48.

Run: `corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit`
Expected: the fail counts of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
