# Task 150 Report · Exclude sample content

Read this file to check the results of [Task 150](../plan/task-150-exclude-sample-content.md).

## Result

The Host keeps sample copy out of the theme, the rules and the profile, in the first reading and in each revision. Before it cuts the prompt, it indexes every original text part of the brand files. A word outside the style vocabulary, and a number or a color that no clause binds to a role, is copy. A bound literal is style evidence. The draft keeps the index and the delivered fragments in memory for its revisions. A new theme value, token, component or layout value, visual text or rule with a copy token that the user did not write, and that no style evidence supports, does not enter the design. A starting value and the words of the user always stay. The Host gives each new rule its kind from evidence and never from the label of the model. Claude executed this task in the foreground.

## Files

- Create `apps/host/src/modules/design-systems/sample-content.ts`: `SampleIndex`, `indexSamples` and `cleanSample`.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `HeldProposal` has `sampleIndex` and `supplied`. `start` calls `cleanSample` after `checkCitations` and before `preferWords` and `attributeTheme`, and gives the cleaned guidance to `proposalProfile`.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: add the sentence `Give the exact rule sentence and location for a file rule.`
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `{ todo }` from `sample content does not enter the design` and add `a revision cannot promote a sample name or a sample number to a style`.
- Change `e2e/design-system-reading.test.mjs`: `brand.md` has the cited rule `One idea per slide.`
- Change `e2e/design-system-save.test.mjs`: the first read of the profile test gives the words `Never use gradients. [workflow]`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the two named tests | 1 | `# pass 0`, `# fail 2`. Each test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: the four test files | 0 | `# pass 48`, `# fail 0`, `# todo 1` |
| `typecheck`, `lint`, `check:boundaries` | 0 | Pass |
| `format:check` | 1, then 0 | The first run found a missing blank line in `sample-content.ts`. `scripts/format-layout.mjs --write` fixed it |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 183 pass, 0 fail, 7 todo |
| The 118 sentences of the Task 146 report | 0 | The same records. `readInstructions` did not change |
| `indexSamples` and `cleanSample` on a sample file, a style summary and three readings, a manual run on the built code | 0 | Each output is the expected one |
| The same checks after the round 1 fix | 0 | Step 5 `# pass 48`, `# fail 0`, `# todo 1`; suite 183 pass, 0 fail, 7 todo |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- The product owner delegated a conservative vocabulary. A model word that is not in the vocabulary and that a file also gives is copy, so the Host can remove a style word that the user did not write. This trade-off is accepted.
- The vocabulary has the lists of Step 3, the words of the layout IDs, the theme key segments, the component names and the visual keys, each with `s` and `es`. It also has the units `px` and `pt`, so that a size in a rule is not copy, and the word `shadow` with its three schema values `none`, `soft` and `strong`. A schema value cannot carry sample copy, so the Host does not check the `shadow` token.
- A clause binds a color to the color roles that `namedRoles` finds in it. It binds a number to the `type` and `space` roles that it finds, or to a style property (`radius`, `gap`, `border`, `margin`, `spacing`, `size` or `columns`) when the number has the unit `px` or `pt`.
- A style summary gives only style evidence: its colors and its sizes before `px`, with no single role. Its counts are not evidence.
- A visual text or a rule text has copy when a word token is copy, or when a number or a color is copy and no style evidence of any role has it.
- A new rule with a citation must be one exact clause at the cited location, or the Host drops it. A cited clause of a `.md` or `.txt` file without `example`, `note` or `customer` is a guideline, and the copy check does not apply to it.
- The kind of a new rule comes from the first row that applies: a user instruction with the same subject, scope and operator, then a guideline that starts with `must`, `always`, `never` or `do not` and has a style word, then `preferred`. An inherited rule keeps its kind.
- When the model gives no profile, `cleanSample` does not make one, and the new rules take `preferred`.
- Motion goes when no static fallback stays in the guidance or in the starting profile.
- The check uses the words of all turns and the values of `intent`.

## Later change

On 25 December 2026, a check showed that a guideline without a deck lost most of its values. `clauses` cut the text at the colon, so `Primary: #112233` gave a colour without a role. The owner approved a correction. These rules replace the rules for a colour and a number in a guideline:

- A guideline is a text part that is not a slide. The text of a slide keeps the old rule, also in a ZIP file.
- Each hex colour and each size with `px` or `pt` in a guideline is style evidence for any role. So a table, a list, a token file or a Vietnamese label can give a value.
- A value is no evidence in a sentence that starts with `example`, `note`, `customer`, `ví dụ`, `ghi chú` or `khách hàng`. It is also no evidence after a ban, as in `Never use red #FF0000`. The name of a role in the clause still binds it.
- A ban with an exception, as `Do not use a color other than #112233.`, is not a ban of the value.
- A general word in a ban, as in `Avoid these colors: #FF0000`, is no role.
- A colon before a colour ends no clause. A colon before a number that ends the clause ends no clause. So `Body: 22` binds the size, and `Revenue: 73` stays copy.

