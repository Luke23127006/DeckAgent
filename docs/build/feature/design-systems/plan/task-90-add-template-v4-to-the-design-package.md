# Task 90: Add template v4 to the design package

Read this file to learn the steps of Task 90, which adds the template HTML Basic v4 with 7 more layouts.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/index.ts` (the constants `template`, `templateV2`, `templateV3`, the functions `selectedTemplate`, `findCompatibleLayouts`, `reviewLayouts`)
- `packages/presentation/design/src/contracts.ts` (the interface `Layout`)
- `packages/contracts/src/deck.ts` (the property `layoutId`), `packages/contracts/src/outline-validation.ts` (the schema `layoutIssueSchema`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/index.ts`, `packages/presentation/design/src/contracts.ts`
- Change: `packages/contracts/src/deck.ts`, `packages/contracts/src/outline-validation.ts`
- Change: `package.json` (the script `test:layouts`)
- Test: `packages/presentation/design/tests/template-v4.test.mjs`

**Interfaces:**
- Produces: `Layout['id']` adds `'agenda' | 'cards' | 'big-number' | 'timeline' | 'quote' | 'table' | 'closing'`. `{ id: 'html-basic', version: 4 }` selects v4. `selectedTemplate(undefined)` still returns v3: a later task makes v4 the default.

**STOP when:** The build fails in a file that is not in the `Files` block.

**Forbidden:** Change a capacity of a layout of v1, v2 or v3.

## Layouts of v4

v4 has each layout of v3 with the capacity of v3, then these layouts in this order. `n` is the length in characters.

| Layout | contentKinds | capacity | Fits when |
| --- | --- | --- | --- |
| `agenda` | `bullets` | `title: 80, minBullets: 2, maxBullets: 6, bullet: 60` | One `bullets` block, 2 to 6 items, each item n ≤ 60 |
| `cards` | `columns` | `title: 80, minColumns: 2, maxColumns: 3, minBullets: 1, maxBullets: 3, bullet: 90` | One `columns` block, 2 to 3 columns, each column 1 to 3 bullets, each bullet n ≤ 90. The first bullet of a column is the card title |
| `big-number` | `metrics`, `source-note` | `title: 80, minMetrics: 1, maxMetrics: 1, value: 12, label: 120, note: 160` | One `metrics` block with 1 item, value n ≤ 12, label n ≤ 120, and 0 or 1 `source-note` with n ≤ 160 |
| `timeline` | `metrics` | `title: 80, minMetrics: 3, maxMetrics: 5, value: 16, label: 70` | One `metrics` block with 3 to 5 items, value n ≤ 16 (the date), label n ≤ 70 (the event) |
| `quote` | `lead`, `source-note` | `title: 80, lead: 220, note: 80` | 1 `lead` with n ≤ 220 (the quote) and 0 or 1 `source-note` with n ≤ 80 (the speaker) |
| `table` | `columns` | `title: 80, minColumns: 2, maxColumns: 4, minBullets: 3, maxBullets: 6, bullet: 40` | One `columns` block, 2 to 4 columns, all columns with the same count of bullets, 3 to 6, each bullet n ≤ 40. The first bullet of a column is the column heading |
| `closing` | `subtitle` | `title: 80, subtitle: 160` | 0 or 1 `subtitle` with n ≤ 160 |

## Other rules

| Item | Rule |
| --- | --- |
| Version checks | Each check `version === 3` or `version < 3` in `findCompatibleLayouts` and `reviewLayouts` uses `version >= 3` or `version < 3`, so v4 has the checks of v3 |
| New branches | Each new layout has its own branch before the last `return` of `findCompatibleLayouts`. The last `return` stays for `image-text` and `image-pair` |
| Field paths of `reviewLayouts` | No change: the new layouts use the block kinds and the capacity keys `bullet`, `value`, `label`, `note`, `lead`, `subtitle` that it checks now |
| Layout id lists | `packages/contracts/src/deck.ts` and the enum of `layoutIssueSchema` add the 7 ids in the order of the table |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: the template HTML Basic v4 has 7 more layouts, and each new layout takes only the content that fits it.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/template-v4.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V3) and the table `Layouts of v4` of
 * docs/build/feature/design-systems/plan/task-90-add-template-v4-to-the-design-package.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findCompatibleLayouts } from '@deckagent/design'

const v3 = { id: 'html-basic', version: 3 }
const v4 = { id: 'html-basic', version: 4 }
const ids = (plan, ref = v4) => findCompatibleLayouts(plan, ref).candidates.map(layout => layout.id)
const fits = (plan, id) => ids(plan).includes(id)
const column = (...bullets) => ({ bullets })
const metric = (value, label) => ({ value, label })

test('v4 keeps the layouts of v3 first, and v3 stays the default', () => {
  const plan = { title: 'Plan', blocks: [{ kind: 'bullets', items: ['Scope', 'Budget'] }] }
  assert.deepEqual(ids(plan), ['title-body', 'agenda'])
  assert.deepEqual(ids(plan, v3), ['title-body'])
  assert.deepEqual(ids(plan, undefined), ['title-body'])
})

test('agenda, cards and table check counts and lengths', () => {
  assert.equal(fits({ title: 'T', blocks: [{ kind: 'bullets', items: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }] }, 'agenda'), false)
  const cards = { kind: 'columns', columns: [column('Fast', 'Ships in days'), column('Safe', 'Local data'), column('Open', 'Plain files')] }
  assert.equal(fits({ title: 'T', blocks: [cards] }, 'cards'), true)
  const table = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', '9 USD')] }
  assert.equal(fits({ title: 'T', blocks: [table] }, 'table'), true)
  const uneven = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', '9 USD', '19 USD')] }
  assert.equal(fits({ title: 'T', blocks: [uneven] }, 'table'), false)
  const long = { kind: 'columns', columns: [column('Plan', 'Free', 'Pro'), column('Price', '0', 'x'.repeat(41))] }
  assert.equal(fits({ title: 'T', blocks: [long] }, 'table'), false)
})

test('big-number takes one metric and timeline takes 3 to 5', () => {
  const one = { kind: 'metrics', items: [metric('42%', 'More users')] }
  assert.equal(fits({ title: 'T', blocks: [one, { kind: 'source-note', text: 'Survey 2026' }] }, 'big-number'), true)
  assert.equal(fits({ title: 'T', blocks: [one] }, 'timeline'), false)
  const three = { kind: 'metrics', items: [metric('2024', 'Idea'), metric('2025', 'Pilot'), metric('2026', 'Launch')] }
  assert.equal(fits({ title: 'T', blocks: [three] }, 'timeline'), true)
  assert.equal(fits({ title: 'T', blocks: [three] }, 'big-number'), false)
})

test('quote and closing take their text kinds', () => {
  const quote = [{ kind: 'lead', text: 'Make it simple.' }, { kind: 'source-note', text: 'A teacher' }]
  assert.equal(fits({ title: 'T', blocks: quote }, 'quote'), true)
  assert.equal(fits({ title: 'T', blocks: [{ kind: 'lead', text: 'x'.repeat(221) }] }, 'quote'), false)
  assert.equal(fits({ title: 'Thank you', blocks: [{ kind: 'subtitle', text: 'Questions?' }] }, 'closing'), true)
  assert.equal(fits({ title: 'Thank you', blocks: [] }, 'closing'), true)
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/template-v4.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the tables of this task**

Add `packages/presentation/design/tests/template-v4.test.mjs` to the end of the script `test:layouts` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/design/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
