# Task 75 Report: Read the slides of a sample PPTX

Read this file to learn the result of Task 75, which reads the background, the full pictures and the text boxes of each slide of a sample PPTX.

## Files changed

- `apps/host/src/modules/design-systems/pptx-pictures.ts`: `PptxStyle.slides`, the function `slideText`.
- `apps/host/src/modules/design-systems/brand-files.store.ts`: `StoredFile.style.slides`, `pptxSlides(setupId)`. `pptxShapes` now names its fields, so it does not give the slides. The default `readStyle` gives `slides: []`.
- `apps/host/tests/fixtures/sample-pptx.mjs`: the options `backgrounds` and `run.align`.
- `apps/host/tests/pptx-styles.test.mjs`: the two expected empty styles have `slides`. See the items.
- `apps/host/tests/pptx-slides.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test apps/host/tests/pptx-slides.test.mjs` (Step 2, the build of Task 72) | 1 | `actual: undefined`, `expected: []` |
| `corepack pnpm@11.28.5 build` (first run) | 2 | `brand-files.store.ts(154,89): error TS2322` (the default `readStyle` had no `slides`) |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-styles.test.mjs` | 0 | `pass 5`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## Items for the report

- `apps/host/tests/pptx-styles.test.mjs` is not in the `Files` block. Its test `A PPTX without styled runs and fills has no summary...` compares the full style object, so the two expected objects now have `slides`. No assertion is removed.

## STOP and retries

- Step 4: the first build failed on the default `readStyle` of `BrandFileStore`. The fix adds `slides: []`.

## What the commands do not prove

- The fixture has only solid backgrounds on the slide. A background from the layout or the master is not read, so such a slide has `background: null`.
