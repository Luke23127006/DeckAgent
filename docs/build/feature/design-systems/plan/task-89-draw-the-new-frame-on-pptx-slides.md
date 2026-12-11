# Task 89: Draw the new frame on PPTX slides

Read this file to learn the steps of Task 89, which draws the new shapes on PPTX slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/pptx/src/index.ts` (the method `build` and the constant `FRAME_SHAPES`)
- `packages/presentation/pptx/tests/pptx-frame.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/pptx/src/index.ts` (the method `build`)
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/pptx/tests/pptx-frame-style.test.mjs`

**Interfaces:**
- Uses: `FrameShape = { kind; x; y; width; height; fill: string | null; opacity?: number; stroke?: { color: string; width: number } }`. `designForLayout(design, layoutId)` gives the frame of the slide kind. The preview uses `frameSvg`, which draws the new keys.

**STOP when:** The XML of PptxGenJS for a fill with transparency, or for a line, does not contain the strings of the test. The cause is the version of PptxGenJS. Write the XML that PptxGenJS writes in the report.

**Forbidden:** Change the XML of a shape that has a fill, no opacity and no stroke.

## Rules

| Item | Rule |
| --- | --- |
| `fill` colour | `fill: { color: <colour without #> }`. With `opacity`, add `transparency: Math.round((1 - opacity) * 100)` |
| `fill: null` | `fill: { type: 'none' }` |
| `stroke` | `line: { color: <colour without #>, width: stroke.width * 0.75 }`. The width of PptxGenJS is in points, and 1 px is 0.75 pt |
| No `stroke` | `line: { type: 'none' }`, as now |
| Gradient | PPTX has no gradient. The slide background is the `background` of the style, as now |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: PPTX slides draw shapes with opacity, a stroke or no fill, and a gradient style has a flat background.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-frame-style.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-89-draw-the-new-frame-on-pptx-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { inspectPptx, PptxFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const ring = { kind: 'ellipse', x: 0.5, y: 0, width: 0.5, height: 1, fill: null, stroke: { color: '#C6F432', width: 2 } }
const blob = { kind: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, fill: '#FFFFFF', opacity: 0.15 }
const cover = { background: '#7C3AED', text: '#FFFFFF', align: 'center', frame: [blob], gradient: '#C026D3' }
const system = { id: 'ds-style', version: 1, name: 'Style', theme: neutral.theme, rules: [], brandAssets: [], frame: [ring], slideLayout: { cover } }
const catalog = createDesignCatalog([system])

const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}
const context = layoutId => ({
  design: resolveDesign({ designSystem: { id: 'ds-style', version: 1 } }, catalog),
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
const xmlOf = async layoutId => {
  const built = await adapter.build(adapter.context(context(layoutId)).starter, context(layoutId))
  return (await inspectPptx(built.bytes)).slideXml[0]
}

test('A shape with opacity has a fill with alpha', async () => {
  const xml = await xmlOf('cover')
  assert.ok(xml.includes('<a:alpha val="15000"/>'))
})

test('A cover with a gradient has the flat background of its style', async () => {
  const xml = await xmlOf('cover')
  assert.ok(xml.includes('<a:srgbClr val="7C3AED"/>'))
  assert.equal(xml.includes('C026D3'), false)
})

test('A shape with a stroke and no fill has a line and no fill', async () => {
  const xml = await xmlOf('title-body')
  assert.match(xml, /prst="ellipse"[\s\S]*?<a:noFill\/>[\s\S]*?<a:ln w="19050"[^>]*>[\s\S]*?<a:srgbClr val="C6F432"\/>/)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-frame-style.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/pptx/tests/pptx-frame-style.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/pptx/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
