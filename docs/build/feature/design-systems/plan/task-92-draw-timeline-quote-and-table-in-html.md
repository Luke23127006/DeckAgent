# Task 92: Draw timeline, quote and table in HTML

Read this file to learn the steps of Task 92, which draws the layouts `timeline`, `quote` and `table` of the template v4 on HTML slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/controlled-template.ts` (the constant `style`, the functions `node`, `controlledStarter`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/html/src/controlled-template.ts`
- Change: `package.json` (the script `test:layouts`)
- Test: `packages/presentation/html/tests/html-template-v4-more.test.mjs`

**Interfaces:**
- Uses: the template `{ id: 'html-basic', version: 4 }` of `@deckagent/design`. The function `controlledStarter(input: FormatContext, validate?: boolean): string` accepts the 7 layouts of v4.
- Produces: `node(n: SlideNode, allowBoxOverrides: boolean, layoutId: string): string`.

**STOP when:** The layout check of the HTML build rejects a slide of the test.

**Forbidden:** Change the markup or the CSS of a layout of v3, or of `agenda`, `cards`, `big-number`, `closing`.

## Rules

| Item | Rule |
| --- | --- |
| Markup of `timeline` | `<div class="da3-composition da3-words">${words}</div>` |
| Markup of `quote` | `<div class="da3-words">${words}</div>` |
| Markup of `table` | `<div class="da3-composition">${words}</div>` |
| Columns node of `table` | The class is `da3-column-grid da3-rows-<count of bullets of the first column>`. For other layouts the class stays `da3-column-grid` |
| CSS | Add the lines of the next block to the end of the constant `style`. The slide CSS check accepts only the properties of `geometry` in `policy.ts` and theme roles for colours, fonts, font sizes and line heights. `display:block` on `li` removes the list marker |

```css
.da3-timeline .da3-metric-grid{grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:16px}
.da3-timeline .da3-metric{min-height:0;padding:24px 0 0;background-color:transparent;border-width:4px 0 0;border-color:var(--color-accent);border-radius:0;justify-content:flex-start;gap:12px}
.da3-quote{display:flex;flex-direction:column;justify-content:center;gap:32px}
.da3-quote .da3-lead{font-family:var(--font-heading);font-size:var(--type-display);padding-left:32px;border-width:0 0 0 6px;border-style:solid;border-color:var(--color-accent)}
.da3-quote .da3-note{font-size:var(--type-body)}
.da3-table .da3-column-grid{grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0;align-content:center}
.da3-rows-3{grid-template-rows:repeat(3,auto)}
.da3-rows-4{grid-template-rows:repeat(4,auto)}
.da3-rows-5{grid-template-rows:repeat(5,auto)}
.da3-rows-6{grid-template-rows:repeat(6,auto)}
.da3-table .da3-column-grid ul{padding:0;gap:0;display:grid;grid-row:1 / -1;grid-template-rows:subgrid}
.da3-table li{display:block;padding:12px 16px;border-width:0 0 1px;border-style:solid;border-color:var(--color-border)}
.da3-table li:first-child{font-weight:700;background-color:var(--color-accent);color:var(--color-onAccent)}
```

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: HTML slides on the template v4 draw timeline, quote and table, and pass the layout check.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4-more.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-92-draw-timeline-quote-and-table-in-html.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const ref = version => ({ designSystem: { id: 'deckagent-neutral', version: 1 }, template: { id: 'html-basic', version } })
const table = {
  id: 'c',
  kind: 'columns',
  columns: [{ bullets: ['Plan', 'Free', 'Pro'] }, { bullets: ['Price', '0', '9 USD'] }],
}
const documents = {
  timeline: {
    title: 'Roadmap',
    nodes: [{ id: 'm', kind: 'metrics', items: [{ value: '2024', label: 'Idea' }, { value: '2025', label: 'Pilot' }, { value: '2026', label: 'Launch' }] }],
  },
  quote: {
    title: 'What users say',
    nodes: [
      { id: 'l', kind: 'lead', text: 'It saves me an hour each day.' },
      { id: 'n', kind: 'source-note', text: 'A teacher' },
    ],
  },
  table: { title: 'Plans', nodes: [table] },
}
const context = layoutId => ({
  design: resolveDesign(ref(4), builtInDesignCatalog),
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const html = new HtmlFormatAdapter()
const build = async layoutId =>
  new TextDecoder().decode((await html.build(html.context(context(layoutId)).starter, context(layoutId))).bytes)

for (const layoutId of Object.keys(documents))
  test(`A ${layoutId} slide on v4 has its classes`, async () => {
    assert.ok((await build(layoutId)).includes(`class="da3-slide da3-${layoutId} da3-plan-${layoutId}"`))
  })

test('A table has the row class of its columns', async () => {
  const page = await build('table')
  assert.ok(page.includes('<div class="da3-column-grid da3-rows-3" data-node-id="c">'))
  assert.ok(page.includes('.da3-table li:first-child{font-weight:700;'))
})

test('A quote and a timeline have their CSS', async () => {
  assert.ok((await build('quote')).includes('.da3-quote .da3-lead{'))
  assert.ok((await build('timeline')).includes('.da3-timeline .da3-metric{'))
})
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4-more.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add `packages/presentation/html/tests/html-template-v4-more.test.mjs` to the end of the script `test:layouts` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/html/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
