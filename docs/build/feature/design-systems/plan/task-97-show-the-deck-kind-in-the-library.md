# Task 97: Show the deck kind in the library

Read this file to learn the steps of Task 97, which shows the deck kind of a built-in design system on its library card.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/contracts/src/design-systems.ts` (the interface `DesignSystemView`), `packages/contracts/src/design-system-validation.ts` (the schema `designSystemViewSchema`)
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the method `list`)
- `apps/web/src/pages/design-systems/design-systems-page.tsx` (the card of a design system)
- `apps/web/src/text.ts` (the key `builtInMeta`)
- `apps/web/tests/design-systems-library.test.tsx`
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/text.ts`
- Change: the approved screenshots of `e2e/ui-visual.test.mjs` that change because the library has 11 built-in design systems
- Test: `apps/web/tests/design-systems-library.test.tsx` (add one test)

**Interfaces:**
- Uses: `DesignSystem.deckKind?: 'pitch' | 'lecture' | 'student' | 'business'` of `@deckagent/design`.
- Produces: `DesignSystemView.deckKind?: 'pitch' | 'lecture' | 'student' | 'business'`.

**STOP when:** A screenshot changes on a screen that does not show the list of design systems or the design system question of the interview.

**Forbidden:** Change the layout of the card. Run `UPDATE_UI_BASELINE=1` before the checks of Step 4 pass.

## Rules

| Item | Rule |
| --- | --- |
| View | `deckKind` is optional. The schema uses `.exactOptional()` with the enum of the 4 ids. `list()` adds it only when the design system has one |
| Text | `deckKindNames: { pitch: 'Pitching', lecture: 'Lecture', student: 'Student report', business: 'Business report' }` and `builtInKindMeta: (kind: string) => \`Built-in · ${kind}\`` in the text of the design systems page |
| Card | A built-in card with `deckKind` shows `builtInKindMeta(deckKindNames[deckKind])` in place of `builtInMeta`. Other cards do not change |

- [ ] **Step 1: Write the failing test**

Add this test to the end of `apps/web/tests/design-systems-library.test.tsx`:

```tsx
it('names the deck kind of a built-in design system', async () => {
  const pitch = { ...neutral, id: 'pitch-minimal', name: 'Pitch Minimal', deckKind: 'pitch' }
  server.use(
    http.get(`${origin}/api/design-systems`, () => HttpResponse.json({ version: 3, designSystems: [neutral, pitch, garden] })),
  )
  mount()
  const pitchCard = await screen.findByRole('article', { name: 'Pitch Minimal' })
  expect(within(pitchCard).getByText('Built-in · Pitching')).toBeVisible()
  expect(within(screen.getByRole('article', { name: 'DeckAgent Neutral' })).getByText('Built-in design system')).toBeVisible()
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 apps/web/tests/design-systems-library.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Approve the new screenshots**

Run: `corepack pnpm@11.28.5 test:ui-visual`
Expected: the failures are only on the screens of the `STOP when` line. Write each failed screenshot in the table `Screenshots` of the report, with the columns `Name | Different pixels`.

Run: `UPDATE_UI_BASELINE=1 corepack pnpm@11.28.5 test:ui-visual && corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0 for each command. Open each changed PNG and write in the table what it shows.

- [ ] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
