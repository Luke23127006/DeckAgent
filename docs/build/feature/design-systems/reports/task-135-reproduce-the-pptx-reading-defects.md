# Task 135 Report · Reproduce the PPTX reading defects

Read this file to see which defects [Task 135](../plan/task-135-reproduce-the-pptx-reading-defects.md) reproduced and why the suite stopped the task.

## Result

**STOP at Step 4.** The suite exceeded the [allowed baseline](../plan/README.md#global-constraints). The single-process run recorded 129 passes, 26 failures and 19 TODOs across 174 tests. The 26 failures came from 11 other files. None involved an `EPERM` or `EBUSY` error during cleanup in `Temp`.

The new file passed both control tests and reproduced all seven defects. Each TODO produced a `not ok` line and `code: 'ERR_ASSERTION'` in its TAP block. No fixture precondition failed.

## Files

- Created `apps/host/tests/fixtures/synthetic-pptx.mjs` with `syntheticTheme`, `officeTheme` and `syntheticPptx`.
- Created `apps/host/tests/pptx-inheritance.test.mjs` with two controls and seven TODOs.
- Added the test path immediately after `apps/host/tests/pptx-styles.test.mjs` in the `test:design-systems` script in `package.json`.
- Changed only the checkboxes in `docs/build/feature/design-systems/plan/task-135-reproduce-the-pptx-reading-defects.md`. Step 4 remains open.
- Created `docs/build/feature/design-systems/reports/task-135-reproduce-the-pptx-reading-defects.md`.

The executor left both README files and all production code unchanged.

## Reproduction

| Test | Result |
| --- | --- |
| `a placeholder keeps the box and the colour of the master` | `reproduced` |
| `a theme font gives its name` | `reproduced` |
| `a master colour replaces the theme colour` | `reproduced` |
| `a layout box replaces the master box` | `reproduced` |
| `slides follow the presentation order` | `reproduced` |
| `an image-only PPTX is a usable brand file` | `reproduced` |
| `a font file needs more than its first bytes` | `reproduced` |

The table uses the Step 3 retry. The reader returned `Title 1` first. The Open XML SDK followed the presentation relationships and returned `Title 2` first. The store rejected the image-only deck and accepted the four bytes `OTTO` as a font.

## Commands

PowerShell ran the checks at the repository root after Git Bash failed to start. Each test run used `C:\Users\THIEN DUC\AppData\Local\Temp` for both `TEMP` and `TMP`. Each run had a separate build.

| Step | Command | Exit | Result |
| --- | --- | --- | --- |
| Setup | Git Bash with `pwd && node --version && type -a node corepack` and the required file reads | 1 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node --version` before and after selecting the cached Node.js executable | 0 each | `v24.10.0` then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 | `11.28.5` |
| 1–2 | `node --check` on each new module | 0 each | No syntax errors |
| 1–2 | `biome format --write` on each new module | 0 each | One file formatted, one unchanged |
| 1–2 | `node --input-type=module -` and PowerShell with Microsoft Open XML SDK 2.9.1.2, before and after formatting | 0 each | `OpenXmlValidator: 8 decks, 0 errors` |
| 3–4 | `corepack pnpm@11.28.5 build` before each test run | 0 each | Four builds completed |
| 3 | `node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs` | 1 | `error: 'spawn EPERM'` · `# fail 1` · `# todo 0` |
| 3 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs` | 0 | `# tests 9` · `# pass 2` · `# fail 0` · `# todo 7` |
| 4 | `corepack pnpm@11.28.5 test:design-systems` | 1 | `error: 'spawn EPERM'` in all 45 files · `# fail 45` |
| 4 | `node --experimental-test-isolation=none --test` with all 45 paths from `test:design-systems` in script order | 1 | `# fail 26` · See the failure lines below |
| Review | `git diff --check -- package.json` | 0 | No whitespace errors |
| Review | `node --input-type=module -` with SHA-256 comparisons against the initial files | 0 | Only the suite entry and task checkboxes changed in the four existing files |
| 5 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` in PowerShell, then `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `task-135-reproduce-the-pptx-reading-defects.md:1 unlisted-file No README.md links to this file.` |
| 5 | `node --input-type=module -` with `checkMarkdown` on the task and report | 0 | `checkMarkdown: 2 files, 0 errors` |

## STOP and retries

- Setup. Git Bash could not create its file mapping. PowerShell used Node.js 22.19.0 for the checks.
- Step 3. The sandbox blocked the child process before Node ran a test. The single-process retry met the required counts.
- Step 4. The same startup error affected all 45 files. The single-process retry ran every file. Both controls passed again. The runner counted the seven new TODOs and the twelve review TODOs.
- Step 4. **STOP**. The retry exceeded the baseline. The executor stopped work on the suite. No file qualified for a cleanup retry.
- Step 5. Node could not start Git for the report check. PowerShell supplied the file list to both exported checks. They found no Markdown errors in 721 files. The only index error was the missing link to this report. The task assignment excludes edits to `reports/README.md`.

The approval service rejected the Git Bash requests for setup and Steps 3, 4 and 5 outside the sandbox with `approval request failed`. Those requests started no processes.

### Step 4 failures in the single-process run

| File | Failures | Failure lines |
| --- | ---: | --- |
| `apps/host/tests/brand-font-renderer.test.mjs` | 1 | `ARTIFACT_RENDERER_FAILED` |
| `apps/host/tests/brand-logo-renderer.test.mjs` | 1 | `ARTIFACT_RENDERER_FAILED` |
| `e2e/deck-design-change.test.mjs` | 1 | `actual: 'incomplete'` · `expected: 'generated'` |
| `e2e/design-system-asset-cleanup.test.mjs` | 1 | `Timed out waiting` |
| `e2e/design-system-deck-start.test.mjs` | 2 | `Timed out waiting` · `RUNTIME_VERSION_UNSUPPORTED` · `503 !== 202` |
| `e2e/design-system-files.test.mjs` | 1 | `+ 'rejected'` · `+ false` · `- 'ready'` · `- true` |
| `e2e/design-system-frame.test.mjs` | 3 | `+ undefined` · `- 'proposed'` |
| `e2e/design-system-reading.test.mjs` | 6 | `503 !== 202` · `400 !== 202` · `+ undefined` for `'failed'` or `'proposed'` |
| `e2e/design-system-save.test.mjs` | 7 | `RUNTIME_VERSION_UNSUPPORTED` · `503 !== 202` |
| `e2e/design-system-slide-layout.test.mjs` | 2 | `+ undefined` · `- 'proposed'` |
| `e2e/design-systems-brief.test.mjs` | 1 | `503 !== 202` |

### Step 4 files that could not start with process isolation

- `apps/host/tests/` includes `accent-roles.test.mjs`, `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs`, `design-system-creation.test.mjs`, `design-system-files.test.mjs`, `design-system-review-rules.test.mjs`, `design-systems.test.mjs`, `generation-rules-prompt.test.mjs`, `outline-slide-kinds.test.mjs`, `pptx-inheritance.test.mjs`, `pptx-pictures.test.mjs`, `pptx-slides.test.mjs`, `pptx-styles.test.mjs`.
- `e2e/` includes `deck-design-change.test.mjs`, `design-system-asset-cleanup.test.mjs`, `design-system-deck-start.test.mjs`, `design-system-files.test.mjs`, `design-system-frame.test.mjs`, `design-system-reading.test.mjs`, `design-system-save.test.mjs`, `design-system-slide-layout.test.mjs`, `design-systems-brief.test.mjs`, `design-systems-http.test.mjs`.
- `packages/contracts/tests/` includes `design-system-deck-start.test.mjs`, `design-system-setup.test.mjs`.
- `packages/presentation/deck/tests/` includes `deck-design-change.test.mjs`.
- `packages/presentation/design/tests/` includes `brand-asset-changes.test.mjs`, `brand-assets.test.mjs`, `brand-reading.test.mjs`, `frame-style-data.test.mjs`, `logo-placement.test.mjs`, `slide-frame-data.test.mjs`, `slide-frame.test.mjs`, `slide-layout-data.test.mjs`, `slide-layout.test.mjs`.
- `packages/presentation/html/tests/` includes `html-fonts.test.mjs`, `html-frame-style.test.mjs`, `html-frame.test.mjs`, `html-logo.test.mjs`, `html-slide-layout.test.mjs`.
- `packages/presentation/pptx/tests/` includes `pptx-brand-font.test.mjs`, `pptx-frame-style.test.mjs`, `pptx-frame.test.mjs`, `pptx-logo.test.mjs`, `pptx-slide-layout.test.mjs`.

## Limits

The Open XML SDK opened and validated all eight [PowerPoint inputs](../plan/task-136-measure-the-powerpoint-oracle.md) in memory. The results remain provisional until Task 136 checks for repairs and reads the resolved styles through PowerPoint COM.

A failed assertion stops the rest of its test. Three inheritance tests stopped at the text count. The font test stopped at the missing summary. These results do not isolate each later colour, box or font assertion.

The sandbox run cannot establish the cause of every suite failure. Claude will repeat the checks outside the sandbox.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0. The STOP of Step 4 came from the sandbox, not from the code.

| Command | Exit | Result |
| --- | --- | --- |
| `node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs` | 0 | `# pass 2`, `# todo 7`, `# fail 0`. 7 YAML blocks with `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 153 pass, 19 todo, 2 fail. Both failures are `EBUSY` in a `Temp` cleanup, in `apps/host/tests/brand-font-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. This is the suite baseline |

Task 136 opened the 8 builder decks in PowerPoint COM without an error. The results of this task are not provisional now.

## Review

Claude reviewed the result against the task: SIGN-OFF.

