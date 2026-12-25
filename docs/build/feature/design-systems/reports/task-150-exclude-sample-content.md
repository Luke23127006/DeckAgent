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

A check used 28 forms of a guideline with 55 values, and 14 forms with 15 values that must stay out. Before the change, 9 of 55 values stayed in the draft, and now 54 stay. `Grid: 10 columns` is the value that the Host still removes. The Host kept out 14 of 15 before, and it keeps out 15 now. All files of this check are synthetic.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found one defect: the file word `Soft` in `Soft Corp` was copy, and the model value `shadow: 'soft'` stayed in the profile. The three values of `shadow` are fixed by the schema, so they are style words. Claude added `shadow`, `none`, `soft` and `strong` to the vocabulary.

Round 2 found no defect of the three kinds in the contract and confirmed the round 1 fix. Gemini gave `T150: SIGN-OFF`.

## STOP and retries

none

## Not proven

- The vocabulary is English only. A Vietnamese style word that a file gives, as `màu`, is copy when the user did not write it.
- A number without a unit is bound only by its own clause. A table that gives a role in one clause and such a number in the next makes the number copy.
- The Host does not check that the role of a guideline value is right. The model decides that `Primary` is the accent.
- The Host reads rules in words only from `.md` and `.txt` files as a guideline. In a check, a DOCX and a PDF each lost 4 of 5 English rules, and a DOCX lost 3 of 3 Vietnamese rules.
- A common word of a file, as `is` or `one`, is copy. A model rule that uses such a word, and that the user did not write, is removed.
- A model paraphrase of a file rule is removed, because a cited rule must be an exact clause.
- The model can still give sample text in `notUsed` and `insights`. This task checks only the theme, the rules and the profile.
