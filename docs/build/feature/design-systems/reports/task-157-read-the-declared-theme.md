# Task 157 Report · Read the declared theme

Read this file to learn the result of Task 157, which puts the declared theme of a PPTX first in its style summary.

## Result

The style summary of a PPTX starts with the colours and the fonts that its theme declares. A default value of Office in a scheme with a default name of Office is not declared. The reading prompt gives these lines the first prompt space, and it tells the model to use them before the counts.

## Files

- Change `apps/host/src/modules/design-systems/ooxml-theme.ts`: `DECLARED_THEME`, the Office values and `declaredThemeLines`.
- Change `apps/host/src/modules/design-systems/pptx-inheritance.ts`: the method `theme` of `PptxResolver` gives the theme of the first slide master.
- Change `apps/host/src/modules/design-systems/pptx-pictures.ts`: `readPptxStyle` puts the theme lines first.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: `priority` and `designSystemReadingInstructions`.
- Change `apps/host/tests/pptx-inheritance.test.mjs`: six new tests. The test for the font reference finds the line of the fonts by its name.

## Summary lines

| Theme | Line 1 | Line 2 |
| --- | --- | --- |
| `syntheticTheme` | `Theme colours, declared: dk1 #222222; lt1 #FFFFFF; dk2 #1F2A44; lt2 #EEF1F5; accent1 #0B6E4F; accent2 #C8553D; accent3 #F2A541; accent4 #3D5A80; accent5 #98C1D9; accent6 #6C757D; hlink #0563C1; folHlink #954F72` | `Theme fonts, declared: heading Georgia; body Verdana` |
| `officeTheme` | The line of the fonts by size | The line of the text colours |
| `officeTheme` renamed `Acme` | `Theme colours, declared: dk1 #000000; lt1 #FFFFFF; dk2 #44546A; lt2 #E7E6E6; accent1 #4472C4; accent2 #ED7D31; accent3 #A5A5A5; accent4 #FFC000; accent5 #5B9BD5; accent6 #70AD47; hlink #0563C1; folHlink #954F72` | `Theme fonts, declared: heading Calibri Light; body Calibri` |

## Office values

The first table of the task did not have all default values. I read the theme parts of the files that Microsoft 365 installs on this computer.

| Default value or name | Files | In the first table |
| --- | --- | --- |
| `accent1` #5B9BD5 and `accent5` #4472C4 in the scheme `Office` | 39 | No |
| Major font Calibri in the scheme `Office` | 32 | No |
| Scheme names `Office 2007-2010`, `Office 2013 - 2022`, `Office 2013 - 2022 Theme` and `Cambria-Calibri` | 9 | No |

With the first table, two sample decks of the owner declared the heading font Calibri. The decks have the default theme of Office. Now they declare nothing.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `pptx-inheritance.test.mjs` | 1 | `does not provide an export named 'declaredThemeLines'` |
| Step 4: the four test files | 0 | 50 tests, 48 pass, 0 fail, 2 todo |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 209 tests, 207 pass, 0 fail, 2 todo |

## Deviations from the plan

- The table of Office values has more values and names, with their source in the task file.
- The task did not change the instructions of the model. Without that text, the model had only the rule to use the most frequent colour. I added one item and a test.
- The first master comes from the resolver, not from new code in `pptx-pictures.ts`.

## STOP and retries

The first run of Step 4 gave one failure. The test for the font reference read the first line of the summary, and that line now has the theme. I changed the test to find its line by name.

## Not proven

- No command measures whether a model obeys the new instruction. The generation runner of Task 168 can measure it.
- Other programs than Office and Google Slides have default themes too. FR-163 does not name them, so their values count as declared. [Task 163](task-163-weigh-observed-use-by-role.md#correction-of-five-more-defects) gives the values of Google Slides.
