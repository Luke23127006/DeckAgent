# Task 99 Report: Show the deck kind and the content in the setup

Read this file to learn the result of Task 99, which shows the deck kind and the content in the setup of a design system.

## Files changed

- `apps/web/src/pages/design-systems/design-system-setup.tsx`: the radio group `Deck kind`, the start list of the kind, the textarea `Content you want to present`, the start body, and the review lines.
- `apps/web/src/text.ts`: the texts of the rules table.
- `apps/web/tests/design-system-setup.test.tsx`: the two tests of the task.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- The commands do not take a screenshot of the new controls.
