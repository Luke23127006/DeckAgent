# Task 28: Add the setup start and brand rules

Read this file to learn the steps of Task 28, which adds the reading data and the first steps of the setup.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `.agents/skills/tdd/SKILL.md`
- `docs/build/refactor/web-react/web-rules.md`
- `apps/web/DESIGN.md` (the headings `Components` and `Do's and Don'ts`)
- `docs/design/prototypes/design-systems/png/C-start-from.png`, `D-brand-rules.png` and `E-reading.png`
- `apps/web/src/api/design-systems.ts`, `apps/web/src/hooks/use-design-systems.ts`, `apps/web/src/hooks/use-settings.ts` and `apps/web/src/hooks/use-chats.ts` (the function `useChats`)
- `apps/web/src/pages/design-systems/design-systems-page.tsx` and `apps/web/src/components/design-sample.tsx`
- `apps/web/src/components/ui/button.tsx`
- `apps/web/tests/design-systems-library.test.tsx` (the MSW setup and the function `mount`)

**Files:**
- Change: `apps/web/src/api/design-systems.ts`
- Change: `apps/web/src/hooks/use-design-systems.ts`
- Create: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: `apps/web/src/text.ts` (new block `designSystemSetupText`)
- Test: `apps/web/tests/design-system-setup.test.tsx`

**Interfaces:**
- Uses: `decodeDesignSystemProposalView`, `DesignSystemProposalStart` and `DesignSystemProposalView` of `@deckagent/host-contracts`. The Host routes `POST /api/design-systems/proposals` (202) and `GET /api/design-systems/proposals/:requestId`.
- Produces:
  - In `api/design-systems.ts`: `designSystemKeys.proposal(requestId: string)`, `startDesignSystemProposal(body: DesignSystemProposalStart)` and `readDesignSystemProposal(requestId: string, signal?: AbortSignal)`
  - In `hooks/use-design-systems.ts`: `useDesignSystemProposal(requestId: string | undefined)`, `useStartDesignSystemProposal()` and `readerSelection(settings: WebSettings | undefined, chats: readonly WebSession[] | undefined, background: string): ModelSelection | undefined`
  - In `design-system-setup.tsx`: `interface SetupStart { readonly from: DesignSystemView; readonly change: boolean; readonly chooseStart: boolean }` and `DesignSystemSetup(props: { readonly start: SetupStart; readonly designSystems: readonly DesignSystemView[]; readonly listVersion: number; readonly background: string; readonly onDone: () => void })`

**STOP when:** Task protocol only.

**Forbidden:** Do not change `DesignSystemsDialog`. A component does not import from `src/api/`.

- [x] **Step 1: Write the failing test**

Create `apps/web/tests/design-system-setup.test.tsx`:

```tsx
// Checks the first steps of the design system setup: the start, the brand rules with the model choice and the reading.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 1 to 3, UC-010.A9, FR-097, FR-135.b, FR-135.c) and
// the Decisions of docs/build/feature/design-systems/plan/README.md.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSystemSetup } from '../src/pages/design-systems/design-system-setup.tsx'
import type { SetupStart } from '../src/pages/design-systems/design-system-setup.tsx'

const origin = 'http://localhost:4321'
const theme = {
  'color.background': '#FFFFFF', 'color.surface': '#F1F5F9', 'color.text': '#0F172A', 'color.muted': '#475569',
  'color.accent': '#2563EB', 'color.onAccent': '#FFFFFF', 'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif', 'font.body': 'system-ui, sans-serif',
  'type.display': 48, 'type.heading': 36, 'type.body': 24, 'type.caption': 16, 'space.unit': 8, 'type.lineHeight': 1.35,
} as const
const neutral = {
  id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral', origin: 'built-in',
  theme, rules: [], brandAssets: [], savedAt: null,
} as const
const garden = {
  ...neutral, id: 'custom-garden', version: 2, name: 'Garden Editorial', origin: 'custom', savedAt: '2026-11-12T09:00:00.000Z',
} as const
const river = {
  id: 'river', displayName: 'River', protocol: 'chat-completions', baseUrl: 'https://example.com/v1',
  models: ['river-small', 'river-large'], hasKey: true, keyAvailable: true, builtIn: false,
}
const settings = (providers: readonly unknown[]) => ({
  providers, builtIns: [], providersVersion: 3, preferencesVersion: 2, persistentKeys: true, runtime: { available: true },
})
const chat = {
  sessionId: 'chat-1', createdAt: '2026-12-07T09:00:00.000Z', updatedAt: '2026-12-07T09:00:00.000Z', messageCount: 2,
  selectable: true, workspaceId: 'default', readable: true, selection: { provider: 'river', model: 'river-large' },
}
const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))
const proposal = {
  from: { id: 'custom-garden', version: 2, name: 'Garden Editorial' }, target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' }, sources, rules: ['One idea per slide.'], notUsed: [], conflicts: [],
}
const view = (status: string, extra: Record<string, unknown> = {}) => ({
  requestId: 'req-1', setupId: 'setup-1', status, selection: { provider: 'river', model: 'river-large' },
  errorCode: null, proposal: null, ...extra,
})

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings([river]))),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat])),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

function mount(start: SetupStart, background = '/') {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DesignSystemSetup
        start={start}
        designSystems={[neutral, garden]}
        listVersion={3}
        background={background}
        onDone={() => {}}
      />
    </QueryClientProvider>,
  )
}

it('starts from the chosen design system and reads the words with the model of the open chat', async () => {
  const user = userEvent.setup()
  const bodies: unknown[] = []
  let reads = 0
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view('reading'), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => {
      reads += 1
      return HttpResponse.json(reads === 1 ? view('reading') : view('proposed', { proposal }))
    }),
  )
  mount({ from: neutral, change: false, chooseStart: true }, '/chats/chat-1')
  expect(screen.getByRole('heading', { name: 'Where should the new design system start?' })).toBeVisible()
  expect(screen.getByRole('radio', { name: /DeckAgent Neutral/ })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: /Garden Editorial/ }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByRole('heading', { name: 'Tell DeckAgent about the brand' })).toBeVisible()
  expect(screen.getByText('Starts from Garden Editorial')).toBeVisible()
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Read with' })).toHaveDisplayValue('River · river-large'),
  )
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  expect(await screen.findByRole('heading', { name: 'Reading your brand rules' })).toBeVisible()
  expect(screen.getByText('Running · river-large')).toBeVisible()
  expect(
    await screen.findByRole('heading', { name: 'Review the proposed design system' }, { timeout: 3000 }),
  ).toBeVisible()
  expect(bodies).toEqual([
    {
      setupId: expect.any(String),
      selection: { provider: 'river', model: 'river-large' },
      words: 'Accent is #F26B1D.',
      from: { id: 'custom-garden', version: 2 },
      change: false,
    },
  ])
})

it('cannot read the brand rules without a selectable model', async () => {
  server.use(http.get(`${origin}/api/settings`, () => HttpResponse.json(settings([]))))
  const user = userEvent.setup()
  mount({ from: neutral, change: false, chooseStart: false })
  expect(await screen.findByText('Add a model in Settings to read brand rules.')).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: 'Brand rules' }), 'Accent is #F26B1D.')
  expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeDisabled()
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx`
Expected: FAIL. The output contains `Failed to resolve import "../src/pages/design-systems/design-system-setup.tsx"`.

