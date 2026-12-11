# Task 78: Draw the slide layout on PPTX slides

Read this file to learn the steps of Task 78, which draws the slide layout on PPTX slides and their preview.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/pptx/src/index.ts` (the methods `build` and `readPreview`, the frame shapes)
- `packages/presentation/pptx/src/layout-solver.ts` (the function `solvePptxSlide`, the constant `isCenteredHero`)
- `packages/presentation/pptx/tests/pptx-frame.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/pptx/src/index.ts`, `packages/presentation/pptx/src/layout-solver.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/pptx/tests/pptx-slide-layout.test.mjs`

**Interfaces:**
- Uses: `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot` of `@deckagent/design`.

**STOP when:** Task protocol only

**Forbidden:** Change `MARGIN_X` or a box of the solver.

## Rules

| Item | Rule |
| --- | --- |
| Look | `build` uses `designForLayout(input.design, input.layoutId)`, and `readPreview` uses `designForLayout(input.design, document.layoutIntent)`, for the solver, the frame shapes and the preview |
| Title alignment | The title and the text nodes of the solver use `design.slideLayout.titleAlign` when the design has it. Else they keep the alignment of now (`center` for `cover` and `section`, else `left`) |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: a PPTX slide and its preview take the look of cover and section slides and the title alignment.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-slide-layout.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-78-draw-the-slide-layout-on-pptx-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { inspectPptx, PptxFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]
const slideLayout = {
  titleAlign: 'center',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
}
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const catalog = createDesignCatalog([system('ds-layout', { frame, slideLayout })])
const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}
const context = layoutId => ({
  design: resolveDesign({ designSystem: { id: 'ds-layout', version: 1 } }, catalog),
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
const build = async layoutId => adapter.build(adapter.context(context(layoutId)).starter, context(layoutId))
const svgOf = payload => Buffer.from(payload.dataUrl.split(',')[1], 'base64').toString('utf8')

test('A cover slide has the background and the text colour of its style, no frame, and a left title', async () => {
  const built = await build('cover')
  const [xml] = (await inspectPptx(built.bytes)).slideXml
  assert.ok(xml.includes('<a:srgbClr val="1D262B"/>'))
  assert.equal(xml.includes('prst="ellipse"'), false)
  const svg = svgOf(built.previewPayload)
  assert.ok(svg.includes('fill="#1D262B"'))
  assert.match(svg, /<text[^>]*text-anchor="start"[^>]*fill="#FFFFFF">.*Brand deck/)
  const read = svgOf(adapter.readPreview({ bytes: new Uint8Array(), ...context('cover') }))
  assert.ok(read.includes('fill="#1D262B"'))
})

test('A content slide keeps the frame and centres its title', async () => {
  const built = await build('title-body')
  const [xml] = (await inspectPptx(built.bytes)).slideXml
  assert.ok(xml.includes('prst="ellipse"'))
  assert.match(svgOf(built.previewPayload), /<text[^>]*text-anchor="middle"[^>]*>.*Agenda/)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-slide-layout.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/pptx/tests/pptx-slide-layout.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/pptx/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 72. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
