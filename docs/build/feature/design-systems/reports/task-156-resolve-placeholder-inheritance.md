# Task 156 Report · Resolve placeholder inheritance

Read this file to learn the result of Task 156, which resolves the box, size, colour and font of slide text through inheritance.

## Result

`readPptxStyle` gives the box, the size, the colour and the font that PowerPoint shows, also when the slide does not write them. The style summary has the name of a theme font, not `theme font`. A colour with a transform gives no value, so the summary has no false colour. The slide text and the prompt text keep the space at the end of a run.

## Files

- Create `apps/host/src/modules/design-systems/ooxml-theme.ts`: `ThemeSlot`, `OoxmlTheme`, `readOoxmlTheme` and the helpers `isRecord`, `child`, `number`, `list` and `hex`.
- Create `apps/host/src/modules/design-systems/pptx-inheritance.ts`: `ResolvedRun`, `PptxResolver` and `pptxResolver`.
- Change `apps/host/src/modules/design-systems/pptx-pictures.ts`: `styleParser`, `runText`, `paragraphText`, `shapeText`, `slideText` and the tally of `readPptxStyle`.
- Change `apps/host/src/tools/sources/attachment-extraction.ts`: `trimValues: false` for the XML parts.
- Change `apps/host/tests/fixtures/synthetic-pptx.mjs`: `lumMod`, a list of runs, `textShape`, `shapeStyle`, the slide shape `label` and `p:defaultTextStyle`.
- Change `apps/host/tests/pptx-inheritance.test.mjs`: four tests without `{ todo }` and six new tests.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `build` and `pptx-inheritance.test.mjs` | 1 | `ERR_MODULE_NOT_FOUND` for `ooxml-theme.js` |
| The three tests for `a:fontRef` and `a:pPr/a:defRPr`, before the code | 1 | `# pass 11`, `# fail 3`, `# todo 2` |
| The same file, after the code | 0 | `# pass 14`, `# fail 0`, `# todo 2` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check`, `check:docs` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 1 | 203 tests, 198 pass, 3 fail, 2 todo. The three failures are `EBUSY` in a `Temp` cleanup |
| The three failed files again, after the change of their cleanup | 0 | 3 pass, 0 fail |

## PowerPoint check

The probes are PPTX files in a temporary folder. `scripts/design-benchmark/read-com.ps1` read them through PowerPoint. A script compared each run and each box with `pptxResolver`.

| Files | Runs with the same font, size and colour | Runs with a missing value | Runs with a wrong value | Boxes | Wrong boxes |
| --- | --- | --- | --- | --- | --- |
| 16 probes | 42 | 7 | 0 | 48 | 0 |
| Temporary copies of two sample decks of the owner | 664 | 0 | 0 | 646 | 0 |

A missing value is a colour with a transform, or a property that no level defines.

The probes gave this order, and the task file now has it:

1. The run.
2. The default run properties of the paragraph.
3. The list style of the slide, the layout and the master.
4. The font reference of the slide, the layout and the master.
5. The text style of the master or of the presentation.

A slide with `a:masterClrMapping` still uses the colour map of its layout.

## Deviations from the plan

- The first text of the task did not have `a:fontRef` and `a:pPr/a:defRPr`. White text on a filled shape then had the dark default colour. PowerPoint gives white. I added the two sources, three tests and the fixture options, and I updated the task file.
- A fill that is not `a:solidFill`, for example `a:gradFill`, gives no colour. The task did not have this case.
- `hex` also moved to `ooxml-theme.ts`.
- The cleanup of three test files now retries: `e2e/deck-design-change.test.mjs`, `apps/host/tests/brand-font-renderer.test.mjs` and `apps/host/tests/brand-logo-renderer.test.mjs`. Other browser tests already use these options.

## STOP and retries

- `attachment-parser.test.mjs` failed one time with `PARSING_LIMIT_EXCEEDED` in the PDF test, while the free memory was 0.10 GB. The same file alone passed with `# pass 9` and no change of the code. The cause is the 30 s limit of the parser on a computer without free memory.
- `brand-font-renderer`, `brand-logo-renderer` and `deck-design-change` failed with `EBUSY` on `Account Web Data`. The first two passed in one retry alone. The third failed again. The browser process needed more than 2 s to exit on the loaded computer, and the cleanup did not retry.

## Not proven

- The resolver does not read text in tables, groups and charts. The two sample decks have 3 tables.
- A property that no level defines stays unknown. PowerPoint shows 18 pt for it.
