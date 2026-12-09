# Task 32 Report: Record the Revision 5 decisions and the baseline

Read this file to learn the result of Task 32, which recorded the brand file rules of Revision 5 and the fail counts before Revision 5.

## Files changed

- `docs/UCs/design-systems.md`: the new rows BR-017.V3, BR-017.V4, BR-017.V5, FR-099.d and FR-099.e. The row `GAP-01` has the decision `BR-017.V3, BR-017.V4, BR-017.V5` and the status `Closed`. The sentence that named OQ-032 as not decided is gone.
- `docs/open-questions.md`: the row OQ-032 moved from `## Use cases` to the end of `## Resolved & Dropped`, with the status `Resolved`.
- `docs/build/feature/design-systems/plan/README.md`, `plan/task-32-record-revision-5-decisions.md`, `reports/README.md`: status and index.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "BR-017\.V[345]\|FR-099\.[de]" docs/UCs/design-systems.md` | 0 | `6` |
| `grep -c "oq-032" docs/open-questions.md` | 0 | `1` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `510 file(s) checked, 0 error(s)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `test:web` (run 1, full suite) | 1 | `Tests 1 failed \| 146 passed (147)` |
| `vitest run tests/background-control.test.tsx` (alone) | 0 | `Tests 2 passed (2)` |
| `test:web` (run 2, full suite) | 0 | `Tests 147 passed (147)` |

The failure of run 1: `background-control.test.tsx > saves only the backdrop with the version it read, and marks the saved choice` (`aria-pressed` was not `true`, 1806 ms). It passed alone and in run 2.

## Fail counts before Revision 5

| Command | Exit code | Fail count |
| --- | --- | --- |
| `test:deck-review` | 0 | 0 |
| `test:generation-publication` | 0 | 0 |
| `test:layouts` | 0 | 0 |
| `test:local-foundation` | 0 | 0 |
| `test:local-web` | 0 | 0 |
| `test:direct-edit` | 0 | 0 |
| `test:design-systems` | 0 | 0 |
| `test:web` | 0 (run 2) | 147 passed |

## STOP and retry

- Step 4: `test:web` run 1 exited with 1 (the flaky test above). Retry: run 2 exited with 0. No other STOP.

## What the commands do not prove

- The test `saves only the backdrop with the version it read ...` is flaky under load. Together with `AppRoutes renders shell routes and shows missing chat notice` (Task 23), it can fail in a full run.
- The tests do not check the Vietnamese wording of the new rows.
