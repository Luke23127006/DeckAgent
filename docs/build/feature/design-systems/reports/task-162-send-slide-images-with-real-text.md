# Task 162 Report · Send slide images with real text

Read this file to learn the result of Task 162, which draws each sample slide with its real text and pictures.

## Result

With the consent of the user, the model gets an image of each sample slide with its real text, its pictures and its filled shapes. All images of one reading fit in one event line of OpenCode.

## Files

- Change in `apps/host/src/modules/design-systems/`: `design-references.ts` (`diagram`, `readReferences` and the image size), `pptx-pictures.ts` (`readPptxSlideImages`), `brand-files.store.ts`, `design-systems.proposals.ts`, `design-evidence.ts` (one comment) and `index.ts`.
- Change `apps/host/src/server.ts`.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: six tests.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the test file | 1 | `does not provide an export named 'diagram'`, `# fail 1` |
| The test of the picture order before its code | 1 | `# fail 1` |
| The test of the event line before its code | 1 | `# fail 1` at the line length |
| The three Host test files of Step 4 after the code | 0 | Pass |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 227 tests, 227 pass, 0 fail, 0 todo |

## Check with real files

I compared the images with the PDF export of PowerPoint for ten slides of a deck. The text, the Vietnamese letters, the colours and the boxes agree.

| Deck | Slides sent | Data in base64 |
| --- | --- | --- |
| 28 slides, 8 pictures | 28 of 28, 1280 px | 1.43 MB |
| 35 slides, 63 pictures | 35 of 35 | 1.70 MB, instead of 6.8 MB without the limit |

The pinned OpenCode CLI ran with a local fake model and a tool result of 3,230,544 base64 characters. Its `tool_use` event was one line of 3,233,464 bytes. The Host stops a run at a line of more than 2,097,152 characters.

## Deviations from the plan

I changed two decisions of the task and updated the task file.

| First decision | New decision | Reason |
| --- | --- | --- |
| Draw all pictures below all shapes | Draw a picture directly after the last larger shape that it touches | In nine decks of the owner, 184 of 185 overlaps have the picture above the shape. The first decision hides these pictures |
| No limit for the data | At most 1,800,000 base64 characters. A heavy image becomes a palette PNG, and then smaller | The reading of the two decks above would stop with an error |

The values of the second row come from these measurements:

| Value | Source |
| --- | --- |
| 1,800,000 characters | The limit of 2 MiB for a line, less a margin for the labels |
| Widths of 1280, 960, 640 and 480 px | My choice. At 480 px the layout is visible, and small text is not readable |
| `effort: 4` | A photo needs 4.9 s at the default effort and 0.8 s at 4 |
| Colours checked in the true colour image | A palette PNG keeps 633 of 876 main colours of a deck exactly |

## STOP and retries

One retry of the event line test. The first version of the test had a wrong call of `Buffer.from`. The first version of the code also made a flat slide smaller, and the test found it.

## Not proven

- The image does not show tables, charts, groups, shapes other than rectangles and ellipses, picture crops or vertical text alignment.
- The image shows only a background that the slide itself declares. A background of the layout or the master is white.
- No model read the slide images in this task.
