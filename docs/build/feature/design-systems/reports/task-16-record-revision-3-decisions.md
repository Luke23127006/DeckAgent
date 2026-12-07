# Task 16 Report: Record the Revision 3 decisions and the baseline

Read this file to learn the result of Task 16, which checked the rebase and recorded the Revision 3 rules and fail counts.

## Files changed

- `docs/UCs/deck.md`: new rows FR-021.l, FR-093.f and FR-093.g. FR-093.g records the choice of the product owner: a slide with a layout warning commits, as an exception of FR-092.
- `docs/UCs/design-systems.md`: new rows FR-144 and FR-144.b after FR-135.c.
- `plan/task-16-record-revision-3-decisions.md`: the first command of Step 1 checks `git ls-files packages/host/contracts`, not the folder. The folder still holds the ignored `lib/` and `node_modules/` of the old build, and git tracks no file in it.
- `plan/README.md`: the row of Task 16, and one Global Constraint about the temp folder (see the table below).

## Base

The agent rebased `feat/design-systems` onto `origin/main` `081f787` (PR #117 and PR #120) before this task. The person approved this step. The branch `backup/design-systems-pre-r3-rebase` holds the commits before the rebase.

| Commit | Conflicts and resolution |
| --- | --- |
| R1 `8c9f1b3` | `CHANGELOG.md`: kept the list of `main` and added the R1 line. `docs/build/README.md`: added the row of the plan, removed the row of `debugging/README.md`, because `main` has no such file. `packages/contracts/tests/validation.test.mjs`: the path of `main` and the source BR-017.V1. `packages/presentation/design/src/index.ts`: both `DeckFormat` and `DesignCatalog` in the type export. Git moved `design-systems.ts` and `design-system-validation.ts` to `packages/contracts/src/` |
| R2 `2d30499` | `CHANGELOG.md`: the R2 text replaces the R1 line. `apps/host/src/modules/deck/deck-store.ts`: the two format adapters of `main` and `designCatalog`. `generation-contracts.ts`: the imports of `main` and `DesignCatalog`. The comments of `deck-screens.test.tsx` and `validation.test.mjs`: both sources |
| Plan `fb1f0a6` | none |

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| Step 1 checks | 0 | `contracts-moved`, `4`, `2`, `design-validation-moved`. `git status` printed `?? apps/local-web/` (see STOP and retry) |
| `corepack pnpm@11.28.5 install --frozen-lockfile` | 0 | links `@deckagent/host-contracts` to `packages/contracts` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `lint`, `check:boundaries`, `check:ui-style`, `check:docs` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` | 0 | after a checkout from `HEAD` of the files with CRLF line ends |
| `grep -rn "FR-144" docs/UCs \| wc -l` | 0 | `2` |
| `corepack pnpm@11.28.5 check:docs` (Step 3) | 0 | `477 file(s) checked, 0 error(s)` |

## Fail counts before Revision 3

| Command | Fail count | Count before Revision 2 |
| --- | --- | --- |
| `test:deck-review` | 9 | 9 |
| `test:generation-publication` | 7 | 7 |
| `test:layouts` | 2 | 2 |
| `test:local-foundation` | 0 | 4 |
| `test:local-web` | 0 | 1 |
| `test:direct-edit` | 2 | — (new suite of `main`) |
| `test:design-systems` | 0 | 0 |
| `test:web` | exit 0, `Tests 130 passed (130)` | exit 0 |

- `test:local-foundation` and `test:local-web`: the counts went down. `main` fixed these tests. No test fails.
- `test:direct-edit`: `meets metadata-only (<= 50 ms) and warm CDP visual commit (<= 600 ms) p95 budgets` and `user-edit returns overflow warnings while strict mode rejects overflow` fail with `ARTIFACT_RENDERER_UNAVAILABLE`. The cause is the environment: `TEMP` is the short path `C:\Users\THIEND~1\...`, and `verifySafeRoot` refuses a root whose `realpath` is different. With `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp`, the two test files give `ℹ fail 0`. The new Global Constraint tells each task to set them for a command that uses the CDP renderer.

## STOP and retry

- Step 1: `git status --short -- packages apps e2e` printed `?? apps/local-web/`. The folder holds `.impeccable/` data and an old `lib/`. It was there before the rebase, and git does not track it. The agent did not change it and continued.
- `format:check` failed one time after the rebase. The scripts that resolved the conflicts wrote CRLF line ends in the working copy. The commits hold LF. A checkout from `HEAD` fixed the working copy.

## What the commands do not prove

- The commands do not prove that the behavior of `main` and of Revisions 1 and 2 works together in the Browser. `test:web` and `test:design-systems` pass, but no person used the app.
- The force push of the rebased branch has not occurred. The remote `feat/design-systems` still holds the old commits.
