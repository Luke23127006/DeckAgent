# Task 84 Report: Check the real sample files

Read this file to learn the result of Task 84, which measures the slide layout of the three decks of the user.

## Files changed

- none (the decks were only read)

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | |
| The command of Step 1 for each of the three files | 0 | One JSON line for each file |

## Criteria

| File | Criterion | Result | Pass |
| --- | --- | --- | --- |
| `content_deck/SEMH_presentation.pptx` | `cover.background` `#1D262B`, `section.align` `center`, `margin` 50 to 64, `page-number` at `bottom-right`, `deck-title` at `top-right` | `#1D262B`, `center`, 58, `bottom-right`, `top-right` | Yes |
| `invig_deck/Invigilation_Scheduling.pptx` | `section.background` `#1D262B`, `titleAlign` `left`, `page-number` at `bottom-right` | `#1D262B`, `left`, `bottom-right` | Yes |
| `semh_demo.pptx` | Exit code 0 | 0 | Yes |

## Slide layouts

| File | margin | titleAlign | cover | section | chrome | lowContrast | pictures | sharedCorners |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `content_deck/SEMH_presentation.pptx` | 58 | left | `#1D262B` / `#FFFFFF`, left | `#1D262B` / `#FFFFFF`, center | page-number bottom-right, deck-title top-right, section-title bottom-left | 0 | 4 | 0 |
| `invig_deck/Invigilation_Scheduling.pptx` | 58 | left | `#E8F6F8` / `#111A1F`, center | `#1D262B` / `#FFFFFF`, center | page-number bottom-right, deck-title top-right, section-title bottom-left | 0 | 0 | 0 |
| `semh_demo.pptx` | 58 | left | `#E8F6F8` / `#2A3339`, center | `#2E353B` / `#FFFFFF`, center | page-number bottom-right, deck-title top-right, section-title bottom-left | 0 | 0 | 0 |

Each style has `frame: false`.

## STOP and retries

- none

## What the commands do not prove

- The 4 pictures of SEMH are the photos of the section slides. A design system does not keep them, so a section slide of a new deck has the colour only.
- The measure reads the slide facts only. The live run in the browser is a separate check.
