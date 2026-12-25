# Task 122 Report — Keep immutable design memberships in SQLite

Read this file to check the result of [Task 122](../plan/task-122-resource-members.md).

## Files

- `apps/host/src/modules/design-systems/resource-members.store.ts`
- `apps/host/tests/resource-members.test.mjs`
- `apps/host/src/modules/design-systems/resource-index-validation.ts`
- The task checklist, this report and the two indexes

## Result

Each write keeps historical rows and other roles. A stale head or corrupt pin aborts the transaction.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | 1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-members.test.mjs`

The caller must open a separate database per account. No account migration ran.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The combined suite caught a missing parenthesis in the SQL after formatting. The corrected statement passed the repeat run. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
