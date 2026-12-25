# Task 161 Report · Read PDF fonts, fills and pages

Read this file to learn the result of Task 161, which reads the style and the pages of a brand PDF.

## Result

A brand PDF gives a `style summary` with the eight most used fonts and the eight most used fill colours. A PDF with images alone is `ready`. With the consent of the user, the model gets the images of its first four pages. Without the consent, no page image leaves the Host.

## Files

- Create `apps/host/src/tools/sources/brand-pdf.ts`: `readBrandPdf`.
- Change in `apps/host/src/tools/sources/`: `attachment.types.ts`, `attachment-extraction.ts` and `attachment-parser.ts`.
- Change in `apps/host/src/modules/design-systems/`: `brand-files.store.ts`, `design-references.ts`, `design-systems.proposals.ts`, `design-evidence.ts` and `design-systems.prompts.ts`.
- Change `apps/web/src/pages/design-systems/design-system-setup.tsx` and `apps/web/src/text.ts`.
- Change `apps/host/tests/design-system-creation.test.mjs` and `apps/web/tests/design-system-setup.test.tsx`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the Host test | 1 | `PDF_PAGES_REJECTED`, `# fail 1` |
| Step 2: the web test | 1 | `PDF_CONSENT_MISSING`, 1 failed |
| The two tests after the code | 0 | Pass |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check`, `check:ui-style` | 0 | Pass |
| `attachment-parser.test.mjs` and `attachment-errors.test.mjs` | 0 | 10 tests, 10 pass |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | 16 tests, 16 pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 221 tests, 221 pass, 0 fail, 0 todo |

## Check with real files

| Files | Result |
| --- | --- |
| PDF export of a deck with 28 slides, from PowerPoint | 760 ms, 4 page images. Fonts: SegoeUI 390, SegoeUI-Semibold 173. Fills: `#2A3339` 396, `#6B7780` 167, `#7AB800` 56 |
| 28 PDF files of installed programs | 43 of 43 page images, no error, 2.8 s for the slowest file |

## Deviations from the plan

I changed four decisions of the task and updated the task file.

| First decision | New decision | Reason |
| --- | --- | --- |
| One read gives the facts and the images | Two reads. The read of the facts decodes no image | 30 scanned pages used 4.8 s with images and 17 ms without. A scan of 200 pages would need more than the 30 s of the parser |
| A failed render throws an error | The Host compares the operators of the two reads | PDF.js gave a white page without an error for an image over the pixel limit. The model would use that page as evidence |
| Values in the order of the first use, without a limit | The eight most used values with their counts | The PPTX summary has the same form. Without counts, the model cannot find the main colours |
| The consent text has one sentence | It keeps the second sentence of the old text | That sentence tells the user what stays on the computer |

A PDF with outlined text has no text part. Its summary still makes the file readable.

## STOP and retries

One retry in Step 5. The test of an image over the limit got a white page. The second row of the table above has the cause.

## Not proven

- The summary does not separate the colour of text from the colour of a shape.
- Text without a fill operator is black, and the summary does not count it.
- No model read the page images in this task.
