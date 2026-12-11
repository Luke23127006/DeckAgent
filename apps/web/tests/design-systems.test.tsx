// Checks the design system data of the Browser: the list read, the names in the Brief details and the colors of the
// sample slide and the swatches.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-144) and docs/UCs/deck.md (FR-021.l).
import '@testing-library/jest-dom/vitest'
import type { BriefRecord } from '@deckagent/host-contracts'
import { QueryClient } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { designSystemKeys, readDesignSystems } from '../src/api/design-systems.ts'
import { BriefRows } from '../src/components/brief-details.tsx'
import { DesignSample, Swatches } from '../src/components/design-sample.tsx'
import { DesignSystemsContext, designSystemName } from '../src/hooks/use-design-systems.ts'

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

const list = { version: 3, designSystems: [garden] }

const server = setupServer(http.get(`${origin}/api/design-systems`, () => HttpResponse.json(list)))

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})

function briefRecord(fields: Partial<BriefRecord['draft']> = {}): BriefRecord {
  return {
    sessionId: 'chat-1',
    briefId: 'brief-1',
    version: 1,
    createdAt: '2026-11-01T00:00:00.000Z',
    draft: {
      topic: 'Solar energy',
      requirements: [],
      answers: [],
      assumptions: ['The audience consists of students'],
      sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
      images: { mode: 'none', attachmentIds: [], unmetRequirements: [] },
      ...fields,
    },
    design: null,
  }
}

it('reads the design systems and names a custom design system in the Brief details', async () => {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const loaded = await client.fetchQuery({
    queryKey: designSystemKeys.list,
    queryFn: ({ signal }) => readDesignSystems(signal),
  })
  expect(loaded).toEqual(list)
  const record: BriefRecord = {
    ...briefRecord(),
    design: {
      format: 'html',
      designSystem: { id: 'custom-garden', version: 2 },
      template: { id: 'html-basic', version: 3 },
      theme,
      rules: ['Use generous white space.'],
      brandAssets: [],
      viewport: { width: 1280, height: 720 },
      fingerprint: 'a'.repeat(64),
    },
  }
  render(
    <DesignSystemsContext value={loaded.designSystems}>
      <BriefRows brief={record} />
    </DesignSystemsContext>,
  )
  expect(screen.getByText(/Design System: Garden Editorial/)).toBeVisible()
  expect(designSystemName('custom-gone', list.designSystems)).toBe('custom-gone')
  expect(designSystemName('deckagent-neutral', undefined)).toBe('DeckAgent Neutral')
})

it('draws the sample slide and the swatches from the theme values', () => {
  const { container } = render(
    <>
      <DesignSample theme={theme} size="card" />
      <Swatches theme={theme} />
    </>,
  )
  expect(container.querySelector('[data-part="design-sample"]')).toHaveStyle({ backgroundColor: '#FBFAF5' })
  expect(container.querySelector('[data-part="sample-accent"]')).toHaveStyle({ backgroundColor: '#2F6F4F' })
  expect(container.querySelector('[data-part="sample-title"]')).toHaveStyle({
    color: '#1E1B18',
    fontFamily: 'Georgia, serif',
  })
  expect(screen.getByText('Quarterly review')).toBeInTheDocument()
  expect(container.querySelectorAll('[data-part="swatch"]')).toHaveLength(5)
})