- [x] **Step 3: Add the data**

- The API functions use `apiJson` and `decodeDesignSystemProposalView`. `designSystemKeys.proposal(requestId)` is `['design-systems', 'proposal', requestId]`.
- `useDesignSystemProposal(requestId)` is a query that runs only with a request ID, with `refetchInterval` 750 while the status is `reading`, else `false`. The mutation calls `startDesignSystemProposal`.
- `readerSelection`: when `background` is `/chats/<id>` and that chat has a `selection` that is a model of a provider of `settings.providers`, return it. Else return `{ provider, model }` of the first model of the first provider that has a model. Else `undefined`.

- [x] **Step 4: Add `DesignSystemSetup`**

Add to `text.ts` the block `designSystemSetupText` with these values, and use only them:

| Key | Value |
| --- | --- |
| `steps` | `['Start from', 'Brand rules', 'Review', 'Save']` |
| `stepsLabel` | `'Steps of the new design system'` |
| `startTitle` | `'Where should the new design system start?'` |
| `startIntro` | `'The new design system copies each value of its starting point. Each value that you do not change stays as it is.'` |
| `continue`, `cancel`, `change` | `'Continue'`, `'Cancel'`, `'Change'` |
| `nothingSaved` | `'Nothing is saved until you save. Decks and chat drafts do not change.'` |
| `rulesTitle` | `'Tell DeckAgent about the brand'` |
| `editTitle` | `(name: string) => 'Change ' + name` |
| `rulesIntro` | `'Write the colors, sizes and rules of the brand. DeckAgent proposes a design system and saves nothing until you save.'` |
| `startsFrom` | `(name: string) => 'Starts from ' + name` |
| `rulesLabel`, `readWith` | `'Brand rules'`, `'Read with'` |
| `readWithNote` | `'DeckAgent sends your rules to the provider of this model, and to no other service.'` |
| `modelOption` | `(provider: string, model: string) => provider + ' · ' + model` |
| `noModel` | `'Add a model in Settings to read brand rules.'` |
| `read`, `readingTitle` | `'Read brand rules'`, `'Reading your brand rules'` |
| `running` | `(model: string) => 'Running · ' + model` |
| `reviewTitle` | `'Review the proposed design system'` |

`DesignSystemSetup` keeps the step, the starting design system, the words, the selection and the request ID. The setup ID is `crypto.randomUUID()`, made one time. Render:

- An ordered list with the label `stepsLabel` and the four steps. The current step has `aria-current="step"`. The reading is a part of the step Brand rules.
- Start from (only when `start.chooseStart`): the heading `startTitle`, `startIntro`, a radio group with the label `steps[0]` and one radio for each design system. A radio row has `DesignSample` with `size="row"`, the name, the badge `designSystemsText.defaultBadge` for `deckagent-neutral`, and `Swatches`. The first choice is `start.from`. The button Continue goes to Brand rules.
- Brand rules: the heading `rulesTitle`, or `editTitle(from.name)` when `start.change`. `rulesIntro`. The text `startsFrom(from.name)`, and a `Button variant="link"` Change that goes back to Start from. Show Change only when `start.change` is false. A `textarea` with the label `rulesLabel`. The test name `Brand rules` comes from this label. A `select` with the label `readWith`, one option for each model of each provider (`modelOption(provider.displayName, model)`), and the first value from `readerSelection` with the settings, the chats and `props.background`. Without a model, show `noModel` and no `select`. Disable the button `read` (variant `primary`) when the trimmed words are empty, when the setup has no model, or while the start mutation runs. It sends `{ setupId, selection, words, from: { id, version }, change: start.change }` and then shows the reading.
- The reading: the heading `readingTitle` and the text `running(selection.model)` with `role="status"`. The status `proposed` shows the heading `reviewTitle`. A failed start mutation shows `errorText[designSystemsError(error)]` in a `p` with `role="alert"`.
- A footer with `nothingSaved` and the button Cancel that calls `props.onDone()`.

Use the `Button` primitive for each button. Do not add a backdrop blur.

- [x] **Step 5: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
