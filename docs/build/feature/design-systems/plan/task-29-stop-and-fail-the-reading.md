# Task 29: Stop and fail the reading

Read this file to learn the steps of Task 29, which adds the stop, the cancel and the failure of a reading.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx`
- `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts` and `apps/web/src/api/client.ts` (the list `CLIENT_ERROR_CODES`)
- `apps/web/tests/design-system-setup.test.tsx`

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts`
- Change: `apps/web/src/api/client.ts` (`CLIENT_ERROR_CODES`)
- Change: `apps/web/src/text.ts` (`designSystemSetupText` and `errorText`)
- Test: `apps/web/tests/design-system-setup.test.tsx`

**Interfaces:**
- Uses: `DesignSystemSetup`, `SetupStart`, `useDesignSystemProposal` and `readerSelection`. The test file has `origin`, `neutral`, `garden`, `server`, `view` and `mount`. The step Brand rules has the textbox `Brand rules`, the combobox `Read with` and the button `Read brand rules`. The Host route `POST /api/design-systems/proposals/:requestId/stop` gives the view.
- Produces: `stopDesignSystemProposal(requestId: string)` in `api/design-systems.ts`. `useStopDesignSystemProposal()` and `proposalError(code: string | null): ClientErrorCode` in `hooks/use-design-systems.ts`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change the tests that the file has. You can change `mount`, as Step 1 says.

- [x] **Step 1: Write the failing tests**

In `apps/web/tests/design-system-setup.test.tsx`: add `vi` to the import of `vitest`. Change `mount` to take a third parameter `onDone = () => {}` and to give it to `DesignSystemSetup`. Change the first line of the header comment to `// Checks the steps of the design system setup before the review: the start, the brand rules with the model choice,` and the second line to `// the reading, the stop, the cancel and a failed reading.` Add `UC-010.A2, UC-010.A5,` after `UC-010 steps 1 to 3,` in the source line. Add these tests at the end of the file:

```tsx
it('keeps the words and names the reason when the reading fails', async () => {
  const user = userEvent.setup()
  const bodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view('reading'), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('failed', { errorCode: 'DESIGN_PROPOSAL_MISSING' })),
    ),
  )
  mount({ from: garden, change: true, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Change Garden Editorial' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Change' })).toBeNull()
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Read with' })).toHaveDisplayValue('River · river-small'),
  )
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Use more white space.')
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  expect(
    await screen.findByText(
      'The model gave no design system. Nothing is saved. Try again or choose another model.',
      {},
      { timeout: 3000 },
    ),
  ).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Brand rules' })).toHaveValue('Use more white space.')
  expect(bodies).toEqual([
    expect.objectContaining({
      selection: { provider: 'river', model: 'river-small' },
      from: { id: 'custom-garden', version: 2 },
      change: true,
    }),
  ])
})

it('stops the reading and keeps the words', async () => {
  const user = userEvent.setup()
  let stops = 0
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => HttpResponse.json(view('reading'))),
    http.post(`${origin}/api/design-systems/proposals/req-1/stop`, () => {
      stops += 1
      return HttpResponse.json(view('stopped'))
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
  expect(await screen.findByText('The reading stopped. Nothing is saved.')).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Brand rules' })).toHaveValue('Accent is #F26B1D.')
  expect(stops).toBe(1)
})

it('stops a reading that runs when the user cancels the setup', async () => {
  const user = userEvent.setup()
  const onDone = vi.fn()
  let stops = 0
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => HttpResponse.json(view('reading'))),
    http.post(`${origin}/api/design-systems/proposals/req-1/stop`, () => {
      stops += 1
      return HttpResponse.json(view('stopped'))
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false }, '/', onDone)
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  await screen.findByRole('heading', { name: 'Reading your brand rules' })
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(stops).toBe(1)
})
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx`
Expected: FAIL. The output contains `3 failed`.

- [x] **Step 3: Add the stop and the failure**

- `stopDesignSystemProposal(requestId)` sends `POST /api/design-systems/proposals/:requestId/stop` and decodes with `decodeDesignSystemProposalView`. `useStopDesignSystemProposal()` is a mutation that calls it.
- `proposalError(code)` returns the item of `CLIENT_ERROR_CODES` that is equal to `code`, else `HOST_REQUEST_FAILED`.
- Add `DESIGN_PROPOSAL_MISSING` and `DESIGN_PROPOSAL_NOT_FOUND` to `CLIENT_ERROR_CODES`, in alphabetical order. Add to `errorText`: `DESIGN_PROPOSAL_MISSING: 'The model gave no design system. Nothing is saved. Try again or choose another model.'` and `DESIGN_PROPOSAL_NOT_FOUND: 'The proposal is no longer there. Read the brand rules again.'`
- Add to `designSystemSetupText`: `stop: 'Stop'` and `stopped: 'The reading stopped. Nothing is saved.'`

In `DesignSystemSetup`:
- The reading shows the button `stop`. A stop sends the stop and goes back to Brand rules. Then a `p` with `role="status"` shows `stopped`.
- The status `failed` goes back to Brand rules. Then a `p` with `role="alert"` shows `errorText[proposalError(view.errorCode)]`.
- The status `stopped` goes back to Brand rules with `stopped`.
- When the reading ends, clear the request ID, so the query does not ask again. The words and the selection stay.
- Cancel during a reading first sends the stop, then calls `props.onDone()`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
