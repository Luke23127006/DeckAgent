# Task 104 Report: Record the Revision 12 decisions

Read this file to learn the result of Task 104, which records the decisions of Revision 12 in the use cases and measures the baseline.

## Files changed

- `docs/UCs/design-systems.md`: BR-017.V11, BR-017.V12, FR-096.i, FR-096.j, FR-099.n and FR-144.e changed to `Dropped`. BR-017.V13 and FR-106.c added.
- `docs/UCs/deck.md`: BR-018.V3, FR-008.d and FR-021.m changed to `Dropped`. BR-018.V4, FR-145 and FR-145.b added.

The user approved the agent-proposed rows FR-106.c and FR-145.b on 2026-12-13 before the task ran. So their status is `Confirmed`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 check:docs` (Step 3) | 0 | `0 error(s)` |

## Baseline

| Command | Exit code | Fail count |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | 0 |
| `corepack pnpm@11.28.5 lint` | 0 | 0 |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 0 (`tests 156`) |
| `corepack pnpm@11.28.5 test:layouts` | 0 | 0 (`tests 42`) |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | 0 (`tests 31`) |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | 0 (`tests 72`) |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | 0 (`Tests 181 passed (181)`) |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | 0 (`tests 16`) |
| `corepack pnpm@11.28.5 check:docs` | 1 | 1: the report of Task 105 had no link in `reports/README.md` at that time. The run after the link gives 0 |

## STOP and retry

none

## What the commands do not prove

- `check:docs` checks the form of the rows, not that the dropped rows and the new rows agree with each other.
- The baseline ran on the code before Revision 12, with the use cases of this task.
