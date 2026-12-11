# Task 101 Report: Group the library by deck kind

Read this file to learn the result of Task 101, which groups the built-in design systems of the library by deck kind.

## Files changed

- `apps/web/src/pages/design-systems/design-systems-page.tsx`: the cards without a kind, then an `h4` heading and the cards of each kind. The meta line of a card names its kind.
- `apps/web/src/text.ts`: `deckKindNames` and `withKind`.
- `apps/web/tests/design-systems-library.test.tsx`: the two tests of the task.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `tests 16`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## Screenshots

No screenshot changed. `test:ui-visual` passed without `UPDATE_UI_BASELINE=1`, so the table has no row.

| Name | Different pixels |
| --- | --- |

## STOP and retries

- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The screenshots show the library of the fixture of `e2e/ui-visual.test.mjs`, not a library with custom design systems of each kind.
