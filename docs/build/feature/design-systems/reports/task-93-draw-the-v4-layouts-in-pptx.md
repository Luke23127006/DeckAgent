# Task 93 Report: Draw the v4 layouts in PPTX

Read this file to learn the result of Task 93, which draws the seven layouts of v4 in PPTX.

## Files changed

- `packages/presentation/pptx/src/layout-solver.ts`: `SUPPORTED_PPTX_LAYOUTS` has the seven layouts. The solver centres `closing` as `cover`. The value of `big-number` uses `type.display`.
- Test `packages/presentation/pptx/tests/pptx-template-v4.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not open the file in PowerPoint.
