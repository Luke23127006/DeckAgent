# Task 20: Add the design systems library

Read this file to learn the steps of Task 20, which adds the design systems library, its sidebar entry and the delete.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`
- `docs/design/prototypes/design-systems/html/B-library.html` and `A-open-design-systems.html`
- `apps/web/src/routes.tsx`
- `apps/web/src/pages/settings/settings-page.tsx` (`settingsBackground`, `SettingsDialog`: the `closing` effect)
- `apps/web/src/components/ui/dialog.tsx` and `apps/web/src/hooks/use-menu.ts`
- `apps/web/src/components/chat-screen.tsx` (the `aside` with the class `chat-navigation`, `openSettings`)
- `apps/web/src/components/workspace-page.tsx` (`shortDate`)
- `apps/web/tests/app-shell-routes.test.tsx` (the test `shows the settings as a dialog ...`)

**Files:**
- Create: `apps/web/src/pages/design-systems/design-systems-page.tsx`
- Change: `apps/web/src/routes.tsx`
- Change: `apps/web/src/components/chat-screen.tsx` (the `aside` only)
- Change: `apps/web/src/text.ts`
- Test: `apps/web/tests/design-systems-library.test.tsx`
- Test: `apps/web/tests/app-shell-routes.test.tsx`

**Interfaces:**
- Uses, from Task 19: `useDesignSystems`, `useDeleteDesignSystem`, `DesignSample`, `Swatches`, `designSystemsText`.
- Produces: `DesignSystemsDialog()`, a `Dialog` with the class `design-systems-dialog`.

**STOP when:** Task protocol only.

**Forbidden:** Do not add the menu items Edit or New from this. Do not show a menu for a built-in design system.

- [ ] **Step 1: Write the failing tests**

Create `apps/web/tests/design-systems-library.test.tsx`. Its comment tells the checked behavior: the groups of the list, the sample of each card and the delete only after the confirmation. It tells the environment: Vitest and jsdom with MSW. It also tells the command `corepack pnpm@11.28.5 test:web` and the source `docs/UCs/design-systems.md (FR-098.c, FR-112, FR-144)`. Copy the MSW setup, the `showModal` fake and `matchMedia` of `settings-page.test.tsx`, and the `close` fake of `chat-sidebar.test.tsx`. Copy `theme` and `garden` of `design-systems.test.tsx`. Add `neutral`: the same as `garden` with `id: 'deckagent-neutral'`, `version: 1`, `name: 'DeckAgent Neutral'`, `origin: 'built-in'` and `savedAt: null`. The handler `GET /api/design-systems` returns `{ version: 3, designSystems: [neutral, garden] }`. Mount `DesignSystemsDialog` as `settings-page.test.tsx` mounts `SettingsDialog`, at `{ pathname: '/design-systems', state: { background: '/' } }`. Before each test, call `vi.useFakeTimers({ toFake: ['Date'] })` and `vi.setSystemTime(new Date('2026-12-07T10:00:00.000Z'))`. After each test, call `vi.useRealTimers()`.

```tsx
it('lists the built-in and the custom design systems with a sample slide', async () => {
  const { container } = mount()
  const neutralCard = await screen.findByRole('article', { name: 'DeckAgent Neutral' })
  const gardenCard = screen.getByRole('article', { name: 'Garden Editorial' })
  expect(screen.getByRole('heading', { name: 'Design systems' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Built-in' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Yours' })).toBeVisible()
  expect(within(neutralCard).getByText('Default')).toBeVisible()
  expect(within(neutralCard).getByText('Built-in design system')).toBeVisible()
  expect(within(neutralCard).queryByRole('button', { name: /^Actions/ })).toBeNull()
  expect(within(gardenCard).getByText('Saved Nov 12')).toBeVisible()
  expect(container.querySelectorAll('[data-part="design-sample"]')).toHaveLength(2)
})

