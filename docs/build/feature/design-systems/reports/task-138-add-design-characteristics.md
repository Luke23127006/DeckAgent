# Task 138 Report · Add design characteristics

Read this file to see how [Task 138](../plan/task-138-add-design-characteristics.md#task-138-add-design-characteristics) checks the source of each characteristic and keeps it across versions.

## Result

All six new tests passed. Both the catalog and the Host contract accept a profile without characteristics. A known value requires provenance. The Host rejects model guidance that contains `characteristics`. A new proposal keeps the starting characteristics when guidance changes a token.

The sandbox prevented the standard suite from starting any of its 46 files. The single-process run had 135 passes, 19 TODOs and 26 failures in 180 tests. The [Task 135 run](task-135-reproduce-the-pptx-reading-defects.md#step-4-failures-in-the-single-process-run) had the same 26 failures by file and symptom. All six additional tests passed in the suite.

## Files changed

| File | Change |
| --- | --- |
| `packages/presentation/design/src/characteristics.ts` | Added the 13 groups, the evidence and characteristic types, and `readCharacteristics`. |
| `packages/presentation/design/src/contracts.ts` | Added optional characteristics to `DesignProfile`. |
| `packages/presentation/design/src/profile.ts` | Checked characteristics when the profile contains this field. |
| `packages/presentation/design/src/index.ts` | Exported the groups, types and reader. |
| `packages/contracts/src/design-systems.ts` | Declared the Host types and the optional profile field. |
| `packages/contracts/src/design-system-validation.ts` | Added strict Zod validation and excluded characteristics from model guidance. |
| `apps/host/src/modules/design-systems/design-profile.ts` | Preserved the starting characteristics in `proposalProfile`. |
| `apps/host/tests/design-characteristics.test.mjs` | Added the six tests from Step 1. |
| `package.json` | Appended the test file to `test:design-systems`. |
| `docs/build/feature/design-systems/plan/task-138-add-design-characteristics.md` | Updated only the step checkboxes. |
| `docs/build/feature/design-systems/reports/task-138-add-design-characteristics.md` | Added this report. |

This task left both README files unchanged as requested. No theme role changed. No code produces `EvidenceItem`.

## Commands

PowerShell ran the commands at the repository root after Git Bash failed to start. Each test run used `C:\Users\THIEN DUC\AppData\Local\Temp` for both `TEMP` and `TMP`. Each run followed a separate build.

| Step | Command | Exit | Result |
| --- | --- | ---: | --- |
| Setup | Git Bash with `pwd`, version and file checks | 256 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node --version` before and after selecting the cached executable | 0 each | `v24.10.0` then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 | `11.28.5` |
| 1 | `node --check apps/host/tests/design-characteristics.test.mjs` | 0 | No syntax errors |
| 2, 4, 5 | `corepack pnpm@11.28.5 build` | 0 each | Four builds completed |
| 2 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-characteristics.test.mjs` | 1 | `The requested module '@deckagent/design' does not provide an export named 'readCharacteristics'` |
| 3 | `biome format --write` on the two new source and test files | 0 | `Formatted 2 files in 16ms. Fixed 1 file.` |
| 3 | `biome format --stdin-file-path=packages/contracts/src/design-system-validation.ts` | 0 | Previewed the Zod schema format |
| 3 | `biome format` on the eight code and test files | 1 | `packages\presentation\design\src\index.ts` · `Formatter would have printed the following content:` |
| 3 | `biome format` after wrapping the type exports | 0 | `Checked 8 files in 33ms. No fixes applied.` |
| 4 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-characteristics.test.mjs` | 0 | `# tests 6` · `# pass 6` · `# fail 0` |
| 5 | `corepack pnpm@11.28.5 test:design-systems` | 1 | `error: 'spawn EPERM'` · `# fail 46` |
| 5 | `node --experimental-test-isolation=none --test --test-reporter=tap` with all 46 paths from the script | 1 | `# fail 26` · Failure lines below |
| 5 | `node --input-type=module -` with boundary cases in memory | 0 | `Characteristics, catalog, wire contract and model guidance: 39 valid, 68 invalid, 0 mismatches` |
| 5 | `corepack pnpm@11.28.5 typecheck` | 0 | `tsc -b` completed |
| 5 | `corepack pnpm@11.28.5 lint` | 1 | `Error: spawnSync git EPERM` in `check-source-language.mjs` |
| 5 | `corepack pnpm@11.28.5 check:boundaries` | 1 | `Error: spawnSync git EPERM` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` in PowerShell and `node --input-type=module -e` with the exported checks | 0 each | Source language checked 381 files and UI style checked 57 components. Both found 0 issues. `check-boundaries: 0 violation(s)` |
| 5 | `oxlint -c .oxlintrc.json` on the eight code and test files | 0 | No diagnostics |
| 5 | `git diff --check` on the task paths | 0 | No whitespace errors |
| 5 | `node --input-type=module -` to compare the changed files with their initial contents | 0 | Only the suite entry changed in `package.json`. Only checkboxes changed in the task. |
| 6 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 6 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` in PowerShell | 0 | Supplied the list for 723 Markdown files |
| 6 | `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `docs/build/feature/design-systems/reports/task-138-add-design-characteristics.md:1 unlisted-file No README.md links to this file.` |
| 6 | `node --input-type=module -` with `checkMarkdown` on the task and report | 0 | `checkMarkdown: 2 files, 0 errors` |

### Step 5 failures in the single-process run

| File | Count | Failure lines |
| --- | ---: | --- |
| `apps/host/tests/brand-font-renderer.test.mjs` | 1 | `ARTIFACT_RENDERER_FAILED` |
| `apps/host/tests/brand-logo-renderer.test.mjs` | 1 | `ARTIFACT_RENDERER_FAILED` |
| `e2e/deck-design-change.test.mjs` | 1 | `actual: 'incomplete'` · `expected: 'generated'` |
| `e2e/design-system-asset-cleanup.test.mjs` | 1 | `Timed out waiting` |
| `e2e/design-system-deck-start.test.mjs` | 2 | `Timed out waiting` · `RUNTIME_VERSION_UNSUPPORTED` · `503 !== 202` |
| `e2e/design-system-files.test.mjs` | 1 | `+ 'rejected'` · `+ false` · `- 'ready'` · `- true` |
| `e2e/design-system-frame.test.mjs` | 3 | `+ undefined` · `- 'proposed'` |
| `e2e/design-system-reading.test.mjs` | 6 | `503 !== 202` · `400 !== 202` · `+ undefined` · `- 'failed'` · `- 'proposed'` |
| `e2e/design-system-save.test.mjs` | 7 | `RUNTIME_VERSION_UNSUPPORTED` · `503 !== 202` |
| `e2e/design-system-slide-layout.test.mjs` | 2 | `+ undefined` · `- 'proposed'` |
| `e2e/design-systems-brief.test.mjs` | 1 | `503 !== 202` |

### Step 5 files blocked by spawn EPERM

| Directory | Files |
| --- | --- |
| `apps/host/tests/` | `accent-roles.test.mjs`, `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs`, `design-characteristics.test.mjs`, `design-system-creation.test.mjs`, `design-system-files.test.mjs`, `design-system-review-rules.test.mjs`, `design-systems.test.mjs`, `generation-rules-prompt.test.mjs`, `outline-slide-kinds.test.mjs`, `pptx-inheritance.test.mjs`, `pptx-pictures.test.mjs`, `pptx-slides.test.mjs`, `pptx-styles.test.mjs` |
| `e2e/` | `deck-design-change.test.mjs`, `design-system-asset-cleanup.test.mjs`, `design-system-deck-start.test.mjs`, `design-system-files.test.mjs`, `design-system-frame.test.mjs`, `design-system-reading.test.mjs`, `design-system-save.test.mjs`, `design-system-slide-layout.test.mjs`, `design-systems-brief.test.mjs`, `design-systems-http.test.mjs` |
| `packages/contracts/tests/` | `design-system-deck-start.test.mjs`, `design-system-setup.test.mjs` |
| `packages/presentation/deck/tests/` | `deck-design-change.test.mjs` |
| `packages/presentation/design/tests/` | `brand-asset-changes.test.mjs`, `brand-assets.test.mjs`, `brand-reading.test.mjs`, `frame-style-data.test.mjs`, `logo-placement.test.mjs`, `slide-frame-data.test.mjs`, `slide-frame.test.mjs`, `slide-layout-data.test.mjs`, `slide-layout.test.mjs` |
| `packages/presentation/html/tests/` | `html-fonts.test.mjs`, `html-frame-style.test.mjs`, `html-frame.test.mjs`, `html-logo.test.mjs`, `html-slide-layout.test.mjs` |
| `packages/presentation/pptx/tests/` | `pptx-brand-font.test.mjs`, `pptx-frame-style.test.mjs`, `pptx-frame.test.mjs`, `pptx-logo.test.mjs`, `pptx-slide-layout.test.mjs` |

## STOP and retries

**STOP** — none. The assignment excludes sandbox failures from STOP conditions. No test reported a cleanup error in `Temp`.

- Setup. PowerShell replaced Git Bash after the file mapping error.
- Step 3. Biome requested a line break in the new export list. The format check passed after the edit.
- Step 5. The single-process retry ran the complete file list after the sandbox blocked child processes. It does not replace the suite result.
- Step 5. PowerShell supplied the Git file list to the source language, UI style and boundary checks after Node could not start Git.
- Step 6. The same Git error prevented the standard documentation check. With the PowerShell file list, `checkMarkdown` found no errors in 723 files. The only index error was the missing link to this report. The assignment excludes changes to `reports/README.md`.

The approval service rejected the requests to repeat setup, the suite, lint, boundary checks and documentation checks outside the sandbox. Each request returned `approval request failed`. None started a process.

## Limits

The tests check the format and preservation of provenance. They do not verify the value at a cited location in a source file. The six tests use an in-memory catalog. They do not verify a database save and reopen.

The sandbox runs do not establish the [suite baseline](../plan/README.md#global-constraints). Claude will repeat the suite and the project checks outside the sandbox.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `node --test --test-reporter=tap apps/host/tests/design-characteristics.test.mjs` | 0 | `# pass 6`, `# fail 0` |
| `corepack pnpm@11.28.5 typecheck` | 0 | Pass |
| `corepack pnpm@11.28.5 lint` | 0 | 382 files, 0 findings. 57 components, 0 findings |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | 0 violations |
| `corepack pnpm@11.28.5 format:check` | 1, then 0 | 9 blank-line findings and the Biome layout of 4 new test files of Tasks 134, 135 and 138. Claude ran `node scripts/format-layout.mjs --write` and `biome format --write` on these files only. The second run passed |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 160 pass, 19 todo, 1 fail. The failure is `EBUSY` in a `Temp` cleanup in `e2e/deck-design-change.test.mjs`. This is the suite baseline |
| `corepack pnpm@11.28.5 check:docs` | 0 | After the index row for this report |

## Review

Claude reviewed `characteristics.ts`, the `profile.ts` check, the Zod schema, the `omit` in `decodeDesignGuidance` and the copy in `proposalProfile`: SIGN-OFF.

