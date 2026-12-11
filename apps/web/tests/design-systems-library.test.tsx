// Checks the design systems library: the groups of the list, the sample slide of each card and the delete of a custom
// design system only after the confirmation.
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
  expect(within(neutralCard).getByRole('button', { name: 'New design system from DeckAgent Neutral' })).toBeVisible()
  expect(within(neutralCard).queryByRole('button', { name: 'Actions: DeckAgent Neutral' })).toBeNull()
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
  expect(screen.getByText('Design systems that you save show here.')).toBeVisible()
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
  expect(screen.getByRole('heading', { name: 'Where should the new design system start?' })).toBeVisible()
  expect(screen.getByRole('radio', { name: /DeckAgent Neutral/ })).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  await user.click(await screen.findByRole('button', { name: 'Actions: Garden Editorial' }))
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Edit', 'Delete'])
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
  expect(screen.getByRole('heading', { name: 'Change Garden Editorial' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back' }))

  await user.click(await screen.findByRole('button', { name: 'New design system from DeckAgent Neutral' }))
  expect(screen.getByRole('heading', { name: 'Tell DeckAgent about the brand' })).toBeVisible()
  expect(screen.getByText('Starts from DeckAgent Neutral')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Back' }))

  await user.click(await screen.findByRole('button', { name: 'New design system from Garden Editorial' }))
  expect(screen.getByRole('heading', { name: 'Tell DeckAgent about the brand' })).toBeVisible()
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

const pitch = { ...neutral, id: 'pitch-minimal', name: 'Pitch Minimal', deckKind: 'pitch' } as const
const lecture = { ...neutral, id: 'lecture-calm', name: 'Lecture Calm', deckKind: 'lecture' } as const

it('groups the built-in design systems by deck kind', async () => {
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ version: 3, designSystems: [neutral, pitch, lecture, garden] }),
    ),
  )
  mount()
  const pitchCard = await screen.findByRole('article', { name: 'Pitch Minimal' })
  expect(within(pitchCard).getByText('Built-in design system · Pitching')).toBeVisible()
  expect(
    within(screen.getByRole('article', { name: 'DeckAgent Neutral' })).getByText('Built-in design system'),
  ).toBeVisible()
  const headings = screen.getAllByRole('heading', { level: 4 }).map(item => item.textContent)
  expect(headings.filter(name => name === 'Pitching' || name === 'Lecture')).toEqual(['Pitching', 'Lecture'])
})

it('names the deck kind on a custom card', async () => {
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ version: 3, designSystems: [neutral, { ...garden, deckKind: 'student' }] }),
    ),
  )
  mount()
  const gardenCard = await screen.findByRole('article', { name: 'Garden Editorial' })
  expect(within(gardenCard).getByText('Saved Nov 12 · Student report')).toBeVisible()
})
