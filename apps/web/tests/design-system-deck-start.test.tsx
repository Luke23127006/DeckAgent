// Checks the start of a setup from a deck, and the place of the logo in the review and the save.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary. Stubs replace FontFace, document.fonts and the
// blob URL functions, which jsdom does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V8, FR-097.h, FR-099.h) and the Decisions of
// docs/build/feature/design-systems/plan/README.md (Deck list, Start from a deck, Placement source, Save).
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
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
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
  frame: [],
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

const view = (status: string, extra: Record<string, unknown> = {}) => ({
  requestId: 'req-1',
  setupId: 'setup-1',
  status,
  selection: { provider: 'river', model: 'river-large' },
  errorCode: null,
  proposal: null,
  ...extra,
})

const workspaces = {
  selectedId: 'default',
  version: 4,
  workspaces: [
    { id: 'default', name: 'Default', folder: null, isDefault: true, folderStatus: 'none' },
    { id: 'w1', name: 'Project', folder: 'C:\\du-an', isDefault: false, folderStatus: 'available' },
  ],
}

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings([river]))),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat])),
  http.get(`${origin}/api/workspaces`, () => HttpResponse.json(workspaces)),
  http.get(`${origin}/api/design-systems/assets/:assetId`, () =>
    HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, { headers: { 'content-type': 'image/png' } }),
  ),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
})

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

const deck = {
  sessionId: 'chat-9',
  title: 'Quarterly review',
  workspaceId: 'default',
  updatedAt: '2026-12-10T08:00:00.000Z',
  designSystem: { id: 'deckagent-neutral', version: 1 },
  theme: { ...theme, 'color.accent': '#123456' },
  rules: [],
  brandAssets: [],
  frame: [],
  slideLayout: null,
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
  frame: [],
  frameFrom: null,
  frameFile: null,
  slideLayout: null,
  slideLayoutFrom: null,
  slideLayoutFile: null,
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
      return HttpResponse.json({
        saved: { id: 'custom-q', version: 1 },
        list: { version: 4, designSystems: [neutral] },
      })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: true }, '/chats/chat-1')
  expect(await screen.findByRole('heading', { name: 'Or start from a deck' })).toBeVisible()
  await user.click(await screen.findByRole('radio', { name: /Quarterly review/ }))
  expect(screen.getByRole('radio', { name: /Quarterly review/ })).toHaveAccessibleName(/Default/)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByText('Starts from Quarterly review')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Create preview' }))
  expect(await screen.findByRole('heading', { name: 'Logo on slides' })).toBeVisible()
  expect(screen.getByText('Choose where the logo goes on the slides.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  // The preview beside the fields shows the 4 places of the logo, and no place is chosen yet.
  expect(document.querySelectorAll('[data-part="logo-slot"]')).toHaveLength(4)
  expect(document.querySelector('[data-part="logo-slot"][data-chosen]')).toBeNull()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Logo corner' }), 'Bottom left')
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Logo size' }), 'Large')
  const chosen = document.querySelector<HTMLElement>('[data-part="logo-slot"][data-chosen]')
  expect(chosen?.style.bottom).not.toBe('')
  expect(chosen?.style.left).not.toBe('')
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
  await user.type(screen.getByRole('textbox', { name: 'Brand and style' }), 'Logo top left.')
  await user.click(screen.getByRole('button', { name: 'Create preview' }))
  expect(await screen.findByRole('combobox', { name: 'Logo corner' })).toHaveDisplayValue('Top left')
  expect(screen.getByRole('combobox', { name: 'Logo size' })).toHaveDisplayValue('Small')
  expect(screen.getByText('brand.pdf, p. 2')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled()
})

it('sends the chosen place of the logo with a revision, and shows the place that the revision gives', async () => {
  const user = userEvent.setup()
  const file = { file: 'brand.pdf', location: 'p. 2' }
  const placed = (corner: string, size: string, from: string) =>
    proposal({
      deck: null,
      brandAssets: [{ ...logo, placement: { corner, size } }],
      logoPlacementFrom: from,
      logoPlacementFile: from === 'file' ? file : null,
    })
  const drafts = [placed('top-right', 'medium', 'file'), placed('bottom-right', 'large', 'words')]
  const bodies: unknown[] = []
  const saves: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      const draft = view('proposed', { requestId: `req-${bodies.length}`, proposal: drafts[bodies.length - 1] })
      return HttpResponse.json(draft, { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/:id`, ({ params }) =>
      HttpResponse.json(
        view('proposed', { requestId: params['id'], proposal: drafts[params['id'] === 'req-1' ? 0 : 1] }),
      ),
    ),
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      saves.push(await request.json())
      return HttpResponse.json({
        saved: { id: 'custom-q', version: 1 },
        list: { version: 4, designSystems: [neutral] },
      })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false }, '/chats/chat-1')
  await user.type(screen.getByRole('textbox', { name: 'Brand and style' }), 'Use my guide.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create preview' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Create preview' }))
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Logo corner' }), 'Bottom left')

  await user.type(screen.getByLabelText('What would you like to change?'), 'Large logo at the bottom right.')
  await user.click(screen.getByRole('button', { name: 'Update preview' }))
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Logo corner' })).toHaveDisplayValue('Bottom right'))
  expect(screen.getByRole('combobox', { name: 'Logo size' })).toHaveDisplayValue('Large')
  expect(bodies[1]).toEqual(
    expect.objectContaining({ previousRequestId: 'req-1', logoPlacement: { corner: 'bottom-left', size: 'medium' } }),
  )

  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Quarterly Brand')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(saves).toHaveLength(1))
  expect(saves[0]).toEqual(expect.objectContaining({ logoPlacement: { corner: 'bottom-right', size: 'large' } }))
})
