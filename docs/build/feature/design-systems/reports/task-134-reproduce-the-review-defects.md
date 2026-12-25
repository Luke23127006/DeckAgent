# Task 134 Report · Reproduce the review defects

Read this file to check the results of [Task 134](../plan/task-134-reproduce-the-review-defects.md).

## Result

The single-process run reproduced all 12 review defects. Each test reached an assertion. Each TAP block contained `not ok` and `code: 'ERR_ASSERTION'`. The runner counted all 12 as `todo`. No fixture failed.

## Files

- Created `apps/host/tests/design-system-review-rules.test.mjs` with 12 `todo` tests.
- Changed one assertion in `e2e/design-system-save.test.mjs`. The expected rules include the inherited logo rule after the new rule.
- Added the new file directly after `apps/host/tests/design-system-creation.test.mjs` in the `test:design-systems` script in `package.json`.
- Updated only the checkboxes in `docs/build/feature/design-systems/plan/task-134-reproduce-the-review-defects.md`.
- Created `docs/build/feature/design-systems/reports/task-134-reproduce-the-review-defects.md`.

Claude owns both README updates. This task changed no production code.

## Reproduction

The table uses the TAP output from the Step 2 retry with `--experimental-test-isolation=none`.

| Test | Result |
| --- | --- |
| `and does not deny the first part of a sentence` | `reproduced` |
| `a count limit does not forbid a layout` | `reproduced` |
| `nên is not the background` | `reproduced` |
| `a file conflict stays after an unrelated revision` | `reproduced` |
| `a later turn replaces an earlier requirement` | `reproduced` |
| `a later turn replaces an earlier ban` | `reproduced` |
| `a value from the model is marked as inferred` | `reproduced` |
| `a cited value must be at the cited location` | `reproduced` |
| `a logo position needs a real location` | `reproduced` |
| `sample content does not enter the design` | `reproduced` |
| `open questions block the save` | `reproduced` |
| `every distinct slide reaches the model` | `reproduced` |

## Checks

PowerShell ran the commands at the repository root with Node.js 22.19.0 and pnpm 11.28.5. Each test command used `C:\Users\THIEN DUC\AppData\Local\Temp` for both `TEMP` and `TMP`. Each build finished before the corresponding test command started.

| Step | Command | Exit | Result |
| --- | --- | --- | --- |
| Setup | Git Bash, `pwd && node --version && corepack pnpm@11.28.5 --version` | 1 | `fatal error - CreateFileMapping` · `Win32 error 5` |
| Setup | `node --version` | 0 | `v22.19.0` |
| Setup | `corepack pnpm@11.28.5 --version` | 0 | `11.28.5` |
| 2–4 | `corepack pnpm@11.28.5 build` before each of the five runs | 0 each | Five builds completed |
| 2 | `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs` | 1 | `error: 'spawn EPERM'` · `# fail 1` · `# todo 0` |
| 2 | `node --experimental-test-isolation=none --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs` | 0 | `# tests 12` · `# fail 0` · `# todo 12` |
| 3 | `node --test --test-reporter=tap --test-name-pattern="A change of a custom design system" e2e/design-system-save.test.mjs` | 1 | `error: 'spawn EPERM'` · `# fail 1` |
| 3 | `node --experimental-test-isolation=none --test --test-reporter=tap --test-name-pattern="A change of a custom design system" e2e/design-system-save.test.mjs` | 1 | `RUNTIME_VERSION_UNSUPPORTED` · `503 !== 202` · `# fail 1` |
| 3 | `node apps/host/tests/fixtures/fake-opencode.mjs <temporary-log> --version` | 0 | `fake-1.0.0` |
| 3 | `node --input-type=module - <temporary-log>` with the Host version check and a spawn probe | 0 | `startFailed: true` · `spawn EPERM` |
| 4 | `corepack pnpm@11.28.5 test:design-systems` | 1 | `error: 'spawn EPERM'` in all 44 files · `# fail 44` |
| Review | `node --input-type=module` with the Acme fixture and the Host proposal and save methods | 0 | `custom-a1` version 3 retained both rules in the expected order |
| Review | `git diff --check -- package.json e2e/design-system-save.test.mjs` | 0 | No whitespace errors |
| 5 | `corepack pnpm@11.28.5 check:docs` | 1 | `Error: spawnSync git EPERM` |
| 5 | `node --input-type=module` with `checkMarkdown` from `scripts/check-docs.mjs` | 0 | `checkMarkdown: 2 files, 0 errors` |

