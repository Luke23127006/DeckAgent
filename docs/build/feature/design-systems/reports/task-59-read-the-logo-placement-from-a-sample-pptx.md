# Task 59 Report: Read the logo placement from a sample PPTX

Read this file to learn the result of Task 59, which reads the logo placement from a sample PPTX (FR-099.h).

## Files changed

- `apps/host/src/modules/design-systems/pptx-pictures.ts`: new, `readPptxPictures`.
- `apps/host/src/modules/design-systems/brand-files.store.ts`: the parameter `readPictures`, the pictures of a `.pptx` file, `pptxPictures`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: the placement from a PPTX and the `notUsed` item of an unclear placement.
- `apps/host/src/modules/design-systems/index.ts`, `apps/host/src/server.ts`: the reader.
- `apps/host/tests/fixtures/sample-pptx.mjs`, `apps/host/tests/pptx-pictures.test.mjs`: new. `e2e/design-system-save.test.mjs`: 2 new tests.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test apps/host/tests/pptx-pictures.test.mjs` | 0 | `ℹ pass 2`, `ℹ fail 0` |
| `node --test e2e/design-system-save.test.mjs` with the long `TEMP` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## STOP and retry

Step 4 (retry 1): the extension in `BrandFileStore` has no dot (`pptx`, not `.pptx`). The check was corrected before the first run.

## What the commands do not prove

The tests use a small sample PPTX. They do not use a PPTX from PowerPoint with groups or placeholders.
