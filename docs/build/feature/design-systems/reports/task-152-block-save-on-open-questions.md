# Task 152 Report · Block save on open questions

Read this file to check the results of [Task 152](../plan/task-152-block-save-on-open-questions.md).

## Result

An open question stays in the draft across turns and direct edits, and a save with an open question fails with `DESIGN_PROPOSAL_CONFLICT` before any write. A question closes only when a decided change of the current turn answers its subject and scope, or when a user line `Q`, its number and a colon gives an answer. `keepBase` closes no question. The revision tells the model the open questions as numbered data. Claude executed this task in the foreground.

## Files

- Change `apps/host/src/modules/design-systems/design-review.ts`: add `mergeQuestions` and its helpers.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `start` merges the prior and the new questions before it stores the draft, `review` merges the questions after a direct edit, and the revision instructions give the open questions as numbered data.
- Change `apps/host/src/modules/design-systems/design-systems.service.ts`: `save` fails when `review.questions` is not empty.
- Change `apps/host/src/modules/design-systems/design-instructions.ts`: add `questionTopics`. This file is not in the Files block. See Deviations from the plan.
- Change `apps/web/src/pages/design-systems/components/design-review.tsx`: each open question shows `Q`, its number from 1 and a colon. This file is not in the Files block. See Deviations from the plan.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `todo` and the header sentence about known defects, return `proposals` from `setup`, enable `open questions block the save` and add `a gap change keeps an accent question until the user sets the accent`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the two named tests | 1 | `# pass 0`, `# fail 2`. Each test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 1, then 0 | The first build failed with `TS2339`, because the model insights can be `{}`. A typed binding to `DesignInsights` fixed it |
| Step 5: the three test files | 0 | `# pass 44`, `# fail 0`, `# todo 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 186 pass, 0 fail, 6 todo |
| `mergeQuestions` on 12 inputs, a manual run on the built code | 0 | Each output is the expected one |
| The same checks after the round 1 fix | 0 | Step 5 `# pass 44`, `# fail 0`, `# todo 0`; suite 186 pass, 0 fail, 6 todo; the 118 sentences of the Task 146 report give the same records |
| `mergeQuestions` on the 12 inputs and 5 inputs from round 1, a manual run on the built code | 0 | Each output is the expected one |
| The same checks after the round 2 fix | 0 | Step 5 `# pass 44`, `# fail 0`, `# todo 0`; suite 186 pass, 0 fail, 6 todo |
| `mergeQuestions` on a gradient question with a ban and with an unrelated value, a manual run | 0 | The ban closes the question, and the unrelated value keeps it |
| The same checks after the round 3 fixes | 0 | Step 5 `# pass 44`, `# fail 0`, `# todo 0`; suite 185 pass, 1 fail, 6 todo. The fail is `EBUSY` in `apps/host/tests/brand-logo-renderer.test.mjs`, which passed alone |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | 57 components, 0 findings |
| `vitest run` of `tests/design-system-review.test.tsx` and `tests/design-system-setup.test.tsx` | 0 | 2 files, 25 tests pass |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `# pass 16`, `# fail 0` |
| A direct edit to the current accent value on the built Host | 0 | The accent question closes, the value and the source do not change, and the save succeeds |
| The same checks after the confirmation fix | 0 | Step 5 `# pass 44`, `# fail 0`, `# todo 0`; suite 185 pass, 1 fail, 6 todo. The fail is `EBUSY` in `apps/host/tests/brand-font-renderer.test.mjs`, which passed alone. The patch with the ban keeps the question |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

The 12 inputs: an accent value, a required and a forbidden layout, an unrelated change, a numbered answer, a blank numbered answer, a number outside the list, a number with more digits, a repeated question, a value for one of two font roles, a scoped value, and a repeated question with spaces.

## Decisions in the code

- `questionTopics` finds the subjects and the scopes of a question with the aliases and the scope words of the reader. A layout after a scope word, as `on cover`, is a scope. Another layout, a theme role, also without a value, or a gradient is a subject.
- A question binds one subject and at most one scope. Another question is unbound, and only a numbered answer closes it.
- A value for a role closes the question with a `set` or `require` record with a value. A layout question or a visual question, as a gradient question, closes with a `require`, `forbid` or `prefer` record. A direct layout choice of the review gives a `prefer` record. A direct edit to the current value of a role is an answer for that role when the role has no open conflict and no record of the same patch names the role or bans the value. It changes no value, source, turn or edit marker.
- The changes of a turn are the decided records of that turn, so a side of an open conflict closes no question.
- A numbered answer uses the number of the question in the prior list, from 1. The automatic no-change question is not in that list, so the model questions come first.
- The merged text of a question is its trimmed NFC text.

## Deviations from the plan

- Step 3 says "For each prior question use the same aliases and scope tokens as readInstructions." These aliases and scope words are private to `design-instructions.ts`, and the Files block does not have that file. Claude added the export `questionTopics` to it, because a copy of the aliases in `design-review.ts` would differ from the reader. `readInstructions` did not change, and the 118 sentences give the same records.

- Step 3 says "Show question numbers starting at 1." Only the web page shows the questions, and the Files block does not have it. Claude added the number to each question on the review page, as `Q1: question`, so the user can write a numbered answer.

## Later change

On 25 December 2026, a review of the save gate found that an answered question stayed open when the new reading repeated its text. The first decision table put the repeat before the answer, so the user could not save. The answer of the user now comes first:

- `mergeQuestions` removes an answered question from the prior list and from the new list of the same turn. This applies to a numbered answer and to a value.
- The revision instructions tell the model to give only the questions that stay open, and not to ask an answered question again in other words.
- The new test `an answer closes a question that the new reading repeats` failed before the change. Two broken versions of the function also made it fail.

A question that a later turn asks again is a new question. The user answers it again.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found that the questions did not use the aliases and the scope words of the reader. `Should we use cards on cover?` was unbound and stayed after `Use cards on cover.`. A question that named `cover` and the accent took `cover` as a scope. `Có dùng bảng so sánh không?` did not bind the table. Claude added `questionTopics`, and `mergeQuestions` uses it.

Round 2 found that a gradient question stayed after `Do not use gradients.`, because only a layout subject took a decision without a value. Now a visual subject also takes a `require`, `forbid` or `prefer` record as its answer.

Round 3 found two more defects. Claude fixed both:

1. A direct edit to the current value of the accent did not close the accent question, because the edit changed nothing. Now such an edit is an answer for the role, and nothing else changes.
2. The review page did not show question numbers. Now each question shows `Q` and its number.

In a confirmation round, Gemini confirmed both fixes and found that a patch with the confirming edit and the rule `Do not use accent #2563EB.` closed the question. Now a record of the same patch for the role, or a ban of the value, keeps the question open.

In a second confirmation round, Gemini confirmed this guard and gave `T152: SIGN-OFF`.

## STOP and retries

- Step 3: the first build failed with `TS2339`. See Checks.

## Not proven

- No test checks a question that the model asks again in other words. The Host compares only the text.
- A sentence with a word that the reader does not know, as `Use #123456 for the accent`, gives no record, so it closes no question. A numbered answer closes it.
- No web test checks the question numbers. `test:ui-visual` passed, but its screens show no open question.
- A scoped value, as `Use #123456 for the accent on cover slides`, does not close a question without a scope.
