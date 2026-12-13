# Task 116: Check Revision 12

Read this file to learn the steps of Task 116, which runs every test script and compares each failure with the old code.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `package.json` (the `test:` scripts)

**Files:** none. This task changes no source file and no test.

**Interfaces:** none

**STOP when:** A row of the table `Failures` has the class `new`. `test:ui-visual` fails: the user decides if the baselines change.

**Forbidden:** Run `UPDATE_UI_BASELINE=1`. Change a source file or a test.

- [x] **Step 1: Check that no removed name stays**

Run: `git grep -n -E "deckKind|deck-kind|DeckKind|preferredLayouts|uncoveredContent|kindDesignSystems|templateV[123]|styleV4|fallbackAllowed" -- apps packages e2e package.json ":!packages/presentation/deck/src/schema.ts" ":!apps/host/src/db/settings.migrations.ts" ":!packages/presentation/deck/tests/old-deck-removal.test.mjs" ":!apps/host/tests/design-systems.test.mjs"`
Expected: no line.

- [x] **Step 2: Run each test script**

Run: `node -e "const s=require('./package.json').scripts; console.log(Object.keys(s).filter(k => k.startsWith('test:') && !k.includes('live')).join('\n'))"`
Expected: exit code 0 and one or more lines.

Run `corepack pnpm@11.28.5 build`, then each script of the output with `corepack pnpm@11.28.5 <script>`. Add `--maxWorkers=2 --testTimeout=15000` to `test:web`. Write the table `Scripts` with the columns `Script | Exit code | Tests | Fail count`.

- [x] **Step 3: Compare each failure with the code before Revision 12**

When each fail count is 0, write `none` in the table `Failures` and go to Step 4.

Else run: `git worktree add ../deckagent-before-r12 f179cd9 && cd ../deckagent-before-r12 && corepack pnpm@11.28.5 install --frozen-lockfile && corepack pnpm@11.28.5 build`

Expected: exit code 0. In that folder, run each failed test file alone with `node --test <file>`. Write the table `Failures` with the columns `Script | Test file | Test name | Fails before Revision 12 | Class`. Use this table:

| Signal | Class |
| --- | --- |
| The test fails before Revision 12 with the same assertion | `old` |
| The test passes before Revision 12 | `new` |
| The test file does not exist before Revision 12 | `new` |
| No row matches | `unknown`. Add the row to `Open items` in the report. |

Then run from the repository root: `git worktree remove ../deckagent-before-r12 --force`

- [x] **Step 4: Run the document and UI checks**

Run: `corepack pnpm@11.28.5 check:docs && corepack pnpm@11.28.5 check:ui-style`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the tables `Scripts` and `Failures`. When `test:ui-visual` fails, list the names of the changed screenshots.
