// Checks that the sample slides of a design system have the sizes, the margins and the alignment of the slides of an
// HTML deck, and that they do not show a value that the slides do not use.
// Runs in Vitest and jsdom. MSW replaces the Host HTTP boundary. Stubs replace the blob URL functions, which jsdom
// does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-151, BR-017.V8, BR-017.V10, BR-017.V16, BR-017.V17) and
// BR-018.V4 in docs/UCs/deck.md. A slide is 1280 px wide, so 1 px of the slide is 1 / 12.8 of the container unit cqw.
import '@testing-library/jest-dom/vitest'
import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSample } from '../src/components/design-sample.tsx'
import { DesignPreview } from '../src/pages/design-systems/components/design-preview.tsx'

const origin = 'http://localhost:4321'

const server = setupServer(
  http.get(`${origin}/api/design-systems/assets/:assetId`, () =>
    HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, { headers: { 'content-type': 'image/png' } }),
  ),
)

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
  server.listen({ onUnhandledRequest: 'error' })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
})

afterEach(cleanup)
afterAll(() => server.close())

const theme: DesignSystemProposal['theme'] = {
  'color.background': '#FAF3E7',
  'color.surface': '#F1F5F9',
  'color.text': '#1F1B16',
  'color.muted': '#475569',
  'color.accent': '#7A3B1D',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'Georgia, serif',
  'font.body': 'Verdana, sans-serif',
  'type.display': 64,
  'type.heading': 40,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

const part = (container: HTMLElement, name: string) => container.querySelector<HTMLElement>(`[data-part="${name}"]`)

it('draws the cover sample with the title size, the margins and the alignment of a cover slide', () => {
  const plain = render(<DesignSample theme={theme} size="cover" />)
  // Title 64 px. Margins 32 px. The unit is 12.8 px.
  expect(part(plain.container, 'sample-title')?.style.fontSize).toBe('5cqw')
  expect(part(plain.container, 'cover-sample')?.style.padding).toBe('2.5cqw')
  expect(part(plain.container, 'cover-sample')?.style.textAlign).toBe('')
  // A cover slide has no picture of its own.
  expect(plain.container.querySelector('svg')).toBeNull()
  plain.unmount()

  // The margin of the design system is the left and right margin.
  const brand = render(<DesignSample theme={theme} size="cover" slideLayout={{ margin: 64, titleAlign: 'center' }} />)
  expect(part(brand.container, 'cover-sample')?.style.padding).toBe('2.5cqw 5cqw')
  expect(part(brand.container, 'cover-sample')?.style.textAlign).toBe('center')
})

it('gives the samples of a design system with a frame the same margin on each side', () => {
  const frame = [{ kind: 'rect', x: 0, y: 0, width: 1, height: 0.05, fill: '#123456' }] as const
  const slideLayout = { margin: 64 }
  const content = render(<DesignPreview proposal={{ theme, slideLayout, frame }} kind="content" />)
  expect(part(content.container, 'content-sample')?.style.padding).toBe('5cqw')
  content.unmount()
  // A cover without the frame has the same margins, so the logo has one place in the deck.
  const cover = render(<DesignSample theme={theme} size="cover" slideLayout={slideLayout} frame={[]} hasFrame />)
  expect(part(cover.container, 'cover-sample')?.style.padding).toBe('5cqw')
  expect(part(cover.container, 'slide-frame')).toBeNull()
})

it.each(['cover', 'row'] as const)('keeps the %s sample left aligned in a button, which centers its text', size => {
  const { container } = render(
    <button type="button" style={{ textAlign: 'center' }}>
      <DesignSample theme={theme} size={size} />
    </button>,
  )
  expect(getComputedStyle(part(container, 'sample-title') ?? container).textAlign).toBe('left')
})

it('draws the free places of the logo in a color of the slide, so they show in each theme of the app', () => {
  const { container } = render(<DesignSample theme={theme} size="cover" logoSlots />)
  const slots = [...container.querySelectorAll<HTMLElement>('[data-part="logo-slot"]')]
  expect(slots).toHaveLength(4)
  for (const slot of slots) expect(slot).toHaveStyle({ borderColor: '#475569' })
})

it('keeps the content of the sample away from the logo and draws the logo at its full height', async () => {
  const logo = {
    id: `ba-${'f'.repeat(64)}`,
    kind: 'logo',
    name: 'logo.png',
    mediaType: 'image/png',
    role: null,
    placement: { corner: 'top-right', size: 'large' },
  } as const
  const { container } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DesignSample theme={theme} size="cover" slideLayout={{ margin: 64 }} assets={[logo]} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(part(container, 'sample-logo')).not.toBeNull())
  // Logo 40 px of 720 px, 16 px from the edge. Its box is 8 times as wide. The top margin is 72 px.
  expect(part(container, 'sample-logo')).toHaveStyle({ height: '5.556%', width: '25%', top: '2.222%', right: '5%' })
  expect(part(container, 'cover-sample')?.style.padding).toBe('5.625cqw 5cqw 2.5cqw')
})

it.each([
  ['content', 'Audience overview'],
  ['cards', 'How we work'],
  ['figures', 'Results of the quarter'],
  ['table', 'Sample project plan'],
  ['quote', 'What guides us'],
] as const)('gives the title of the %s sample the size and the font of a content slide', (kind, title) => {
  const { container } = render(<DesignPreview proposal={{ theme }} kind={kind} />)
  expect(screen.getByText(title)).toHaveStyle({ fontFamily: 'Georgia, serif' })
  expect(screen.getByText(title).style.fontSize).toBe('3.125cqw')
  // The other texts have the body size of 24 px.
  expect(part(container, `${kind}-sample`)?.style.fontSize).toBe('1.875cqw')
})

it('shows the same cards for a design system with other corners and borders, because the slides do not use them', () => {
  const plain = render(<DesignPreview proposal={{ theme }} kind="cards" />)
  const cards = plain.container.innerHTML
  plain.unmount()
  const profile = {
    tokens: { radius: 0, gap: 64, border: 8 },
    components: { card: { radius: 0, gap: 64, border: 8 } },
    layouts: [],
    visual: {},
    characteristics: [],
    ruleKinds: [],
  }
  const design = { theme, profile }
  const edited = render(<DesignPreview proposal={design} kind="cards" />)
  expect(edited.container.innerHTML).toBe(cards)
  // The corner of a card on a slide is 16 px.
  expect(screen.getByText('Explore').parentElement?.style.borderRadius).toBe('1.25cqw')
})
