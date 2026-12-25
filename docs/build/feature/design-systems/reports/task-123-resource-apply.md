# Task 123 Report — Apply a saved slide change exactly once

Read this file to check the result of [Task 123](../plan/task-123-resource-apply.md).

## Files

- `apps/host/src/modules/design-systems/resource-apply.ts`
- `apps/host/tests/resource-apply.test.mjs`
- `apps/host/src/modules/design-systems/resource-members.store.ts`
- The task checklist, this report and the two indexes

## Result

The receipt and member write share a transaction. A replay after reopening the database returns the original revision. Style edits require a local pin.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | -1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-apply.test.mjs`

A trusted caller supplies committed events. The deck still needs a durable pending record.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The combined suite caught a missing parenthesis in the SQL after formatting. The corrected statement passed the repeat run. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
