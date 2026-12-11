# Task 91 Report: Draw agenda, cards, big-number and closing in HTML

Read this file to learn the result of Task 91, which draws agenda, cards, big-number and closing on HTML slides.

## Files changed

- `packages/presentation/html/src/controlled-template.ts`: the CSS of the four layouts in `styleV4`, and the layout ids of the starter. Only a slide of v4 gets `styleV4`.
- `packages/presentation/html/src/index.ts`: `build` accepts the template version 4.
- Test `packages/presentation/html/tests/html-template-v4.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 42`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- Step 4: `build` threw `FORMAT_TEMPLATE_UNAVAILABLE` because it accepted only versions 1 to 3. Fix: accept version 4.
- Step 4: the CSS of v4 was in the CSS of v3, and `html-slide-layout.test.mjs` found `text-align:center` on a v3 slide. Fix: `styleV4` only for version 4 and later.
- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not take a screenshot of each new layout.
