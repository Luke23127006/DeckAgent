# Task 21: Build PPTX shared layout solver and SVG preview

Read this file to learn the steps of Task 21, which creates the deterministic `1280x720` PPTX layout solver and pure SVG preview renderer without external binaries.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/pptx/src/index.ts`
- `packages/presentation/document/src/contracts.ts` (`SlideDocument`, `SlideNode`, `EditableRegion`, `LayoutWarning`, `SlidePreviewPayload`)
- `packages/presentation/design/src/contracts.ts` (`DesignSnapshot`)
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Create: `packages/presentation/pptx/src/layout-solver.ts`
- Create: `packages/presentation/pptx/src/svg-preview.ts`
- Change: `packages/presentation/pptx/src/index.ts` (export `solvePptxSlide`, `renderSolvedSlideToSvgDataUrl`, `pxToInches`, `pxToPoints`, `PX_PER_INCH`)
- Create: `packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`

**Interfaces:**
- Produces in `@deckagent/pptx-format`:
  - `export const PX_PER_INCH = 96`
  - `export function pxToInches(px: number): number`
  - `export function pxToPoints(px: number): number`
  - `export function solvePptxSlide(document: SlideDocument, design: DesignSnapshot, assets: readonly FormatAsset[], fonts: Readonly<Record<string, string>>): SolvedPptxSlide`
  - `export function renderSolvedSlideToSvgDataUrl(slide: SolvedPptxSlide): SlidePreviewPayload`

**STOP when:** Task protocol only.

**Forbidden:**
- Do not spawn external processes or binaries (no LibreOffice, no Chromium, no Sharp).
- Do not allow unescaped `<`, `>`, `&`, `"`, or `'` inside SVG text or attributes.

- [ ] **Step 1: Create the failing layout solver and SVG preview test**

Create `packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`:

```js
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { decodeEditableRegions, decodeLayoutWarnings, decodeSlidePreviewPayload } from '@deckagent/presentation-document'
import { PX_PER_INCH, pxToInches, pxToPoints, renderSolvedSlideToSvgDataUrl, solvePptxSlide } from '../lib/index.js'

const design = resolveDesign()
const fonts = { 'system-ui, sans-serif': 'Arial' }

function makeDoc(layoutIntent, nodes, title = 'Slide <Title> & "Plan"') {
  return {
    schemaVersion: 1,
    slideId: 's1',
    title,
    layoutIntent,
    nodes,
    provenance: [{ text: title, kind: 'wording', origin: 'user' }],
  }
}

test('solves all seven layouts inside 1280x720 with EditableRegion metadata and SVG preview', async () => {
  assert.equal(PX_PER_INCH, 96)
  assert.equal(pxToInches(96), 1)
  assert.equal(pxToPoints(24), 18)

  const png = await readFile(new URL('../../../../apps/host/tests/fixtures/attachments/sample.png', import.meta.url))
  const assets = [
    { assetId: 'img-1', byteSize: png.length, bytes: new Uint8Array(png) },
    { assetId: 'img-2', byteSize: png.length, bytes: new Uint8Array(png) },
  ]

  const cases = [
    ['cover', [{ id: 'n1', kind: 'subtitle', text: 'Quarterly update' }]],
    ['section', [{ id: 'n1', kind: 'lead', text: 'Section focus' }]],
    ['title-body', [{ id: 'n1', kind: 'bullets', items: ['First point', 'Second point'] }]],
    ['two-column', [{ id: 'n1', kind: 'columns', columns: [{ bullets: ['Left A'] }, { bullets: ['Right B'] }] }]],
    [
      'key-figures',
      [
        { id: 'n1', kind: 'metrics', items: [{ value: '99%', label: 'Uptime' }, { value: '2x', label: 'Speed' }] },
        { id: 'n2', kind: 'source-note', text: 'Source: internal telemetry' },
      ],
    ],
    [
      'image-text',
      [
        { id: 'n1', kind: 'bullets', items: ['Visual summary'] },
        { id: 'n2', kind: 'image', assetId: 'img-1', caption: 'Architecture diagram' },
      ],
    ],
    [
      'image-pair',
      [
        { id: 'n1', kind: 'image', assetId: 'img-1', caption: 'Left photo' },
        { id: 'n2', kind: 'image', assetId: 'img-2', caption: 'Right photo' },
      ],
    ],
  ]

  for (const [layoutIntent, nodes] of cases) {
    const solved = solvePptxSlide(makeDoc(layoutIntent, nodes), design, assets, fonts)
    assert.equal(solved.width, 1280)
    assert.equal(solved.height, 720)
    const regions = decodeEditableRegions(solved.regions)
    assert.ok(regions.some(region => region.nodeId === '__title' && region.subPath === undefined), layoutIntent)
    for (const region of regions) {
      assert.ok(region.bounds.x >= 0 && region.bounds.y >= 0, layoutIntent)
      assert.ok(region.bounds.x + region.bounds.width <= 1280, layoutIntent)
      assert.ok(region.bounds.y + region.bounds.height <= 720, layoutIntent)
    }

    if (layoutIntent === 'title-body') {
      assert.ok(regions.some(region => region.nodeId === 'n1' && region.subPath === 'items.0'))
      assert.ok(regions.some(region => region.nodeId === 'n1' && region.subPath === 'items.1'))
    }
    if (layoutIntent === 'image-text') {
      assert.ok(regions.some(region => region.nodeId === 'n2' && region.subPath === 'caption'))
    }

    const preview = decodeSlidePreviewPayload(renderSolvedSlideToSvgDataUrl(solved))
    assert.equal(preview.kind, 'image')
    assert.equal(preview.mediaType, 'image/svg+xml')
    const svg = Buffer.from(preview.dataUrl.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
    assert.ok(svg.includes('viewBox="0 0 1280 720"'))
    assert.ok(svg.includes('Slide &lt;Title&gt; &amp; &quot;Plan&quot;'))
    assert.equal(svg.includes('<script'), false)
    if (layoutIntent === 'image-text' || layoutIntent === 'image-pair') {
      assert.ok(svg.includes('data:image/png;base64,'))
    }
  }
})

test('emits ARTIFACT_OVERFLOW layout warnings when text exceeds box capacity', () => {
  const longText = 'Overflowing slide sentence '.repeat(80)
  const solved = solvePptxSlide(
    makeDoc('cover', [{ id: 'n1', kind: 'subtitle', text: longText }], 'Short title'),
    design,
    [],
    fonts,
  )
  const warnings = decodeLayoutWarnings(solved.warnings)
  assert.ok(warnings.some(warning => warning.code === 'ARTIFACT_OVERFLOW' && warning.path === 'document.n1'))
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`
Expected: FAIL. The import fails because `solvePptxSlide` and `renderSolvedSlideToSvgDataUrl` do not exist yet.

