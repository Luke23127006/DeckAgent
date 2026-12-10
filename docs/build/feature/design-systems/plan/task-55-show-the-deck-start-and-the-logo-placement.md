# Task 55: Show the deck start and the logo placement

Read this file to add the decks to the start step, and the logo placement to the review and the save (Task 55).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/DESIGN.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx`
- `apps/web/src/hooks/use-design-systems.ts` (the functions `useDeckStarts`, `useStartDesignSystemProposal` and `useSaveDesignSystem`)
- `apps/web/src/hooks/use-workspaces.ts` (the function `useWorkspaces`)
- `apps/web/src/text.ts` (the texts of the setup, for example the key `startOptionTitle`)
- `apps/web/tests/design-system-setup.test.tsx` (the constants, the server, the function `mount` and the first test)
- `apps/web/tests/chat-sidebar.test.tsx` (the constant `twoWorkspaces`)

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/text.ts`
- Change: `apps/web/tests/design-system-setup.test.tsx` and `apps/web/tests/design-systems-library.test.tsx` (the default handlers of the server only)
- Create: `apps/web/tests/design-system-deck-start.test.tsx`
- Change: `e2e/fixtures/ui-visual/win32/*.png` (only when `test:ui-visual` fails on a screen of the setup)

**Interfaces:**
- Uses: `useDeckStarts()`, `DeckStartView`, `LogoPlacement`, `DesignSystemProposal.deck`, `logoPlacementFrom` and `logoPlacementFile`, `DesignSystemSaveBody.logoPlacement`, and `DesignSample` with the prop `assets`.

Rules:

| Part | Rule |
| --- | --- |
| Start step | After the radio group of the design systems, the heading `Or start from a deck` (`h3`), and a radio group with the label `Decks` in the same radio name. Each row: `DesignSample` of the deck (`size="row"`, with its assets), the title or `Untitled chat`, the workspace name of `useWorkspaces()`, and the date of `updatedAt`. No deck gives the text `No deck has slides yet.` The query runs only on the start step |
| State | A chosen deck sets `deck` to its session ID and `from` to `{ ...deck.designSystem, name: title }`. A chosen design system sets `deck` to `undefined` |
| Start body | Adds `deck` only when a deck is chosen |
| Rules step | The chip says `Starts from <title>` for a deck. With a deck, the setup enables `Read brand rules` when the words are empty |
| Review | When the proposal has a logo: the heading `Logo on slides` (`h3`), the select `Logo corner` (`Top left`, `Top right`, `Bottom left`, `Bottom right`) and the select `Logo size` (`Small`, `Medium`, `Large`). Each select starts with the value of the placement of the logo, or the empty option `Choose…`. Below, the source: `Kept from <from.name>` for `kept`, `From your rules` for `words`, `<file>, <location>` for `file`, else `Choose where the logo goes on the slides.` |
| Sample | The sample slide of the review shows the logo with the chosen placement |
| Save | The setup disables `Continue to save` while a logo has no corner or no size. The save body has `logoPlacement` when the proposal has a logo |

Name the text keys without the start `use` (the lint rule `react(hooks)` reads such a key as a hook).

**STOP when:** Task protocol, and also: `test:ui-visual` fails on a screen that is not a screen of the setup.

**Forbidden:** Do not change a test in `apps/web/tests/design-system-setup.test.tsx` or `apps/web/tests/design-systems-library.test.tsx`. Add only the default handlers `GET /api/design-systems/decks` (`{ decks: [] }`) and `GET /api/workspaces` (the constant `twoWorkspaces` of `apps/web/tests/chat-sidebar.test.tsx`), when the file does not have them.

- [x] **Step 1: Write the failing test**

Create `apps/web/tests/design-system-deck-start.test.tsx`. Copy the header form, the imports, the constants `origin`, `theme`, `neutral`, `river`, `settings`, `chat` and `view`, the server, and the function `mount` from `apps/web/tests/design-system-setup.test.tsx`. Add to the server the handler `GET /api/workspaces`. Copy its value from the constant `twoWorkspaces` of `apps/web/tests/chat-sidebar.test.tsx`. Change its first workspace to the ID `default` and the name `Default`. Add the stubs of `FontFace`, `document.fonts` and `URL` from `apps/web/tests/brand-assets.test.tsx`, and the handler `GET /api/design-systems/assets/:assetId` that gives the bytes `[1, 2, 3]` with the type `image/png`. Then add:

