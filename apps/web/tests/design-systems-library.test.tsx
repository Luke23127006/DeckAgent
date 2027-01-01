// Checks the design systems library: the groups of the list, the sample slide of each card and the delete of a custom
// design system only after the confirmation. Also checks the pricing workflow of FR-148 and FR-149.
// Fault check: without the pricing entry the saved layout test failed at the card action.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary. jsdom has no modal dialog, so the showModal and
// close fakes only set the open attribute.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-098.c, FR-112, FR-144, FR-144.d).
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSystemsPage } from '../src/pages/design-systems/design-systems-page.tsx'

const origin = 'http://localhost:4321'

const theme = {
  'color.background': '#FBFAF5',
  'color.surface': '#F1F5F9',
  'color.text': '#1E1B18',
  'color.muted': '#6B625A',
  'color.accent': '#2F6F4F',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
  'color.onAccent': '#FFFFFF',
  'color.border': '#E8DDD3',
  'font.heading': 'Georgia, serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
} as const

const garden = {
  id: 'custom-garden',
  version: 2,
  name: 'Garden Editorial',
  origin: 'custom',
  theme,
  rules: ['Use generous white space.'],
  brandAssets: [],
  frame: [],
  savedAt: '2026-11-12T09:00:00.000Z',
} as const

const neutral = {
  ...garden,
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  origin: 'built-in',
  savedAt: null,
} as const

const server = setupServer(
  http.get(`${origin}/api/design-systems`, () => HttpResponse.json({ version: 3, designSystems: [neutral, garden] })),
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T10:00:00.000Z'))
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})

