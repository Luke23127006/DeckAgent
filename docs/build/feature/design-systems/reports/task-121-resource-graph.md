# Task 121 Report — Check pinned packages and their dependencies

Read this file to check the result of [Task 121](../plan/task-121-resource-graph.md).

## Files

- `apps/host/src/modules/design-systems/resource-graph.ts`
- `apps/host/tests/resource-graph.test.mjs`
- The task checklist, this report and the two indexes

## Result

Traversal checks every incoming digest and counts a shared subtree on each path for the depth limit. It returns children before their parent.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` at the revision checkpoint | 0 | Build complete |
| First run of the test below | 1 | `ERR_MODULE_NOT_FOUND` |
| `node node_modules/typescript/bin/tsc -b apps/host` | 0 | No diagnostics |
| Repeat the test with the implementation | 0 | Zero failures |

Test command with Node 22.19.0

`node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/resource-graph.test.mjs`

The reader must authorize every read and derive the manifest from immutable bytes.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
