# Task 31: Add the setup entries to the library

Read this file to learn the steps of Task 31, which opens the design system setup from the library.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `docs/design/prototypes/design-systems/png/B-library.png`
- `apps/web/src/pages/design-systems/design-systems-page.tsx`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the type `SetupStart` and the props of `DesignSystemSetup`)
- `apps/web/tests/design-systems-library.test.tsx`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-systems-page.tsx` (`DesignSystemsDialog`, `DesignSystemCard`, `CardMenu`)
- Change: `apps/web/src/text.ts` (`designSystemsText`)
- Test: `apps/web/tests/design-systems-library.test.tsx`

**Interfaces:**
- Uses: `SetupStart` (`{ from: DesignSystemView; change: boolean; chooseStart: boolean }`) and `DesignSystemSetup(props: { start; designSystems; listVersion; background; onDone })` of `design-system-setup.tsx`. The setup shows the heading `Where should the new design system start?` when `chooseStart` is true, else `Tell DeckAgent about the brand`, or `Change <name>` when `change` is true. Its button `Cancel` calls `onDone`. It reads `GET /api/settings` and `GET /api/sessions`.
- Produces: nothing that a later task uses.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `DesignSystemSetup`. In `apps/web/tests/design-systems-library.test.tsx`, change only the line that Step 1 names, and add the new test.

- [x] **Step 1: Write the failing test**

In the test `lists the built-in and the custom design systems with a sample slide`, the line `expect(within(neutralCard).queryByRole('button', { name: /^Actions/ })).toBeNull()` checks the old rule "A built-in design system has no menu". FR-112.b and FR-144.c replace that rule. Change the line to:

```tsx
  expect(within(neutralCard).getByRole('button', { name: 'Actions: DeckAgent Neutral' })).toBeVisible()
```

Add this test at the end of the file:

```tsx
it('opens the setup from the button New design system and from the menu of each card', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        providers: [],
        builtIns: [],
        providersVersion: 3,
        preferencesVersion: 2,
        persistentKeys: true,
        runtime: { available: true },
      }),
    ),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  )
  mount()
  await user.click(await screen.findByRole('button', { name: 'New design system' }))
  expect(screen.getByRole('heading', { name: 'Where should the new design system start?' })).toBeVisible()
  expect(screen.getByRole('radio', { name: /DeckAgent Neutral/ })).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Edit', 'New from this', 'Delete'])
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
  expect(screen.getByRole('heading', { name: 'Change Garden Editorial' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  await user.click(await screen.findByRole('button', { name: 'Actions: DeckAgent Neutral' }))
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['New from this'])
  await user.click(screen.getByRole('menuitem', { name: 'New from this' }))
  expect(screen.getByRole('heading', { name: 'Tell DeckAgent about the brand' })).toBeVisible()
  expect(screen.getByText('Starts from DeckAgent Neutral')).toBeVisible()
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-systems-library.test.tsx`
Expected: FAIL. The output contains `Unable to find an accessible element with the role "button" and name "Actions: DeckAgent Neutral"`.

- [x] **Step 3: Add the entries**

Add to `designSystemsText`: `newDesignSystem: 'New design system'`, `newFrom: 'New from this'` and `edit: 'Edit'`.

In `DesignSystemsDialog`:
- Keep a state `setup: SetupStart | undefined`. When it has a value, the dialog body is `DesignSystemSetup` with `start={setup}`, the list of design systems, the list version, `background={settingsBackground(location.state)}` and `onDone={() => setSetup(undefined)}`. Else the body is the library.
- Above the group Built-in, add the primary `Button` `newDesignSystem`. It sets `{ from: <the design system with the ID deckagent-neutral>, change: false, chooseStart: true }`.

In `DesignSystemCard` and `CardMenu`:
- Each card has the menu. A built-in card has the item `newFrom`. A custom card has the items `edit`, `newFrom` and `delete`, in this order.
- `edit` sets `{ from: item, change: true, chooseStart: false }`. `newFrom` sets `{ from: item, change: false, chooseStart: false }`. `delete` opens the confirmation, as before.

Use the `Button` primitive with `variant="menu"` and `role="menuitem"` for each item, as the item Delete does.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Run the full check of Revision 4**

Run each command of Step 4 of the report of Task 23 again, in the background with a log file. Use `TEMP` and `TMP` of the Global Constraints. Write the table `Fail counts after Revision 4` in the report, with the columns `Command`, `Fail count` and `Count before Revision 4`.

Expected: `test:design-systems` gives `ℹ fail 0` and `test:web` gives exit code 0. Each other count is the same as in the report of Task 23.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
