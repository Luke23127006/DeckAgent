# Task 116 Report: Check Revision 12

Read this file to learn the result of Task 116, which runs every test script and compares each failure with the old code.

## Step 1

The `git grep` of Step 1 gave no line (exit code 1). A second run with `--untracked` also found the new files of Tasks 113 to 115, and gave no line.

## Scripts

`corepack pnpm@11.28.5 build` gave exit code 0 before the runs. The scripts ran one at a time, with no other run at the same time.

| Script | Exit code | Tests | Fail count |
| --- | --- | --- | --- |
| `test:local-foundation` | 0 | 64 | 0 |
| `test:model-requests` | 0 | 57 | 0 |
| `test:source-permissions` | 0 | 11 | 0 |
| `test:attachments` | 0 | 32 | 0 |
| `test:research` | 0 | 8 | 0 |
| `test:images` | 0 | 38 | 0 |
| `test:outline-workflow` | 0 | 6 | 0 |
| `test:brief-foundation` | 0 | 28 | 0 |
| `test:deck-review` | 0 | 35 | 0 |
| `test:generation-publication` | 0 | 67 | 0 |
| `test:slide-pipeline` | 0 | 7 | 0 |
| `test:session-persistence` | 0 | 8 | 0 |
| `test:tools-browser` | 0 | 47 | 0 |
| `test:opencode-resources` | 0 | 3 | 0 |
| `test:browser-smoke` | 0 | 24 | 0 |
| `test:ui-visual` | 0 | 16 | 0 |
| `test:env-startup` | 0 | 2 | 0 |
| `test:http-edge` | 0 | 12 | 0 |
| `test:local-web` | 0 | 17 | 0 |
| `test:web` (`--maxWorkers=2 --testTimeout=15000`) | 0 | 177 | 0 |
| `test:direct-edit` | 0 | 30 | 0 |
| `test:layouts` | 0 | 45 | 0 |
| `test:design-systems` | 1 | 138 | 2 |

## Failures

The worktree of the commit `f179cd9` had exit code 0 for `install --frozen-lockfile` and `build`.

| Script | Test file | Test name | Fails before Revision 12 | Class |
| --- | --- | --- | --- | --- |
| `test:design-systems` | `apps/host/tests/brand-font-renderer.test.mjs` | `A slide with an embedded font measures with that font` | Yes, in the full script. The file alone passes before and after Revision 12 | `unknown` |
| `test:design-systems` | `e2e/deck-design-change.test.mjs` | `A generated deck changes to a custom design system over HTTP` | Yes, in the full script. The file alone passes before and after Revision 12 | `unknown` |

Each failure is `EPERM, Permission denied` from `rmSync` in `t.after`, on the temporary folder of the test. Each assertion of the test passed. The same error occurs before Revision 12. Two runs of the full `test:design-systems` in the worktree each gave `tests 156`, `fail 3`, with 6 lines `EPERM` in each run. The 3 tests are the two tests of the table and `A slide with a logo reads back and renders in a real browser`. Before Revision 12, both runs failed all three tests. After Revision 12, the runs failed 3, then 2, 2 and 2 of the three tests.

The step `Fails before Revision 12 with the same assertion` uses the file alone. Alone, the file passes before Revision 12 and after it. Thus no row of the table of Step 3 matches, and the class is `unknown`. The runs of the full script fail before Revision 12 with the same error.

`git worktree remove ../deckagent-before-r12 --force` removed the worktree from git, but the folder stayed (`Directory not empty`). `rm -rf` removed the folder, and `git worktree prune` followed it.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `50 component(s) checked, 0 finding(s)` |

## STOP and retries

- No row has the class `new`. `test:ui-visual` passed, so the baselines stay as they are.

## Open items

- The two failures of the table `Failures` have the class `unknown`. The `EPERM` failures of `test:design-systems` also occur before Revision 12. The cause is in the cleanup of the three renderer tests on Windows, not in Revision 12. A later task can make the cleanup wait for the browser to close, or retry `rm`.
- The report of Task 104 gives `test:design-systems` with `fail 0` (`tests 156`). The runs of this task show that the same script can fail with `EPERM` on this computer, also on `f179cd9`.

## What the commands do not prove

- The live tests (`opencode-*-live`) did not run. They need a real model.
- `test:ui-visual` passed, but `e2e/ui-visual.test.mjs` does not open the design systems pages. No screenshot shows the library or the setup after the removal of the deck kinds and the division of the setup component.
