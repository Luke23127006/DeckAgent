# Task 69: Draw the frame on HTML slides

Read this file to learn the steps of Task 69, which draws the slide frame behind the content of each HTML slide.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/slide-frame.ts`
- `packages/presentation/html/src/policy.ts` (the functions `compileArtifact` and `logoRule`)
- `packages/presentation/html/tests/html-logo.test.mjs`
- `e2e/deck-design-change.test.mjs` (the test `A generated deck changes to a custom design system over HTTP`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/slide-frame.ts` (add `frameSvg`)
- Change: `packages/presentation/design/src/index.ts` (the export lists)
- Change: `packages/presentation/html/src/policy.ts` (the function `compileArtifact`)
- Create: `packages/presentation/html/tests/html-frame.test.mjs`
- Change: `package.json` (the script `test:design-systems`)
- Change: `e2e/deck-design-change.test.mjs` (the test `A generated deck changes to a custom design system over HTTP`)

**Interfaces:**
- Uses: `FrameShape` and `DesignSnapshot.frame?: readonly FrameShape[]` from `@deckagent/design`
- Produces: `frameSvg(frame: readonly FrameShape[]): string`, exported from `@deckagent/design`

**STOP when:** Task protocol only

**Forbidden:** Change `controlled-template.ts` or `layout-inspection.ts`.

## Rules

| Item | Rule |
| --- | --- |
| SVG | `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">`, the shapes in frame order, `</svg>`. No other space |
| Numbers | A box value in px is the fraction × 1280 for `x` and `width`, × 720 for `y` and `height`. Each written number is `String(Number(value.toFixed(2)))` |
| `rect` | `<rect x="X" y="Y" width="W" height="H" fill="F"/>` |
| `roundRect` | `<rect x="X" y="Y" width="W" height="H" rx="R" fill="F"/>`, where R is `min(W, H) × 0.16667` |
| `ellipse` | `<ellipse cx="X + W/2" cy="Y + H/2" rx="W/2" ry="H/2" fill="F"/>` |
| CSS | When `design.frame` is present, `compileArtifact` adds `body{background:url(data:image/svg+xml;base64,<base64 of the SVG>) 0 0/1280px 720px no-repeat,var(--color-background)}` right after the theme rules and before the logo rule. Without a frame the output does not change |

- [ ] **Step 1: Write the failing test `packages/presentation/html/tests/html-frame.test.mjs`**

```js
/**
 * Tests: the HTML slide draws the frame of its design snapshot behind the content, as one background layer.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-099.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-69-draw-the-frame-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, frameSvg, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [
  { kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' },
  { kind: 'rect', x: 0, y: 0.95, width: 1, height: 0.05, fill: '#7AB800' },
  { kind: 'roundRect', x: 0.1, y: 0.1, width: 0.2, height: 0.1, fill: '#FFFFFF' },
]
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">' +
  '<ellipse cx="1280" cy="0" rx="320" ry="180" fill="#E8F6F8"/>' +
  '<rect x="0" y="684" width="1280" height="36" fill="#7AB800"/>' +
  '<rect x="128" y="72" width="256" height="72" rx="12" fill="#FFFFFF"/></svg>'
const rule = `body{background:url(data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}) 0 0/1280px 720px no-repeat,var(--color-background)}`
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const catalog = createDesignCatalog([system('ds-frame', { frame }), system('ds-plain', {})])
const document = {
  schemaVersion: 1,
  slideId: 'slide-frame',
  title: 'Environment',
  layoutIntent: 'title-body',
  nodes: [{ id: 'body', kind: 'bullets', items: ['Forest'] }],
  provenance: [],
}
const context = sid => ({
  design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 3 } }, catalog),
  layoutId: 'title-body',
  document,
  assets: [],
})
const html = new HtmlFormatAdapter()
const build = async sid =>
  new TextDecoder().decode((await html.build(html.context(context(sid)).starter, context(sid))).bytes)

test('The frame SVG has each shape in px of the 1280 x 720 slide', () => {
  assert.equal(frameSvg(frame), svg)
})

test('A slide with a frame passes the layout check and has the same elements', async () => {
  const framed = await build('ds-frame')
  const plain = await build('ds-plain')
  assert.ok(framed.includes(rule))
  assert.equal(framed.replace(rule, ''), plain)
  assert.equal(plain.includes('image/svg+xml'), false)
  assert.ok(html.read(new TextEncoder().encode(framed), []).includes(rule))
})
```

- [ ] **Step 2: Put a frame on the custom design system of the deck change test**

In `e2e/deck-design-change.test.mjs`, in the test `A generated deck changes to a custom design system over HTTP`, seed the row with `payload: JSON.stringify({ ...JSON.parse(acmePayload), frame })`, where `const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#FFF4EC' }]` is at the top of the test. After the line `assert.equal(changed.data.checked.slides, 2)`, add `assert.deepEqual(changed.data.deck.design.frame, frame)`. Add `BR-017.V9` to the Expected values source line of the top comment.

- [ ] **Step 3: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame.test.mjs e2e/deck-design-change.test.mjs`
Expected: FAIL. The output contains `frameSvg`.

- [ ] **Step 4: Implement `frameSvg` and the CSS rule**

Obey the rules table of this task.

- [ ] **Step 5: Add the test to `test:design-systems`**

Append ` packages/presentation/html/tests/html-frame.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 6: Run the tests**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-frame.test.mjs e2e/deck-design-change.test.mjs && node --test "packages/presentation/html/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The first `node --test` output contains `ℹ fail 0`. The other test commands have the fail counts of the report of Task 63. Each other command exits with code 0.

- [ ] **Step 7: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
