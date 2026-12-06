# Task 4 Report: Add schema version 4 of the settings database

Read this file to learn the result of Task 4, which added the table `design_systems` and its change version to `web.sqlite`.

## Files changed

- `apps/host/src/db/settings.migrations.ts`: `schemaVersion` 4; start versions 1, 2, 3 and 4; the row `('design-systems', 'host', 0)`; the table `design_systems`; the shape check.
- `apps/host/src/db/settings-database.ts`: the class comment.
- `apps/host/tests/design-systems.test.mjs` (new): three tests of the upgrade.
- `e2e/local-foundation.test.mjs`: schema version 4 in two `user_version` assertions, the row `design-systems` in the list of `change_versions`, and `user_version=5` for the future file.
- `plan/task-04-add-settings-schema-4.md` and `plan/task-05-add-design-systems-store.md`: the temporary folder code of the tests (see STOP and retry).

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test apps/host/tests/design-systems.test.mjs` (before the change) | 1 | `ℹ fail 3` |
| `corepack pnpm@11.28.5 build && node --test apps/host/tests/design-systems.test.mjs` | 0 | `ℹ pass 3`, `ℹ fail 0` |
| `node --test apps/host/tests/settings-and-error-handler.test.mjs` | 1 | `ℹ pass 3`, `ℹ fail 1` |
| `corepack pnpm@11.28.5 test:local-foundation` | 1 | `ℹ pass 60`, `ℹ fail 4` |
| `corepack pnpm@11.28.5 lint` | 0 | pass |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | pass |

## Failures that exist before this task

Each of the five failed tests stops at the same assertion: `preferences()` returns `background: 'none'`, and the test expects `{ theme, version }` only. Commit `39d9507` added `background` to the preferences and did not change these tests.

- `apps/host/tests/settings-and-error-handler.test.mjs`, test `SettingsService persists preferences...`: it also fails with the `HEAD` versions of the two migration files (checked, then restored with `cmp` exit code 0).
- `e2e/local-foundation.test.mjs`: the four tests `web.sqlite schema 1 upgrades...`, `schema 2 upgrades...`, `preferences and research writes...` and `research and preferences writes reject a stale expectedVersion...` stop at the same `background` assertion.

## Items from decision tables

none

## STOP and retry

- Step 2: the tests of the plan deleted the temporary folder in a `t.after` hook that ran before the hook that closes the database. Windows does not delete an open SQLite file (`EBUSY`). The test file now uses one root folder for the file, deletes it in the module hook `after`, and gives each test its own subfolder. The plan files of Tasks 4 and 5 have the same change.
- Step 5: `lint` found the unused parameter `t` after that change. The parameter was deleted.
- Step 5: `test:local-foundation` and `settings-and-error-handler` exit with code 1 for the cause above. Execution continued.

## What the commands do not prove

- The four failed tests of `e2e/local-foundation.test.mjs` stop before the changed assertions (`user_version` 4, the row `design-systems`, the future version 5). Those assertions did not run.
- The upgrade tests of `apps/host/tests/design-systems.test.mjs` prove the upgrade from versions 1, 2 and 3 and a new file.
