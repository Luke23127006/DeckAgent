# Task 111: Remove the deck kind of the interview

Read this file to learn the steps of Task 111, which removes the deck kind of the interview, the Brief and the outline.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/deck.md` (the rows `FR-008.d` and `FR-021.m`: both `Dropped`)
- `packages/presentation/deck/src/interview.ts`
- `packages/presentation/deck/src/brief.ts` (the constant `briefTopics` and the schema `shape`)
- `apps/host/src/modules/deck/brief/brief-prompts.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/contracts/src/brief.ts`, `packages/contracts/src/brief-validation.ts`, `packages/contracts/src/deck-validation.ts`, `packages/contracts/src/request-validation.ts`, `packages/contracts/src/requests.ts`
- Change: `packages/presentation/deck/src/brief.ts`, `packages/presentation/deck/src/brief-contracts.ts`, `packages/presentation/deck/src/interview.ts`
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Change: `apps/host/src/modules/deck/brief/brief-prompts.ts`, `apps/web/src/text.ts`
- Change: each other test file that the command of Step 1 lists

**Interfaces:**
- Removes: the topic `deck-kind` from `AnswerTopic`, `answerTopics`, the answer labels, the brief topics and the interview topics (contracts). `BriefDraft.deckKind` and `deckKind` of the Brief schemas. `DeckKind` and `deckKinds` (design). The `deck-kind` question of the interview (deck). `deckKinds` of the Brief prompt catalog and its two instruction lines (host). The label `'deck-kind'` of the interview topics (web).
- Keeps: `briefContractVersion` stays `brief-v1`.

**STOP when:** A test case needs a change that the decision table of Step 1 does not give.

**Forbidden:** Change the order of the other interview topics.

- [x] **Step 1: Sort the test cases**

Run: `git grep -n -E "deck-kind|deckKind|deckKinds|outlineParts|Pitching|Which kind of deck" -- "*.test.mjs" "*.test.ts" "*.test.tsx" ":!packages/presentation/deck/tests/old-deck-removal.test.mjs" ":!apps/host/tests/design-systems.test.mjs"`

Expected: exit code 0 or 1. Read each line and the test case around it. Write the table `Test cases` with the columns `File | Test name | Action`. Use this table:

| Signal | Action |
| --- | --- |
| The test name or an assertion checks the deck kind question, the deck kind of the Brief or the outline parts of a kind | `Remove the case` |
| An expected list of topics or questions has `deck-kind` | `Remove deck-kind from the expected list` |
| The case gives `deckKind` or a `deck-kind` answer only as data for another behavior | `Remove the key or the answer from the data` |
| No row matches | Add the line to `Open items` in the report. Do not change it. |

- [x] **Step 2: Remove the code**

Remove each item of `Interfaces: Removes` and each use of it. In `brief-prompts.ts`, remove the instruction lines that start with `When selectedAnswers has the topic deck-kind` and `When deckKind is set`. Then do the actions of the table `Test cases`.

- [x] **Step 3: Check that no name stays**

Run: `git grep -n -E "deck-kind|deckKind|DeckKind|deckKinds|outlineParts" -- apps packages ":!packages/presentation/deck/src/schema.ts" ":!apps/host/src/db/settings.migrations.ts" ":!packages/presentation/deck/tests/old-deck-removal.test.mjs" ":!apps/host/tests/design-systems.test.mjs"`
Expected: no line.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `node --test packages/contracts/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs apps/host/tests/outline-*.test.mjs apps/host/tests/brief-*.test.mjs`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:brief-foundation && corepack pnpm@11.28.5 test:outline-workflow && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`
Expected: `ℹ fail 0` and `Tests  N passed (N)`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the table `Test cases`.
