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

## Later change

On 27 December 2026, a check showed that one count of all fill colours is not sufficient. The text of a dark sample deck had more fills than its pages. So the model used the text colour as the background, and the design became light. The owner approved these rules:

- The summary has three lines for the colours: the pages, the text and the shapes. The line `PDF fills` is gone.
- A rectangle that covers 90 percent of a page or more gives the colour of the page. The last such rectangle counts.
- The pages count by page, the text by character, and the shapes by the part of one page that they cover.
- The prompt tells the model which line gives which role. It also says that the text of a presentation gives no rule and no colour, but its style summary gives its colours.
- The muted text takes the text colour when the new background hides the muted colour of the start. The limit is a contrast of 4.5.
- A muted colour that is only counted on PDF pages, with a contrast below 4.5, is not used. The muted text takes the colour of the start, or the text colour when that colour is hidden too. The unused list shows the refused colour with a reason.

The code of the counts is in `apps/host/src/tools/sources/pdf-colours.ts`, and its test is `apps/host/tests/brand-pdf.test.mjs`. These details of the code are not in the rules of the owner:

- A transparent, masked or hidden item gives no count. A gradient and a pattern also give none.
- A page without such a rectangle gives no page colour, and the Host does not write white for it.
- The rule for the muted text also runs in each later turn. It checks the background and not the surface.

A measurement used DeepSeek-V4.1-Flash and invented files, with three readings for each file. A deck passes when these three points are true:

- The background, the text and the accent are right.
- The muted text has a contrast of 4.5 or more.
- No sentence of the deck is a rule.

| File | One count | Three counts |
| --- | --- | --- |
| Light deck | 1 of 3 | 2 of 3 |
| Dark deck | 0 of 3 | 3 of 3 |
| Light deck with a dark cover, from PowerPoint | 1 of 3 | 3 of 3 |

In the reading that failed, the model used an accent as the muted colour, with a contrast of 4.33. The rule for a counted muted colour came after this reading. With it, the nine saved replies pass without a new model call. No other draft changed.

Then the model read a guideline as slides in a PDF file three times. Each reading gave 11 of 11 rules with the correct kind and 4 of 4 colours. The 58 older saved replies and nine sample decks in PPTX gave the same drafts as before.

## STOP and retries

One retry in Step 5. The test of an image over the limit got a white page. The second row of the table in [Deviations from the plan](#deviations-from-the-plan) has the cause.

Eighteen readings on 27 December 2026 used an old build of the app, because I compiled only the files for the tests. Nine of them are the column `One count`. The other nine give no result for the new code.

## Not proven

- The measurement has one model and invented files. Three readings for each file show no error rate.
- A muted colour that the model gives without a citation is a guess of the model. The rule for a counted colour does not refuse it.
- Text outside the visible page also counts as text.
- No model read the page images in this task.
