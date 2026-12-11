# Task 94: Use the new layouts in generation and editing

Read this file to learn the steps of Task 94, which makes v4 the default and adds the new layouts to the prompts.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/index.ts` (the functions `selectedTemplate`, `listTemplates`)
- `apps/host/src/modules/deck/brief/brief-prompts.ts` (the function `buildDeckInstructions`)
- `packages/presentation/deck/src/deck-editing.ts` (the function `starterNodesForLayout`)
- `apps/web/src/text.ts` (the object `layouts`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/index.ts`, `apps/host/src/modules/deck/brief/brief-prompts.ts`, `packages/presentation/deck/src/deck-editing.ts`, `apps/web/src/text.ts`
- Change: each test file that the decision table of Step 4 names
- Change: `package.json` (the script `test:layouts`)
- Test: `apps/host/tests/template-v4-default.test.mjs`

**Interfaces:**
- Uses: the layouts `agenda`, `cards`, `big-number`, `timeline`, `quote`, `table`, `closing` of `{ id: 'html-basic', version: 4 }`. `findCompatibleLayouts(plan, templateRef)` of `@deckagent/design`.
- Produces: `export function starterNodesForLayout(layoutIntent: string, title: string): readonly SlideNode[]` in `packages/presentation/deck/src/deck-editing.ts`.

**STOP when:** Task protocol only

**Forbidden:** Change the template of a deck that exists. A stored snapshot keeps its template version.

## Rules

| Item | Rule |
| --- | --- |
| Default | `selectedTemplate(undefined)` returns v4. `listTemplates('html')` returns v4, v3, v2, v1 in this order |
| Instruction | `buildDeckInstructions` adds the sentence of the test after the sentence that starts with `When the designSystem of the Brief has slideKinds` |
| Starter `agenda` | `[{ id: 'n1', kind: 'bullets', items: ['First part', 'Second part'] }]` |
| Starter `cards`, `table` | `[{ id: 'n1', kind: 'columns', columns: [{ bullets: ['Heading', 'Point', 'Point'] }, { bullets: ['Heading', 'Point', 'Point'] }] }]` |
| Starter `big-number` | `[{ id: 'n1', kind: 'metrics', items: [{ value: '0', label: 'Key number' }] }]` |
| Starter `timeline` | `[{ id: 'n1', kind: 'metrics', items: [{ value: 'Step 1', label: 'Event' }, { value: 'Step 2', label: 'Event' }, { value: 'Step 3', label: 'Event' }] }]` |
| Starter `quote` | `[{ id: 'n1', kind: 'lead', text: title }, { id: 'n2', kind: 'source-note', text: 'Speaker' }]` |
| Starter `closing` | `[{ id: 'n1', kind: 'subtitle', text: title }]` |
| Browser names | `agenda: 'Agenda'`, `cards: 'Cards'`, `'big-number': 'Big Number'`, `timeline: 'Timeline'`, `quote: 'Quote'`, `table: 'Table'`, `closing: 'Closing'` |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: the template v4 is the default, the model learns how to fill its new layouts, and each new layout has a starter that fits it.
 * Environment: the built packages and Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/template-v4-default.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the rules table of
 * docs/build/feature/design-systems/plan/task-94-use-the-new-layouts-in-generation-and-editing.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findCompatibleLayouts, listTemplates } from '@deckagent/design'
import { starterNodesForLayout } from '../../../packages/presentation/deck/lib/types/deck-editing.js'
import { buildDeckInstructions } from '../lib/types/modules/deck/brief/brief-prompts.js'

const v4 = { id: 'html-basic', version: 4 }
const added = ['agenda', 'cards', 'big-number', 'timeline', 'quote', 'table', 'closing']

test('v4 is the first template of the catalog', () => {
  assert.deepEqual(listTemplates('html').map(t => t.version), [4, 3, 2, 1])
  assert.deepEqual(findCompatibleLayouts({ title: 'T', blocks: [{ kind: 'subtitle', text: 'S' }] }).candidates.map(l => l.id), ['cover', 'closing'])
})

test('The instructions tell how to fill the new layouts', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'With template version 4: agenda lists 2 to 6 parts; in cards and table the first bullet of each column is the card title or the column heading, and in table all columns have the same count of bullets; big-number has one metric; timeline has 3 to 5 metrics with the date or step as value; quote has the quote as lead and the speaker as source-note; closing is the last slide with one subtitle block.',
    ),
  )
})

for (const layoutId of added)
  test(`The starter of ${layoutId} fits its layout`, () => {
    const nodes = starterNodesForLayout(layoutId, 'New slide')
    const blocks = nodes.map(({ id: _id, ...block }) => block)
    const ids = findCompatibleLayouts({ title: 'New slide', blocks }, v4).candidates.map(l => l.id)
    assert.ok(ids.includes(layoutId))
  })
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/template-v4-default.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `apps/host/tests/template-v4-default.test.mjs` to the end of the script `test:layouts` in `package.json`.

- [x] **Step 4: Run the tests and correct the tests that expect v3 as the default**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`

For each test that fails and did not fail in the report of Task 85, use this table:

| Signal | Action |
| --- | --- |
| The test gets the template without a version, and expects `version: 3` or the layouts of v3 only | Change the expected value to v4 or to the layouts of v4. Write the test in the table `Changed tests` of the report |
| The test compares `listTemplates('html')` with v3, v2, v1 | Add v4 first. Write the test in the table `Changed tests` |
| No row matches | Add the test to the report. Do not change it. STOP |

- [x] **Step 5: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Add the table `Changed tests` with the columns `File | Test | Expected value that changed`.
