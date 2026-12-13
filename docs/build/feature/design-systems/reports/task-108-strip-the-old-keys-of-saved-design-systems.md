# Task 108 Report: Strip the old keys of saved design systems

Read this file to learn the result of Task 108, which adds version 5 of the settings database.

## Files changed

- `apps/host/src/db/settings.migrations.ts`: `schemaVersion` is 5. A file at version 4 gets `user_version=5`. An upgrade from version 1 to 4 removes `deckKind` and `preferredLayouts` from each saved design system.
- `apps/host/tests/design-systems.test.mjs`: the header comment, the expected version 5, the renamed test `A schema version 5 file opens again with its rows`, and the new test `An upgrade from schema version 4 removes the deck kind and the preferred layouts of saved design systems`.
- `e2e/local-foundation.test.mjs`: the expected `user_version` 4 becomes 5 in two tests, and the "future" version of the test that expects `STORAGE_CORRUPT` becomes 6. See `STOP and retries`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `node --test apps/host/tests/design-systems.test.mjs` | 1 | `fail 5`, `4 !== 5` |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `node --test apps/host/tests/design-systems.test.mjs e2e/local-foundation.test.mjs` | 0 | `tests 30`, `fail 0` |
| `git grep -n -E "user_version, 4\b\|userVersion\(.*\), 4\b" -- apps/host/tests e2e` | 1 | no line |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 157`, `fail 0` |

## STOP and retries

- Step 4: the grep of the plan found two lines in `e2e/local-foundation.test.mjs` with the expected version 4. The `Files` block did not name this file. The same file has a test that writes `user_version=5` as an unknown future version, and version 5 is now valid. The three values of this file changed: 4 becomes 5 two times, and the future version becomes 6. The behavior that the tests check does not change.

## What the commands do not prove

- The migration ran only on files that the tests made. It did not run on the settings file of a real user.
