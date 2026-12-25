# Task 132 · Review the proposed design

Read this file to review the proposed design.

**Type** Code

**Read first**

- [Global Constraints and Task protocol](README.md#global-constraints)
- `docs/UCs/design-systems.md` (UC-010 and BR-017)
- `docs/conventions/docs.md`, `docs/conventions/code.md` (Contracts), `docs/conventions/testware.md`
- `.agents/skills/tdd/SKILL.md`, `.agents/skills/codebase-design/SKILL.md`, `.agents/skills/asd-ste100/SKILL.md`

**Files**

- `apps/web/src/` in `api/design-systems.ts`, `hooks/use-design-systems.ts`, `text.ts`, `pages/design-systems/design-system-setup.tsx`. In its `components/` folder update `review-step.tsx`, `proposal-body.tsx` and add `design-review.tsx` and `design-preview.tsx`. Update `apps/web/DESIGN.md`.
- In `apps/host/src/modules/design-systems/` change `design-systems.proposals.ts`, `design-systems.routes.ts`, `design-systems.service.ts` and `design-review.ts`.
- In `packages/contracts/src/` change `design-systems.ts`, `design-system-validation.ts` and `index.ts`.
- Test in `apps/host/tests/design-system-creation.test.mjs` and `apps/web/tests/design-system-review.test.tsx`.

**Interfaces**

Use `PATCH /api/design-systems/proposals/:requestId/review` with `DesignReviewPatch`. Return `DesignSystemProposalView`. Use the existing save operation.

- [x] **Step 1. Reproduce the risk**

Add the test to `apps/web/tests/design-system-review.test.tsx`. Use the existing fixtures.

```js
it('Review the proposed design', async () => {
  const {user} = await review(proposal(),{from:neutral,change:false,chooseStart:false})
  await user.click(screen.getByRole('button',{name:'Edit design'}))
  expect(screen.getByLabelText('Accent color')).toBeVisible()
})
```

- [x] **Step 2. Implement the changes**

Collect purpose, audience and style. Show questions, direction choices, editable tokens and component samples. Keep changes in the draft until save.

Show optional inputs and follow-up questions. Allow a choice of direction or the current style. Preview title, columns, figures and components with sample data. Apply selected values only. Recheck the preview and block unresolved errors at save. Test a new draft, a targeted change, a rejected save and a reopened design.

Test a failed revision. Restore the last draft and keep its manual edits. Check that explicit confirmation permits the user to keep an unchanged design.

Proposed field limit. Use the design name limit of 200 characters for each short label. Keep the existing field for longer instructions.

- [ ] **Step 3. Check the result**

Run `corepack pnpm@11.28.5 build` and `node --experimental-test-isolation=none --test apps/host/tests/design-system-creation.test.mjs`.
Run `corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system` and `corepack pnpm@11.28.5 check:ui-style`. Run `corepack pnpm@11.28.5 test:ui-visual` after the build.

Expected exit code 0. Record any unavailable provider or browser separately.

- [x] **Step 4. Write the report file and stop**
