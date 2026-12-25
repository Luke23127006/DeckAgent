# Task 120 Report — Search the active design before the shared catalog

Read this file to check the result of [Task 120](../plan/task-120-resource-search.md).

## Files

- `apps/host/src/modules/design-systems/resource-search.ts`
- `apps/host/tests/resource-search.test.mjs`
- The task checklist, this report and the two indexes

## Result

A matching active member prevents a remote request. An unregistered request stays local. A denied request cannot trigger a draft.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | -1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Empty catalog response | 1 | Missing shared match |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-search.test.mjs`

The catalog is a test function. This check cannot prove workspace isolation.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The test failed with an empty catalog. It passed after restoration. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
