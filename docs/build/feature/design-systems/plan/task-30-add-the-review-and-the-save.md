# Task 30: Add the review and the save

Read this file to learn the steps of Task 30, which adds the steps Review and Save of the design system setup.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/DESIGN.md` (the headings `Components` and `Do's and Don'ts`)
- `docs/design/prototypes/design-systems/png/F-review.png` and `G-name-and-save.png`
- `apps/web/src/pages/design-systems/design-system-setup.tsx`
- `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts` and `apps/web/src/api/client.ts` (the class `ApiClientError` and the list `CLIENT_ERROR_CODES`)
- `apps/web/src/components/design-sample.tsx`
- `apps/web/tests/design-system-setup.test.tsx` (the fixtures and the function `mount`)

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts`
- Change: `apps/web/src/api/client.ts` (`CLIENT_ERROR_CODES`)
- Change: `apps/web/src/text.ts` (`designSystemSetupText` and `errorText`)
- Test: `apps/web/tests/design-system-review.test.tsx`

**Interfaces:**
- Uses: `DesignSystemSetup` and `SetupStart` of `design-system-setup.tsx`. Its step Brand rules has the textbox `Brand rules` and the button `Read brand rules`. The status `proposed` shows the heading `Review the proposed design system`. `decodeDesignSystemSaveResult`, `DesignSystemSaveBody` and `DesignSystemProposal` of `@deckagent/host-contracts`. The Host route `POST /api/design-systems`.
- Produces: `saveDesignSystem(body: DesignSystemSaveBody)` in `api/design-systems.ts`. `useSaveDesignSystem()` and `nameTakenBy(error: unknown): string | undefined` in `hooks/use-design-systems.ts`.

**STOP when:** Task protocol only.

**Forbidden:** Do not change `DesignSystemsDialog`. Do not change the tests of `apps/web/tests/design-system-setup.test.tsx`.

- [x] **Step 1: Write the failing test**

Create `apps/web/tests/design-system-review.test.tsx`. Copy the imports, `origin`, `theme`, `neutral`, `garden`, `river`, `settings`, `chat`, `sources`, `view`, `server`, the `beforeAll`, `afterEach` and `afterAll` blocks and `mount` of `apps/web/tests/design-system-setup.test.tsx`. Add `within` to the import of `@testing-library/react`, and `vi` to the import of `vitest`. In the copy, `mount` takes a third parameter `onDone = () => {}` and gives it to `DesignSystemSetup`. Change the header comment to this text:

```tsx
// Checks the steps Review and Save of the design system setup: the source of each value, the rules that are not
// used, a conflict that blocks the save, a taken name and the save of a change.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 3 and 4, UC-010.A2, UC-010.A7, UC-010.A10,
// FR-096 to FR-096.c, FR-097.b, FR-097.d) and the Decisions of docs/build/feature/design-systems/plan/README.md.
```

Then add:

```tsx
const proposal = (extra: Record<string, unknown> = {}) => ({
  from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
  target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' },
  sources,
  rules: ['One idea per slide.'],
  notUsed: [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.' },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ],
  conflicts: [],
  ...extra,
})

async function review(value: unknown, start: SetupStart, onDone = () => {}) {
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('proposed', { proposal: value })),
    ),
  )
  const user = userEvent.setup()
  const rendered = mount(start, '/', onDone)
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  await screen.findByRole('heading', { name: 'Review the proposed design system' }, { timeout: 3000 })
  return { user, container: rendered.container }
}

it('shows the source of each value and the rules that are not used, and saves with a free name', async () => {
  const bodies: unknown[] = []
  const onDone = vi.fn()
  server.use(
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      const body = await request.json()
      bodies.push(body)
      if (bodies.length === 1)
        return HttpResponse.json(
          { error: { code: 'DESIGN_SYSTEM_NAME_TAKEN', message: 'taken', detail: { designSystemId: 'custom-garden' } } },
          { status: 409 },
        )
      return HttpResponse.json({
        saved: { id: 'ds-1', version: 1 },
        list: { version: 4, designSystems: [neutral, garden] },
      })
    }),
  )
  const { user, container } = await review(proposal(), { from: neutral, change: false, chooseStart: false }, onDone)
  const accent = within(screen.getByRole('row', { name: /color\.accent/ }))
  expect(accent.getByText('#F26B1D')).toBeVisible()
  expect(accent.getByText('Your rules')).toBeVisible()
  expect(within(screen.getByRole('row', { name: /color\.background/ })).getByText('Kept from DeckAgent Neutral')).toBeVisible()
  expect(screen.getByText('One idea per slide.')).toBeVisible()
  expect(screen.getByText('Animate each chart. · Slides have no motion.')).toBeVisible()
  expect(
    screen.getByText('Bahnschrift SemiBold for font.heading · DeckAgent uses the system font in this version.'),
  ).toBeVisible()
  expect(container.querySelector('[data-part="design-sample"]')).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByRole('heading', { name: 'Name and save' })).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Garden Editorial')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  expect(
    await screen.findByText('The design system Garden Editorial has this name. Choose another name.'),
  ).toBeVisible()
  await user.clear(screen.getByRole('textbox', { name: 'Name' }))
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Acme Brand')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(bodies).toEqual([
    { requestId: 'req-1', name: 'Garden Editorial', expectedVersion: 3 },
    { requestId: 'req-1', name: 'Acme Brand', expectedVersion: 3 },
  ])
})

it('does not save a proposal with a conflict and goes back to the brand rules with the words', async () => {
  const conflicts = [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }]
  const { user } = await review(proposal({ conflicts }), { from: neutral, change: false, chooseStart: false })
  expect(
    screen.getByText('color.accent has two or more values: #F26B1D, #E4572E. DeckAgent does not choose.'),
  ).toBeVisible()
  expect(screen.getByText('You can save when no rules disagree.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Answer in brand rules' }))
  expect(screen.getByRole('textbox', { name: 'Brand rules' })).toHaveValue('Accent is #F26B1D.')
})

it('saves a change with the old name and the next version', async () => {
  const bodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({
        saved: { id: 'custom-garden', version: 3 },
        list: { version: 4, designSystems: [neutral, { ...garden, version: 3 }] },
      })
    }),
  )
  const target = { id: 'custom-garden', version: 2, name: 'Garden Editorial' }
  const { user } = await review(proposal({ from: target, target }), { from: garden, change: true, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByText('The design system keeps its name Garden Editorial and gets version 3.')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(bodies).toEqual([{ requestId: 'req-1', name: null, expectedVersion: 3 }]))
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-review.test.tsx`
Expected: FAIL. The output contains `Unable to find an accessible element with the role "row"`.

