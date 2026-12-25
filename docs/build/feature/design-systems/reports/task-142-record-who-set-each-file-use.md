# Task 142 Report · Record who set each file use

Read this file to check how the Host assigns file uses and what the tests verified for [Task 142](../plan/task-142-record-who-set-each-file-use.md#task-142-record-who-set-each-file-use).

## Result

The new test passed in both upload orders. The Host marked the selected heading font and logo as `words`. It marked the body font as `file`. The heading font kept its citation to `Face.ttf` at `font file`. The logo had no placement source.

The [setup rules](../../../../UCs/design-systems.md#thiết-lập-design-system-cho-các-deck-uc-010) give user selections priority and require a reason for each unused file (FR-096.e, FR-099.e and FR-170).

| Action | Host behavior |
| --- | --- |
| Add or remove a file | The Host checks whole tokens in the file name again. A role needs one eligible candidate and no user claim. |
| Select a use | The Host records `words` even if the user confirms the suggestion or selects `null`. An exclusive selection clears the previous explicit claim. |
| Select a reference | Multiple references can coexist. A reference selection gives no priority to its colors. |
| Revise a proposal | The Host copies the previous rows in list order. Only the Host can supply `review.fileUses`. |
| Remove an asset | The review keeps the references and the roles of the remaining assets. |

## Files changed

| File | Change |
| --- | --- |
| `apps/host/src/modules/design-systems/brand-files.store.ts` | Replace the first free role with explicit selections and unique suggestions. Include the source in kept files. |
| `apps/host/src/modules/design-systems/design-systems.proposals.ts` | Record the uses in the review. Set each new font source and keep its citation. |
| `packages/contracts/src/design-systems.ts` | Add the optional `useSource` field to `BrandFileView`. |
| `packages/contracts/src/design-system-validation.ts` | Validate the optional source and strict review rows. The report decoder uses the same review schema. |
| `apps/host/tests/design-system-review-rules.test.mjs` | Add the source rule and the regression test for both upload orders. |
| `docs/build/feature/design-systems/plan/task-142-record-who-set-each-file-use.md` | Mark the step checkboxes. |
| `docs/build/feature/design-systems/reports/task-142-record-who-set-each-file-use.md` | Record the results and limits. |

The assignment excludes both README files. The task changed no dependencies or `todo` options. The executor made no commit.

## Commands

The previous run completed Steps 1 and 2 before the machine ran low on memory. The handoff recorded `ERR_ASSERTION`. The exit codes for Step 2 follow from the build gate and the failing test. The original TAP log was unavailable.

PowerShell ran the remaining commands at the repository root with Node.js 22.19.0. Each test command followed a separate build. Both `TEMP` and `TMP` pointed to `C:\Users\THIEN DUC\AppData\Local\Temp`.

| Step | Command | Exit | Result |
| --- | --- | ---: | --- |
| 2 | `corepack pnpm@11.28.5 build` | 0 (inferred) | The test ran. |
| 2 | `node --test --test-reporter=tap --test-name-pattern='^file roles follow' apps/host/tests/design-system-review-rules.test.mjs` | 1 (inferred) | `code: 'ERR_ASSERTION'` |
| Setup | Git Bash for the environment and file checks | 1 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node -v` before and after selection of the cached executable | 0 each | `v24.10.0`, then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 | `11.28.5` |
| 5 | `node scripts/format-layout.mjs --check` | 0 | `format-layout: 0 finding(s)` |
| 5 | `node scripts/format-layout.mjs --write` | 0 | `format-layout: 0 file(s) changed` |
| 5 | `corepack pnpm@11.28.5 exec biome format --write apps/host/src/modules/design-systems/brand-files.store.ts apps/host/src/modules/design-systems/design-systems.proposals.ts packages/contracts/src/design-systems.ts packages/contracts/src/design-system-validation.ts apps/host/tests/design-system-review-rules.test.mjs` | 0 | `Formatted 5 files in 141ms. Fixed 3 files.` |
| 5 | `corepack pnpm@11.28.5 build` before each test run | 0 each | `✓ built in 6.33s`, `✓ built in 2.58s`, `✓ built in 12.71s` |
| 5 | `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs e2e/design-system-save.test.mjs packages/contracts/tests/design-system-setup.test.mjs` | 1 | `error: 'spawn EPERM'` for all five workers |
| 5 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs e2e/design-system-save.test.mjs packages/contracts/tests/design-system-setup.test.mjs` | 1 | `# fail 8` · `# todo 11` |
| 5 | Same command with Node Inspector through `NODE_OPTIONS` | 1 | `Error: spawn EPERM` · `# fail 8` · `# todo 11` |
| 5 | `corepack pnpm@11.28.5 typecheck` | 0 | `tsc -b` completed. |
| 5 | `corepack pnpm@11.28.5 lint` | 1 | `Error: spawnSync git EPERM` in `check-source-language.mjs` after oxlint completed. |
| 5 | `corepack pnpm@11.28.5 check:boundaries` | 1 | `Error: spawnSync git EPERM` |
| 5 | `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)` · `Checked 522 files in 1908ms. No fixes applied.` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` and `node --input-type=module -e` with the exported checks | 0 each | 382 source files and 57 components with 0 findings. `check-boundaries: 0 violation(s)` |
| 5 | `git diff --check` for the five source and test paths | 0 | No whitespace errors. |
| 6 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 6 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` | 0 | Git supplied the file list for the documentation checks. |
| 6 | `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `docs/build/feature/design-systems/reports/task-142-record-who-set-each-file-use.md:1 unlisted-file No README.md links to this file. Add a link in the nearest README.md.` |
| 6 | `node --input-type=module -e` with `checkMarkdown` for the task and report | 0 | `checkMarkdown: 2 file(s), 0 error(s).` |

## TAP results

| Step 5 run | Tests | Suites | Pass | Fail | Cancelled | Skipped | TODO | Duration in ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Blocked workers | 5 | 0 | 0 | 5 | 0 | 0 | 0 | 702.5862 |
| One process | 38 | 0 | 19 | 8 | 0 | 0 | 11 | 57999.9282 |
| One process with Node Inspector | 38 | 0 | 19 | 8 | 0 | 0 | 11 | 40103.8586 |

Both runs in one process gave the same result for the new test.

```text
ok 19 - file roles follow explicit selections and unique names in either upload order
```

## STOP and retries

**STOP** — none.

- Setup. PowerShell replaced Git Bash after the file mapping error.
- Step 5. The first retry used `--experimental-test-isolation=none` because Node could not start test workers.
- Step 5. A second run in one process traced caught exceptions with Node Inspector. It used the same five files and assertions.
- Step 5. PowerShell supplied the Git file list to the source language, UI style and boundary checks.
- Step 6. PowerShell supplied the Git file list to the documentation checks. All 745 files passed `checkMarkdown`. Only `findUnlisted` reported a missing link. The assignment excludes the edit to `reports/README.md` that would add the link.
- No test required a retry for a temporary folder.

The automatic approval service rejected the requests to retry commands outside the sandbox. These requests covered Git Bash, the five tests, lint, boundary checks and documentation checks. The service returned `approval request failed` before those commands could start.

| Step 5 failure | Evidence from the diagnostic run |
| --- | --- |
| `e2e/design-system-files.test.mjs`, test 20 | `Error: spawn EPERM` in `AttachmentParser.run` prevented the parser from reading `brand.md`. The assertion received `'rejected'` and `false`. |
| `e2e/design-system-save.test.mjs`, tests 22 to 28 | `Error: spawn EPERM` in `spawnCliProcess` prevented the fake OpenCode version check. Each start returned `RUNTIME_VERSION_UNSUPPORTED` and `503 !== 202`. |

## Limits

Step 5 did not reach `# fail 0` in the sandbox. The eight failures prevented the upload and save tests from reaching their later assertions. The new test checks the decoded proposal. It does not exercise a revision, asset removal or a saved report.

Claude runs the checks and the full `test:design-systems` suite outside the sandbox. This run did not execute the full suite or establish its baseline.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `node --test --test-reporter=tap` on the five test files of Step 5 | 0 | `# pass 27`, `# fail 0`, `# todo 11` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 164 pass, 17 todo, 3 fail. Each failure is `EBUSY` in a `Temp` cleanup of a browser profile, in `apps/host/tests/brand-font-renderer.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| The three files alone | 0 for each file in one of three runs | `brand-font-renderer` passed in run 1. `brand-logo-renderer` passed in run 2. `deck-design-change` passed in run 1 of a first series and failed three times with `EBUSY` in a second series |

A font file without a role token in its name (for example `Brand.ttf`) now gets no use until the user selects one. This follows the task: the upload order does not give a role.

## Review

Claude reviewed `suggestedUse`, `refreshUses`, the selection in `setUse` and the `useSource` of the kept files: SIGN-OFF.