- [ ] **Step 3: Implement `layout-solver.ts`, `svg-preview.ts`, and exports**

1. Create `packages/presentation/pptx/src/layout-solver.ts`:
   - Export `PX_PER_INCH = 96`, `SUPPORTED_PPTX_LAYOUTS`, `pxToInches(px)` (`Number((px / 96).toFixed(4))`), `pxToPoints(px)` (`Number((px * 0.75).toFixed(2))`), `resolveFontFace(themeFont, fonts)`, `SolvedPptxTextElement`, `SolvedPptxImageElement`, `SolvedPptxElement`, `SolvedPptxSlide`, and `solvePptxSlide(document, design, assets, fonts)`.
   - Check `layoutIntent` against the 7 supported layouts (`FORMAT_CAPABILITY_UNSUPPORTED`), font mappings (`FORMAT_FONT_MAPPING_REQUIRED`), image count `<= 2` (`FORMAT_CAPACITY_EXCEEDED`), and PNG assets (`ARTIFACT_ASSET_UNAVAILABLE` / `ARTIFACT_ASSET_INVALID`).
   - Lay out all 7 layouts inside `1280x720` (`MARGIN_X = 64`, `CONTENT_WIDTH = 1152`) so every top-level node emits a region (`__title`, `node.id`), every `bullets` item emits `subPath: 'items.<index>'`, and every image caption emits `subPath: 'caption'`. Populate `EditableRegion.style` from theme roles.
   - Estimate wrapped lines using `charsPerLine = Math.max(1, Math.floor(bounds.width / (fontSizePx * 0.56)))`. Record `ARTIFACT_OVERFLOW` in `warnings` with `path: 'document.' + nodeId` when `totalWrappedLines * lineHeightPx > bounds.height`.
2. Create `packages/presentation/pptx/src/svg-preview.ts`:
   - Export `renderSolvedSlideToSvgDataUrl(slide: SolvedPptxSlide): SlidePreviewPayload`.
   - Escape XML special characters (`&`, `<`, `>`, `"`, `'`). Render background `<rect>`, text boxes with `<tspan>` wrapped lines, and PNG `<image href="data:image/png;base64,...">`. Return `{ kind: 'image', mediaType: 'image/svg+xml', dataUrl }`.
3. Export `PX_PER_INCH`, `pxToInches`, `pxToPoints`, `solvePptxSlide`, and `renderSolvedSlideToSvgDataUrl` from `packages/presentation/pptx/src/index.ts`.

- [ ] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
