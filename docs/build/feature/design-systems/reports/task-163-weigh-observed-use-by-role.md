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

The full proposal path ran on `semh_demo.pptx` and `SEMH_presentation.pptx` with a constant model response. Both drafts had no blocker, no conflict and no question.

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

## Later change

On 25 December 2026, seven first readings of `semh_demo.pptx` with the real model had the main accent `#0E7C93`. But only four had an accent 2 from the deck, and only one had an accent 3 that is another accent of the deck. The model omitted an accent, or it gave the text colour to an accent. The owner approved three changes on that day.

**Accent 2 and accent 3.** The Host fills them with the next accents of the slides by strength. The three accents are different, and none is the colour of the text.

- A decision of the user or of a guideline for a role stays. Two accents can then be equal, or an accent can be equal to the text. For this, the guideline line must have the name of the role and the colour, as `Secondary accent #2A3339.`
- A request without a code is a decision too. After `Make the second accent yellow.` the colour of the model stays, also when the model cites the deck for it.
- Words that only name a role, as `Use the second accent for charts.`, do not keep a colour that another role already has.
- The declared theme colour of the same slot comes before the slides (FR-163). When two files declare different colours for the slot, the draft has a conflict for the user (FR-164).
- When the slides have too few accents, the role takes a free accent of the model. Then it takes its starting value, or another starting accent when a role already has that value.
- When a later turn gives the colour of an accent to another accent or to the text, `separateAccents` gives a free colour to the first one.
- A list of colours in `notUsed` does not name an accent or the text colour of the draft.

The citation of a filled accent is the slide, not the style summary. One expected value of the first test changed for this reason.

**Names of the accents.** The Host now fills accents 2 and 3, so it must know when the words ask for one of them. These names are new:

| Role | Names |
| --- | --- |
| Accent 2 | `second accent`, `secondary color`, `secondary colour`, `màu phụ`, `màu nhấn phụ`, `màu nhấn phụ 1`, `màu nhấn 2`, `màu nhấn thứ 2`, `màu nhấn thứ hai` |
| Accent 3 | `màu nhấn phụ 2`, `màu nhấn 3`, `màu nhấn thứ 3`, `màu nhấn thứ ba` |
| Accents 2 and 3 | `secondary accents`, `secondary colors`, `secondary colours`, `các màu phụ`, `các màu nhấn phụ` |
| The three accents | `accents`, `các màu nhấn` |
| No role | `màu phụ đề`, `các màu phụ đề` (the colour of a subtitle) |

The Vietnamese names need their tones, because `màu nhãn` is the colour of a label. After a name of more than one accent, the model decides which role gets which colour code.

A word for all colours, as `colors`, `palette` or `màu`, now names each colour role in a later turn. Before, it named only the accent, the background and the text. After `Use warmer colors.`, the Host then put the deck colours back into the other roles. The new rule has a cost in a later turn. After `Use the colors of my deck.`, a colour that the model guesses can replace a deck colour. In a first reading, such a word still names no role. So after `Use warmer colors.`, accents 2 and 3 now come from the slides, as the accent and the text did before. Before this change, the colours of the model stayed in these two roles.

**Instruction.** These sentences replace the text of Step 4 about counts:

> Counts describe usage, and the colours in them are the evidence for the color roles. Give color.surface, color.border and the accents from the shape fill colours. Give color.text and color.muted from the text colours. A pale fill is for color.surface or color.border. A grey text colour is for color.muted. Each strong colour is for one of color.accent, color.accent2 and color.accent3. The Host measures the slides, and it corrects the accents and color.text. Omit a role without a matching colour. Do not infer font.heading or font.body from frequency. Never report observed alternatives as conflicts or questions. When no shape has a strong colour, a strong text colour can be color.accent. Take the other theme values from it like from other text.

The Host also sends the layouts of the draft without `source`, because the tool refuses that key.

**Form errors.** The new file `reading-forms.ts` reads the argument of the tool. It accepts a form error that does not change the content. All other errors go back to the model.

| Form of the model | The Host reads it as |
| --- | --- |
| No `conflicts` | An empty list |
| An item of `notUsed` without `from` | `from` is `null` |
| `components` as a list where the one text of each item is a different name | An object with these names |
| A layout as a text, or with a `source` of the Host | An object with the ID and without `source` |
| Only closing quotes, brackets or white space after the JSON object | The object without these marks |

### Results of the change

The test files have 11 new tests: eight in `design-system-creation.test.mjs` and three in `design-system-review-rules.test.mjs`. I put 105 defects into the compiled files in memory, one at a time. The first round showed gaps in the tests, so I added cases. Now each defect fails a test. One new case also found a real defect: a deck with one accent that is equal to a starting accent had two equal accents.

The input of the measurement is the same as on 19 December: the same words, `semh_demo.pptx`, two font files and `DeepSeek-V4.1-Flash`. One of the last seven readings had the slide images, and one ran in the browser.

