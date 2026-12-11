# Task 91: Draw agenda, cards, big-number and closing in HTML

Read this file to learn the steps of Task 91, which lets HTML slides use the template v4 and draws the layouts `agenda`, `cards`, `big-number` and `closing`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/controlled-template.ts` (the constant `style`, the functions `node`, `controlledStarter`)
- `packages/presentation/html/src/index.ts` (the method `context`)
- `packages/presentation/html/src/policy.ts` (the constant `layoutPolicy` in `materializeArtifact`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/html/src/controlled-template.ts`, `packages/presentation/html/src/index.ts`, `packages/presentation/html/src/policy.ts`
- Change: `package.json` (the script `test:layouts`)
- Test: `packages/presentation/html/tests/html-template-v4.test.mjs`

**Interfaces:**
- Uses: the template `{ id: 'html-basic', version: 4 }` of `@deckagent/design`, with the layouts of v3 and `agenda`, `cards`, `big-number`, `timeline`, `quote`, `table`, `closing`.

**STOP when:** The layout check of the HTML build rejects a slide of the test.

**Forbidden:** Change the markup or the CSS of a layout of v3.

## Rules

| Item | Rule |
| --- | --- |
| Version | Each check `template.version === 3` in `index.ts` and `policy.ts` becomes `template.version >= 3`. A v4 slide has the meta `html-layout-v3` |
| Layout list | The list `layouts` of `controlledStarter` adds the 7 layouts of v4 |
| Markup of `agenda` | `<div class="da3-composition"><div class="da3-words">${words}</div></div>` |
| Markup of `cards` | `<div class="da3-composition">${words}</div>` |
| Markup of `big-number` | `<div class="da3-composition da3-words">${words}</div>` |
| Markup of `closing` | `<div class="da3-words">${words}</div>` |
| CSS | Add the lines of the next block to the end of the constant `style`. The slide CSS check accepts only the properties of `geometry` in `policy.ts` and theme roles for colours, fonts, font sizes and line heights. `display:block` on `li` removes the list marker |

```css
.da3-closing{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:32px}
.da3-closing h1{max-width:1080px}
.da3-agenda ul{padding-left:0;gap:20px}
.da3-agenda li{display:block;padding-left:20px;font-size:var(--type-heading);border-width:0 0 0 6px;border-style:solid;border-color:var(--color-accent)}
.da3-cards .da3-column-grid{grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:32px}
.da3-cards .da3-column-grid ul{padding:32px;gap:12px;background-color:var(--color-surface);border-width:1px;border-style:solid;border-color:var(--color-border);border-radius:16px}
.da3-cards li{display:block;padding-left:0}
.da3-cards li:first-child{font-family:var(--font-heading);font-size:var(--type-heading);font-weight:700;color:var(--color-accent)}
.da3-big-number .da3-metric{min-height:0;padding:0;background-color:transparent;border-width:0}
.da3-big-number .da3-metric strong{font-size:var(--type-display)}
.da3-big-number .da3-metric p{font-size:var(--type-heading)}
```

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: HTML slides on the template v4 draw agenda, cards, big-number and closing, and pass the layout check.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-91-draw-agenda-cards-big-number-and-closing-in-html.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '../lib/index.js'

const design = resolveDesign(
  { designSystem: { id: 'deckagent-neutral', version: 1 }, template: { id: 'html-basic', version: 4 } },
  builtInDesignCatalog,
)
const documents = {
  agenda: { title: 'Agenda', nodes: [{ id: 'b', kind: 'bullets', items: ['Problem', 'Solution', 'Ask'] }] },
  cards: {
    title: 'Why us',
    nodes: [{ id: 'c', kind: 'columns', columns: [{ bullets: ['Fast', 'Ships in days'] }, { bullets: ['Safe', 'Local data'] }] }],
  },
  'big-number': {
    title: 'Growth',
    nodes: [
      { id: 'm', kind: 'metrics', items: [{ value: '42%', label: 'More users each month' }] },
      { id: 'n', kind: 'source-note', text: 'Survey 2026' },
    ],
  },
  closing: { title: 'Thank you', nodes: [{ id: 's', kind: 'subtitle', text: 'Questions?' }] },
}
const context = layoutId => ({
  design,
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, layoutIntent: layoutId, provenance: [], ...documents[layoutId] },
  assets: [],
})
const html = new HtmlFormatAdapter()
const build = async layoutId =>
  new TextDecoder().decode((await html.build(html.context(context(layoutId)).starter, context(layoutId))).bytes)

for (const layoutId of Object.keys(documents))
  test(`A ${layoutId} slide on v4 has its classes and the layout policy`, async () => {
    const page = await build(layoutId)
    assert.ok(page.includes(`class="da3-slide da3-${layoutId} da3-plan-${layoutId}"`))
    assert.ok(page.includes('<meta name="deckagent-layout-policy" content="html-layout-v3">'))
  })

test('Cards, big-number and closing have their CSS', async () => {
  assert.ok((await build('cards')).includes('.da3-cards li:first-child{'))
  assert.ok((await build('big-number')).includes('.da3-big-number .da3-metric strong{font-size:var(--type-display)}'))
  assert.ok((await build('closing')).includes('<div class="da3-words"><p class="da3-text" data-node-id="s">Questions?</p></div>'))
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-template-v4.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add `packages/presentation/html/tests/html-template-v4.test.mjs` to the end of the script `test:layouts` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/html/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
