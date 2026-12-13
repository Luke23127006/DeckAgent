# Task 107 Report: Remove the old decks at start

Read this file to learn the result of Task 107, which adds version 12 of the deck database.

## Files changed

- `packages/presentation/deck/src/schema.ts`: `initialize` accepts version 12. `applyMigrations` runs the new function `migrateToVersion12`. The function removes the chats on templates v1 to v3, and the deck kind values and the removed design systems of the other Briefs.
- New test `packages/presentation/deck/tests/old-deck-removal.test.mjs`.
- `packages/presentation/deck/tests/generation-continuation.test.mjs` and `apps/host/tests/image-research.test.mjs`: the expected `user_version` is 12.
- `packages/presentation/deck/tests/outline-state.test.mjs` and `packages/presentation/deck/tests/deck-brief.test.mjs`: the legacy tests expect that the deck `legacy` is removed.
- `packages/presentation/deck/tests/generation-confirmation.test.mjs`: the helper `proposal` has a third parameter `templateVersion` (default 1). See `STOP and retries`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `node --test packages/presentation/deck/tests/old-deck-removal.test.mjs` | 1 | `11 !== 12` |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `node --test packages/presentation/deck/tests/*.test.mjs apps/host/tests/image-research.test.mjs` | 0 | `tests 70`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |

## STOP and retries

- Step 3, first build: `tsc` refused `row.session_id` as a SQL parameter, because its type is `SQLOutputValue`. The fix reads each column and checks its type.
- Step 4: the test `a new request continues an interrupted confirmed deck after restart without changing its confirmation or theme` failed. The shared fixture `tests/fixtures/brief.mjs` gives template version 1, so the migration removed the chat of the test. The test now makes its Brief on template version 4 through the new parameter of `proposal`. The other tests that use the fixture do not migrate an old file, so they do not change. Task 112 changes the fixture.
- Step 4: the plan code of the new test closed the database in `t.after` after the removal of the folder, and Windows gave `EBUSY`. The test now reads the values, closes the database, and then asserts.

## What the commands do not prove

- The migration ran only on files that the tests made. It did not run on the database of a real user.
- The artifact files of a removed deck stay on disk until `ArtifactReadback.recover` runs with an artifact root.
