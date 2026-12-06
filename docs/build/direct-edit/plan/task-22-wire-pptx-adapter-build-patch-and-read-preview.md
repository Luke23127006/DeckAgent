# Task 22: Wire PptxFormatAdapter build, patch, and readPreview

Read this file to learn the steps of Task 22, which drives `PptxFormatAdapter.build`, `patch`, and `readPreview` from the shared layout solver.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/pptx/src/index.ts`
- `packages/presentation/pptx/src/layout-solver.ts`
- `packages/presentation/pptx/src/svg-preview.ts`
- `packages/presentation/document/src/contracts.ts` (`FormatContext`, `BuiltArtifact`, `FormatReadPreviewInput`, `FormatAdapter`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/pptx/src/index.ts` (`PptxFormatAdapter`)
- Create: `packages/presentation/pptx/tests/pptx-adapter.test.mjs`

**Interfaces:**
- Uses from `@deckagent/presentation-document`: `FormatContext.editMode`, `BuiltArtifact.previewPayload`, `BuiltArtifact.regions`, `BuiltArtifact.layoutWarnings`, `FormatReadPreviewInput`.
- Uses from `packages/presentation/pptx/src/layout-solver.ts`: `pxToInches`, `pxToPoints`, `solvePptxSlide`.
- Uses from `packages/presentation/pptx/src/svg-preview.ts`: `renderSolvedSlideToSvgDataUrl`.
- Produces on `PptxFormatAdapter`:
  - `capabilities(_design: DesignSnapshot): FormatEditCapabilities` (`text: true, notes: true, layoutSwitch: true, nodeStyleOverrides: false, freeformGeometry: false`)
  - `patch(_previousSource: string, input: FormatContext): string`
  - `build(_source: string, input: FormatContext): Promise<BuiltArtifact>`
  - `readPreview(input: FormatReadPreviewInput): SlidePreviewPayload`

**STOP when:** Task protocol only.

**Forbidden:**
- Do not set `BuiltArtifact.preview` (HTML string) on `PptxFormatAdapter.build`. Set `BuiltArtifact.previewPayload` instead so `DeckStore` skips Chromium CDP.
- Do not change `PptxFormatAdapter.capabilities()` flags from `nodeStyleOverrides: false` and `freeformGeometry: false`.

- [ ] **Step 1: Create the failing `PptxFormatAdapter` test**

Create `packages/presentation/pptx/tests/pptx-adapter.test.mjs`:

