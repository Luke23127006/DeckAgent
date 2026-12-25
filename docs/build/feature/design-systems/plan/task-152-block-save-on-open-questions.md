# Task 152: Block save on open questions

Read this file to retain unanswered questions across edits and reject a save while any question remains.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (unrelated turns and the save gate, FR-161 and FR-171)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup` and `open questions block the save`)
- `apps/host/tests/design-system-creation.test.mjs` (the test for an incomplete reading)
- `apps/host/src/modules/design-systems/design-instructions.ts` (`DesignInstruction` and `readInstructions`)
- `apps/host/src/modules/design-systems/design-review.ts` (`reviewProposal`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `view` and `review`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (`save`)
- `packages/contracts/src/design-system-validation.ts` (`insightsSchema` and `reviewSchema`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-review.ts` (question merge and `reviewProposal`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start` and `review`)
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts` (`save`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (question gate and resolution)

**Interfaces:**
- Uses: `readInstructions(words: string, turn: number): DesignInstruction[]`, `DesignSystemProposals.review(requestId: string, patch: DesignReviewPatch): DesignSystemProposalView`.
- Uses: `DesignSystemService.save(proposal: DesignSystemProposal, name: string | null, expectedVersion: number, logoPlacement: LogoPlacement | null): DesignSystemSaveResult`.
- Export `mergeQuestions(prior: readonly string[], current: readonly string[], words: string, changes: readonly DesignInstruction[]): string[]` from `design-review.ts`.
- Keep `DesignInsights.questions?: string[]` and `DesignReview.questions?: string[]`. No new model fields.

**STOP when:** Task protocol only.

**Forbidden:** Clear every question on a new turn or on `keepBase`. Gate a warning alone. Change the other test options.

- [x] **Step 1: Enable the save test and add a resolution test**

In `apps/host/tests/design-system-review-rules.test.mjs` remove `{ todo }` only from `open questions block the save`.
Keep its precondition and assertion. Remove `const todo = 'Revision 15 second pass'` and the obsolete header sentence about remaining defects.
Add `proposals` to the returned object of `setup`. Append this test.

```js
test('a gap change keeps an accent question until the user sets the accent', async t => {
  const question = 'Which accent color do you use?'
  const { propose, proposals, service } = setup(t, [
    { ...empty, profile: { tokens: { gap: 12 } }, insights: { questions: [question] } },
    { ...empty, profile: { tokens: { gap: 14 } } },
  ])
  const first = await propose('Make the design compact.')
  need(first.proposal.review.questions.includes(question), 'the accent question is open')
  const second = await propose('Change only the gap.', first.requestId)
  assert.deepEqual(second.proposal.review.questions, [question])
  const keep = proposals.review(second.requestId, { keepBase: true })
  assert.deepEqual(keep.proposal.review.questions, [question])
  assert.throws(() => service.save(keep.proposal, 'Open', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  assert.equal(service.version(), 0)
  const answered = proposals.review(second.requestId, { theme: { 'color.accent': '#123456' } })
  assert.deepEqual(answered.proposal.review.questions, [])
  assert.equal(service.save(answered.proposal, 'Answered', 0, null).saved.version, 1)
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(open questions block the save|a gap change keeps)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 2`. Both tests give `ERR_ASSERTION`.

- [x] **Step 3: Retain unanswered questions**

Keep model questions in `entry.insights.questions`. Compute the automatic confirmation question separately on each view.
In `start` replace the unconditional empty array with `mergeQuestions`. Merge before storing the new draft.
Use the same function for direct edits. Supply only verified changes from the current turn.
For each prior question use the same aliases and scope tokens as `readInstructions`.
Recognize a role name without a value in a question. Map `accent color` and `accent colour` to `color.accent`.
Use a unique recognized subject and scope. Mark zero or multiple matches as unbound.
Show question numbers starting at 1. Number model questions before the automatic confirmation question.

| Signal | Action |
| --- | --- |
| A user value or explicit layout decision answers the same subject and scope | Remove that question only, also when the new reading repeats it. |
| A follow-up line starts with `Q`, its prior number and a colon, followed by a nonempty answer | Remove that numbered question only, also when the new reading repeats it. |
| The new reading repeats an open question | Keep it exactly once. |
| The change has no relation to the question, or the model inferred it, or it is ambiguous or absent | Retain the question. |
| No row matches | Retain the question. |

The product owner delegated the numbered reply syntax. It gives unbound questions a precise answer path without another model field.
Match complete decimal numbers. Ignore blank replies and numbers outside the prior model list.
Keep the answer in the user input. Send prior numbered questions as quoted data in the revision contribution.
Append new questions in reading order. Deduplicate by trimmed NFC text. Do not change the previous draft on failure.
Use `keepBase` only for the automatic no-change question and its blocker.
Preserve the no-change check for a file-only request. Do not turn layout alternatives into questions.

- [x] **Step 4: Guard the write**

After the existing name check, include `proposal.review?.questions?.length` in the conflict guard in `save`.
Throw `new DesignSystemError('DESIGN_PROPOSAL_CONFLICT')` before any store write.
Keep the existing logo error for an unplaced logo without an open question.
Preserve the proposal on rejection. Do not increment the list version.
Leave the six inheritance tests with their current options.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-save.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
