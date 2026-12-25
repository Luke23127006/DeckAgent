# Task 139 Report · Read presentation order and size

Read this file to check how [Task 139](../plan/task-139-read-presentation-order-and-size.md#task-139-read-presentation-order-and-size) preserves slide order and page size in a sample PPTX.

## Result

The two tests failed before the change and passed after it. The first title is `Title 2`. The sample with a page size of 720 by 540 pt keeps its 4:3 ratio. Its title has a size of 64 px and an x coordinate of 0.0667 after rounding. The [PowerPoint oracle](task-136-measure-the-powerpoint-oracle.md#oracle) gives the order and page size.

Both readers follow the slide list in the presentation. A missing or ambiguous relationship invalidates the whole list. The store keeps the SHA-256 hash of the original bytes with the sample. It discards the PPTX bytes after upload.

## Files changed

| File | Change |
| --- | --- |
| `apps/host/src/modules/design-systems/pptx-pictures.ts` | Resolve slide parts in presentation order. Check both dimensions and return the ratio. |
| `apps/host/src/modules/design-systems/brand-files.store.ts` | Export `PptxSample` and keep the hash and optional ratio with the slides. |
| `apps/host/tests/pptx-inheritance.test.mjs` | Enable the order test, cite the oracle and add the page size test. |
| `apps/host/tests/pptx-styles.test.mjs` | Expect `16 / 9` for the valid presentation. Keep the empty result unchanged. |
| `docs/build/feature/design-systems/plan/task-139-read-presentation-order-and-size.md` | Mark the six steps complete. |
| `docs/build/feature/design-systems/reports/task-139-read-presentation-order-and-size.md` | Record the results. |

Both README files remain unchanged. This task added no dependency and created no commit.

## Commands

PowerShell ran the commands at the repository root after Git Bash failed to start. Each test command used Node.js 22.19.0 after a separate build. Both `TEMP` and `TMP` pointed to `C:\Users\THIEN DUC\AppData\Local\Temp`.

| Step | Command | Exit | Result |
| --- | --- | ---: | --- |
| Setup | Git Bash with `pwd && node --version` | 1 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node --version` before and after selecting the cached executable | 0 each | `v24.10.0`, then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 each | `11.28.5` |
| 2, 5 | `corepack pnpm@11.28.5 build` | 0 each | Six builds completed. |
| 2 | `node --test --test-reporter=tap --test-name-pattern='^(slides follow the presentation order\|the sample keeps its four by three page size)$' apps/host/tests/pptx-inheritance.test.mjs` | 1 | `error: 'spawn EPERM'` · `# fail 1` |
| 2 | `node --experimental-test-isolation=none --test --test-reporter=tap --test-name-pattern='^(slides follow the presentation order\|the sample keeps its four by three page size)$' apps/host/tests/pptx-inheritance.test.mjs` | 1 | Order and size both gave `code: 'ERR_ASSERTION'` · `# fail 2` |
| 5 | `node scripts/format-layout.mjs --check` before writing | 0 | `format-layout: 0 finding(s)` |
| 5 | `node scripts/format-layout.mjs --write` twice | 0 each | `format-layout: 0 file(s) changed` |
| 5 | `corepack pnpm@11.28.5 exec biome format --write` on the four source and test files twice | 0 each | `Formatted 4 files in 140ms. No fixes applied.` |
| 5 | `node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-styles.test.mjs` | 1 | `error: 'spawn EPERM'` in all four files · `# fail 4` |
| 5 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-styles.test.mjs` twice | 0 each | `# tests 17` · `# pass 11` · `# fail 0` · `# todo 6` |
| 5 | `node --input-type=module -` with synthetic PPTX files in memory, twice | 0 each | The first run checked 19 invalid or empty lists. The final run checked 22. Both checked two valid lists, eight invalid sizes and two uploads. |
| 5 | `corepack pnpm@11.28.5 typecheck` twice | 0 each | `tsc -b` completed. |
| 5 | `corepack pnpm@11.28.5 lint` twice | 1 each | `Error: spawnSync git EPERM` in `check-source-language.mjs` after oxlint completed. |
| 5 | `corepack pnpm@11.28.5 check:boundaries` twice | 1 each | `Error: spawnSync git EPERM` |
| 5 | `corepack pnpm@11.28.5 format:check` twice | 0 each | `format-layout: 0 finding(s)` · `Checked 522 files in 2s. No fixes applied.` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` in PowerShell and `node --input-type=module -e` with the exported checks, twice | 0 each | 382 source files and 57 components, 0 findings. `check-boundaries: 0 violation(s)` |
| 5 | `git diff --check` for the task paths | 0 | No whitespace errors. |
| 5 | `node --experimental-test-isolation=none --test --test-reporter=tap` with all 46 files from `test:design-systems` | 1 | `# fail 26` · See the failure lines below. |
| 6 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 6 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` in PowerShell | 0 | Supplied the file list for 742 Markdown files. |
| 6 | `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `docs/build/feature/design-systems/reports/task-139-read-presentation-order-and-size.md:1 unlisted-file No README.md links to this file.` |
| 6 | `node --input-type=module -` with `checkMarkdown` on the task and report | 0 | `checkMarkdown: 2 file(s), 0 error(s).` |

### TAP results

| Run | Tests | Pass | Fail | Cancelled | Skipped | TODO |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 2, one process | 2 | 0 | 2 | 0 | 0 | 0 |
| Step 5, four PPTX files, one process | 17 | 11 | 0 | 0 | 0 | 6 |
| Additional suite, one process | 181 | 137 | 26 | 0 | 0 | 18 |

Step 2 gave `actual: 'Title 1'` and `expected: 'Title 2'` for the first title. The ratio gave `+ undefined` and `- 1.3333333333333333`.

Step 5 gave `ok 7 - slides follow the presentation order` and `ok 8 - the sample keeps its four by three page size`. Neither line has a TODO marker. The suite also passed both tests.

### Suite failures

The files, counts and symptoms match the [single-process run of Task 138](task-138-add-design-characteristics.md#step-5-failures-in-the-single-process-run). No test reported a cleanup error in `Temp`.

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

## STOP and retries

**STOP** — none.

- Setup. PowerShell replaced Git Bash after the file mapping error.
- Steps 2 and 5. The sandbox blocked the test workers. Each retry used `--experimental-test-isolation=none` after a new build.
- Step 5. PowerShell supplied the Git file list to the source language, UI style and boundary checks after Node could not start Git.
- Step 5. A review found that the XML parser trimmed attribute values by default. The final code preserves exact IDs and checks repeated slide IDs. The second run repeated formatting, the four PPTX files, the in-memory checks and the project checks. The extra cases cover whitespace in either ID and a repeated slide ID.
- Step 6. PowerShell supplied the Git file list after Node could not start Git. All 742 files passed `checkMarkdown`. Only the link to this report is missing. The assignment excludes changes to `reports/README.md`.
- The approval service returned `approval request failed` for Git Bash, the test commands, lint, boundary checks, the suite and documentation checks outside the sandbox. No process started for those requests.

## Limits

The two regression tests use synthetic files. They do not verify the decks of the owner, theme resolution, inheritance or the slide viewport. The in-memory checks cover slide order, media relationships, summary ties, missing and ambiguous targets, invalid dimensions, file hashes and an absent ratio.

The sandbox run does not establish the [suite baseline](../plan/README.md#global-constraints). Claude will repeat the checks outside the sandbox.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `node --test --test-reporter=tap` on the four PPTX test files of Step 5 | 0 | `# pass 11`, `# fail 0`, `# todo 6` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems`, two runs | 1 | Each run: 160 pass, 18 todo, 3 fail. Each failure is `EBUSY` in a `Temp` cleanup of a browser profile, in `apps/host/tests/brand-font-renderer.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| The three files again, each alone | 0 | `# pass 1`, `# fail 0` for each file |

The three files are older than Revision 15 and do not read PPTX files. Another process on the machine ran a headless browser at the same time, and free memory was low. The agents changed the suite baseline in `plan/README.md` from a count to a check: each failure is a `Temp` cleanup error in an older file, and the file passes alone.

## Review

Claude reviewed `slideParts`, `slideTarget`, `slideSize` and the `aspectRatio` field against the task: SIGN-OFF.

