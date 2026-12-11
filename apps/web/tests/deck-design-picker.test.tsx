// Checks the design system menu of the deck panel: the menu, the request body, the notice after a change, the newer
// version of the design system of the deck and the wait for all slides.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/deck.md (FR-093.c to FR-093.g).
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { useState } from 'react'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DeckDesignNotice, DeckDesignPicker } from '../src/components/deck-design-picker.tsx'
import type { DesignOutcome } from '../src/components/deck-design-picker.tsx'
import { DesignSystemsContext } from '../src/hooks/use-design-systems.ts'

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

const design = (designSystem: { id: string; version: number }) => ({
  format: 'html' as const,
  designSystem,
  template: { id: 'html-basic', version: 3 },
  theme,
  rules: [],
  brandAssets: [],
  viewport: { width: 1280 as const, height: 720 as const },
  fingerprint: 'a'.repeat(64),
})

const result = {
  deck: {
    sessionId: 'chat-1',
    deckId: 'chat-1',
    outlineId: 'outline-1',
    version: 6,
    slides: [
      { slideId: 's1', title: 'Intro', order: 0, status: 'published', revision: 3 },
      { slideId: 's2', title: 'Next', order: 1, status: 'published', revision: 2 },
    ],
  },
  replaced: [{ role: 'color.accent', from: '#D9480F', to: '#2F6F4F' }],
  checked: { slides: 2, warnings: [{ slideId: 's1', codes: ['ARTIFACT_OVERFLOW'] }] },
}

const server = setupServer()

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})

function Harness(props: {
  current: { id: string; version: number }
  ready: boolean
  onApplied: (deck: unknown) => void
}) {
  const [outcome, setOutcome] = useState<DesignOutcome | undefined>()
  return (
    <DesignSystemsContext value={[neutral, garden]}>
      <DeckDesignPicker
        sessionId="chat-1"
        version={5}
        design={design(props.current)}
        ready={props.ready}
        disabled={false}
        onApplied={props.onApplied}
        onOutcome={setOutcome}
      />
      {outcome && <DeckDesignNotice outcome={outcome} onDismiss={() => setOutcome(undefined)} />}
    </DesignSystemsContext>
  )
}

it('changes the design system of the deck and names the replaced theme values', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const user = userEvent.setup()
  const bodies: unknown[] = []
  server.use(
    http.put(`${origin}/api/sessions/chat-1/deck/design-system`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(result)
    }),
  )
  const onApplied = vi.fn()
  render(<Harness current={{ id: 'deckagent-neutral', version: 1 }} ready onApplied={onApplied} />)
  await user.click(screen.getByRole('button', { name: 'Design system of the deck: DeckAgent Neutral' }))
  expect(screen.getByRole('menuitemradio', { name: 'DeckAgent Neutral' })).toHaveAttribute('aria-checked', 'true')
  await user.click(screen.getByRole('menuitemradio', { name: 'Garden Editorial' }))
  expect(await screen.findByText('The deck now uses Garden Editorial.')).toBeVisible()
  expect(bodies).toEqual([
    { changeId: expect.any(String), expectedVersion: 5, designSystem: { id: 'custom-garden', version: 2 } },
  ])
  expect(
    screen.getByText('Content, slide order and the design changes on single slides stay as they were.'),
  ).toBeVisible()
  expect(screen.getByText('color.accent')).toBeVisible()
  expect(screen.getByText('#D9480F → #2F6F4F')).toBeVisible()
  expect(screen.getByText('Checked 2 slides again. 1 slide has a layout warning: Intro.')).toBeVisible()
  expect(onApplied).toHaveBeenCalledWith(result.deck)
})

it('offers a newer version of the design system of the deck, and waits for all slides', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<Harness current={{ id: 'custom-garden', version: 1 }} ready onApplied={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Design system of the deck: Garden Editorial' }))
  const newer = screen.getByRole('menuitemradio', { name: /^Garden Editorial/ })
  expect(newer).toHaveAttribute('aria-checked', 'true')
  expect(newer).not.toHaveAttribute('aria-disabled', 'true')
  expect(within(newer).getByText('Version 2 available')).toBeVisible()
  unmount()
  render(<Harness current={{ id: 'deckagent-neutral', version: 1 }} ready={false} onApplied={vi.fn()} />)
  const button = screen.getByRole('button', { name: 'Design system of the deck: DeckAgent Neutral' })
  expect(button).toBeDisabled()
  expect(button).toHaveAttribute('title', 'You can change the design system when all slides are generated.')
})
