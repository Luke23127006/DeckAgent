# Task 70 Report: Draw the frame on PPTX slides

Read this file to learn the result of Task 70, which draws the slide frame on PPTX slides and on their preview.

## Files changed

- `packages/presentation/pptx/src/index.ts`: `FRAME_SHAPES`, `STAGE_WIDTH` and `STAGE_HEIGHT`. The build adds one `addShape` for each frame shape after the slide background and before the content, with no line. The preview and `readPreview` get the frame of the snapshot.
- `packages/presentation/pptx/src/svg-preview.ts`: `renderSolvedSlideToSvgDataUrl` takes the frame. The SVG has the frame image after the background rectangle and before the content and the logo.
- `packages/presentation/pptx/tests/pptx-frame.test.mjs`: new, the code of Step 1 without change.
- `package.json`: the test added to `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `node --test packages/presentation/pptx/tests/pptx-frame.test.mjs` | 1 | `ℹ fail 2` (as expected) |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test packages/presentation/pptx/tests/pptx-frame.test.mjs` | 0 | `ℹ pass 2`, `ℹ fail 0` |
| `node --test "packages/presentation/pptx/tests/*.test.mjs"` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ fail 0` (the baseline is 0) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## Visual check

A PPTX slide with the 3 frame shapes of Task 67 (SEMH) was built with `PptxFormatAdapter`, and its preview was shown in Chrome at 1280 x 720. The circles show at the top right and the bottom left, behind the title and the bullets. The script, the PPTX file and the picture stay in the scratchpad, not in the repository.

## STOP and retries

None.

## What the commands do not prove

- The PPTX file was not opened in PowerPoint. The test reads the XML of the slide: the shape kinds, the fills and the order before the content.
- `test:ui-visual` has no frame baseline.
