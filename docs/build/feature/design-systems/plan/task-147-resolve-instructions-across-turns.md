# Task 147: Resolve instructions across turns

Read this file to replace earlier instructions only for the same subject and scope and keep unrelated conflicts open.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (conflict and replacement rules, UC-010.A7, UC-010.A12, FR-096.c, FR-161 and FR-164)
- `apps/host/tests/design-system-review-rules.test.mjs` (`setup`, `requireCards`, `forbidCards` and the three revision tests)
- `apps/host/src/modules/design-systems/design-instructions.ts` (`DesignInstruction` and `readInstructions`)
- `apps/host/src/modules/design-systems/design-review.ts` (`preserveRules`, `preferWords` and `retainEvidence`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start`, `review` and `view`)
- `packages/presentation/design/src/brand-reading.ts` (`applyBrandReading`, conflict validation)
- `packages/presentation/design/src/contracts.ts` (`RuleConflict`)
- `packages/contracts/src/design-systems.ts` (`DesignSystemConflict`) and `packages/contracts/src/design-system-validation.ts` (`proposalFields`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-instructions.ts` (merge instructions, rules and conflicts)
- Change: `apps/host/src/modules/design-systems/design-review.ts` (`preserveRules`, `retainEvidence` and `reviewProposal`)
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`HeldProposal`, `start` and `review`)
- Change: `packages/presentation/design/src/contracts.ts` (`RuleConflict`)
- Change: `packages/presentation/design/src/brand-reading.ts` (`applyBrandReading`, conflicts)
- Change: `packages/contracts/src/design-systems.ts` (`DesignSystemConflict`) and `packages/contracts/src/design-system-validation.ts` (`proposalFields.conflicts`)
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (revision and scope)

**Interfaces:**
- Uses: `readInstructions(words: string, turn: number): DesignInstruction[]`. Records have `id`, `turn`, `subject`, `scope`, `operator`, `value`, `text` and `replaces`.
- Add `readonly scope?: string` to both conflict interfaces and `scope: nonEmptyText.max(100).exactOptional()` to each wire conflict.
- Produce these exports in `design-instructions.ts`.

```ts
export function mergeInstructions(prior: readonly DesignInstruction[], next: readonly DesignInstruction[]): DesignInstruction[]
export function activeInstructions(history: readonly DesignInstruction[]): DesignInstruction[]
export function mergeConflicts(prior: readonly RuleConflict[], current: readonly RuleConflict[],
  active: readonly DesignInstruction[], turn: number): RuleConflict[]
```

- Change `preserveRules(from: DesignSystem, reading: BrandReading, refining: boolean, history: readonly DesignInstruction[]): BrandReading`.
- Keep `retainEvidence(prior: BrandReading, reading: BrandReading): BrandReading`.

**STOP when:** Task protocol only.

**Forbidden:** Clear conflicts by omission. Use a model source label as user authority. Remove a `todo` option outside Step 1.

- [x] **Step 1: Enable the three revision tests and add a scope test**

Remove only the `{ todo }` option from these tests in `apps/host/tests/design-system-review-rules.test.mjs`. Keep each assertion and precondition.

- `a file conflict stays after an unrelated revision`
- `a later turn replaces an earlier requirement`
- `a later turn replaces an earlier ban`

Append this test for a different scope of the same subject. Check resolution on the third turn.

```js
test('a scoped revision keeps a global question until a global answer', async t => {
  const clash = { subject: 'color.accent', values: ['#E4572E', '#2563EB'] }
  const { propose, service } = setup(t, [
    { ...empty, conflicts: [clash] },
    { ...empty, rules: ['Use #E4572E on cover.'], ruleSources: [null] },
    { ...empty, theme: { 'color.accent': '#2563EB' } },
  ])
  const one = await propose('Accent #E4572E. Accent #2563EB.')
  need(one.proposal.conflicts.length === 1, 'the two colors conflict')
  const two = await propose('Accent #E4572E on cover.', one.requestId)
  assert.deepEqual(two.proposal.conflicts.map(c => c.subject), ['color.accent'])
  const three = await propose('Accent #2563EB.', two.requestId)
  assert.deepEqual(three.proposal.conflicts, [])
  assert.deepEqual(three.proposal.review.blocking, [])
  assert.ok(three.proposal.rules.includes('Use #E4572E on cover.'))
  assert.equal(service.save(three.proposal, 'Scoped', 0, null).saved.version, 1)
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(a file conflict stays|a later turn replaces|a scoped revision keeps)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 4`. Each named test gives `ERR_ASSERTION`.

- [x] **Step 3: Resolve records by turn**

Use `[subject, scope]` as the key. Compare canonical strings. Use `all` for an absent scope.
For each new record set `replaces` to the IDs of every active earlier record with its key.
Keep the full history in the held draft. Never mutate the prior draft.
Compute active records by removing all referenced IDs. Preserve input order. Use only active records for checks and filters.
Apply this table after grouping by key. Use the first row that matches.

| Signal | Action |
| --- | --- |
| The same turn gives distinct `set` values, opposite require and forbid operators, or sets and forbids one value | Keep one conflict with its distinct alternatives. Apply neither side. |
| A new unambiguous `set`, `require` or `forbid` resolves the same key | Remove only that conflict. For a set, require the draft to contain its value before save. |
| The reading repeats a prior conflict | Merge distinct values in prior order. |
| The key has no answer in the new turn | Keep the prior conflict and its alternatives. |
| No row matches | Keep the current conflicts for this key. |

Use literal values or the original clauses for alternatives without values. Apply the same grouping to model conflicts.
Keep conflicts without a parsed instruction. Accept exactly `subject`, `values` and optional `scope` in `applyBrandReading`.
Use the wire bounds. Keep omitted scope absent. For global layout conflicts use `layout.` plus the layout ID.
Add this prompt sentence. `Give each conflict its subject, values and scope. Use all for the whole design or a layout ID.`
Do not resolve an equal-source file conflict with a suggestion. Retain the base value for the disputed role.
Keep the existing repair limit. Pass the merged conflicts through `retainEvidence`.

- [x] **Step 4: Remove superseded rules without losing parallel fields**

Apply `mergeInstructions` to each successful revision and review patch. Use a new turn only for a user change.
Create `set` records for actual theme edits with the role, `all` and the new value.
Retain each superseded clause once in `notUsed` with reason `Replaced by your rules.` and `from: null`.
Preserve the source of a displaced file rule. Never copy an entire user message.

- Parse each inherited rule separately for its key. Match by key and operator, then by exact clause text for unknown subjects.
- Suppress replaced rules even when the model repeats them. Keep new rules first, then surviving inherited rules in prior order.
- Preserve unmatched inherited rules. Exclude a superseded rule only on its own key. Remove obsolete bans from the filters.
- Map rule text, source and kind together by original index before filtering. Rebuild all three arrays in the final order.
- Pass the original reading rows to `proposalProfile` for length validation. Never index filtered rows into the old kind array.
- Recompute layout flags from the active history. A prior exclusion in `insights` cannot veto a later requirement.
- For an absent requested literal, keep the existing blocker until the proposal contains it. Check only its own scope.
- Apply the same conflict merge to direct theme edits. Keep the existing failure recovery for a stopped or failed revision.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-save.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 5`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
