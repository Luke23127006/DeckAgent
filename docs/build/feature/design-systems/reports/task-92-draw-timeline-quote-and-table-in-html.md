# Task 92 Report: Draw timeline, quote and table in HTML

Read this file to learn the result of Task 92, which draws timeline, quote and table on HTML slides.

## Files changed

- `packages/presentation/html/src/controlled-template.ts`: the CSS of the three layouts in `styleV4`. `node(n, allowBoxOverrides, layoutId)` gives the grid of a table the class `da3-rows-N`.
- Test `packages/presentation/html/tests/html-template-v4-more.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- Step 2: the test code of the plan had one `})` too many, a syntax error. Fix: removed it in the test and in the task file.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not take a screenshot of each new layout.