- [x] **Step 3: Add the data**

- `saveDesignSystem(body)` sends `POST /api/design-systems` and decodes with `decodeDesignSystemSaveResult`. `useSaveDesignSystem()` puts `result.list` into the cache of `designSystemKeys.list`.
- `nameTakenBy(error)` returns `detail.designSystemId` of an `ApiClientError` with the code `DESIGN_SYSTEM_NAME_TAKEN`, else `undefined`.
- Add `DESIGN_PROPOSAL_CONFLICT`, `DESIGN_SYSTEM_NAME_INVALID` and `DESIGN_SYSTEM_NAME_TAKEN` to `CLIENT_ERROR_CODES`, in alphabetical order. Add to `errorText`: `DESIGN_PROPOSAL_CONFLICT: 'Two rules disagree. Answer them in the brand rules, then read again.'`, `DESIGN_SYSTEM_NAME_INVALID: 'Give a name of 1 to 200 characters.'` and `DESIGN_SYSTEM_NAME_TAKEN: 'Another design system has this name. Choose another name.'`

- [x] **Step 4: Add the steps Review and Save**

Add these keys to `designSystemSetupText`, and use only them:

| Key | Value |
| --- | --- |
| `reviewIntro` | `(name: string) => 'Starts from ' + name + '. Each value shows where it comes from.'` |
| `conflict` | `(subject: string, values: readonly string[]) => subject + ' has two or more values: ' + values.join(', ') + '. DeckAgent does not choose.'` |
| `answer` | `'Answer in brand rules'` |
| `sampleCaption` | `'Sample slide · not part of any deck'` |
| `themeValues`, `role`, `value`, `from` | `'Theme values'`, `'Role'`, `'Value'`, `'From'` |
| `yourRules` | `'Your rules'` |
| `keptFrom` | `(name: string) => 'Kept from ' + name` |
| `rulesInWords`, `notUsed` | `'Rules in words'`, `'Not used'` |
| `notUsedOther` | `(text: string, reason: string) => text + ' · ' + reason` |
| `notUsedFont` | `(role: string, value: string) => value + ' for ' + role + ' · DeckAgent uses the system font in this version.'` |
| `continueToSave`, `saveBlocked` | `'Continue to save'`, `'You can save when no rules disagree.'` |
| `saveTitle` | `'Name and save'` |
| `summary` | `(rules: number) => '15 theme values · ' + rules + ' rules in words. Saving changes no deck and no other design system.'` |
| `name`, `nameHint` | `'Name'`, `'Each design system has its own name.'` |
| `keepsName` | `(name: string, version: number) => 'The design system keeps its name ' + name + ' and gets version ' + version + '.'` |
| `reviewBack`, `save` | `'Review'`, `'Save design system'` |
| `nameTaken` | `(name: string) => 'The design system ' + name + ' has this name. Choose another name.'` |

Review (prototype F), for the proposal of the view:
- The heading `reviewTitle` and `reviewIntro(proposal.from.name)`.
- For each conflict, a `p` with `role="alert"` and `conflict(subject, values)`, and one `Button` `answer` that goes back to Brand rules with the words.
- `DesignSample` with `size="card"` and the theme of the proposal, with `sampleCaption`.
- A `table` with the caption `themeValues` and the columns `role`, `value` and `from`, one row for each theme role. The column `from` has `yourRules` for the source `words`, else `keptFrom(proposal.from.name)`.
- The heading `rulesInWords` and a list of the rules. The heading `notUsed` and a list: `notUsedOther(text, reason)` for the kind `other`, `notUsedFont(role, value)` for the kind `font`.
- A `Button` with the text `rulesLabel` that goes back to Brand rules with the words, and the primary `Button` `continueToSave`. With a conflict, disable `continueToSave` and show `saveBlocked`.

Save (prototype G):
- The heading `saveTitle` and `summary(proposal.rules.length)`.
- For a new design system (`proposal.target === null`): an `input` with the label `name` and the hint `nameHint`. For a change: `keepsName(target.name, target.version + 1)` and no input.
- The `Button` `reviewBack` and the primary `Button` `save`. Disable `save` for a new design system with an empty trimmed name, and while the save runs. It sends `{ requestId, name, expectedVersion: props.listVersion }`, with `name: null` for a change. After a save, call `props.onDone()`.
- A failed save shows a `p` with `role="alert"`: `nameTaken(designSystemName(id, props.designSystems))` when `nameTakenBy` gives an ID, else `errorText` of `designSystemsError(error)`.

- [x] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
