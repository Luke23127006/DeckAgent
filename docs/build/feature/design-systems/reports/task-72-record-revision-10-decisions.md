# Task 72 Report: Record the Revision 10 decisions

Read this file to learn the result of Task 72, which records the Revision 10 rules in UC-010 and the fail counts before Revision 10.

## Files changed

- `docs/UCs/design-systems.md`: BR-017 changed. BR-017.V10, FR-096.h, FR-099.k, FR-099.l and FR-144.d added.
- `plan/task-72-record-revision-10-decisions.md` and `plan/task-83-show-the-frame-on-library-cards.md`: the ID `FR-093.h` changed to `FR-144.d`. See the retries.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "^\| (BR-017\.V10\|FR-096\.h\|FR-099\.k\|FR-099\.l\|FR-144\.d) " docs/UCs/design-systems.md` | 0 | `5` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## Baseline

| Command | Exit code | Fail count |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | 0 |
| `corepack pnpm@11.28.5 lint` | 0 | 0 |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 0 (`tests 107`) |
| `corepack pnpm@11.28.5 test:layouts` | 0 | 0 (`tests 10`) |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | 0 (`tests 31`) |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | 0 (`tests 72`) |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | 0 (`Tests  168 passed (168)`) |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 |

## STOP and retries

- Step 1: the plan named the library card row `FR-093.h`. `FR-093` is in `docs/UCs/deck.md` (the design system of a deck), and `FR-093.h` is there already. The library cards are FR-144 in `docs/UCs/design-systems.md`, so the row is `FR-144.d`. The plan files of Tasks 72 and 83 use the new ID.
- No other STOP or retry.

## What the commands do not prove

- The rows of UC-010 are text. No command checks that the code obeys them.