```js
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { applySlideEditOperations, decodeSlideDocument } from '@deckagent/presentation-document'
import { PptxFormatAdapter, inspectPptx } from '../lib/index.js'

const design = resolveDesign()
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })

test('builds native pptx, SVG previewPayload, EditableRegion list, patch, and readPreview', async () => {
  const png = await readFile(new URL('../../../../apps/host/tests/fixtures/attachments/sample.png', import.meta.url))
  const assets = [{ assetId: 'img-1', byteSize: png.length, bytes: new Uint8Array(png) }]
  const doc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Launch Overview',
    layoutIntent: 'image-text',
    nodes: [
      { id: 'n1', kind: 'bullets', items: ['Ship v1', 'Measure adoption'] },
      { id: 'n2', kind: 'image', assetId: 'img-1', caption: 'Rollout plan' },
    ],
    provenance: [
      { text: 'Launch Overview', kind: 'wording', origin: 'user' },
      { text: 'Ship v1', kind: 'wording', origin: 'user' },
      { text: 'Measure adoption', kind: 'wording', origin: 'user' },
      { text: 'Rollout plan', kind: 'wording', origin: 'user' },
    ],
    notes: 'Speak to milestones.',
  })

  assert.deepEqual(adapter.capabilities(design), {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  })

  const context = { design, layoutId: doc.layoutIntent, assets, document: doc }
  const built = await adapter.build(adapter.context(context).starter, context)
  assert.equal(built.preview, undefined)
  assert.equal(built.previewPayload?.kind, 'image')
  assert.equal(built.previewPayload?.mediaType, 'image/svg+xml')
  assert.ok(Array.isArray(built.regions) && built.regions.length >= 4)
  assert.deepEqual(built.layoutWarnings, [])

  const inspected = await inspectPptx(built.bytes)
  assert.match(inspected.slideXml[0], /<a:t>Launch Overview<\/a:t>/)
  assert.match(inspected.slideXml[0], /Ship v1/)
  assert.match(inspected.notesXml[0], /Speak to milestones/)
  assert.equal(inspected.imageCount, 1)

  const readBack = adapter.readPreview({ bytes: built.bytes, assets, design, document: doc })
  assert.deepEqual(readBack, built.previewPayload)

  const edited = applySlideEditOperations(doc, [{ kind: 'update-title', title: 'Updated Launch' }])
  const nextContext = { design, layoutId: edited.layoutIntent, assets, document: edited, editMode: 'user-edit' }
  const patchedSource = adapter.patch(adapter.context(context).starter, nextContext)
  assert.equal(JSON.parse(patchedSource).title, 'Updated Launch')

  const rebuilt = await adapter.build(patchedSource, nextContext)
  const rebuiltInspect = await inspectPptx(rebuilt.bytes)
  assert.match(rebuiltInspect.slideXml[0], /<a:t>Updated Launch<\/a:t>/)
})

test('rejects overflow in strict mode and records layoutWarnings in user-edit mode', async () => {
  const longText = 'Dense bullet point text '.repeat(70)
  const doc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Capacity Check',
    layoutIntent: 'cover',
    nodes: [{ id: 'n1', kind: 'subtitle', text: longText }],
    provenance: [{ text: 'Capacity Check', kind: 'wording', origin: 'user' }],
  })

  await assert.rejects(
    adapter.build('', { design, layoutId: 'cover', assets: [], document: doc }),
    error => error?.code === 'FORMAT_CAPACITY_EXCEEDED',
  )

  const userBuilt = await adapter.build('', {
    design,
    layoutId: 'cover',
    assets: [],
    document: doc,
    editMode: 'user-edit',
  })
  assert.ok(userBuilt.layoutWarnings?.some(warning => warning.code === 'ARTIFACT_OVERFLOW'))
  assert.equal(userBuilt.previewPayload?.kind, 'image')
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-adapter.test.mjs`
Expected: FAIL. Assertions fail because `patch`, `readPreview`, `previewPayload`, and `regions` are not implemented yet.

- [ ] **Step 3: Implement `PptxFormatAdapter.patch`, `build`, and `readPreview`**

1. In `packages/presentation/pptx/src/index.ts`, add `patch(_previousSource: string, input: FormatContext): string` that returns `JSON.stringify(decodeSlideDocument(input.document))`.
2. In `PptxFormatAdapter.build`:
   - Decode `input.document` and call `solvePptxSlide(document, input.design, input.assets, this.fonts)`.
   - When `input.editMode !== 'user-edit'`, reject if `solved.warnings.length > 0` or total text/line capacity exceeds limits (`FORMAT_CAPACITY_EXCEEDED`).
   - Emit each `SolvedPptxTextElement` via `slide.addText(...)` using `pxToInches` for `x`, `y`, `w`, `h` and `pxToPoints` for `fontSize`, and each `SolvedPptxImageElement` via `slide.addImage(...)` using `imageBounds`. Add `d.notes` with `slide.addNotes`.
   - Return `{ bytes, descriptor, previewPayload: renderSolvedSlideToSvgDataUrl(solved), regions: solved.regions, layoutWarnings: solved.warnings }` with `policyVersion: 'pptx-layout-v1'`.
3. Add `readPreview(input: FormatReadPreviewInput): SlidePreviewPayload` that decodes `input.document`, calls `solvePptxSlide`, and returns `renderSolvedSlideToSvgDataUrl(solved)`.

- [ ] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-adapter.test.mjs packages/presentation/pptx/tests/pptx-layout-solver.test.mjs packages/presentation/html/tests/html-patch.test.mjs e2e/portable-generation.test.mjs`
Expected: PASS. Every test suite contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