| Criterion | 19 December | 25 December, before | 25 December, after |
| --- | --- | --- | --- |
| First readings with a draft | 5 of 7 | 7 of 7 | 7 of 7 |
| Refused replies in the first readings | 11 | 4 | 3 |
| Later turns with a draft | 2 of 4 | 2 of 3 | 6 of 7 |
| Accent `#0E7C93` and text `#2A3339` | 5 of 5 | 7 of 7 | 7 of 7 |
| Accent 2 from the deck | 5 of 5 | 4 of 7 | 7 of 7 |
| Accent 3 is another accent of the deck | 5 of 5 | 1 of 7 | 7 of 7 |
| Surface from the deck | 2 of 5 | 3 of 7 | 7 of 7 |
| Muted text from the deck | 4 of 5 | 5 of 7 | 7 of 7 |
| Border from the deck | 1 of 5 | 3 of 7 | 7 of 7 |

- The Host sets the accents and the text. The model alone gave the surface, the muted text and the border, so these three rows show the effect of the new sentences.
- Two of the three refused replies had no `conflicts`, and one of these had `kind` in its components. The Host accepts these two forms since that run, so six of the last seven readings ran without them. The third reply had `requiredLayouts` outside `insights`, and the next reply of the model was right.
- Four rules came after the measurement: the declared theme, the accent names, words that only name a role, and equal colours in a guideline. They change no draft in the replay of the next item, and no real model ran with them. `semh_demo.pptx` declares no theme.
- I replayed the 58 saved replies of the three measurements without a model. The Host accepted 29 of them at the time of their run, and it accepts 47 now. Each accepted draft had the accents `#0E7C93`, `#D9531E` and `#7AB800`. In one of them the user asked for `#7AB800` as the accent, and `#0E7C93` became accent 3.

These are the accents for the other decks of the owner:

| Deck | Accent | Accent 2 | Accent 3 |
| --- | --- | --- | --- |
| `SEMH_presentation.pptx` | `#D9531E` | `#0E7C93` | `#F2DC1E` |
| `test_activity.pptx`, `test_problems.pptx`, `test_usecase.pptx` | `#D9531E` | `#F2DC1E` | `#0E7C93` |
| `test_requirements.pptx` | `#D9531E` | `#0E7C93` | `#0F6B57` |
| `Invigilation_Scheduling.pptx`, `Invigilation_Scheduling_M1-M4_original.pptx` | `#0E7C93` | `#0F6B57` | `#D9531E` |
| `test.pptx` | `#C5EF72` | `#1F4661` | `#68DFCE` |

### Defects that the change does not correct

I found these defects in the checks of this change. They are older than the change, and the owner did not approve a correction.

| Input | Draft | Cause |
| --- | --- | --- |
| A guideline line as `Primary: #112233`, `Accent: #112233` or a table row, without a deck | The starting value | `clauses` in `sample-content.ts` (Task 150) cuts the text at the colon. Then the colour has no role, and `cleanSample` removes it |
| A first reading with a deck and `Make the accent green.`, when the model cites the deck for the green | The strongest accent of the slides | `applyObserved` keeps a request without a code only when the model gives no citation |
| A first reading with a deck and `Màu nhấn chính màu xanh lá.` | The strongest accent of the slides | The Host does not know the name `màu nhấn` of the main accent |
| A deck that declares its theme, when the model omits the accent or the text | The starting value | `isDecided` protects the role, but no source gives the value |

### Not proven by the change

- The highlighter `#F2DC1E` becomes an accent in four decks. The Host measures use, and it cannot know that the style guide permits this colour only as a highlighter.
- One later turn ended without text and without a call of the tool. The Host gave `DESIGN_PROPOSAL_MISSING`, and the user must send the answer again.
- In one later turn the model changed the words of a rule that it replaced. The Host compares the exact text, so the old rule stayed next to the new one.
- A direct edit in the review form does not give a free colour to another accent.
- The measurement has one deck and one model.

## STOP and retries

- One retry of the fourth broken rule, because my first replacement text was not valid JavaScript.
- After the first report, a review found two defects in my deviations: the word for all colours, and the warning with only two colours. I reproduced both, added the cases to the test, saw it fail two times, and changed the code. The last row of `Checks` shows the run after this change.

## Not proven

- The rule does not find the documented accent `#7AB800` in a deck. On `semh_demo.pptx` this colour is in small titles and bullets, and it is third by slides. The warning names it. The owner gives the true accent of each deck as a label.
- The body rule counts characters. In `test.pptx` it gives the muted colour `#456174` and not the darker `#142F45`.
- A dark deck keeps the background and the text of the starting design when the model does not change them.
- The reader does not read group shapes, custom shapes, theme fills of a background or colours in tables and charts.
- No real model read the first version of the instruction before 25 December. `Later change` gives the measurements.
