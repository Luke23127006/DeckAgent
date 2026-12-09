# Task 40 Report: Record the Revision 6 decisions and the baseline

Read this file to learn the result of Task 40, which records the Revision 6 rules and the fail counts before Revision 6.

## Files changed

- `docs/UCs/design-systems.md`: new rows BR-017.V6 and BR-017.V7, new row FR-099.f, changed rows FR-099.d and FR-099.e, GAP-04 is `Closed` with FR-099.f.
- `docs/open-questions.md`: OQ-035 moved to `Resolved & Dropped`.
- `plan/task-40-*.md`, `plan/task-41-*.md`, `plan/task-42-*.md`: each `node --test <folder>/` became a glob `"<folder>/*.test.mjs"` (see Retries).
- `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `grep -c -E "BR-017\.V[67]\|FR-099\.f" docs/UCs/design-systems.md` | 0 | `4` |
| `grep -c "oq-035" docs/open-questions.md` | 0 | `1` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 526 file(s) checked, 0 error(s) in 0 file(s)` |
| `corepack pnpm@11.28.5 build` | 0 | — |

## Fail counts before Revision 6

| Command | Fail count |
| --- | --- |
| `test:deck-review` | 0 |
| `test:generation-publication` | 0 |
| `test:layouts` | 0 |
| `test:local-foundation` | 0 |
| `test:local-web` | 0 |
| `test:direct-edit` | 2: `meets metadata-only (<= 50 ms) and warm CDP visual commit (<= 600 ms) p95 budgets`, `user-edit returns overflow warnings while strict mode rejects overflow` |
| `test:design-systems` | 0 |
| `test:web` (run 1) | 3 tests in 2 files, each `Test timed out in 5000ms` |
| `test:web` (run 2) | the same 3 tests, each `Test timed out in 5000ms` |
| `test:ui-visual` | exit code 0 (`ℹ fail 0`) |
| `node --test "packages/contracts/tests/*.test.mjs" "packages/presentation/html/tests/*.test.mjs" "packages/presentation/pptx/tests/*.test.mjs" e2e/http-edge.test.mjs` | 0 (73 tests) |

The 3 tests of `test:web` that time out:

- `tests/app-shell-routes.test.tsx` > `AppRoutes renders shell routes and shows missing chat notice`
- `tests/design-system-review.test.tsx` > `shows the source of each value and the rules that are not used, and saves with a free name`
- `tests/design-system-review.test.tsx` > `does not save a proposal with a conflict and goes back to the brand rules`

They time out in both runs. The machine was under load (low memory: Claude Code stopped the background Host because of it). The same files passed alone in Task 39. Later tasks compare with this table.

## STOPs and retries

- Step 4, the last command: `node --test` with folders gives `✖ packages\contracts\tests` on Windows, because Node 22 does not take a folder there. The run used the globs in place of the folders, on the source before Task 41 (the Task 41 source changes were put aside with `git stash` for that run). The plan now uses the globs.

## What the commands do not prove

- The rows of the use case are not checked against code. Tasks 41 to 47 implement them.
- The 3 time outs of `test:web` are not proven to be load only in this run.
