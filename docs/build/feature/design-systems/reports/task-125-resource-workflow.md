# Task 125 Report — Exercise the pricing workflow through the Host

Read this file to check the result of [Task 125](../plan/task-125-resource-workflow.md).

## Files

- `apps/host/src/modules/design-systems/resource-workflow.ts`
- `apps/host/tests/resource-workflow.test.mjs`
- `apps/host/src/modules/design-systems/index.ts`
- The task checklist, this report and the two indexes

## Result

The preparation API tries another candidate after a bad digest. It returns draft only on a complete miss. It stops on a denied package read.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | -1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Empty catalog response | 1 | Expected ready, received draft |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-workflow.test.mjs`

The package reader signals denial with FORBIDDEN. There is no production route or rendering step.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The test failed with an empty catalog. It passed after restoration. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
