# Task 129 Report — Check Revision 13 and measure renderer compatibility

Read this file to check the result of [Task 129](../plan/task-129-check-resource-foundation.md).

## Files

- `package.json`
- The task checklist, this report and the two indexes

## Outcome

**Blocked.** All 15 resource tests pass. The regression suites still fail. Keep production integration off. No real provider, private database or publisher participated.

## Adapter results

The Step 2 probe ran in `apps/host` with Node 22.19.0 and the same structured input per format. Exit code 0 means that the probe recorded all four outcomes.

| Input | Format | Missing labels | Text object | Rejection | Required adapter change |
| --- | --- | --- | --- | --- | --- |
| Three plan cards | HTML | None | N/A | None | Check price, selection and overflow in two themes |
| Three plan cards | PPTX | None | Yes | None | Edit a price and reopen the file |
| Four independent metrics | HTML | No output | N/A | ARTIFACT_LAYOUT_CAPACITY | Block this mapping until a four-item variant passes |
| Four independent metrics | PPTX | None | Yes | None | Check values, signs and reading order after editing |

The probe checks label presence and the PPTX text element. The cards contain names and currency labels. They do not test complete prices. Real editing is pending. Do not infer visual parity or allow a raster replacement.

## Command results

Use `corepack pnpm@11.28.5` before each script below. The Windows environment denied child processes with pipes. The first isolated run of `test:resources` reported `spawn EPERM` for the nine test files. The retry used `NODE_OPTIONS=--test-isolation=none` for Node 24.10.0. The Node 22.19.0 runs used `--experimental-test-isolation=none`. Each retry kept the original assertions.

| Script or command | Exit | Summary or failure |
| --- | --- | --- |
| build | 0 | All workspaces built |
| test:resources | 1 then 0 | SQLite reported a syntax error near DO after a format edit. Restored the closing parenthesis. All 15 passed |
| Node 22 with the same nine files | 0 | 15 passed, zero skipped |
| test:layouts | 1 | 42 of 45 passed. Two requests returned 503 instead of 202. Chrome exited with 4294930433 |
| test:design-systems | 1 | Font and logo tests could not start the renderer. An assertion also failed |
| test:deck-review | 1 | An equality assertion failed |
| test:generation-publication | 1 | Commons image tests and the browser measurement failed |
| check:boundaries | 1 | spawnSync git EPERM |
| lint | 1 | Replaced sort with toSorted. Oxlint then passed. The source check stopped at spawnSync git EPERM |
| format:check | 1 then 0 | Fixed 19 spacing findings. Zero remained. Biome checked 495 files |
| check:docs | 1 | spawnSync git EPERM |
| git diff --check | 0 | No whitespace errors |

### Independent checks and retries

- The Step 3 checks ran separately. Git supplied the tracked and untracked file list through PowerShell for direct calls to the repository functions. Boundary, source language and UI checks each returned zero findings. The language check read 361 files. The UI check read 50 components.
- The direct document checks found zero errors in 706 documents. They use `checkMarkdown` and `findUnlisted`. The normal Git subprocess remains blocked. An independent check cannot clear a failed script.
- The separate Node 22 run of `e2e/layout-review-http.test.mjs` returned 1. Both responses contained `RUNTIME_VERSION_UNSUPPORTED` for the fake CLI. The CLI subprocess probe failed with `spawn EPERM`. The runtime maps a failed version probe to that HTTP error.
- The separate font, logo and Commons run returned 1. Two tests reported `ARTIFACT_RENDERER_UNAVAILABLE`. Three reported `RESEARCH_IMAGE_UNAVAILABLE`. A direct call to AttachmentParser on the PNG fixture reached the fork failure handler and returned ATTACHMENT_UNREADABLE. These results do not establish the cause of every assertion failure.
- The captured summaries showed no Windows cleanup failure. The subprocess errors occurred at startup. The tests did not compare a clean checkout.
- The owner approved the sequence in advance. The work used incremental TypeScript builds between full builds and a combined document check. The first attempt to write the reports exceeded the Windows command length. Smaller batches succeeded.

## Delivery gate

| Area | Evidence | Passed check | Remaining work |
| --- | --- | --- | --- |
| Local lookup | Tasks 118–121 | Search order, intersection and digest checks | Scoped Supabase reads and account isolation |
| Recovery | Tasks 122–123 and 127 | Private SQLite history and replay after reopen | Commit the pending event with the slide. Protect unknown versions before migration |
| Import | Tasks 124–125 | Stable IDs and typed values | Authoring source, compiler and sanitized imports |
| Output fidelity | Step 2 | Three structural results | Four-metric HTML support, target application edit and PDF checks |
| Publication | Task 126 | Local submission decision | Consent, server quotas, sanitized upload, review and transactional release |

See the [integration map](task-128-resource-delivery-checks.md) and [storage findings](task-127-measure-resource-storage.md) before work on the next revision.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. Task 129 stays open until the regression checks pass.
