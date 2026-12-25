# Task 140 Report · Send each slide diagram

Read this file to check the slide coverage, labels and PNG dimensions in [Task 140](../plan/task-140-send-each-slide-diagram.md#task-140-send-each-slide-diagram).

## Result

The coverage test first received 3 locations for 10 slides. It now receives 10 locations and 10 images. The 4:3 sample first produced a 1280 by 720 PNG. It now produces a 960 by 720 PNG. Both the label and the location identify `page.pptx` and `slide 1`.

The reader visits every slide in file order and presentation order. It keeps separate citations for equal slides. The label and the shape lookup use the same one-based position. The reader adds the label, PNG and location only after Sharp converts the image.

The diagram uses the page ratio within the existing 1280 by 720 limit. It uses 16:9 when the ratio is absent, nonfinite or nonpositive. The background, shapes and text rectangles use the same dimensions. The width determines the scale of the text height limit.

## Files changed

| File | Change |
| --- | --- |
| `apps/host/src/modules/design-systems/design-references.ts` | Use the ratio from `PptxSample`, draw each slide and return `BrandSource` locations. |
| `apps/host/tests/design-system-review-rules.test.mjs` | Enable the coverage test and add the 4:3 test. Keep all earlier assertions and the other 11 TODO markers. |
| `docs/build/feature/design-systems/plan/task-140-send-each-slide-diagram.md` | Mark the five steps complete. |
| `docs/build/feature/design-systems/reports/task-140-send-each-slide-diagram.md` | Record the results and limits. |

The assignment excludes both README files. This task added no dependencies and created no commit.

## Commands

PowerShell ran the commands at the repository root after Git Bash could not start. Each test run used a separate build and Node.js 22.19.0. Both `TEMP` and `TMP` pointed to `C:\Users\THIEN DUC\AppData\Local\Temp`.

| Step | Command | Exit | Result |
| --- | --- | ---: | --- |
| Setup | Git Bash with `pwd && node -v && corepack pnpm@11.28.5 --version` | 256 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node -v`, then `node --version` with the cached executable | 0 each | `v24.10.0`, then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 each | `11.28.5` |
| 2, 4 | `corepack pnpm@11.28.5 build` before each test command | 0 each | Four builds completed. |
| 2 | `node --test --test-reporter=tap --test-name-pattern='^(every distinct slide reaches the model\|a four by three diagram)' apps/host/tests/design-system-review-rules.test.mjs` | 1 | `error: 'spawn EPERM'` · `# fail 1` |
| 2 | `node --experimental-test-isolation=none --test --test-reporter=tap --test-name-pattern='^(every distinct slide reaches the model\|a four by three diagram)' apps/host/tests/design-system-review-rules.test.mjs` | 1 | Both tests gave `code: 'ERR_ASSERTION'` · `3 !== 10` · `+   1280,` · `-   960,` · `# fail 2` |
| 4 | `node scripts/format-layout.mjs --check` | 0 | `format-layout: 0 finding(s)` |
| 4 | `node scripts/format-layout.mjs --write` | 0 | `format-layout: 0 file(s) changed` |
| 4 | `corepack pnpm@11.28.5 exec biome format --write apps/host/src/modules/design-systems/design-references.ts apps/host/tests/design-system-review-rules.test.mjs` | 0 | `Formatted 2 files in 702ms. Fixed 1 file.` |
| 4 | `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs` | 1 | `error: 'spawn EPERM'` for both files · `# fail 2` |
| 4 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs` | 0 | `# tests 27` · `# pass 16` · `# fail 0` · `# todo 11` |
| 4 | `corepack pnpm@11.28.5 typecheck` | 0 | `tsc -b` completed. |
| 4 | `corepack pnpm@11.28.5 lint` | 1 | `Error: spawnSync git EPERM` in `check-source-language.mjs` after oxlint completed. |
| 4 | `corepack pnpm@11.28.5 check:boundaries` | 1 | `Error: spawnSync git EPERM` |
| 4 | `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)` · `Checked 522 files in 3s. No fixes applied.` |
| 4 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` and `node --input-type=module -e` with the exported checks | 0 each | 382 files and 57 components, 0 findings. `check-boundaries: 0 violation(s)` |
| 5 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` | 0 | Git supplied the file list for the documentation checks. |
| 5 | `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `docs/build/feature/design-systems/reports/task-140-send-each-slide-diagram.md:1 unlisted-file No README.md links to this file. Add a link in the nearest README.md.` |
| 5 | `node --input-type=module -` with `checkMarkdown` for the task and report | 0 | `checkMarkdown: 2 file(s), 0 error(s).` |

### TAP results in one process

| Step | Tests | Suites | Pass | Fail | Cancelled | Skipped | TODO |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| 4 | 27 | 0 | 16 | 0 | 0 | 0 | 11 |

Step 4 passed both diagram tests without a TODO marker.

```text
ok 26 - every distinct slide reaches the model
ok 27 - a four by three diagram keeps the page ratio and the slide label
```

## STOP and retries

**STOP** — none.

- Setup. PowerShell replaced Git Bash after the file mapping error.
- Steps 2 and 4. The sandbox blocked the test workers. Each retry used `--experimental-test-isolation=none` after a new build. No test required a retry for a temporary folder.
- Step 4. Node could not start Git. PowerShell supplied the file list to the source language, UI style and boundary checks.
- Step 5. PowerShell supplied the file list after Node could not start Git. All 743 files passed `checkMarkdown`. Only `findUnlisted` reported a missing link. The assignment excludes the change to `reports/README.md` that would add this link.

The approval service rejected the requests for Git Bash, both test commands, lint, boundary checks and documentation checks outside the sandbox. It returned `approval request failed`. None of these requests started a process.

## Limits

The tests check the tool output with synthetic slides. They do not establish delivery to a live model or the appearance of real slide text. Pass 2a uses rectangles for text. This change leaves visual consent, tool order, upload processing and text extraction unchanged.

The assignment reserves the full `test:design-systems` suite for Claude outside the sandbox. These runs do not establish the suite baseline.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs` | 0 | `# pass 16`, `# fail 0`, `# todo 11` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 162 pass, 17 todo, 3 fail. Each failure is `EBUSY` in a `Temp` cleanup of a browser profile, in `apps/host/tests/brand-font-renderer.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| Each of the three files alone | 0 | `# pass 1`, `# fail 0`. The first run of `e2e/deck-design-change.test.mjs` alone failed one time, and the next four runs passed |

## Review

Claude reviewed the diagram size for each aspect ratio and the loop over all slides in `design-references.ts`: SIGN-OFF.