On 26 December 2026, the owner refused fixed lists of words that decide what a guideline means. The model now reads the meaning, the Host checks the evidence, and the user reviews the result. So the rules above for `example`, for a ban and for a general word no longer apply to a guideline. The text of a slide keeps the old rules.

- The model gives a kind to each text file: `guideline` or `document`. The user does not choose this kind, and the review shows it. A file in a ZIP file has its own kind.
- The model gives each rule as one object with its text, its kind and its place. The kinds are `required`, `preferred`, `forbidden` and `none`.
- The Host keeps a rule of a guideline only when its text is one or more complete lines or sentences at the cited place. The comparison ignores marks and upper case, and it knows no word of a language. In a PDF, a line that starts in lower case goes on from the line before it.
- The unused list gets each rule of a document, each sentence without an instruction, and each text that is not at its place. Each item has a reason. A starting rule can stay a plain text.
- A sample slide gives only the kind `preferred`. A ban of a sample slide goes to the unused list.
- When the first reading gives no kind for a file or no answer for a colour, the Host asks the model one time. A colour that stays without an answer goes to the unused list.
- The review shows the line above each rule, for example `Don't`. The user can change the kind of a rule or remove the rule. A text that bans something stays a ban when its kind changes. A removed rule does not come back in a later turn, and its colour ban ends.
- The prompt for slides gives the kind of each rule together with its text.

A measurement used DeepSeek-V4.1-Flash and six invented files in English, Vietnamese and French. I wrote the code with four of them. The two others stayed closed until the last check, and each had three readings. A point is a rule with the correct kind, or a colour with the correct role.

| File | Word lists, same replies | Model and Host checks |
| --- | --- | --- |
| Guideline, DOCX, not opened before | 11.0 of 24 | 23.0 of 24 |
| Report, PDF, not opened before | 0 rules of the report | 0 rules of the report |

One pass rule of the last check failed. It said that no colour of the report is in a role. In two of three readings, the text colour `#000000` came from the style summary of the report.

The owner then approved a correction. A PDF that is a document gives no colour from its style summary, and the unused list shows the colour with a reason. A PDF keeps its colours when each page is wider than it is high, because a sample deck has such pages. The model calls each file that is no guideline a document, so the kind alone cannot find a sample deck. When the words of the user name the role, the colour stays. The background, the surface, the text and the muted text are one group, so the name of one role counts for the group. The page colours without a source go back together with the text colour, so the text stays readable on a dark start. The Host now also uses the kind of a file that the model gives only in its second reply. The same six saved replies ran again without a model call. No colour of the report is in a role now, and the three drafts of the guideline did not change. This is no new measurement, because the replies are the same.

In the six readings, no rule had the opposite meaning, and no banned colour had a role. The three type sizes of the guideline were in the theme in each of its three readings, but in two of them the source was `inferred`. One reading had one false ban, which is the first limit in [Not proven](#not-proven).

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found one defect: the file word `Soft` in `Soft Corp` was copy, and the model value `shadow: 'soft'` stayed in the profile. The three values of `shadow` are fixed by the schema, so they are style words. Claude added `shadow`, `none`, `soft` and `strong` to the vocabulary.

Round 2 found no defect of the three kinds in the contract and confirmed the round 1 fix. Gemini gave `T150: SIGN-OFF`.

## STOP and retries

none

## Not proven

- The vocabulary is English only. A Vietnamese style word that a file gives, as `màu`, is copy when the user did not write it.
- A number without a unit is bound only by its own clause. A table that gives a role in one clause and such a number in the next makes the number copy.
- The model can record a dropped design proposal as a ban. The owner accepted this limit, because the user sees the rule in the review and can remove it.
- The Host does not check that the kind of a rule, the kind of a file or the role of a colour is right. The model decides them.
- A report with only landscape pages still gives its colours. A sample deck with one portrait page gives none.
- The style summary is no source of a rule. The Host refuses each rule that cites it, also in a guideline. The model gave no such rule in the last twelve readings.
- A sentence as `Keep the text short.` or `Ít chữ, nhiều hình.` names the text, also when it asks for no colour. Then the text colour of the report stays, as before the correction.
- The Host refuses a page colour of a report only when the model cites the report. Without a citation, the colour is a guess of the model, and it stays when no other page colour is refused.
- A colour that the model cites from the image of a PDF page stays, also when the PDF is a document. The declared styles of a DOCX document also stay.
- A DOCX table gives each cell as a line. So a cell as `32 pt` or `Bold` can become a rule without its context.
- The line above a rule can be another item of the list when the model did not give that item.
- The measurement has one model and invented files. A result with another model can be different.
- In the text of a slide, a common word as `is` or `one` is copy. The Host removes a rule with such a word when the user did not write it.
- The Host does not use a paraphrase of a file rule. It goes to the unused list, because a rule must be a complete sentence of the file.
- The model can still give sample text in `notUsed` and `insights`. This task checks only the theme, the rules and the profile.
