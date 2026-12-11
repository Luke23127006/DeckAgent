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

const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))

const proposal = {
  from: { id: 'custom-garden', version: 2, name: 'Garden Editorial' },
  target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' },
  sources,
  rules: ['One idea per slide.'],
  notUsed: [],
  conflicts: [],
  fileSources: {},
  ruleSources: [null],
  brandAssets: [],
  deck: null,
  logoPlacementFrom: null,
  logoPlacementFile: null,
  frame: [],
  frameFrom: null,
  frameFile: null,
  slideLayout: null,
  slideLayoutFrom: null,
  slideLayoutFile: null,
  deckKind: null,
  preferredLayouts: [],
  uncoveredContent: [],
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

const fileView = (name: string, fileId: string, extra: Record<string, unknown> = {}) => ({
  fileId,
  name,
  byteSize: 3,
  state: 'ready',
  rejectionCode: null,
  read: true,
  kind: extra.rejectionCode === 'ATTACHMENT_TYPE_UNSUPPORTED' ? null : 'text',
  use: null,
  ...extra,
})

const uploadAnswers = {
  'brand.md': fileView('brand.md', 'bf-brand'),
  'logo.svg': fileView('logo.svg', 'bf-logo', { read: false, kind: 'image', use: 'logo' }),
  'Head.ttf': fileView('Head.ttf', 'bf-head', { read: false, kind: 'font', use: 'font.heading' }),
  'run.exe': fileView('run.exe', 'bf-run', {
    state: 'rejected',
    rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED',
    read: false,
  }),
} as const

/** Answers each upload with the answer of the next name in `names`, and keeps the setup ID of each request. */
function answerUploads(names: readonly (keyof typeof uploadAnswers)[]) {
  const seen: string[] = []
  server.use(
    http.post(`${origin}/api/design-systems/setups/:setupId/files`, ({ params }) => {
      seen.push(String(params.setupId))
      const name = names[seen.length - 1]
      return HttpResponse.json(name ? uploadAnswers[name] : uploadAnswers['brand.md'], { status: 201 })
    }),
  )
  return seen
}

it('adds a brand file and reads with the file and no words', async () => {
  const user = userEvent.setup()
  const bodies: unknown[] = []
  const setups = answerUploads(['brand.md'])
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(view('reading'), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => HttpResponse.json(view('reading'))),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeDisabled())
  await user.upload(screen.getByLabelText('Choose brand files'), new File(['abc'], 'brand.md'))
  const row = await screen.findByText('brand.md')
  expect(row).toBeVisible()
  expect(await screen.findByText('Ready')).toBeVisible()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Read brand rules' }))
  await screen.findByRole('heading', { name: 'Reading your brand rules' })
  expect(bodies).toEqual([expect.objectContaining({ words: '', setupId: setups[0] })])
})

it('shows a logo file with its use and a rejected file, and removes a file', async () => {
  const user = userEvent.setup({ applyAccept: false })
  answerUploads(['logo.svg', 'run.exe'])
  let removed = ''
  server.use(
    http.delete(`${origin}/api/design-systems/setups/:setupId/files/:fileId`, ({ params }) => {
      removed = String(params.fileId)
      return HttpResponse.json({ setupId: 'setup-1', files: [] })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  await user.upload(screen.getByLabelText('Choose brand files'), [
    new File(['<svg/>'], 'logo.svg'),
    new File(['x'], 'run.exe'),
  ])
  expect(await screen.findByRole('combobox', { name: 'Use of logo.svg' })).toHaveDisplayValue('Logo')
  expect(await screen.findByText('This file format is not supported')).toBeVisible()
  // A logo with a use is enough to start a reading (FR-099.d).
  expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Remove run.exe' }))
  await waitFor(() => expect(screen.queryByText('run.exe')).toBeNull())
  expect(removed).toBe('bf-run')
})

it('sends the delete of the setup when the user leaves after an upload', async () => {
  const user = userEvent.setup()
  const onDone = vi.fn()
  const setups = answerUploads(['brand.md'])
  const cleared: string[] = []
  server.use(
    http.delete(`${origin}/api/design-systems/setups/:setupId`, ({ params }) => {
      cleared.push(String(params.setupId))
      return HttpResponse.json({ setupId: String(params.setupId), files: [] })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false }, '/', onDone)
  await user.upload(screen.getByLabelText('Choose brand files'), new File(['abc'], 'brand.md'))
  await screen.findByText('Ready')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(cleared).toEqual([setups[0]]))
})

it('shows the title Brand files with a tooltip and no helper paragraph', () => {
  mount({ from: neutral, change: false, chooseStart: false })
  const note =
    'Optional. DeckAgent reads the text of TXT, MD, PDF, DOCX, PPTX and ZIP files. Choose a use for each PNG, JPG, SVG, TTF, OTF or WOFF2 file: the logo, the heading font or the body font. A setup takes up to 10 files of up to 20 MiB each. A logo or font file can be up to 2 MiB.'
  expect(screen.getByRole('heading', { name: 'Brand files' })).toBeVisible()
  expect(screen.getByRole('img', { name: note })).toBeVisible()
  expect(screen.queryByText(note)).toBeNull()
})

it('sets the use of a font file from its row', async () => {
  const user = userEvent.setup()
  answerUploads(['Head.ttf'])
  const bodies: unknown[] = []
  server.use(
    http.put(`${origin}/api/design-systems/setups/:setupId/files/bf-head/use`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({
        setupId: 'setup-1',
        files: [fileView('Head.ttf', 'bf-head', { kind: 'font', use: 'font.body' })],
      })
    }),
  )
  mount({ from: neutral, change: false, chooseStart: false })
  await user.upload(screen.getByLabelText('Choose brand files'), new File(['abc'], 'Head.ttf'))
  const use = await screen.findByRole('combobox', { name: 'Use of Head.ttf' })
  expect(use).toHaveDisplayValue('Heading font')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Read brand rules' })).toBeEnabled())
  await user.selectOptions(use, 'Body font')
  await waitFor(() => expect(use).toHaveDisplayValue('Body font'))
  expect(bodies).toEqual([{ use: 'font.body' }])
})

const pitch = {
  ...garden,
  id: 'pitch-minimal',
  version: 1,
  name: 'Pitch Minimal',
  origin: 'built-in',
  deckKind: 'pitch',
  savedAt: null,
} as const

function mountList(start: SetupStart) {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DesignSystemSetup
        start={start}
        designSystems={[neutral, pitch, garden]}
        listVersion={3}
        background="/chats/chat-1"
        onDone={() => {}}
      />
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
  expect(bodies[0]).toMatchObject({
    words: '',
    from: { id: 'pitch-minimal', version: 1 },
    deckKind: 'pitch',
    content: 'Growth numbers',
  })
})

it('shows the layouts for the content and the content that no layout fits', async () => {
  const user = userEvent.setup()
  const found = { ...proposal, preferredLayouts: ['big-number', 'timeline'], uncoveredContent: ['A 3D model'] }
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('proposed', { proposal: found })),
    ),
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
