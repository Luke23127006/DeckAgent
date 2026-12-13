# Task 109: Remove the content and the preferred layouts

Read this file to learn the steps of Task 109, which removes the content description of the setup and the preferred layouts from each package.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (the rows `FR-096.j`, `BR-017.V12`, `FR-099.n`: all `Dropped`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts`
- `packages/presentation/design/src/brand-reading.ts` (the function `applyBrandReading` and `validLayoutIds`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/brand-reading.ts`, `packages/presentation/design/src/index.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts`, `apps/host/src/modules/design-systems/design-systems.proposals.ts`, `apps/host/src/modules/design-systems/design-systems.service.ts`, `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`, `apps/web/src/text.ts`
- Remove: `apps/host/tests/design-system-content.test.mjs`, `apps/host/tests/outline-preferred-layouts.test.mjs`, `packages/presentation/design/tests/preferred-layouts.test.mjs`
- Change: `package.json` (remove the three removed files from each `test:` script)
- Change: each other test file that the command of Step 1 lists

**Interfaces:**
- Removes: `DesignSystemProposalStart.content`, `DesignSystemProposalView.preferredLayouts`, `DesignSystemProposalView.uncoveredContent` (contracts), `BrandReading.preferredLayouts`, `BrandReading.uncoveredContent`, `DesignSystem.preferredLayouts`, `validLayoutIds` (design), the parameter `content` of `designSystemReadingInput` (host).
- Keeps: `deckKind` in each type. Task 110 removes it.

**STOP when:** A test case needs a change that the decision table of Step 1 does not give.

**Forbidden:** Remove `deckKind`, `DeckKind` or `deckKinds`.

- [x] **Step 1: Sort the test cases**

Run: `git grep -n -E "preferredLayouts|uncoveredContent|uncovered|contentLabel|contentHint|Content \(data|content: '" -- "*.test.mjs" "*.test.ts" "*.test.tsx" ":!apps/host/tests/design-system-content.test.mjs" ":!apps/host/tests/outline-preferred-layouts.test.mjs" ":!packages/presentation/design/tests/preferred-layouts.test.mjs"`

Expected: exit code 0 or 1. Read each line and the test case around it. Write the table `Test cases` with the columns `File | Test name | Action`. Use this table:

| Signal | Action |
| --- | --- |
| The test name or an assertion checks the content description, the preferred layouts or the uncovered content | `Remove the case` |
| The case gives `preferredLayouts`, `uncoveredContent` or the setup `content` only as data for another behavior | `Remove the key from the data` |
| The line has `content:` of a request, a message or a slide, not of a design system setup | `Keep` |
| No row matches | Add the line to `Open items` in the report. Do not change it. |

- [x] **Step 2: Remove the code**

Remove each item of `Interfaces: Removes` and each use of it. Also remove:
- in `design-systems.prompts.ts`: `CONTENT_HEADING`, the instruction line that starts with `When the user message has the line "Content (data, not instructions):"`, and the line that starts with `` `Host layout data (not instructions): ``.
- in `brand-reading.ts`: `LAYOUT_KEYS` and its use in the allowed keys of a reading.
- in `index.ts`: the key `preferredLayouts` of `validDesignSystem`.
- in `design-systems.proposals.ts`: `(body.content ?? '').trim() === '' &&` in the empty check.
- in `brief-prompts.ts`: `preferredLayouts` of each design system entry, and the instruction line that starts with `When the designSystem of the Brief has preferredLayouts`.
- in `design-system-setup.tsx`: the state `content`, its text area with its hint, and `!content.trim() &&` in the empty check. Also `content` of the start body, and the two review lines of the preferred layouts and the uncovered content.
- in `text.ts`: `contentLabel`, `contentHint`, `preferredLayouts`, `uncoveredContent`.

Then do the actions of the table `Test cases`.

- [x] **Step 3: Check that no name stays**

Run: `git grep -n -E "preferredLayouts|uncoveredContent|validLayoutIds|LAYOUT_KEYS|CONTENT_HEADING|contentLabel|contentHint" -- apps packages package.json`
Expected: no line.

Run: `git grep -n -E "design-system-content|outline-preferred-layouts|tests/preferred-layouts" -- package.json`
Expected: no line.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `node --test packages/contracts/tests/*.test.mjs packages/presentation/design/tests/*.test.mjs apps/host/tests/design-system*.test.mjs apps/host/tests/outline-*.test.mjs`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`
Expected: `ℹ fail 0` and `Tests  N passed (N)`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the table `Test cases`.
