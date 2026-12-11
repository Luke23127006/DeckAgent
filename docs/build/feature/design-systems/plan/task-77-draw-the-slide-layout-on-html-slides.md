# Task 77: Draw the slide layout on HTML slides

Read this file to learn the steps of Task 77, which draws the slide layout on HTML slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/policy.ts` (the functions `compileArtifact`, `frameRule`, `logoRule`)
- `packages/presentation/html/src/index.ts` (the call of `compileArtifact`)
- `packages/presentation/html/tests/html-frame.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/html/src/policy.ts`, `packages/presentation/html/src/index.ts`
- Change: `packages/presentation/html/tests/html-logo.test.mjs` (the four expected strings with `var(--space-unit)*4`)
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/html/tests/html-slide-layout.test.mjs`

**Interfaces:**
- Uses: `designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot` of `@deckagent/design`.
- Produces: `compileArtifact(source, design, assets, allowedOverrides?, logo?, layoutId?: string)`.

**STOP when:** Task protocol only

**Forbidden:** Change the structure of the controlled template in `packages/presentation/html/src/controlled-template.ts`.

## Rules

| Item | Rule |
| --- | --- |
| Look | `compileArtifact` checks the source with `design`, as now. It takes the theme variables, the frame and the title alignment from `look = layoutId ? designForLayout(design, layoutId) : design` |
| Margin | The `:root` rule gets `--slide-margin:<m>px` after the theme variables. `<m>` is `look.slideLayout.margin`, else `space.unit × 4`. The `body` rule has `padding:var(--slide-margin)` in place of `padding:calc(var(--space-unit)*4)`. `logoRule` uses `var(--slide-margin)` in place of each `var(--space-unit)*4`, and keeps each `calc(`. In `html-logo.test.mjs`, the four expected strings get the same change |
| Title alignment | When `look.slideLayout.titleAlign` is `center`: the rule `section.da3-slide h1,section.da3-slide .da3-words{text-align:center;align-self:center}` after the theme rules. Else no rule |
| Call | `HtmlFormatAdapter.build` gives `input.layoutId` as `layoutId` |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: an HTML slide takes the margin, the title alignment and the look of its kind from the slide layout.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-slide-layout.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V10) and the rules table of
 * docs/build/feature/design-systems/plan/task-77-draw-the-slide-layout-on-html-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const neutral = builtInDesignCatalog.designSystems[0]
const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]
const slideLayout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
}
const system = (id, extra) => ({ id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const catalog = createDesignCatalog([system('ds-layout', { frame, slideLayout }), system('ds-plain', {})])
const documents = {
  cover: { title: 'Brand deck', nodes: [{ id: 'sub', kind: 'subtitle', text: 'Results and next steps' }] },
  'title-body': { title: 'Agenda', nodes: [{ id: 'body', kind: 'bullets', items: ['Scope', 'Plan'] }] },
}
const context = (sid, layoutId) => ({
  design: resolveDesign({ designSystem: { id: sid, version: 1 }, template: { id: 'html-basic', version: 3 } }, catalog),
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const html = new HtmlFormatAdapter()
const build = async (sid, layoutId) =>
  new TextDecoder().decode((await html.build(html.context(context(sid, layoutId)).starter, context(sid, layoutId))).bytes)

test('A cover slide takes the colours, the alignment and no frame from its style', async () => {
  const cover = await build('ds-layout', 'cover')
  assert.ok(cover.includes('--color-background:#1D262B'))
  assert.ok(cover.includes('--color-text:#FFFFFF'))
  assert.ok(cover.includes('--slide-margin:58px'))
  assert.ok(cover.includes('section.da3-slide h1,section.da3-slide .da3-words{text-align:center;align-self:center}'))
  assert.ok(cover.includes('body{padding:var(--slide-margin)}'))
  assert.equal(cover.includes('image/svg+xml'), false)
})

test('A content slide keeps the theme and the frame, and a plain design keeps a margin of 32 px', async () => {
  const content = await build('ds-layout', 'title-body')
  assert.ok(content.includes(`--color-background:${neutral.theme['color.background']}`))
  assert.ok(content.includes('--slide-margin:58px'))
  assert.ok(content.includes('image/svg+xml'))
  assert.equal(content.includes('text-align:center'), false)
  const plain = await build('ds-plain', 'cover')
  assert.ok(plain.includes('--slide-margin:32px'))
  assert.equal(plain.includes('text-align:center'), false)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-slide-layout.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/html/tests/html-slide-layout.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/html/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 72. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
