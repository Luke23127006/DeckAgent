# Task 87 Report: Extend the frame and the slide kind style

Read this file to learn the result of Task 87, which extends the frame shape and the slide kind style.

## Files changed

- `packages/presentation/design/src/contracts.ts`, `index.ts`: `FrameShape.fill` can be `null` with a stroke, `opacity` 0.05 to 1, `stroke` 1 to 8 px. `SlideKindStyle.frame` is a boolean or a list, `gradient` and `numbered` (section only). The text has a contrast of 4.5 or more with the background and the gradient. `slideKindStyle(design, layoutId)`: `closing` takes the cover style.
- `packages/contracts/src/design-systems.ts`, `design-system-validation.ts`: the same fields.
- `packages/presentation/pptx/src/index.ts`, `apps/web/src/components/design-sample.tsx`: an empty fill draws no fill.
- Test `packages/presentation/design/tests/frame-style-data.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not show a real sample PPTX with a stroke shape. The reading of a sample file still gives filled shapes only.
