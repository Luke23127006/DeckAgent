# Task 131 · Read visual references

Read this file to read visual references.

**Type** Code

**Read first**

- [Global Constraints and Task protocol](README.md#global-constraints)
- `docs/UCs/design-systems.md` (UC-010 and BR-017)
- `docs/conventions/docs.md`, `docs/conventions/code.md` (Contracts), `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`, `.agents/skills/codebase-design/SKILL.md`, `.agents/skills/asd-ste100/SKILL.md`

**Files**

- `apps/web/src/pages/design-systems/brand-files.tsx` and `design-system-setup.tsx` in that folder. Update `apps/web/src/text.ts`.
- In `apps/host/src/modules/design-systems/` change `brand-files.store.ts`, `design-systems.prompts.ts`, `design-systems.proposals.ts` and `design-profile.ts`. Add `design-references.ts` for the image tool.
- In `packages/contracts/src/` change `design-systems.ts`, `design-system-validation.ts` and `index.ts`.
- Test in `apps/host/tests/design-system-creation.test.mjs`.

**Interfaces**

Use `DesignSystemProposals.start(body)` and `BrandFileStore.setUse(setupId,fileId,use)`. Add `read_design_references` to the tool list for authorized images only.

- [x] **Step 1. Reproduce the risk**

Add the test to `apps/host/tests/design-system-creation.test.mjs`. Use the existing fixtures.

```js
test('Read visual references', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const files = new BrandFileStore({})
  const ds = system(db.db)
  const runs = createProposals(db.db,ds,files)
  await assert.rejects(runs.start({...input, words:''}),{code:'DESIGN_RULES_EMPTY'})
})
```

- [x] **Step 2. Implement the changes**

Extract the structure of a sample. Send images to the selected model only with explicit consent. Keep the text path available.

Accept an explicit reference image separately from a logo. Use the existing image limits. Use local PPTX shapes and text boxes to make a diagram without slide copy. Describe repeated components. Use the selected model for visual analysis. Do not persist reference bytes in the design. Check the disabled and enabled paths.

Also test the tool list and execution with consent off. Use a real PNG and a PPTX fixture with consent on. Check each source in the review.

Proposed sample size. Use the first, middle and last slide of each file to limit the images per request. Use the existing slide size of 1280 by 720 for diagrams. Keep smaller images at their original size.

- [ ] **Step 3. Check the result**

Run `corepack pnpm@11.28.5 build` and `node --experimental-test-isolation=none --test apps/host/tests/design-system-creation.test.mjs`.
Run `corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system` and `corepack pnpm@11.28.5 check:ui-style`. Run `corepack pnpm@11.28.5 test:ui-visual` after the build.

Expected exit code 0. Record any unavailable provider or browser separately.

- [x] **Step 4. Write the report file and stop**