function mount() {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/design-systems', state: { background: '/' } }]}>
        <DesignSystemsPage background="/" />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('lists the built-in and the custom design systems with a sample slide', async () => {
  const { container } = mount()
  const neutralCard = await screen.findByRole('article', { name: 'DeckAgent Neutral' })
  const gardenCard = screen.getByRole('article', { name: 'Garden Editorial' })
  expect(screen.getByRole('heading', { name: 'Design systems' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Built-in' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Yours' })).toBeVisible()
  expect(within(neutralCard).getByText('Default')).toBeVisible()
  expect(within(neutralCard).getByText('Built-in design system')).toBeVisible()
  expect(within(neutralCard).getByRole('button', { name: 'View design' })).toBeVisible()
  expect(within(neutralCard).getByRole('button', { name: 'Actions: DeckAgent Neutral' })).toBeVisible()
  expect(within(gardenCard).getByRole('button', { name: 'Actions: Garden Editorial' })).toBeVisible()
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
  expect(screen.getByText('Your saved designs will appear here.')).toBeVisible()
})

it('opens the setup from the button New design system, from a click on a card and from the menu Edit', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  server.use(
    http.get(`${origin}/api/settings`, () =>
      HttpResponse.json({
        providers: [],
        builtIns: [],
        providersVersion: 3,
        preferencesVersion: 2,
        persistentKeys: true,
        runtime: { available: true },
      }),
    ),
    http.get(`${origin}/api/sessions`, () => HttpResponse.json([])),
  )
  mount()
  await user.click(await screen.findByRole('button', { name: 'New design system' }))
  expect(screen.getByRole('textbox', { name: 'Brand and style' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Create preview' }).closest('header')).not.toBeNull()
  expect(screen.getByRole('button', { name: 'Slides or documents' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Logos, images or fonts' })).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: 'Brand and style' }), 'Use a warm palette.')
  await user.click(screen.getByRole('button', { name: 'Change' }))
  expect(screen.getByRole('heading', { name: 'Choose a starting point' })).toBeVisible()
  expect(screen.getByRole('radio', { name: /DeckAgent Neutral/ })).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('textbox', { name: 'Brand and style' })).toHaveValue('Use a warm palette.')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([
    'View design',
    'Create from this',
    'Pricing slides',
    'Edit',
    'Delete',
  ])
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
  expect(screen.getByRole('heading', { name: 'Change Garden Editorial' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back' }))

  await user.click(await screen.findByRole('button', { name: 'Actions: DeckAgent Neutral' }))
  await user.click(screen.getByRole('menuitem', { name: 'New design system from DeckAgent Neutral' }))
  expect(screen.getByRole('heading', { name: 'New design system' })).toBeVisible()
  expect(screen.getByText('Starts from DeckAgent Neutral')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back' }))

  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  await user.click(screen.getByRole('menuitem', { name: 'New design system from Garden Editorial' }))
  expect(screen.getByRole('heading', { name: 'New design system' })).toBeVisible()
  expect(screen.getByText('Starts from Garden Editorial')).toBeVisible()
})

it('draws the frame of a design system on its card', async () => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }] as const
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({
        version: 3,
        designSystems: [
          { ...neutral, frame: [] },
          { ...garden, frame },
        ],
      }),
    ),
  )
  mount()
  const card = await screen.findByRole('article', { name: 'Garden Editorial' })
  const ellipse = card.querySelector('[data-part="design-sample"] svg[data-part="slide-frame"] ellipse')
  expect(ellipse).toHaveAttribute('fill', '#E8F6F8')
  const plain = screen.getByRole('article', { name: 'DeckAgent Neutral' })
  expect(plain.querySelector('svg[data-part="slide-frame"]')).toBeNull()
})

it('saves a pricing table and previews it again on a second slide', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const endpoint = origin + '/api/design-systems/custom-garden/pricing'
  const bodies: unknown[] = []
  const content = {
    title: 'Plans',
    featured: 1,
    plans: [
      { label: 'Trial', value: 0, unit: 'USD' },
      { label: 'Pro', value: 79, unit: 'USD' },
      { label: 'Team', value: 199, unit: 'USD' },
    ],
  }
  server.use(
    http.get(endpoint, () => HttpResponse.json({ designVersion: 2, version: 0, layout: 'cards', slides: [] })),
    http.post(endpoint, async ({ request }) => {
      const body = await request.json()
      if (!body || typeof body !== 'object' || !('id' in body)) return HttpResponse.json({}, { status: 400 })
      bodies.push(body)
      return HttpResponse.json({
        designVersion: 2,
        version: 1,
        layout: 'table',
        slides: [{ id: body.id, revision: 1, layout: 'table', content, theme }],
      })
    }),
  )
  mount()
  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  await user.click(screen.getByRole('menuitem', { name: 'Pricing slides' }))
  const table = await screen.findByRole('button', { name: 'Table' })
  await user.click(table)
  const price = screen.getByRole('spinbutton', { name: 'Price 2' })
  await user.clear(price)
  await user.type(price, '79')
  expect(screen.getByTitle('Slide preview').getAttribute('srcdoc')).toContain('79')
  expect(bodies).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Save slide' }))
  await screen.findByText('Saved to Garden Editorial')
  expect(bodies).toEqual([
    { designVersion: 2, version: 0, revision: 0, id: expect.any(String), content, layout: 'table' },
  ])
  await user.click(screen.getByRole('button', { name: 'New slide' }))
  expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTitle('Slide preview').getAttribute('srcdoc')).toContain('<table')
})

it('opens a neutral copy, drafts with the selected model and keeps the result private until save', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const calls: unknown[] = []
  const base = origin + '/api/design-systems'
  const a = { ...garden, id: 'studio-a', version: 1, name: 'Studio A' }
  const endpoint = base + '/studio-a/pricing'
  server.use(
    http.post(base + '/quick-start', async ({ request }) => {
      calls.push(await request.json())
      return HttpResponse.json({
        saved: { id: 'studio-a', version: 1 },
        list: { version: 4, designSystems: [neutral, garden, a] },
      })
    }),
    http.get(endpoint, () => HttpResponse.json({ designVersion: 1, version: 0, layout: 'cards', slides: [] })),
    http.get(origin + '/api/settings', () =>
      HttpResponse.json({
        providers: [
          {
            id: 'river',
            displayName: 'River',
            protocol: 'chat-completions',
            baseUrl: 'https://example.com/v1',
            models: ['small', 'large'],
            hasKey: true,
            keyAvailable: true,
            builtIn: false,
          },
        ],
        builtIns: [],
        providersVersion: 1,
        preferencesVersion: 2,
        persistentKeys: true,
        runtime: { available: true },
      }),
    ),
    http.post(endpoint + '/draft', async ({ request }) => {
      calls.push(await request.json())
      return HttpResponse.json({
        title: 'Launch <script>',
        featured: 0,
        plans: [
          { label: 'Trial', value: 0, unit: 'USD' },
          { label: 'Pro', value: 29, unit: 'USD' },
          { label: 'Team', value: 89, unit: 'USD' },
        ],
      })
    }),
    http.post(endpoint, async ({ request }) => {
      calls.push(await request.json())
      return new HttpResponse(null, { status: 500 })
    }),
  )
  mount()
  await user.click(await screen.findByRole('button', { name: 'Pricing slides demo' }))
  await user.type(screen.getByLabelText('Design system name'), 'Studio A')
  await user.click(screen.getByRole('button', { name: 'Create & open pricing' }))
  await user.click(await screen.findByRole('button', { name: 'Ask agent' }))
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Model' }), 'River · large')
  await user.type(screen.getByLabelText('Describe three plans'), 'Draft prices')
  await user.click(screen.getByRole('button', { name: 'Draft slide' }))
  await screen.findByDisplayValue('Launch <script>')
  expect(screen.getByTitle('Slide preview')).toHaveAttribute('sandbox', '')
  expect(screen.getByTitle('Slide preview').getAttribute('srcdoc')).toContain('Launch &lt;script&gt;')
  expect(screen.getByRole('spinbutton', { name: 'Price 2' })).toHaveValue(29)
  expect(screen.getByRole('button', { name: 'Save slide' })).toBeEnabled()
  expect(calls).toEqual([
    { name: 'Studio A', expectedVersion: 3 },
    { selection: { provider: 'river', model: 'large' }, prompt: 'Draft prices' },
  ])
})

it('shows the saved design with the detected layouts and separate exclusions', async () => {
  const user = userEvent.setup()
  const design = {
    ...garden,
    profile: {
      layouts: [{ id: 'timeline', source: 'agent' }],
      tokens: { gap: 18 },
      visual: {},
      ruleKinds: ['required'],
    },
  }
  server.use(
    http.get(origin + '/api/design-systems', () => HttpResponse.json({ version: 3, designSystems: [neutral, design] })),
    http.get(origin + '/api/design-systems/' + garden.id + '/report', () =>
      HttpResponse.json({
        from: { id: neutral.id, name: neutral.name, version: 1 },
        target: null,
        deck: null,
        sources: Object.fromEntries(Object.keys(theme).map(key => [key, 'kept'])),
        fileSources: {},
        ruleSources: [null],
        notUsed: [{ kind: 'other', text: 'Video', reason: 'Static output only.', from: null }],
        conflicts: [],
        frameFrom: null,
        frameFile: null,
        slideLayoutFrom: null,
        slideLayoutFile: null,
        logoPlacementFrom: null,
        logoPlacementFile: null,
      }),
    ),
  )
  mount()
  const gardenCard = await screen.findByRole('article', { name: 'Garden Editorial' })
  await user.click(within(gardenCard).getByRole('button', { name: 'View design' }))
  await user.click(await screen.findByRole('button', { name: /Design details and sources/ }))
  expect(await screen.findByText(/Static output only/)).toBeVisible()
  expect(screen.getByText('timeline')).toBeVisible()
  expect(screen.getByText('Required')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Remove timeline' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Back to library' }))
  expect(await screen.findByRole('article', { name: 'Garden Editorial' })).toBeVisible()
})

