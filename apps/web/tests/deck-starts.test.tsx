// Checks that the Browser reads the deck list for the start of a setup, and that the sample slide shows the logo at
// its placement.
// Runs in Vitest and jsdom. MSW replaces the Host HTTP boundary. Stubs replace FontFace, document.fonts and the blob
// URL functions, which jsdom does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V8, FR-097.h) and the Decisions of
// docs/build/feature/design-systems/plan/README.md (Deck list, Logo box).
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSample } from '../src/components/design-sample.tsx'
import { useDeckStarts } from '../src/hooks/use-design-systems.ts'

const origin = 'http://localhost:4321'
const server = setupServer()

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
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

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#123456',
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
}

const logo = { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null } as const

const wrapper = (client: QueryClient) =>
  function Wrapper(props: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  }

const fresh = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

it('reads the decks that the user can start from', async () => {
  const deck = {
    sessionId: 'chat-1',
    title: 'Quarterly review',
    workspaceId: 'ws-1',
    updatedAt: '2026-12-10T08:00:00.000Z',
    designSystem: { id: 'deckagent-neutral', version: 1 },
    theme,
    rules: [],
    brandAssets: [],
    frame: [],
    slideLayout: null,
  }
  server.use(http.get(`${origin}/api/design-systems/decks`, () => HttpResponse.json({ decks: [deck] })))
  const { result } = renderHook(() => useDeckStarts(), { wrapper: wrapper(fresh()) })
  await waitFor(() => expect(result.current.data?.decks).toEqual([deck]))
})

it('shows the logo of the sample slide at its corner and size, and no logo without a placement', async () => {
  server.use(
    http.get(`${origin}/api/design-systems/assets/:assetId`, () =>
      HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, { headers: { 'content-type': 'image/png' } }),
    ),
  )
  const client = fresh()
  const placed = render(
    <QueryClientProvider client={client}>
      <DesignSample
        theme={theme}
        size="card"
        assets={[{ ...logo, placement: { corner: 'top-right', size: 'medium' } }]}
      />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(placed.container.querySelector('[data-part="sample-logo"]')).not.toBeNull())
  expect(placed.container.querySelector('[data-part="sample-logo"]')).toHaveStyle({
    top: '0.556%',
    right: '2.5%',
    height: '3.333%',
    width: '7.5%',
  })
  placed.unmount()
  const bottom = render(
    <QueryClientProvider client={client}>
      <DesignSample
        theme={theme}
        size="card"
        assets={[{ ...logo, placement: { corner: 'bottom-left', size: 'small' } }]}
      />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(bottom.container.querySelector('[data-part="sample-logo"]')).not.toBeNull())
  expect(bottom.container.querySelector('[data-part="sample-logo"]')).toHaveStyle({ bottom: '0.556%', left: '2.5%' })
  bottom.unmount()
  const unplaced = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={[logo]} />
    </QueryClientProvider>,
  )
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(unplaced.container.querySelector('[data-part="sample-logo"]')).toBeNull()
})
