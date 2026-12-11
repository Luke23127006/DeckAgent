# Task 93: Draw the v4 layouts in PPTX

Read this file to learn the steps of Task 93, which lets PPTX slides use the 7 layouts of the template v4.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/pptx/src/layout-solver.ts` (the constant `SUPPORTED_PPTX_LAYOUTS`, the function `solvePptxSlide`)
- `packages/presentation/pptx/tests/pptx-slide-layout.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/pptx/src/layout-solver.ts`
- Change: `package.json` (the script `test:layouts`)
- Test: `packages/presentation/pptx/tests/pptx-template-v4.test.mjs`

**Interfaces:**
- Uses: the layout ids `agenda`, `cards`, `big-number`, `timeline`, `quote`, `table`, `closing` of the template `{ id: 'html-basic', version: 4 }`. The cover style of the design system applies to `closing` through `designForLayout`.

**STOP when:** Task protocol only

**Forbidden:** Change the placement of a layout of v3.

## Rules

| Item | Rule |
| --- | --- |
| Supported layouts | `SUPPORTED_PPTX_LAYOUTS` adds the 7 layouts in the order of the `Interfaces` block |
| `closing` | It is a centred hero slide, as `cover`: the title box, the title size and the default alignment of `cover` |
| `big-number` | The value of the metric has the font size `theme['type.display']`, as the HTML slide has |
| Other new layouts | They use the placement of their block kinds: `bullets` for `agenda`, `columns` for `cards` and `table`, `metrics` for `timeline`, `lead` and `source-note` for `quote` |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: PPTX slides draw the 7 layouts of the template v4.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-93-draw-the-v4-layouts-in-pptx.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, resolveDesign } from '@deckagent/design'
import { inspectPptx, PptxFormatAdapter } from '../lib/index.js'

const design = resolveDesign(
  { designSystem: { id: 'deckagent-neutral', version: 1 }, template: { id: 'html-basic', version: 4 } },
  builtInDesignCatalog,
)
const metric = (value, label) => ({ value, label })
const documents = {
  agenda: [{ id: 'b', kind: 'bullets', items: ['Problem', 'Solution', 'Ask'] }],
  cards: [{ id: 'c', kind: 'columns', columns: [{ bullets: ['Fast', 'Ships in days'] }, { bullets: ['Safe', 'Local data'] }] }],
  'big-number': [{ id: 'm', kind: 'metrics', items: [metric('42%', 'More users')] }],
  timeline: [{ id: 'm', kind: 'metrics', items: [metric('2024', 'Idea'), metric('2025', 'Pilot'), metric('2026', 'Launch')] }],
  quote: [
    { id: 'l', kind: 'lead', text: 'It saves me an hour each day.' },
    { id: 'n', kind: 'source-note', text: 'A teacher' },
  ],
  table: [{ id: 'c', kind: 'columns', columns: [{ bullets: ['Plan', 'Free', 'Pro'] }, { bullets: ['Price', '0', '9 USD'] }] }],
  closing: [{ id: 's', kind: 'subtitle', text: 'Questions?' }],
}
const context = layoutId => ({
  design,
  layoutId,
  document: { schemaVersion: 1, slideId: `slide-${layoutId}`, title: 'Deck title', layoutIntent: layoutId, nodes: documents[layoutId], provenance: [] },
  assets: [],
})
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
const build = async layoutId => adapter.build(adapter.context(context(layoutId)).starter, context(layoutId))

for (const layoutId of Object.keys(documents))
  test(`A ${layoutId} slide builds with its title`, async () => {
    const [xml] = (await inspectPptx((await build(layoutId)).bytes)).slideXml
    assert.ok(xml.includes('Deck title'))
  })

test('A closing slide has the title size of a cover slide', async () => {
  const firstSize = xml => xml.match(/sz="(\d+)"/)[1]
  const [closing] = (await inspectPptx((await build('closing')).bytes)).slideXml
  const cover = { ...context('closing'), layoutId: 'cover', document: { ...context('closing').document, layoutIntent: 'cover' } }
  const [coverXml] = (await inspectPptx((await adapter.build(adapter.context(cover).starter, cover)).bytes)).slideXml
  assert.equal(firstSize(closing), firstSize(coverXml))
})

test('A big-number slide has a value at the display size', async () => {
  const [xml] = (await inspectPptx((await build('big-number')).bytes)).slideXml
  assert.ok(xml.includes(`sz="${Math.round(design.theme['type.display'] * 0.75 * 100)}"`))
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-template-v4.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/pptx/tests/pptx-template-v4.test.mjs` to the end of the script `test:layouts` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/pptx/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
