# Task 141 Report · Apply image limits by use

Read this file to check the image limits and the test results for [Task 141](../plan/task-141-apply-image-limits-by-use.md#task-141-apply-image-limits-by-use).

## Result

Both image tests first failed at upload. Both now pass. The three files in Step 4 still have three E2E failures in the sandbox.

The [setup rules](../../../../UCs/design-systems.md#thiết-lập-design-system-cho-các-deck-uc-010) allow a 20 MiB reference and a 256 KiB logo (BR-017.V5, BR-017.V6, BR-017.V15 and FR-099.e).

| Operation | Result |
| --- | --- |
| Upload a valid PNG, JPEG or SVG | The setup accepts up to 20,971,520 bytes. Only an image of at most 262,144 bytes can receive the logo role automatically. |
| Exceed the image limit | The store stops collecting chunks, drains the iterator and rejects the image with `ATTACHMENT_TOO_LARGE`. The transport keeps HTTP 413. |
| Assign a reference as the logo | An image of 262,145 bytes returns HTTP 400 with `BRAND_ASSET_TOO_LARGE`. The check precedes any change to either file. |
| Keep a reference | The test reads all 20,971,520 bytes through `references`. Only the original logo remains in `keptFiles`. |
| Assign a logo at the limit | The HTTP test accepts 262,144 bytes and keeps the earlier reference. The setup also accepts the font. |

The store still checks file signatures, SVG content and the 2 MiB font limit. It waits for `input.complete` before it changes the setup. The proposal code still sends only `keptFiles` to the asset store. Sharp still requires permission to inspect visuals.

## Files changed

| File | Change |
| --- | --- |
| `apps/host/src/modules/design-systems/brand-files.store.ts` | Apply separate upload and logo limits in `upload` and `setUse`. Accept SVG references. |
| `apps/host/src/modules/design-systems/design-systems.errors.ts` | Map `BRAND_ASSET_TOO_LARGE` to HTTP 400. |
| `apps/host/tests/design-system-review-rules.test.mjs` | Check a full-size reference and the original logo after a failed assignment. |
| `e2e/design-system-deck-start.test.mjs` | Check the logo limit at assignment and retain the font assertion. |
| `docs/build/feature/design-systems/plan/task-141-apply-image-limits-by-use.md` | Mark the five step checkboxes. |
| `docs/build/feature/design-systems/reports/task-141-apply-image-limits-by-use.md` | Record the results and limits. |

The assignment excludes both README files. This task changed no TODO options or dependencies and created no commit.

## Commands

PowerShell ran the commands at the repository root after Git Bash failed to start. Each test run used a fresh build and Node.js 22.19.0. Both `TEMP` and `TMP` pointed to `C:\Users\THIEN DUC\AppData\Local\Temp`.

| Step | Command | Exit | Result |
| --- | --- | ---: | --- |
| Setup | Git Bash for the environment and input checks | 256 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node --version` before and after selection of the cached executable | 0 each | `v24.10.0`, then `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 | `11.28.5` |
| 2, 4 | `corepack pnpm@11.28.5 build` before each test command | 0 each | Six builds completed. |
| 2 | `node --test --test-reporter=tap --test-name-pattern='^(a reference can fill\|a logo assignment enforces)' apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs` | 1 | `error: 'spawn EPERM'` for both files |
| 2 | `node --experimental-test-isolation=none --test --test-reporter=tap --test-name-pattern='^(a reference can fill\|a logo assignment enforces)' apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs` | 1 | Both uploads gave `code: 'ERR_ASSERTION'` · `+   'rejected',` · `+   'BRAND_ASSET_TOO_LARGE',` · `# fail 2` |
| 4 | `node scripts/format-layout.mjs --check` | 0 | `format-layout: 0 finding(s)` |
| 4 | `node scripts/format-layout.mjs --write` | 0 | `format-layout: 0 file(s) changed` |
| 4 | `corepack pnpm@11.28.5 exec biome format --write apps/host/src/modules/design-systems/brand-files.store.ts apps/host/src/modules/design-systems/design-systems.errors.ts apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs` | 0 | `Formatted 3 files in 97ms. Fixed 1 file.` |
| 4 | `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs e2e/design-system-files.test.mjs` | 1 | `error: 'spawn EPERM'` for all three files |
| 4 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs e2e/design-system-files.test.mjs` | 1 | `# fail 3` · `# todo 11` |
| 4 | Same command with Node Inspector through `NODE_OPTIONS` | 1 each | Two diagnostic runs. Both gave `# fail 3` · `# todo 11`. |
| 4 | `corepack pnpm@11.28.5 typecheck` | 0 | `tsc -b` completed. |
| 4 | `corepack pnpm@11.28.5 lint` | 1 | `Error: spawnSync git EPERM` in `check-source-language.mjs` after oxlint completed. |
| 4 | `corepack pnpm@11.28.5 check:boundaries` | 1 | `Error: spawnSync git EPERM` |
| 4 | `corepack pnpm@11.28.5 format:check` | 0 | `format-layout: 0 finding(s)` · `Checked 522 files in 3s. No fixes applied.` |
| 4 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` and `node --input-type=module -e` with the exported checks | 0 each | 382 source files, 57 components, 0 findings. `check-boundaries: 0 violation(s)` |
| 5 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 5 | `git -c core.quotePath=false ls-files --cached --others --exclude-standard` | 0 | Git supplied the file list for the documentation checks. |
| 5 | `node --input-type=module -e` with `checkMarkdown` and `findUnlisted` | 1 | `docs/build/feature/design-systems/reports/task-141-apply-image-limits-by-use.md:1 unlisted-file No README.md links to this file. Add a link in the nearest README.md.` |
| 5 | `node --input-type=module -` with `checkMarkdown` for the task and report | 0 | `checkMarkdown: 2 file(s), 0 error(s).` |

## TAP results

| Step and mode | Tests | Suites | Pass | Fail | Cancelled | Skipped | TODO |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2, blocked workers | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| 2, one process | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| 4, blocked workers | 3 | 0 | 0 | 3 | 0 | 0 | 0 |
| 4, one process, including both diagnostic runs | 19 | 0 | 5 | 3 | 0 | 0 | 11 |

All three runs in one process after the change gave these results for the two image tests.

```text
ok 14 - a reference can fill the upload limit without replacing the logo
ok 17 - a logo assignment enforces 256 KiB and the setup keeps the font
```

## STOP and retries

**STOP** — none.

- Setup. PowerShell replaced Git Bash after the file mapping error.
- Steps 2 and 4. Node could not start the test workers. Each retry used `--experimental-test-isolation=none` after a fresh build.
- Step 4. The first diagnostic run traced caught exceptions. The second recorded the browser exit and renderer error. Both used the same three files and assertions.
- Step 4. PowerShell supplied the Git file list to the source language, UI style and boundary checks after Node could not start Git.
- Step 5. PowerShell supplied the Git file list to the documentation checks. All 744 files passed `checkMarkdown`. Only `findUnlisted` reported a missing link. The assignment excludes the change to `reports/README.md` that would add the link.
- No test required a retry for a temporary folder.

The automatic approval service rejected the requests to retry Git Bash, the tests, lint, boundary checks and documentation checks outside the sandbox. It returned `approval request failed` before it started any of those commands.

| Step 4 failure | Evidence |
| --- | --- |
| `not ok 15 - A setup starts from the theme of a deck` | `error: 'Timed out waiting'`. Chrome exited with code `4294930433` before the renderer obtained `DevToolsActivePort`. Node reported `DeckError: ARTIFACT_RENDERER_FAILED` in `devtoolsPort`. |
| `not ok 16 - A save needs a placement for the logo` | `Error: spawn EPERM` in `spawnCliProcess` prevented the fake OpenCode version check. The request returned `RUNTIME_VERSION_UNSUPPORTED` and `503 !== 202`. |
| `not ok 18 - The files routes upload, list and remove files, refuse the 11th file and a file over 20 MiB` | `Error: spawn EPERM` in `AttachmentParser.run` prevented the parser from reading `brand.md`. The assertion received `'rejected'` and `false`. |

## Limits

Step 4 did not reach the expected `# fail 0` in the sandbox. The browser exit code does not explain why Chrome exited. The parser failure occurred before the HTTP 413 assertion. The two new tests use PNG files. They do not exercise JPEG or SVG references, or a direct upload above 20 MiB.

Claude runs the checks and the full `test:design-systems` suite outside the sandbox. This report does not establish the suite baseline.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-deck-start.test.mjs e2e/design-system-files.test.mjs` | 0 | `# pass 8`, `# fail 0`, `# todo 11` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 163 pass, 17 todo, 3 fail. Each failure is `EBUSY` in a `Temp` cleanup of a browser profile, in `apps/host/tests/brand-font-renderer.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| The three files alone | 1, then 0 | Each file failed one time with `EBUSY` and passed in a later run alone |

The `EBUSY` error comes from `rmSync` in the cleanup of these older test files, after the browser closes. Claude tried the retry options of `e2e/browser-smoke.test.mjs` (`maxRetries: 20`, `retryDelay: 100`) in the three files. The logo test still failed one time, so Claude restored the three files. No browser process stayed after the runs. The agents changed the suite baseline to: the file passes in one of three runs alone.

## Review

Claude reviewed the 20 MiB reference limit, the 256 KiB logo limit at assignment and `BRAND_ASSET_TOO_LARGE`: SIGN-OFF.

