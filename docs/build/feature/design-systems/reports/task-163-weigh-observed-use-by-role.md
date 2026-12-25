# Task 163 Report · Weigh observed use by role

Read this file to learn the result of Task 163, which takes the accent and the text colour from the sample slides.

## Result

The Host counts the colours on the slides for five roles. The strongest accent and body colour go to `color.accent` and `color.text` with the slide as the source. User words, a guideline and a declared theme come first. Two close colours give a warning and no blocker.

## Files

- Create `apps/host/src/modules/design-systems/observed-colours.ts`.
- Change in the same folder: `design-instructions.ts` (`namedRoles`), `pptx-pictures.ts` (`PptxLayout`, `readPptxStyle`), `brand-files.store.ts` (`PptxSample`, `upload`), `design-systems.proposals.ts` (`HeldProposal`, `start`, `view`, `withCharacteristic`) and `design-systems.prompts.ts` (`designSystemReadingInstructions`).
- Change `apps/host/tests/design-system-creation.test.mjs`: one test.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the test | 1 | `OBSERVED_ACCENT_MISSING`, `# fail 1` |
| The case of the two accents before its code | 1 | `# fail 1`, actual `#CC3300`, expected `#0066CC` |
| `apps/host/tests/design-system-creation.test.mjs` after the code | 0 | Pass |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 237 tests, 237 pass, 0 fail, 0 todo |

I also broke five rules one at a time in the compiled file, and the test failed each time. The rules are the accent rank, the contrast guard, the request without a code, the citation without votes and the scope of a question.

## Check with real files

`area` is the rule of the first plan. `slides` is the new rule. The nine decks use approximately two palettes.

| Deck | First by `area` | First by `slides` |
| --- | --- | --- |
| `SEMH_presentation.pptx` | `#F2DC1E` | `#D9531E` |
| `test_activity.pptx` | `#F2DC1E` | `#D9531E` |
| `test_problems.pptx` | `#F2DC1E` | `#D9531E` |
| `test_requirements.pptx` | `#D9531E` | `#D9531E` |
| `test_usecase.pptx` | `#F2DC1E` | `#D9531E` |
| `Invigilation_Scheduling.pptx` | `#F2DC1E` | `#0E7C93` |
| `Invigilation_Scheduling_M1-M4_original.pptx` | `#F2DC1E` | `#0E7C93` |
| `test.pptx` | `#1F4661` | `#C5EF72` |
| `semh_demo.pptx` | `#F2DC1E` | `#0E7C93` |

The style guide of the owner for these decks permits `#F2DC1E` only as a highlighter. It names `#7AB800` as the primary accent.

The full proposal path ran on `semh_demo.pptx` and `SEMH_presentation.pptx` with a fixed model response. Both drafts had no blocker, no conflict and no question.

## Deviations from the plan

I updated the task file with these decisions.

| First decision | New decision | Reason |
| --- | --- | --- |
| Rank an accent by its area | Rank it by the number of different slides, then by area | See the table above. The area gave the highlighter in seven of nine decks |
| Method `pptx.observed.area` for the accent | `pptx.observed.slides` | The method must name the measure |
| Always use the body colour | Not when it makes a contrast failure on the draft background or surface | White text of a dark deck on a white draft blocks the save |
| The leader replaces each suggestion of the model | Not for a request of the user without a code, as `Make the accent warmer.` A word for all colours, as in `Use the colors of my deck.`, is not such a request | User words come first, and a guess of the model is not a colour of the deck |
| Without votes, restore the base for a colour of the style summary | Keep the checked citation | A deck can have its strong colour only in its titles |
| Remove a conflict of exactly the two close colours | Remove a conflict of two or more observed colours | The real deck has four close accents, and a conflict blocks the save |
| The warning names the two first colours | It names each colour with 2/3 of the first strength | On `semh_demo.pptx` four colours are close, and the documented accent is the third |
| No rule for equal accents | `color.accent2` or `color.accent3` takes the displaced accent | The draft of the real deck had the same colour two times |

## STOP and retries

- One retry of the fourth broken rule, because my first replacement text was not valid JavaScript.
- After the first report, a review found two defects in my deviations: the word for all colours, and the warning with only two colours. I reproduced both, added the cases to the test, saw it fail two times, and changed the code. The last row of `Checks` shows the run after this change.

## Not proven

- The rule does not find the documented accent `#7AB800` in a deck. On `semh_demo.pptx` this colour is in small titles and bullets, and it is third by slides. The warning names it. The owner gives the true accent of each deck as a label.
- The body rule counts characters. In `test.pptx` it gives the muted colour `#456174` and not the darker `#142F45`.
- A dark deck keeps the background and the text of the starting design when the model does not change them.
- The reader does not read group shapes, custom shapes, theme fills of a background or colours in tables and charts.
- No real model read the new instruction in this task.