it('deletes a custom design system only after the confirmation', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const bodies: unknown[] = []
  server.use(
    http.delete(`${origin}/api/design-systems/custom-garden`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ version: 4, designSystems: [neutral] })
    }),
  )
  mount()
  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  expect(screen.getByText('Each deck that uses Garden Editorial keeps its theme. You cannot undo this.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(bodies).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Actions: Garden Editorial' }))
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete Garden Editorial' }))
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Garden Editorial' })).toBeNull())
  expect(bodies).toEqual([{ expectedVersion: 3 }])
  expect(screen.getByText('Design systems that you save show here.')).toBeVisible()
})
```

In `app-shell-routes.test.tsx`, add a test after the settings test. It is a copy of the settings test with these changes: the name `shows the design systems as a dialog over the screen that opened them`, the path `/design-systems`, the selector `dialog.design-systems-dialog`, and the button `Close design systems`. Add `docs/UCs/design-systems.md (FR-144.b)` to the comment at the top of the file.

- [ ] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 test:web`
Expected: FAIL. The new file cannot import `design-systems-page.tsx`.

- [ ] **Step 3: Add the text**

In `designSystemsText` of `text.ts`, add:
- `title: 'Design systems'`
- `intro: 'Colors, fonts and rules for the look of slides. A deck uses one design system. Layouts come from the template, not from here.'`
- `builtIn: 'Built-in'`, `yours: 'Yours'`, `defaultBadge: 'Default'`, `builtInMeta: 'Built-in design system'`
- `builtInNote: 'Built-in design systems never change.'`
- `empty: 'Design systems that you save show here.'`
- `saved: (date: string) => 'Saved ' + date`
- `actions: (name: string) => 'Actions: ' + name`, `delete: 'Delete'`, `cancel: 'Cancel'`, `close: 'Close design systems'`
- `deleteTitle: (name: string) => 'Delete ' + name + '?'`
- `deleteBody: (name: string) => 'Each deck that uses ' + name + ' keeps its theme. You cannot undo this.'`
- `confirmDelete: (name: string) => 'Delete ' + name`
- `loading: 'Loading the design systems…'`, `retry: 'Try again'`

In `conversationText`, add `designSystems: 'Design systems'`.

- [ ] **Step 4: Implement the dialog**

In `design-systems-page.tsx`:
- `DesignSystemsDialog` opens a `Dialog` with `open`, the class `design-systems-dialog` and the width `w-[min(960px,calc(100vw-32px))]`. It closes as `SettingsDialog` does: back in the history when the state has `background`, else a `replace` navigation to `settingsBackground(location.state)`.
- The head has an `h2` with `title`, a `p` with `intro`, and a ghost button with the `X` icon of `lucide-react` and the label `close`.
- While the query loads, show `loading` with `role="status"`. When it fails, show the text of `errorText` with `role="alert"` and a button `retry`.
- The section `builtIn` has an `h3` and a grid `grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4` of the cards of `origin === 'built-in'`, and a `p` with `builtInNote`. The section `yours` has an `h3` and the grid of the cards of `origin === 'custom'`, or `empty` when there is none.
- A card is an `article` with `aria-label` equal to the name. It holds `DesignSample` with `size="card"`, the name, the badge `defaultBadge` for `deckagent-neutral`, `Swatches`, and the meta text: `builtInMeta` for a built-in design system, else `saved(<date>)`. Format the date as `shortDate` of `workspace-page.tsx` does, in a local function. Do not export `shortDate`.
- A custom card has a menu button with the `Ellipsis` icon and the label `actions(name)`, from `useMenu({ width: 200 })`. The menu has one item with `role="menuitem"`, the `Trash2` icon and the text `delete`.
- The item `delete` opens a second `Dialog` with the title `deleteTitle(name)`, the text `deleteBody(name)` (FR-098.c), the button `cancel` and the destructive button with the label `confirmDelete(name)` and the text `delete`. The confirmation calls `useDeleteDesignSystem` with the `id` and the list `version`. While it runs, both buttons have the attribute `disabled`. An error shows its `errorText` with `role="alert"` in the confirmation dialog. After the codes `DESIGN_SYSTEMS_STALE` and `DESIGN_SYSTEM_NOT_FOUND`, refetch the list.

In `routes.tsx`: `/design-systems` works as `/settings` does. `behind` uses `settingsBackground(location.state)` for both paths. Render `DesignSystemsDialog` when the path is `/design-systems`.

In `chat-screen.tsx`: between `WorkspaceControls` and `AccountMenu`, add a button with the `Palette` icon and the text `conversationText.designSystems`, with the classes `flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-(length:--t-sm) text-(--ink) hover:bg-(--selected)`. It calls `navigate({ pathname: '/design-systems', hash: place.current.hash }, { state: { background: place.current.pathname } })`.

- [ ] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [ ] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
