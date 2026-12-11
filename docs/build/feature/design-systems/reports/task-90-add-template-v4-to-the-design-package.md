# Task 90 Report: Add template v4 to the design package

Read this file to learn the result of Task 90, which adds the template v4 with seven new layouts to the design package.

## Files changed

- `packages/presentation/design/src/index.ts`: `templateV4` with `agenda`, `cards`, `big-number`, `timeline`, `quote`, `table` and `closing`, and the capacity checks of each layout.
- `packages/presentation/design/src/contracts.ts`, `packages/contracts/src/deck.ts`, `outline-validation.ts`: the layout ids.
- `packages/presentation/html/src/index.ts`, `policy.ts`, `packages/presentation/deck/src/deck-generation.ts`, `apps/host/src/modules/deck/generation/generation-prompts.ts`: the checks of v3 are `>= 3`. The build accepts version 4.
- Test `packages/presentation/design/tests/template-v4.test.mjs`, in `test:layouts`.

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

- Task 94 makes v4 the default. The test of this task expected v3 as the default, so Task 94 changed it (see the report of Task 94).
- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The capacity values come from the plan. No model run shows that they fit real content.
