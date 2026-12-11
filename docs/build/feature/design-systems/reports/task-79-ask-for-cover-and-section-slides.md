# Task 79 Report: Ask for cover and section slides

Read this file to learn the result of Task 79, which asks the outline model for cover and section slides.

## Files changed

- `apps/host/src/modules/deck/brief/brief-prompts.ts`: `slideKinds` in each catalog entry, and the new instruction sentence.
- `apps/host/tests/outline-slide-kinds.test.mjs` (new), `package.json` (`test:design-systems`).
- `plan/task-79-ask-for-cover-and-section-slides.md`: the expected order of the catalog. See the retries.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test apps/host/tests/outline-slide-kinds.test.mjs` (Step 2, the build of Task 72) | 1 | `DesignError: DESIGN_CATALOG_INVALID` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test apps/host/tests/outline-slide-kinds.test.mjs apps/host/tests/deck-run-plan.test.mjs` | 0 | `outline-slide-kinds`: `pass 2`. `deck-run-plan`: `tests 5`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- Step 4, first run of `test:design-systems`: `fail 1` in `Each design system entry names the slide kinds that it styles`. The test expected the custom entries in the order of their IDs. `createDesignCatalog` keeps the input order (`ds-both`, `ds-section`, `ds-margin`). The expected list of the test and of the plan file now has the input order. The code did not change.
- `lint` found `layout-between-declarations` at line 34 of the new test. A blank line was added.

## What the commands do not prove

- The sentence asks the model. No test runs a real model, so the outline can still have no cover or section slide.