```tsx
const deck = {
  sessionId: 'chat-9',
  title: 'Quarterly review',
  workspaceId: 'default',
  updatedAt: '2026-12-10T08:00:00.000Z',
  designSystem: { id: 'deckagent-neutral', version: 1 },
  theme: { ...theme, 'color.accent': '#123456' },
  rules: [],
  brandAssets: [],
}
const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null }
const sources = Object.fromEntries(Object.keys(theme).map(role => [role, 'kept']))
const proposal = (extra: Record<string, unknown>) => ({
  from: { id: 'deckagent-neutral', version: 1, name: 'Quarterly review' },
  target: null,
  theme,
  sources,
  rules: [],
  notUsed: [],
  conflicts: [],
  fileSources: {},
  ruleSources: [],
  brandAssets: [logo],
  deck: 'chat-9',
  logoPlacementFrom: null,
  logoPlacementFile: null,
  ...extra,
})

it('starts from a deck and asks for the place of the logo before the save', async () => {
  const user = userEvent.setup()
  const bodies: unknown[] = []
  const saves: unknown[] = []
  server.use(
    http.get(`${origin}/api/design-systems/decks`, () => HttpResponse.json({ decks: [deck] })),
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view('proposed', { proposal: proposal({}) }), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('proposed', { proposal: proposal({}) })),
    ),
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      saves.push(await request.json())
      return HttpResponse.json({ saved: { id: 'custom-q', version: 1 }, list: { version: 4, designSystems: [neutral] } })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: true }, '/chats/chat-1')
  expect(await screen.findByRole('heading', { name: 'Or start from a deck' })).toBeVisible()
  await user.click(await screen.findByRole('radio', { name: /Quarterly review/ }))
  expect(screen.getByRole('radio', { name: /Quarterly review/ })).toHaveAccessibleName(/Default/)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByText('Starts from Quarterly review')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  expect(await screen.findByRole('heading', { name: 'Logo on slides' })).toBeVisible()
  expect(screen.getByText('Choose where the logo goes on the slides.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Logo corner' }), 'Bottom left')
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Logo size' }), 'Large')
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Quarterly Brand')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(saves).toHaveLength(1))
  expect(bodies).toEqual([expect.objectContaining({ deck: 'chat-9', from: { id: 'deckagent-neutral', version: 1 } })])
  expect(saves[0]).toEqual(expect.objectContaining({ logoPlacement: { corner: 'bottom-left', size: 'large' } }))
})

it('shows the place of the logo that the reading found, and no deck when no deck has slides', async () => {
  const user = userEvent.setup()
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const found = proposal({
    deck: null,
    brandAssets: [{ ...logo, placement: { corner: 'top-left', size: 'small' } }],
    logoPlacementFrom: 'file',
    logoPlacementFile: file,
  })
  server.use(
    http.get(`${origin}/api/design-systems/decks`, () => HttpResponse.json({ decks: [] })),
    http.post(`${origin}/api/design-systems/proposals`, () =>
      HttpResponse.json(view('proposed', { proposal: found }), { status: 202 }),
    ),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('proposed', { proposal: found })),
    ),
  )
  mount({ from: neutral, change: false, chooseStart: true }, '/chats/chat-1')
  expect(await screen.findByText('No deck has slides yet.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Logo top left.')
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  expect(await screen.findByRole('combobox', { name: 'Logo corner' })).toHaveDisplayValue('Top left')
  expect(screen.getByRole('combobox', { name: 'Logo size' })).toHaveDisplayValue('Small')
  expect(screen.getByText('brand.pdf, p. 2')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled()
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `cd apps/web && corepack pnpm@11.28.5 exec vitest run --configLoader native tests/design-system-deck-start.test.tsx`
Expected: FAIL. The output contains `Or start from a deck`.

- [x] **Step 3: Implement the deck start and the logo placement of the setup**

Use the rules table. Follow `apps/web/DESIGN.md` for the layout of the rows and the selects. Use the components of the existing rows of the start step and the existing select style of the setup.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `cd apps/web && corepack pnpm@11.28.5 exec vitest run --configLoader native tests/design-system-deck-start.test.tsx tests/design-system-setup.test.tsx tests/design-system-review.test.tsx tests/design-systems-library.test.tsx`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 test:web`
Expected: the fail count of the table `Fail counts before Revision 7` of the report of Task 48, or less.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0. When `test:ui-visual` fails only on a screen of the setup, look at the new screenshot. When the change is the deck section or the logo controls, update that baseline and write it in the report.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
