# Task 88 Report: Draw the new frame on HTML slides

Read this file to learn the result of Task 88, which draws the empty fill, the opacity, the stroke and the gradient on HTML slides.

## Files changed

- `packages/presentation/design/src/slide-frame.ts`: `frameSvg` writes `fill="none"`, ` opacity`, ` stroke` and ` stroke-width`.
- `packages/presentation/html/src/policy.ts`: `backgroundRule` puts the frame over the colour or the gradient `linear-gradient(135deg,var(--color-background),<gradient>)`.
- Test `packages/presentation/html/tests/html-frame-style.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not compare a screenshot of a slide with a gradient.
