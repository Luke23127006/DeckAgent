# Task 110: Remove the deck kind of design systems

Read this file to learn the steps of Task 110, which removes the deck kind of a design system and 10 built-in design systems.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rows `BR-017.V11`, `BR-017.V13`, `FR-096.i`, `FR-144`, `FR-144.e`)
- `packages/presentation/design/src/index.ts` (the constants `system`, `builtInDesignCatalog` and the function `validDesignSystem`)
- `packages/presentation/deck/src/brief-store.ts` (the function `withDeckKind`) and `packages/presentation/deck/src/interview.ts` (the design system question)
- `apps/web/src/pages/design-systems/design-systems-page.tsx` (the library body)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Remove: `packages/presentation/design/src/built-in-design-systems.ts`, `packages/presentation/design/tests/built-in-design-systems.test.mjs`, `apps/host/tests/deck-kinds.test.mjs`, `packages/presentation/deck/tests/interview-deck-kind.test.mjs` (the last two test the deck kinds, which Task 111 removes)
- Change: `packages/presentation/deck/src/brief-store.ts`, `packages/presentation/deck/src/interview.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts`, `apps/host/src/modules/design-systems/design-systems.service.ts`, `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`, `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/text.ts`
- Change: `package.json` (remove the four removed test files from each `test:` script)
- Change: each other test file that the commands of Step 1 list

**Interfaces:**
- Removes: `DesignSystemDeckKind` and each `deckKind` of a design system view, a proposal start and a proposal view (contracts). `DesignSystem.deckKind`, `kindDesignSystems`, `deckKindOf` (design). `withDeckKind` (deck).
- Produces: `builtInDesignCatalog.designSystems` has one item: `deckagent-neutral`, version 1.
- Keeps: `DeckKind`, `deckKinds`, `BriefDraft.deckKind` and the interview topic `deck-kind`. Task 111 removes them.

**STOP when:** A test case needs a change that the decision table of Step 1 does not give.

**Forbidden:** Remove `deckKinds`, `DeckKind` or the interview topic `deck-kind`.

- [x] **Step 1: Sort the test cases**

Run: `git grep -n -E "deckKind|kindDesignSystems|deckKindNames|withKind|kindLabel|text\.kinds|Pitching" -- "*.test.mjs" "*.test.ts" "*.test.tsx"`

Run: `git grep -n -E "pitch-minimal|pitch-bold|pitch-playful|lecture-calm|lecture-kids|student-report|student-creative|student-heritage|business-corporate|business-green|designSystems\.length|toHaveLength\(11\)" -- "*.test.mjs" "*.test.ts" "*.test.tsx"`

Expected: exit code 0 for each command. Read each line and the test case around it. Skip the four test files of `Remove`. Write the table `Test cases` with the columns `File | Test name | Action`. Use this table:

| Signal | Action |
| --- | --- |
| The test name or an assertion checks the deck kind of a design system or of its setup or library card | `Remove the case` |
| The test name or an assertion checks the deck kind that the Host takes from a design system | `Remove the case` |
| The case expects 11 built-in design systems or a list with a removed id | `Expect the list with deckagent-neutral only` |
| The case uses a removed id only as the selected design system of another behavior | `Use deckagent-neutral, version 1` |
| The case expects the entry of the last built-in design system of a catalog | `Expect the entry of deckagent-neutral` |
| The case reads the frame, the slide layout or the theme of a removed built-in from the catalog | `Add a custom design system with id ds-test and the same values to the test catalog with createDesignCatalog, and use it` |
| The case checks the deck kind of the Brief or of the interview question (Task 111 owns it) | `Keep` |
| No row matches | Add the line to `Open items` in the report. Do not change it. |

- [x] **Step 2: Remove the code**

Remove each item of `Interfaces: Removes` and each use of it. Also do these changes:
- `builtInDesignCatalog` is `immutable({ designSystems: [system] })`. `validDesignSystem` does not allow the key `deckKind`.
- `interview.ts`: the design system question lists each design system of the catalog in catalog order. It does not filter by `deckKind`.
- `brief-store.ts`: `validateBriefDraft` returns the draft without `withDeckKind`.
- `brief-prompts.ts`: an entry of `catalog.designSystems` has no `deckKind`.
- `design-system-setup.tsx`: remove `KindChoice`, `startList`, the state `kind` and its radio group. The start list shows each design system of `props.designSystems`.
- `design-systems-page.tsx`: remove `kindIds` and `withKindName`. The built-in section shows each built-in design system in one grid. The card meta is `text.builtInMeta` or `text.saved(...)`.
- `text.ts`: remove `deckKindNames`, `withKind`, `kindLabel` and `kinds`. Change `15 theme values` to `17 theme values` in the two texts that have it (BR-017.V1 has 17 roles).

Then do the actions of the table `Test cases`.

- [x] **Step 3: Check that no name stays**

Run: `git grep -n -E "kindDesignSystems|deckKindOf|withDeckKind|DesignSystemDeckKind|deckKindNames|withKind\b|kindLabel|15 theme values" -- apps packages package.json`
Expected: no line.

Run: `git grep -n -E "pitch-minimal|lecture-calm|student-report|business-green|built-in-design-systems" -- apps packages package.json ":!packages/presentation/deck/src/schema.ts"`
Expected: no line, or only lines of test files that the table `Test cases` gives `Keep`.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:ui-style`
Expected: exit code 0.

Run: `node --test packages/contracts/tests/*.test.mjs packages/presentation/design/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs apps/host/tests/design-system*.test.mjs apps/host/tests/outline-*.test.mjs`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`
Expected: `ℹ fail 0` and `Tests  N passed (N)`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the table `Test cases`.
