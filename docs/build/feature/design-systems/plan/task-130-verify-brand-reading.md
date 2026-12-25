# Task 130 · Check the brand reading

Read this file to check the brand reading.

**Type** Code

**Read first**

- [Global Constraints and Task protocol](README.md#global-constraints)
- `docs/UCs/design-systems.md` (UC-010 and BR-017)
- `docs/conventions/docs.md`, `docs/conventions/code.md` (Contracts), `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`, `.agents/skills/codebase-design/SKILL.md`, `.agents/skills/asd-ste100/SKILL.md`

**Files**

- `packages/presentation/design/src/` in `brand-reading.ts` (applyBrandReading), `index.ts` (contrast exports), `contracts.ts` and `profile.ts` (component styles).
- In `apps/host/src/modules/design-systems/` change `design-profile.ts`, `design-systems.proposals.ts`, `design-systems.prompts.ts` and `design-systems.service.ts`. Add `design-review.ts` for the reading checks.
- In `packages/contracts/src/` change `design-systems.ts`, `design-system-validation.ts` and `index.ts`.
- Test in `apps/host/tests/design-system-creation.test.mjs`.

**Interfaces**

Use `applyBrandReading(from, reading, files)`. Return checked `DesignSystemProposal` values from `proposed(requestId: string)`. Reject an unsafe save with `DESIGN_PROPOSAL_CONFLICT`.

- [x] **Step 1. Reproduce the risk**

Add the test to `apps/host/tests/design-system-creation.test.mjs`. Use the existing fixtures.

```js
test('Check the brand reading', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const runs = createProposals(db.db, ds, new BrandFileStore({}), {
    ...reading, theme: { 'color.text': '#FFFFFF' }
  })
  const { proposal } = await runs.start(input)
  assert.throws(() => ds.save(proposal,'Unsafe',0,null), {code:'DESIGN_PROPOSAL_CONFLICT'})
})
```

- [x] **Step 2. Implement the changes**

Keep the base rules and apply explicit colors. Check contrast, missing requests and excluded layouts.

Use UC-010.A12 for a file and an explicit user instruction. Ask about conflicts between equal sources. Preserve each inherited rule unless a replacement identifies it. Check explicit hex colors and layout requests. Check text with the existing `MIN_CONTRAST`. Flag a missing font, reversed hierarchy and unverified defaults. Keep provenance and questions in the report. Exclude sample content from reusable styles.

- [x] **Step 3. Check the result**

Run `corepack pnpm@11.28.5 build` and `node --experimental-test-isolation=none --test apps/host/tests/design-system-creation.test.mjs`.

Expected exit code 0. Record any unavailable provider or browser separately.

- [x] **Step 4. Write the report file and stop**
