# Task 97: Ask the deck kind in the interview

Read this file to learn the steps of Task 97, which asks the deck kind before the design system question.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/deck/src/interview.ts` (the constant `questions`, the function `interviewState`)
- `packages/presentation/deck/src/brief-contracts.ts` (the constant `briefTopics`)
- `packages/contracts/src/brief-validation.ts`, `packages/contracts/src/deck-validation.ts`, `packages/contracts/src/request-validation.ts`, `packages/contracts/src/requests.ts` (the lists of interview topics, `answerLabels`, the type `AnswerTopic`)
- `apps/web/src/text.ts` (the labels of the interview topics)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/deck/src/interview.ts`, `packages/presentation/deck/src/brief-contracts.ts`
- Change: `packages/contracts/src/brief-validation.ts`, `packages/contracts/src/deck-validation.ts`, `packages/contracts/src/request-validation.ts`, `packages/contracts/src/requests.ts`
- Change: `apps/web/src/text.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/deck/tests/interview-deck-kind.test.mjs`

**Interfaces:**
- Uses: `deckKinds` of `@deckagent/design` with the names `Pitching`, `Lecture`, `Student report`, `Business report`. `BriefDraft.deckKind?: DeckKind`. `DesignSystem.deckKind?: DeckKind`.
- Produces: the interview topic `'deck-kind'`.

**STOP when:** Task protocol only

**Forbidden:** Change the order or the text of another interview question.

## Rules

| Item | Rule |
| --- | --- |
| Topic lists | Each list of interview topics adds `'deck-kind'` just before `'template'`. `AnswerTopic` adds `'deck-kind'`. `answerLabels` and the Browser labels add `'deck-kind': 'Deck kind'` |
| Question | `['deck-kind', 'Which kind of deck do you make?', [...deckKinds.map(kind => kind.name), 'Other']]`, just before the question `template` |
| Known | The interview does not ask `deck-kind` when the Brief has `deckKind` or an answer of the topic `deck-kind` |
| Design system list | When the Brief has `deckKind`, the suggestions of `design-system` are the names of the design systems with that `deckKind`, in catalog order, then `DeckAgent Neutral`. Else they are the names of all design systems. A matched design system stays first, as now |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: the interview asks the deck kind, and the design system question lists the design systems of that kind.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/interview-deck-kind.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-021.m) and the rules table of
 * docs/build/feature/design-systems/plan/task-97-ask-the-deck-kind-in-the-interview.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { interviewState } from '../lib/index.js'
import { brief } from './fixtures/brief.mjs'

const { designSystem: _designSystem, template: _template, ...open } = brief()
const question = (draft, topic) => interviewState(draft, false, builtInDesignCatalog).questions.find(q => q.topic === topic)
const order = draft => interviewState(draft, false, builtInDesignCatalog).questions.map(q => q.topic)

test('The interview asks the deck kind before the template', () => {
  assert.deepEqual(question(open, 'deck-kind').suggestions, ['Pitching', 'Lecture', 'Student report', 'Business report', 'Other'])
  assert.deepEqual(order(open).slice(-3), ['deck-kind', 'template', 'design-system'])
})

test('A selected kind lists its design systems and DeckAgent Neutral', () => {
  const draft = { ...open, deckKind: 'pitch' }
  assert.equal(question(draft, 'deck-kind'), undefined)
  assert.deepEqual(question(draft, 'design-system').suggestions, ['Pitch Minimal', 'Pitch Bold Dark', 'Pitch Playful', 'DeckAgent Neutral'])
})

test('A skipped kind lists each design system', () => {
  const draft = { ...open, answers: [{ topic: 'deck-kind', value: 'Skipped by user' }] }
  assert.equal(question(draft, 'deck-kind'), undefined)
  assert.equal(question(draft, 'design-system').suggestions.length, builtInDesignCatalog.designSystems.length)
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/interview-deck-kind.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `packages/presentation/deck/tests/interview-deck-kind.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and correct the tests that list the interview questions**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/deck/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`

For each test that fails and did not fail in the report of Task 85, use this table:

| Signal | Action |
| --- | --- |
| The test compares the full list or the count of the interview questions or topics | Add `deck-kind` before `template` in the expected value. Write the test in the table `Changed tests` |
| No row matches | Add the test to the report. Do not change it. STOP |

- [x] **Step 5: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Add the table `Changed tests` with the columns `File | Test | Expected value that changed`.
