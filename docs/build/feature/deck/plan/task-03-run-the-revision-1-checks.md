# Task 3: Run the Revision 1 checks

Read this file to learn the steps of Task 3, which runs the tests and the static checks of Revision 1.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`

**Files:**
- No file of the product changes.

**Interfaces:** none

**STOP when:** A command gives a fail count larger than 0 or an exit code that is not 0. Record the failure lines, and do not change code.

**Forbidden:** Change a file of `apps/`, `packages/`, `e2e/` or `scripts/`.

- [x] **Step 1: Build and run the static checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0.

- [x] **Step 2: Run the test suites**

Run each command with `export TEMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" TMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp"` first:

- `corepack pnpm@11.28.5 test:deck-review`
- `corepack pnpm@11.28.5 test:design-systems`
- `corepack pnpm@11.28.5 test:local-foundation`
- `corepack pnpm@11.28.5 test:generation-publication`
- `corepack pnpm@11.28.5 test:direct-edit`

Expected: each command gives `ℹ fail 0`.

Write the table `Revision 1 checks` with the columns `Command | Exit code | Summary line`.

- [x] **Step 3: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
