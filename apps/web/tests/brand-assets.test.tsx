// Checks that the sample slide loads the fonts of a design system and shows its logo.
// Runs in Vitest and jsdom. MSW replaces the Host HTTP boundary. Stubs replace FontFace, document.fonts and the blob
// URL functions, which jsdom does not have.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (FR-099.f) and the Decisions of
// docs/build/feature/design-systems/plan/README.md (Font value, Browser fonts).
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSample } from '../src/components/design-sample.tsx'
import { SlideFrame, slideCsp } from '../src/components/slide-frame.tsx'

const origin = 'http://localhost:4321'
const server = setupServer()
const faces: string[] = []

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
  server.listen({ onUnhandledRequest: 'error' })
  vi.stubGlobal('FontFace', function FontFace(family: string) {
    faces.push(family)
  })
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
  'color.accent': '#2563EB',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': '"da-0123456789abcdef", system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

it('loads each font of the design system one time and shows the logo', async () => {
  const fontId = `ba-0123456789abcdef${'0'.repeat(48)}`
  const logoId = `ba-${'f'.repeat(64)}`
  const reads: string[] = []
  server.use(
    http.get(`${origin}/api/design-systems/assets/:assetId`, ({ params }) => {
      reads.push(String(params.assetId))
      return new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'font/ttf' } })
    }),
  )
  const assets = [
    {
      id: logoId,
      kind: 'logo',
      name: 'logo.png',
      mediaType: 'image/png',
      role: null,
      placement: { corner: 'top-right', size: 'medium' },
    },
    { id: fontId, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' },
  ] as const
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <DesignSample theme={theme} size="card" assets={assets} />
      <DesignSample theme={theme} size="row" assets={assets} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(faces).toEqual(['da-0123456789abcdef']))
  await waitFor(() => expect(container.querySelectorAll('[data-part="sample-logo"]')).toHaveLength(2))
  expect(container.querySelector('[data-part="sample-logo"]')).toHaveAttribute('src', 'blob:logo')
  expect(reads.toSorted()).toEqual([fontId, logoId].toSorted())
})

it('gives a slide a new frame when the fonts of the deck arrive, and keeps the frame for another text', () => {
  const rule = '@font-face{font-family:"da-0123456789abcdef";src:url(data:font/ttf;base64,AAE=);font-display:block}'
  const { container, rerender } = render(<SlideFrame title="Slide" html="<h1>Title</h1>" fontCss="" />)
  const first = container.querySelector('iframe')
  // A browser can keep the first document of a frame when `srcdoc` changes while that document loads.
  rerender(<SlideFrame title="Slide" html="<h1>Title</h1>" fontCss={rule} />)
  const second = container.querySelector('iframe')
  expect(second).not.toBe(first)
  rerender(<SlideFrame title="Slide" html="<h1>Other title</h1>" fontCss={rule} />)
  expect(container.querySelector('iframe')).toBe(second)
})

it('puts the font rules of a deck into the srcdoc of a slide frame, and the slide CSP allows data fonts', () => {
  const rule = '@font-face{font-family:"da-0123456789abcdef";src:url(data:font/ttf;base64,AQID);font-display:block}'
  const { container } = render(<SlideFrame title="Slide" html="<h1>Title</h1>" fontCss={rule} />)
  const srcdoc = container.querySelector('iframe')?.getAttribute('srcdoc') ?? ''
  expect(srcdoc).toContain(`<style>${rule}</style><h1>Title</h1>`)
  expect(slideCsp).toContain('img-src data:; font-src data:;')
})
