// Checks the steps of the design system setup before the review: the start, the brand rules with the model choice,
// the reading, the stop, the cancel and a failed reading.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 1 to 3, UC-010.A2, UC-010.A5, UC-010.A9, FR-097, FR-135.b, FR-135.c) and
// the Decisions of docs/build/feature/design-systems/plan/README.md.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSystemSetup } from '../src/pages/design-systems/design-system-setup.tsx'
import type { SetupStart } from '../src/pages/design-systems/design-system-setup.tsx'

const origin = 'http://localhost:4321'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#2563EB',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
} as const

const neutral = {
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  origin: 'built-in',
  theme,
  rules: [],
  brandAssets: [],
  savedAt: null,
} as const

const garden = {
  ...neutral,
  id: 'custom-garden',
  version: 2,
  name: 'Garden Editorial',
  origin: 'custom',
  savedAt: '2026-11-12T09:00:00.000Z',
} as const

const river = {
  id: 'river',
  displayName: 'River',
  protocol: 'chat-completions',
  baseUrl: 'https://example.com/v1',
  models: ['river-small', 'river-large'],
  hasKey: true,
  keyAvailable: true,
  builtIn: false,
}

const settings = (providers: readonly unknown[]) => ({
  providers,
  builtIns: [],
  providersVersion: 3,
  preferencesVersion: 2,
  persistentKeys: true,
  runtime: { available: true },
})

const chat = {
  sessionId: 'chat-1',
  createdAt: '2026-12-07T09:00:00.000Z',
  updatedAt: '2026-12-07T09:00:00.000Z',
  messageCount: 2,
  selectable: true,
  workspaceId: 'default',
  readable: true,
  selection: { provider: 'river', model: 'river-large' },
}

const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))

const proposal = {
  from: { id: 'custom-garden', version: 2, name: 'Garden Editorial' },
  target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' },
  sources,
  rules: ['One idea per slide.'],
  notUsed: [],
  conflicts: [],
}

const view = (status: string, extra: Record<string, unknown> = {}) => ({
  requestId: 'req-1',
  setupId: 'setup-1',
  status,
  selection: { provider: 'river', model: 'river-large' },
  errorCode: null,
  proposal: null,
  ...extra,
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

function mount(start: SetupStart, background = '/', onDone = () => {}) {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DesignSystemSetup
        start={start}
        designSystems={[neutral, garden]}
        listVersion={3}
        background={background}
        onDone={onDone}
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

it('stops a reading that runs when the user leaves the setup', async () => {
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
  await user.click(screen.getByRole('button', { name: 'Design systems' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(stops).toBe(1)
})
