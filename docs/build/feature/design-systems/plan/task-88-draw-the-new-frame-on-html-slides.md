# Task 88: Draw the new frame on HTML slides

Read this file to learn the steps of Task 88, which draws the new shapes and the gradient on HTML slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/slide-frame.ts` (the function `frameSvg`)
- `packages/presentation/html/src/policy.ts` (the functions `materializeArtifact`, `frameRule`)
- `packages/presentation/html/tests/html-frame.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/slide-frame.ts` (the function `frameSvg`)
- Change: `packages/presentation/html/src/policy.ts` (the function `materializeArtifact`, the function `frameRule`)
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/html/tests/html-frame-style.test.mjs`

**Interfaces:**
- Uses: `slideKindStyle(design: DesignSnapshot, layoutId: string): SlideKindStyle | undefined` from `@deckagent/design`. `SlideKindStyle.gradient?: string`. `FrameShape.fill: string | null`, `FrameShape.opacity?: number`, `FrameShape.stroke?: { color: string; width: number }`.
- Produces: `frameSvg(frame: readonly FrameShape[]): string` with the attributes of the rules table.

**STOP when:** Task protocol only

**Forbidden:** Change the SVG of a shape that has a fill, no opacity and no stroke. The test `packages/presentation/html/tests/html-frame.test.mjs` must pass without a change.

## Rules

| Item | Rule |
| --- | --- |
| `fill: null` | The SVG shape has `fill="none"` |
| `opacity` | After `fill`, the SVG shape has ` opacity="<value>"`. The value is the number as JavaScript writes it |
| `stroke` | After `fill` and `opacity`, the SVG shape has ` stroke="<color>" stroke-width="<width>"` |
| Gradient and frame | When `slideKindStyle(design, layoutId)?.gradient` is a colour, the body rule is `body{background:url(data:image/svg+xml;base64,<svg>) 0 0/1280px 720px no-repeat,linear-gradient(135deg,var(--color-background),<gradient>)}` |
| Gradient, no frame | The body rule is `body{background:linear-gradient(135deg,var(--color-background),<gradient>)}` |
| No gradient | No change |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: HTML slides draw shapes with opacity, a stroke or no fill, and the gradient of the cover style.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame-style.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-88-draw-the-new-frame-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, frameSvg, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const ring = { kind: 'ellipse', x: 0.5, y: 0, width: 0.5, height: 1, fill: null, stroke: { color: '#C6F432', width: 2 } }
const blob = { kind: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, fill: '#FFFFFF', opacity: 0.15 }
const svgOf = shapes =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">' + shapes + '</svg>'
const ringSvg = '<ellipse cx="960" cy="360" rx="320" ry="360" fill="none" stroke="#C6F432" stroke-width="2"/>'
const blobSvg = '<rect x="0" y="0" width="640" height="360" fill="#FFFFFF" opacity="0.15"/>'

const cover = { background: '#7C3AED', text: '#FFFFFF', align: 'center', frame: [blob], gradient: '#C026D3' }
const section = { background: '#C2410C', text: '#FFFFFF', align: 'left', frame: false, gradient: '#9A3412' }
const system = { id: 'ds-style', version: 1, name: 'Style', theme: neutral.theme, rules: [], brandAssets: [], frame: [ring], slideLayout: { cover, section } }
const catalog = createDesignCatalog([system])

const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results' }] },
  section: { title: 'Market', nodes: [{ id: 'lead', kind: 'lead', text: 'Where we grow' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}
const context = layoutId => ({
  design: resolveDesign({ designSystem: { id: 'ds-style', version: 1 }, template: { id: 'html-basic', version: 3 } }, catalog),
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const html = new HtmlFormatAdapter()
const build = async layoutId =>
  new TextDecoder().decode((await html.build(html.context(context(layoutId)).starter, context(layoutId))).bytes)
const data = svg => Buffer.from(svg).toString('base64')

test('The frame SVG draws opacity, a stroke and no fill', () => {
  assert.equal(frameSvg([ring, blob]), svgOf(ringSvg + blobSvg))
})

test('A cover slide draws its frame on the gradient', async () => {
  const page = await build('cover')
  assert.ok(
    page.includes(
      `body{background:url(data:image/svg+xml;base64,${data(svgOf(blobSvg))}) 0 0/1280px 720px no-repeat,linear-gradient(135deg,var(--color-background),#C026D3)}`,
    ),
  )
})

test('A section slide without a frame has only the gradient', async () => {
  assert.ok((await build('section')).includes('body{background:linear-gradient(135deg,var(--color-background),#9A3412)}'))
})

test('A content slide has the design frame and no gradient', async () => {
  const page = await build('title-body')
  assert.ok(page.includes(data(svgOf(ringSvg))))
  assert.equal(page.includes('linear-gradient'), false)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame-style.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/html/tests/html-frame-style.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/html/tests/*.test.mjs" "packages/presentation/design/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
