# Task 101: Group the library by deck kind

Read this file to learn the steps of Task 101, which groups the library by deck kind and names the kind on each card.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/pages/design-systems/design-systems-page.tsx` (the card of a design system)
- `apps/web/src/text.ts` (the key `builtInMeta`)
- `apps/web/tests/design-systems-library.test.tsx`
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/text.ts`
- Change: the approved screenshots of `e2e/ui-visual.test.mjs` that change because the library has 11 built-in design systems
- Test: `apps/web/tests/design-systems-library.test.tsx` (add two tests)

**Interfaces:**
- Uses: `DesignSystemView.deckKind?: 'pitch' | 'lecture' | 'student' | 'business'`.

**STOP when:** A screenshot changes on a screen that does not show the library, the setup of a design system or the interview.

**Forbidden:** Change the layout of the card. Run `UPDATE_UI_BASELINE=1` before the checks of Step 4 pass.

## Rules

| Item | Rule |
| --- | --- |
| Text | `deckKindNames: { pitch: 'Pitching', lecture: 'Lecture', student: 'Student report', business: 'Business report' }` and `withKind: (meta: string, kind: string) => \`${meta} · ${kind}\`` in the text of the design systems page |
| Groups | Under the heading `Built-in`, the cards without `deckKind` come first. Then each kind of `deckKindNames` that has a card has an `h4` heading with the kind name and its cards, in the order of `deckKindNames` |
| Card | A card with `deckKind` shows `withKind(<meta of now>, deckKindNames[deckKind])` in place of its meta. This is also true for a custom card |

- [ ] **Step 1: Write the failing test**

Add these tests to the end of `apps/web/tests/design-systems-library.test.tsx`:

```tsx
const pitch = { ...neutral, id: 'pitch-minimal', name: 'Pitch Minimal', deckKind: 'pitch' } as const
const lecture = { ...neutral, id: 'lecture-calm', name: 'Lecture Calm', deckKind: 'lecture' } as const

it('groups the built-in design systems by deck kind', async () => {
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ version: 3, designSystems: [neutral, pitch, lecture, garden] }),
    ),
  )
  mount()
  const pitchCard = await screen.findByRole('article', { name: 'Pitch Minimal' })
  expect(within(pitchCard).getByText('Built-in design system · Pitching')).toBeVisible()
  expect(within(screen.getByRole('article', { name: 'DeckAgent Neutral' })).getByText('Built-in design system')).toBeVisible()
  const headings = screen.getAllByRole('heading', { level: 4 }).map(item => item.textContent)
  expect(headings.filter(name => name === 'Pitching' || name === 'Lecture')).toEqual(['Pitching', 'Lecture'])
})

it('names the deck kind on a custom card', async () => {
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ version: 3, designSystems: [neutral, { ...garden, deckKind: 'student' }] }),
    ),
  )
  mount()
  const gardenCard = await screen.findByRole('article', { name: 'Garden Editorial' })
  expect(within(gardenCard).getByText('Saved Nov 12 · Student report')).toBeVisible()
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
