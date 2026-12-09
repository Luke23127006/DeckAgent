# Task 39: Show the file sources in the review

Read this file to show the file and the location of each value, rule and not used rule in the review (Task 39).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `apps/web/DESIGN.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `ProposalBody`)
- `apps/web/src/text.ts` (the constant `designSystemSetupText`: `notUsedOther`, `yourRules`, `keptFrom`)
- `apps/web/tests/design-system-review.test.tsx` (the helper `review` and the helper `proposal`)
- Prototype image `docs/design/prototypes/design-systems/png/F-review.png`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `ProposalBody`)
- Change: `apps/web/src/text.ts` (the constant `designSystemSetupText`)
- Test: `apps/web/tests/design-system-review.test.tsx`

**Interfaces:**
- Uses: `DesignSystemProposal.sources` (`'kept' | 'words' | 'file'`), `DesignSystemProposal.fileSources`, `DesignSystemProposal.ruleSources`, `DesignSystemNotUsed` item `kind: 'other'` with `from: BrandSource | null` (`@deckagent/host-contracts`, Task 33).
- Changes in `designSystemSetupText`: `notUsedOther: (text: string, reason: string, from: { readonly file: string; readonly location: string } | null) => string`. It gives `text + ' · ' + reason` when `from` is `null`, else `text + ' · ' + reason + ' · ' + file + ', ' + location`.
- Adds to `designSystemSetupText`: `fromFile: (file: string, location: string) => file + ', ' + location`.

Rules of `ProposalBody`:

| Part | Behavior |
| --- | --- |
| Column `From` of a role, `sources[role]` is `'file'` | The text `text.fromFile(file, location)` of `fileSources[role]`, in the normal color of the text. A role with the value `'file'` and no entry in `fileSources` shows `text.yourRules` |
| Column `From`, `'words'` | `text.yourRules` in the normal color |
| Column `From`, `'kept'` | `text.keptFrom(proposal.from.name)` in the muted color |
| Item of `rules` with an index `i` and `ruleSources[i]` that is not `null` | After the rule, a `span` with the class `ml-1.5 text-xs text-(--mut)` and the text `text.fromFile(file, location)` |
| Item of `rules` with `ruleSources[i]` that is `null` or missing | The rule only |
| Key of an item of `rules` | `` `${index}-${rule}` `` |
| Item of `notUsed` of kind `other` | `text.notUsedOther(item.text, item.reason, item.from)` |
| Tooltip `text.missedNote` in the caption of the table | Stays as it is |

**STOP when:** Task protocol, and also: `check:ui-style` in Step 4 fails because of a color literal, a backdrop filter or a new CSS file.

**Forbidden:** Do not change the layout of `ProposalBody`, `apps/web/src/hooks/` or `apps/web/src/api/`. Do not use a raw `<button>`.

- [x] **Step 1: Write the failing tests**

In `design-system-review.test.tsx`, change the existing expectation `screen.getByText('Animate each chart. · Slides have no motion.')` only if Task 37 changed its fixture. Add this test, which uses the helper `proposal` with these changes: `sources['color.accent']` is `'file'`, `fileSources` is `{ 'color.accent': { file: 'brand.pdf', location: 'p. 3' } }`, `ruleSources` is `[{ file: 'brand.pdf', location: 'p. 4' }]` for the one rule `One idea per slide.`, and `notUsed` is `[{ kind: 'other', text: 'logo.svg', reason: 'DeckAgent does not read or save logo and font files in this version.', from: null }, { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from: { file: 'brand.pdf', location: 'p. 9' } }]`:

```tsx
it('shows the file of each value and the note that rules can be missed', async () => {
  await review(fileProposal(), { from: neutral, change: false, chooseStart: false }, vi.fn())
  const accent = within(screen.getByRole('row', { name: /color\.accent/ }))
  expect(accent.getByText('brand.pdf, p. 3')).toBeVisible()
  expect(
    within(screen.getByRole('row', { name: /color\.background/ })).getByText('Kept from DeckAgent Neutral'),
  ).toBeVisible()
  expect(screen.getByText('One idea per slide.')).toBeVisible()
  expect(screen.getByText('brand.pdf, p. 4')).toBeVisible()
  expect(
    screen.getByText('logo.svg · DeckAgent does not read or save logo and font files in this version.'),
  ).toBeVisible()
  expect(screen.getByText('Animate each chart. · Slides have no motion. · brand.pdf, p. 9')).toBeVisible()
  expect(screen.getByRole('img', { name: 'DeckAgent may not have found every rule in your text.' })).toBeVisible()
})
```

Write `fileProposal()` in the test file from the helper `proposal` with the changes above.

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-review.test.tsx`
Expected: FAIL. The output contains `brand.pdf, p. 3`.

- [x] **Step 3: Implement the changes**

Change `ProposalBody` and `designSystemSetupText` by the rules above.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: exit code 0. The test `AppRoutes renders shell routes and shows missing chat notice` is flaky. If only this test fails and it passes alone, write it in the report and run `test:web` one more time.

Run: `corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0. If the command cannot start the browser, write the output in the report and do not mark the step as passed.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. In the report, write the table `Revision 5 checks` with the columns `Check` and `Result`. Use these rows. The user adds brand files (test of Task 38). The reading quotes the files as data (test of Task 36). The review shows the file of each value (test of this task). The Host does not save logo and font files (test of Task 36).
