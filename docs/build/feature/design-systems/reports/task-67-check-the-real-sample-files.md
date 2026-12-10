# Task 67 Report: Check the real sample files

Read this file to learn the result of Task 67, which measures the style summary and the frame of three decks of the user.

## Files changed

None in the code. The task read the three files of `C:/My Workspace/My Project/ttse/slide_output` and changed no file there.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | |
| The measurement of Step 2 for SEMH, Invigilation and Demo, from the repository root | 0, 0, 0 | One JSON object each |

## Criteria

| File | Criterion | Result | Pass |
| --- | --- | --- | --- |
| SEMH | The fonts line contains `Metropolis` | `Metropolis Semi Bold`, `Metropolis Extra Bold`, `Metropolis` | Yes |
| Invigilation | The fonts line contains `Metropolis` | `Metropolis Semi Bold` (and `Cambria Math`) | Yes |
| Demo | The fonts line contains `Segoe UI` | `Segoe UI`, `Segoe UI Semibold`, `Segoe UI Light` | Yes |
| SEMH | The first text colour is `#111A1F` | `#111A1F` (175 runs) | Yes |
| Invigilation | The first text colour is `#111A1F` | `#111A1F` (378 runs) | Yes |
| Demo | The first text colour is `#2A3339` | `#2A3339` (158 runs) | Yes |
| SEMH | `slideCount` > 20 | 35 | Yes |
| Invigilation | `slideCount` > 20 | 36 | Yes |
| Demo | `slideCount` > 20 | 28 | Yes |

## Frames

| File | Frame shapes | textShapes | lowContrast | overLimit | Each shape (kind, fill, box rounded to 2 decimals) |
| --- | --- | --- | --- | --- | --- |
| SEMH | 3 | 0 | 0 | 0 | ellipse `#E8F6F8` (0.83, -0.35, 0.33, 0.59); ellipse `#E6EFD6` (0.92, -0.15, 0.15, 0.27); ellipse `#E6EFD6` (-0.12, 0.8, 0.24, 0.43) |
| Invigilation | 3 | 0 | 0 | 0 | The same 3 shapes as SEMH |
| Demo | `null` | | | | |

## Findings for the review

- SEMH and Invigilation give the decorative circles at the top right and the bottom left as the frame. No card or panel of the content repeats on half of the slides, so no content box goes into the frame.
- `textShapes` is 0 in each file. The repeated project name and section name are text boxes without a fill, so the reader does not read them as shapes. They do not enter the frame, and no "Repeated text" item will show for these files.
- Demo gives no frame: no filled shape repeats on half of its 28 slides.
- In Invigilation the most used font is `Cambria Math 22 pt` (172 runs), from formulas. The reading model can take it for `font.body`. The prompt says "the font that is used most for font.body".
- The most used size in SEMH and Invigilation is 10 pt (labels). The title sizes (32 pt) are not the most used. The prompt asks for "the font of the largest size that is used often" for headings.

## Change after the review

The user approved one change. The style summary line of the reading prompt in `apps/host/src/modules/design-systems/design-systems.prompts.ts` gets the sentence `Do not use a font for formulas or symbols, for example Cambria Math or Symbol.` before the sentence about fonts without a font file. `build`, `lint` and `test:design-systems` ran after the change.

## STOP and retries

None. The task stops here, as its STOP condition says.

## What the commands do not prove

- The measurement does not run the reading model. The theme values that a real model takes from the summary are not checked.
- The frame is not drawn yet. Tasks 69 to 71 draw it.