## STOP and retries

**STOP** — none. The executor followed the owner's instruction to record sandbox failures and continue.

- Setup. Git Bash could not start. PowerShell ran the checks with the required Node.js version.
- Step 2. Node could not start the test file. The retry ran the same tests in one process.
- Step 3. Node could not start the E2E file. The single-process retry reached the HTTP request. The Host could not start the fake CLI for its version check. The request returned HTTP 503 before the save assertion.
- Step 4. Node could not start any of the 44 files. No failure involved cleanup in `Temp`. No file met the condition for a cleanup retry.
- Step 5. Node could not start Git. The direct Markdown check covered the task and this report.

The approval service rejected the requests to repeat these commands outside the sandbox with `approval request failed`. Those requests started no processes.

### Files blocked at startup in Step 4

- `apps/host/tests/` — `accent-roles.test.mjs`, `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs`, `design-system-creation.test.mjs`, `design-system-files.test.mjs`, `design-system-review-rules.test.mjs`, `design-systems.test.mjs`, `generation-rules-prompt.test.mjs`, `outline-slide-kinds.test.mjs`, `pptx-pictures.test.mjs`, `pptx-slides.test.mjs`, `pptx-styles.test.mjs`.
- `e2e/` — `deck-design-change.test.mjs`, `design-system-asset-cleanup.test.mjs`, `design-system-deck-start.test.mjs`, `design-system-files.test.mjs`, `design-system-frame.test.mjs`, `design-system-reading.test.mjs`, `design-system-save.test.mjs`, `design-system-slide-layout.test.mjs`, `design-systems-brief.test.mjs`, `design-systems-http.test.mjs`.
- `packages/contracts/tests/` — `design-system-deck-start.test.mjs`, `design-system-setup.test.mjs`.
- `packages/presentation/deck/tests/` — `deck-design-change.test.mjs`.
- `packages/presentation/design/tests/` — `brand-asset-changes.test.mjs`, `brand-assets.test.mjs`, `brand-reading.test.mjs`, `frame-style-data.test.mjs`, `logo-placement.test.mjs`, `slide-frame-data.test.mjs`, `slide-frame.test.mjs`, `slide-layout-data.test.mjs`, `slide-layout.test.mjs`.
- `packages/presentation/html/tests/` — `html-fonts.test.mjs`, `html-frame-style.test.mjs`, `html-frame.test.mjs`, `html-logo.test.mjs`, `html-slide-layout.test.mjs`.
- `packages/presentation/pptx/tests/` — `pptx-brand-font.test.mjs`, `pptx-frame-style.test.mjs`, `pptx-frame.test.mjs`, `pptx-logo.test.mjs`, `pptx-slide-layout.test.mjs`.

## Limits

The tests use fixed model responses. The slide test checks the images that `readReferences` returns. No test contacts a live provider. A failed assertion stops the rest of that test.

The direct Host check used an in-memory SQLite database. It cannot verify the HTTP path or the fake CLI. The E2E result and the suite baseline still need verification outside the sandbox.

The Markdown check did not verify the README links to these files. The report still needs its link in `reports/README.md`. Claude will run the full checks after the index updates.

## Checks outside the sandbox (Claude)

Claude ran the checks again in Git Bash on the owner's machine with Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs` | 0 | `# todo 12`, `# fail 0`. 12 `not ok # TODO` lines, each with `code: 'ERR_ASSERTION'` |
| `node --test --test-reporter=tap --test-name-pattern="A change of a custom design system" e2e/design-system-save.test.mjs` | 0 | `# pass 1`, `# fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 151 pass, 2 fail, 12 todo. The 2 failures are `EBUSY` in a `Temp` cleanup of a browser profile, in `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| The two files again, one time | 0 | `# pass 2`, `# fail 0` |

## Review

Claude reviewed the test file against the task: SIGN-OFF.