it.each([
  [{ gap: 18, border: 2 }, ['18 px', '2 px'], true],
  [{}, [], false],
] as const)('marks only the settings %j as guidance, because the spacing unit changes the slides', async (...row) => {
  const [tokens, values, isMarked] = row
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const design = { ...garden, profile: { layouts: [], tokens, visual: {}, ruleKinds: ['required'] } }
  server.use(
    http.get(origin + '/api/design-systems', () => HttpResponse.json({ version: 3, designSystems: [neutral, design] })),
    http.get(origin + '/api/design-systems/' + garden.id + '/report', () => HttpResponse.json(null)),
  )
  mount()
  const card = await screen.findByRole('article', { name: 'Garden Editorial' })
  await user.click(within(card).getByRole('button', { name: 'View design' }))
  await user.click(await screen.findByRole('button', { name: /^Layout & spacing/ }))
  expect(screen.getByText('8 px')).toBeVisible()
  for (const value of values) expect(screen.getByText(value)).toBeVisible()
  const note = 'The design system keeps these settings as guidance. The slides of a deck do not use them.'
  expect(screen.queryAllByText(note)).toHaveLength(isMarked ? 1 : 0)
})

it('filters the library by search query and clears an unmatched search', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  mount()
  await screen.findByRole('article', { name: 'Garden Editorial' })
  const search = screen.getByRole('searchbox', { name: 'Search design systems' })
  await user.type(search, 'garden')
  expect(screen.getByRole('article', { name: 'Garden Editorial' })).toBeVisible()
  expect(screen.queryByRole('article', { name: 'DeckAgent Neutral' })).toBeNull()
  await user.clear(search)
  await user.type(search, 'no-such-style')
  expect(screen.getByRole('heading', { name: 'No matching styles' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Clear search' }))
  expect(screen.getByRole('article', { name: 'DeckAgent Neutral' })).toBeVisible()
})

it('opens saved design detail popovers without a desktop close button, filters colors, and closes on Escape', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const { container } = mount()
  const neutralCard = await screen.findByRole('article', { name: 'DeckAgent Neutral' })
  await user.click(within(neutralCard).getByRole('button', { name: 'View design' }))
  expect(container.querySelector('[data-design-fullscreen]')).not.toBeNull()

  const colorsTrigger = screen.getByRole('button', { name: /Colors/ })
  await user.click(colorsTrigger)
  const panel = container.querySelector('#savedGroupDetails')
  expect(panel).not.toBeNull()
  expect(within(panel as HTMLElement).getByRole('heading', { name: 'Colors' })).toBeVisible()
  expect(within(panel as HTMLElement).queryByRole('button', { name: 'Close' })).toBeNull()

  const colorSearch = screen.getByRole('searchbox', { name: 'Search colors by name or use' })
  await user.type(colorSearch, 'primary')
  expect(within(panel as HTMLElement).getByText('Primary accent')).toBeVisible()
  expect(within(panel as HTMLElement).queryByText('Headings and text')).toBeNull()
  await user.clear(colorSearch)
  await user.type(colorSearch, 'zzzz-none')
  expect(screen.getByText('No matching colors')).toBeVisible()

  await user.keyboard('{Escape}')
  expect(container.querySelector('#savedGroupDetails')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Cards' }))
  expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true')
})
