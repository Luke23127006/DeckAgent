# Task 99: Show the deck kind and the content in the setup

Read this file to learn the steps of Task 99, which adds the deck kind and the content description to the setup.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (the function `DesignSystemSetup`: the step `start`, the step `rules`, the review)
- `apps/web/src/text.ts` (the text of the setup, the object `layouts` of the editor)
- `apps/web/tests/design-system-setup.test.tsx`
- `apps/web/DESIGN.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`, `apps/web/src/text.ts`
- Test: `apps/web/tests/design-system-setup.test.tsx` (add two tests)

**Interfaces:**
- Uses: `DesignSystemView.deckKind?: 'pitch' | 'lecture' | 'student' | 'business'`. `DesignSystemProposalStart.deckKind?` and `.content?`. `DesignSystemProposal.deckKind`, `.preferredLayouts`, `.uncoveredContent`.

**STOP when:** Task protocol only

**Forbidden:** Change the steps, the order or the texts of the setup that this task does not name.

## Rules

| Item | Rule |
| --- | --- |
| Kind choice | The step `start` shows a radio group `Deck kind` above the start list, with `Pitching`, `Lecture`, `Student report`, `Business report`, `Other`. The first value is the kind of `start.from`, else `Other` |
| Start list | With a kind, the list has the design systems of that kind, then DeckAgent Neutral. With `Other`, the list has each design system. When the list does not have the selected start design system, DeckAgent Neutral becomes the selection |
| Content | The step `rules` has a textarea `Content you want to present` under `Brand rules`, with the hint `For example: growth numbers, a road map, a comparison of plans.` and a limit of 2000 characters |
| Read button | A content that is not empty after trim also enables `Read brand rules` |
| Start body | It adds `deckKind` when the kind is not `Other`, and `content` when it is not empty after trim |
| Review | When `preferredLayouts` is not empty, the review shows `Layouts for your content: <names>`, with the names of the editor layouts, joined by `, `. When `uncoveredContent` is not empty, it shows `No layout fits: <texts>`, joined by `; ` |

- [ ] **Step 1: Write the failing tests**

Add these tests to the end of `apps/web/tests/design-system-setup.test.tsx`:

```tsx
const pitch = { ...garden, id: 'pitch-minimal', version: 1, name: 'Pitch Minimal', origin: 'built-in', deckKind: 'pitch', savedAt: null } as const

function mountList(start: SetupStart) {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DesignSystemSetup start={start} designSystems={[neutral, pitch, garden]} listVersion={3} background="/chats/chat-1" onDone={() => {}} />
    </QueryClientProvider>,
  )
}

it('lists the design systems of the deck kind and sends the kind and the content', async () => {
  const user = userEvent.setup()
  const bodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view('reading'), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => HttpResponse.json(view('reading'))),
  )
  mountList({ from: neutral, change: false, chooseStart: true })
  expect(screen.getByRole('radio', { name: 'Other' })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: 'Pitching' }))
  expect(screen.getByRole('radio', { name: /Pitch Minimal/ })).toBeVisible()
  expect(screen.getByRole('radio', { name: /DeckAgent Neutral/ })).toBeVisible()
  expect(screen.queryByRole('radio', { name: /Garden Editorial/ })).toBeNull()
  await user.click(screen.getByRole('radio', { name: /Pitch Minimal/ }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Read with' })).toHaveDisplayValue('River · river-large'),
  )
  await user.type(screen.getByRole('textbox', { name: 'Content you want to present' }), 'Growth numbers')
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({ words: '', from: { id: 'pitch-minimal', version: 1 }, deckKind: 'pitch', content: 'Growth numbers' })
})

it('shows the layouts for the content and the content that no layout fits', async () => {
  const user = userEvent.setup()
  const found = { ...proposal, preferredLayouts: ['big-number', 'timeline'], uncoveredContent: ['A 3D model'] }
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => HttpResponse.json(view('proposed', { proposal: found }))),
  )
  mountList({ from: neutral, change: false, chooseStart: false })
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Read with' })).toHaveDisplayValue('River · river-large'),
  )
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  expect(await screen.findByText('Layouts for your content: Big Number, Timeline', {}, { timeout: 3000 })).toBeVisible()
  expect(screen.getByText('No layout fits: A 3D model')).toBeVisible()
})
```

- [ ] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 apps/web/tests/design-system-setup.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
