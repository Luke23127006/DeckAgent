# Task 95: Add the deck kinds

Read this file to learn the steps of Task 95, which adds the deck kinds to the Brief, the design systems and the instructions.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/contracts.ts` (the interface `DesignSystem`), `packages/presentation/design/src/index.ts` (the function `validDesignSystem`)
- `packages/presentation/deck/src/brief.ts` (the Brief schema and `decodeBriefDraft`), `packages/presentation/deck/src/brief-contracts.ts` (the interface `BriefDraft`)
- `packages/contracts/src/brief.ts`, `packages/contracts/src/brief-validation.ts` (the Brief type and schema)
- `apps/host/src/modules/deck/brief/brief-prompts.ts` (the functions `buildDeckWorkflowContext`, `buildDeckInstructions`)
- `apps/host/tests/outline-slide-kinds.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Change: `packages/presentation/deck/src/brief.ts`, `packages/presentation/deck/src/brief-contracts.ts`
- Change: `packages/contracts/src/brief.ts`, `packages/contracts/src/brief-validation.ts`
- Change: `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `apps/host/tests/deck-kinds.test.mjs`

**Interfaces:**
- Produces: `export type DeckKind = 'pitch' | 'lecture' | 'student' | 'business'` and `export const deckKinds: readonly { readonly id: DeckKind; readonly name: string; readonly outlineParts: readonly string[] }[]` in `@deckagent/design`. `DesignSystem.deckKind?: DeckKind`. `BriefDraft.deckKind?: DeckKind`.

**STOP when:** Task protocol only

**Forbidden:** Change the rules of `designSystemMatch` for words that name a design system.

## Deck kinds

| id | name | outlineParts |
| --- | --- | --- |
| `pitch` | `Pitching` | `Problem`, `Solution`, `Market`, `Product`, `Business model`, `Traction`, `Competition`, `Team`, `Ask` |
| `lecture` | `Lecture` | `Learning objectives`, `What you already know`, `Key concepts`, `Worked examples`, `Practice`, `Summary`, `Next lesson` |
| `student` | `Student report` | `Introduction`, `Objectives`, `Method`, `Results`, `Discussion`, `Conclusion`, `References` |
| `business` | `Business report` | `Executive summary`, `Context`, `Results`, `Analysis`, `Risks`, `Plan`, `Decisions needed` |

## Rules

| Item | Rule |
| --- | --- |
| Design system | `deckKind` is optional. A value that is not one of the 4 ids makes the design system not valid |
| Brief schemas | `deckKind` is an optional enum of the 4 ids in the deck schema and in the contracts schema. The deck schema describes it with `The kind of the deck from the topic of the request: pitch, lecture, student or business. Omit it for another kind.` |
| Context | Each entry of `catalog.designSystems` adds `deckKind` when the design system has one. `catalog.deckKinds` is `deckKinds` |
| Instructions | `buildDeckInstructions` adds the two sentences of the test after the sentence that starts with `When the words of the user name or describe a design system` |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: the Brief and a design system have a deck kind, and the instructions use it for the suggestion and the outline.
 * Environment: the built packages and Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/deck-kinds.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-008.d, FR-021.m) and the tables of
 * docs/build/feature/design-systems/plan/task-95-add-the-deck-kinds.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeBriefDraft } from '@deckagent/deck'
import { builtInDesignCatalog, createDesignCatalog, deckKinds } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]
const system = extra => ({ id: 'ds-kind', version: 1, name: 'Kind', theme: neutral.theme, rules: [], brandAssets: [], ...extra })
const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }
const review = { staged: undefined, outline: undefined, previousReviews: undefined, resumeImages: false, imageReview: undefined }

test('The deck kinds have their outline parts', () => {
  assert.deepEqual(deckKinds.map(kind => kind.id), ['pitch', 'lecture', 'student', 'business'])
  assert.equal(deckKinds[0].outlineParts.at(-1), 'Ask')
  assert.equal(deckKinds[3].outlineParts[0], 'Executive summary')
})

test('A design system takes a known deck kind only', () => {
  assert.doesNotThrow(() => createDesignCatalog([system({ deckKind: 'pitch' })]))
  assert.throws(() => createDesignCatalog([system({ deckKind: 'party' })]), { code: 'DESIGN_CATALOG_INVALID' })
})

test('The Brief takes a known deck kind only', () => {
  assert.equal(decodeBriefDraft({ ...brief(), deckKind: 'lecture' }).deckKind, 'lecture')
  assert.throws(() => decodeBriefDraft({ ...brief(), deckKind: 'party' }), { code: 'BRIEF_INVALID' })
})

test('The context names the deck kind of each design system and the deck kinds', () => {
  const catalog = createDesignCatalog([system({ deckKind: 'pitch' })])
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  assert.deepEqual(context.catalog.designSystems.find(entry => entry.id === 'ds-kind'), { id: 'ds-kind', version: 1, name: 'Kind', deckKind: 'pitch' })
  assert.deepEqual(context.catalog.deckKinds, deckKinds)
})

test('The instructions suggest a design system and plan the parts from the deck kind', () => {
  const text = buildDeckInstructions({})
  assert.ok(
    text.includes(
      'Set deckKind when the topic of the request is a pitch, a lecture, a student report or a business report. When the words of the user do not name or describe a design system of catalog.designSystems and deckKind is set, set designSystemMatch to the first entry of catalog.designSystems with that deckKind, and copy into quote the exact words of the user that show the kind.',
    ),
  )
  assert.ok(
    text.includes(
      'When deckKind is set, plan the main parts of the outline in the order of the outlineParts of that kind in catalog.deckKinds; leave out a part that the sources do not support, and keep each part that the user asks for.',
    ),
  )
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/deck-kinds.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the tables of this task**

Add `apps/host/tests/deck-kinds.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/deck-kinds.test.mjs apps/host/tests/outline-slide-kinds.test.mjs "packages/presentation/deck/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
