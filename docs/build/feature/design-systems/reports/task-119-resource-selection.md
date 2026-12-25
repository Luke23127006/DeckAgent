# Task 119 Report — Select one compatible variant across outputs

Read this file to check the result of [Task 119](../plan/task-119-resource-selection.md).

## Files

- `apps/host/src/modules/design-systems/resource-selection.ts`
- `apps/host/tests/resource-selection.test.mjs`
- `packages/presentation/design/src/resource-selection.ts`
- `packages/presentation/design/src/index.ts`
- The task checklist, this report and the two indexes

## Result

Selection checks the intersection of outputs before the five-result limit. The Host removes releases with conflicting digests.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | Nonzero | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-selection.test.mjs`

No real renderer or catalog participates.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The lint check required toSorted. The next check passed that rule. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
