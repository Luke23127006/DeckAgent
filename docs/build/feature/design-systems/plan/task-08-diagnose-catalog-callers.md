# Task 8: Diagnose the catalog callers

Read this file to learn the steps of Task 8, which records each caller in the deck brief path that must get the Host catalog.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/index.ts` (the functions `listDesignSystems` and `resolveDesign`)
- `packages/presentation/deck/src/brief-store.ts` (the function `validateBriefDraft` and the class `BriefStorage`)
- `packages/presentation/deck/src/interview.ts` (the constant `questions` and the exported functions)

**Files:**
- Change, then restore in the same task: `packages/presentation/design/src/index.ts`
- Create: no file other than the report.

**Interfaces:**
- Uses, from `@deckagent/design`: `listDesignSystems(catalog: DesignCatalog = builtInDesignCatalog)` and `resolveDesign(value: unknown = {}, catalog: DesignCatalog = builtInDesignCatalog)`.
- Produces: the report tables `Callers`, `Compile errors`, `Constructions` and `Name displays`. Revision 2 of the plan uses them.

**STOP when:** `cmp -s /tmp/deckagent-task-08-index.ts packages/presentation/design/src/index.ts` does not exit with code 0 at the end of Step 3.

**Forbidden:** Do not change a file in a way that stays after the task. Do not fix a caller. Do not use `git checkout` or `git restore`, because the changes of earlier tasks are not committed.

- [x] **Step 1: Record the callers in production code**

Run: `git grep -n -E "\b(validateBriefDraft|interviewState|skipInterview|resolveDesign|listDesignSystems)\(" -- apps/host/src packages/presentation/deck/src packages/presentation/html/src`

Expected: PASS. Exit code 0 and one or more lines. FAIL: no line.

Read each line and the function or the method that contains it. Write the table `Callers` with the columns `File | Containing symbol | Called function | Layer`. Use this table for `Layer`:

| Signal | Layer |
| --- | --- |
| The path starts with `apps/host/src/` | `Host` |
| The path starts with `packages/presentation/` | `Package` |
| No row matches | Write `unknown` and add the line to `Open items` in the report. |

- [x] **Step 2: Record the compile errors without a default catalog**

Run: `cp packages/presentation/design/src/index.ts /tmp/deckagent-task-08-index.ts`
Expected: exit code 0.

In `packages/presentation/design/src/index.ts`, delete the default value `= builtInDesignCatalog` from the parameter `catalog` of `listDesignSystems` and of `resolveDesign`. Do not change other text.

Run: `corepack pnpm@11.28.5 exec tsc -b`
Expected: an exit code that is not 0, and one or more lines that contain `error TS`. FAIL: exit code 0.

Write the table `Compile errors` with the columns `File | Line text | Containing symbol`. Write one row for each line that contains `error TS`.

- [x] **Step 3: Restore the file**

Run: `cp /tmp/deckagent-task-08-index.ts packages/presentation/design/src/index.ts && cmp -s /tmp/deckagent-task-08-index.ts packages/presentation/design/src/index.ts`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 4: Record where the Host makes the deck and brief storage**

Run: `git grep -n -E "new BriefStorage\(|new DeckStore\(|createDeckStore\(|new DeckService\(" -- apps/host/src packages/presentation/deck/src`

Expected: PASS. Exit code 0 and one or more lines. FAIL: no line.

Write the table `Constructions` with the columns `File | Created object | Containing function | When`. Use this table for `When`:

| Signal | When |
| --- | --- |
| The containing function is `startLocalWeb`, or a function that only `startLocalWeb` calls | `startup` |
| The containing function runs for an HTTP request or a run | `per operation` |
| No row matches | Write `unknown` and add the line to `Open items` in the report. |

- [x] **Step 5: Record where the design system choices and names show**

Run: `git grep -n -E "Which Design System|designSystemNames|catalog: \{ designSystems" -- apps/host/src apps/web/src packages/presentation/deck/src`

Expected: PASS. Exit code 0 and one or more lines. FAIL: no line.

Write the table `Name displays` with the columns `File | Line text | Shows to`. Use this table for `Shows to`:

| Signal | Shows to |
| --- | --- |
| The path starts with `apps/web/src/` | `user` |
| The line is in a prompt or in the interview questions | `model` |
| No row matches | Write `unknown` and add the line to `Open items` in the report. |

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
