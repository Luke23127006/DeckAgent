# Task 89 Report: Draw the new frame on PPTX slides

Read this file to learn the result of Task 89, which draws the empty fill, the opacity and the stroke on PPTX slides.

## Files changed

- `packages/presentation/pptx/src/index.ts`: a shape without a fill has no `fill` option, so pptxgenjs writes `<a:noFill/>`. `transparency` is `round((1 - opacity) * 100)`. The line width is px × 0.75.
- Test `packages/presentation/pptx/tests/pptx-frame-style.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- Step 4: `fill: { type: 'none' }` wrote no fill element and the test failed. pptxgenjs writes `<a:noFill/>` only when the `fill` option is absent. Fix: leave out the `fill` option.
- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The PPTX background is one colour. A gradient of a style is not in the PPTX.
- The commands do not open the file in PowerPoint.
