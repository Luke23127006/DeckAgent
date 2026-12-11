// Checks the steps Review and Save of the design system setup: the source of each value, the rules that are not
// used, a conflict that blocks the save, a taken name and the save of a change.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 3 and 4, UC-010.A2, UC-010.A7, UC-010.A10,
// FR-096 to FR-096.c, FR-097.b, FR-097.d, FR-096.g, FR-096.h, FR-099.j) and the Decisions of docs/build/feature/design-systems/plan/README.md.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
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

const proposal = (extra: Record<string, unknown> = {}) => ({
  from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
  target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' },
  sources,
  rules: ['One idea per slide.'],
  notUsed: [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from: null },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ],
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
          {
            error: { code: 'DESIGN_SYSTEM_NAME_TAKEN', message: 'taken', detail: { designSystemId: 'custom-garden' } },
          },
          { status: 409 },
        )
      return HttpResponse.json({
        saved: { id: 'ds-1', version: 1 },
        list: { version: 4, designSystems: [neutral, garden] },
      })
    }),
  )
  const { user, container } = await review(proposal(), { from: neutral, change: false, chooseStart: false }, onDone)
  const accent = within(screen.getByRole('row', { name: /^color\.accent / }))
  expect(accent.getByText('#F26B1D')).toBeVisible()
  expect(accent.getByText('Your rules')).toBeVisible()
  expect(
    within(screen.getByRole('row', { name: /color\.background/ })).getByText('Kept from DeckAgent Neutral'),
  ).toBeVisible()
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

const fileProposal = () =>
  proposal({
    sources: { ...sources, 'color.accent': 'file' },
    fileSources: { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } },
    ruleSources: [{ file: 'brand.pdf', location: 'p. 4' }],
    notUsed: [
      {
        kind: 'other',
        text: 'logo.svg',
        reason: 'DeckAgent does not read or save logo and font files in this version.',
        from: null,
      },
      {
        kind: 'other',
        text: 'Animate each chart.',
        reason: 'Slides have no motion.',
        from: { file: 'brand.pdf', location: 'p. 9' },
      },
    ],
  })

it('shows the file of each value and the note that rules can be missed', async () => {
  await review(fileProposal(), { from: neutral, change: false, chooseStart: false }, vi.fn())
  const accent = within(screen.getByRole('row', { name: /^color\.accent / }))
  expect(accent.getByText('brand.pdf, p. 3')).toBeVisible()
  expect(
    within(screen.getByRole('row', { name: /color\.background/ })).getByText('Kept from DeckAgent Neutral'),
  ).toBeVisible()
  expect(screen.getByText('One idea per slide.')).toBeVisible()
  expect(screen.getByText('brand.pdf, p. 4')).toBeVisible()
  expect(
    screen.getByText('logo.svg · DeckAgent does not read or save logo and font files in this version.'),
  ).toBeVisible()
  expect(screen.getByText('Animate each chart. · Slides have no motion. · brand.pdf, p. 9')).toBeVisible()
  expect(screen.getByRole('img', { name: 'DeckAgent may not have found every rule in your text.' })).toBeVisible()
})

it('lists the logo and the fonts of the proposal', async () => {
  server.use(
    http.get(
      `${origin}/api/design-systems/assets/:assetId`,
      () => new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
  )
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const brandAssets = [
    { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null },
    { id: `ba-${'a'.repeat(64)}`, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' },
  ]
  await review(proposal({ brandAssets }), { from: neutral, change: false, chooseStart: false }, vi.fn())
  expect(screen.getByRole('heading', { name: 'Logo and fonts' })).toBeVisible()
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  expect(screen.getByText('Heading font · Head.ttf')).toBeVisible()
})

it('takes away a font of the proposal and shows the proposal that the Host gives back', async () => {
  const logo = {
    id: `ba-${'f'.repeat(64)}`,
    kind: 'logo',
    name: 'logo.png',
    mediaType: 'image/png',
    role: null,
    placement: { corner: 'top-right', size: 'medium' },
  }
  const font = {
    id: `ba-${'a'.repeat(64)}`,
    kind: 'font',
    name: 'Head.ttf',
    mediaType: 'font/ttf',
    role: 'font.heading',
  }
  const removed: string[] = []
  server.use(
    http.get(
      `${origin}/api/design-systems/assets/:assetId`,
      () => new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
    http.delete(`${origin}/api/design-systems/proposals/req-1/assets/:assetId`, ({ params }) => {
      removed.push(String(params.assetId))
      return HttpResponse.json(
        view('proposed', { proposal: proposal({ brandAssets: [logo], logoPlacementFrom: 'words' }) }),
      )
    }),
  )
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const { user } = await review(proposal({ brandAssets: [logo, font], logoPlacementFrom: 'words' }), {
    from: neutral,
    change: false,
    chooseStart: false,
  })
  expect(screen.getByRole('button', { name: 'Remove logo.png' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove Head.ttf' }))
  await waitFor(() => expect(screen.queryByText('Heading font · Head.ttf')).toBeNull())
  expect(removed).toEqual([`ba-${'a'.repeat(64)}`])
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.queryByRole('button', { name: 'Remove logo.png' })).toBeNull()
})

it('shows the slide frame on the sample and removes it', async () => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/frame`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const framed = proposal({ frame, frameFrom: 'file', frameFile: { file: 'brand.pptx', location: 'slides' } })
  const { user } = await review(framed, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide frame' })).toBeVisible()
  expect(screen.getByText('1 shape from brand.pptx (slides)')).toBeVisible()
  const ellipse = document.querySelector('[data-part="design-sample"] svg[data-part="slide-frame"] ellipse')
  expect(ellipse).toHaveAttribute('fill', '#E8F6F8')
  expect(ellipse).toHaveAttribute('cx', '1280')
  expect(ellipse).toHaveAttribute('ry', '180')
  await user.click(screen.getByRole('button', { name: 'Remove the slide frame' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide frame' })).toBeNull())
  expect(removed).toBe(1)
  expect(document.querySelector('svg[data-part="slide-frame"]')).toBeNull()
})

it('shows the slide layout and removes it', async () => {
  const slideLayout = {
    margin: 58,
    titleAlign: 'left',
    section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
    chrome: [{ role: 'page-number', corner: 'bottom-right' }],
  } as const
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/slide-layout`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const laid = proposal({
    slideLayout,
    slideLayoutFrom: 'file',
    slideLayoutFile: { file: 'brand.pptx', location: 'slides' },
  })
  const { user } = await review(laid, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide layout' })).toBeVisible()
  expect(screen.getByText('From brand.pptx (slides)')).toBeVisible()
  expect(screen.getByText('Margin 58 px')).toBeVisible()
  expect(screen.getByText('Titles on the left')).toBeVisible()
  expect(screen.getByText('Section slide')).toBeVisible()
  expect(screen.getByText('Page number in the bottom right corner')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove the slide layout' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide layout' })).toBeNull())
  expect(removed).toBe(1)
})
