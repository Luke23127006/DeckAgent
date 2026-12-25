# Task 118 Report — Decode the resource index and output requirements

Read this file to check the result of [Task 118](../plan/task-118-resource-index.md).

## Files

- `apps/host/src/modules/design-systems/resource-index-validation.ts`
- `apps/host/tests/resource-index.test.mjs`
- The task checklist, this report and the two indexes

## Result

The decoder checks request and release metadata. It rejects unsafe counts and extra keys.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | 1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-index.test.mjs`

The Host still supplies trusted renderer and access information.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
