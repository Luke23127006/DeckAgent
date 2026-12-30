import type { DeckChange, DeckSnapshot, SlideContent } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { PublishedDeck } from '../../src/components/published-deck.tsx'
import { DeckModel } from '../../src/hooks/use-deck-model.ts'

const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

const svgDataUrl = (label: string) =>
  `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><text>${label}</text></svg>`)}`

function pptxSlide(revision: number, title: string): SlideContent {
  return {
    sessionId: 'chat-pptx',
    slideId: 's1',
    revision,
    html: '',
    preview: { kind: 'image', mediaType: 'image/svg+xml', dataUrl: svgDataUrl(title) },
    artifact: {
      format: 'pptx',
      mediaType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      extension: 'pptx',
      policyVersion: 'pptx-layout-v1',
      documentVersion: 1,
      template: { id: 'native-basic-proof', version: 1 },
    },
    document: {
      schemaVersion: 1,
      slideId: 's1',
      title,
      layoutIntent: 'title-body',
      nodes: [{ id: 'n1', kind: 'bullets', items: ['Point one'] }],
      provenance: [],
    },
    regions: [
      { nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } },
      { nodeId: 'n1', bounds: { x: 64, y: 144, width: 1152, height: 200 } },
    ],
    layoutWarnings: [],
    capabilities: {
      text: true,
      notes: true,
      layoutSwitch: true,
      nodeStyleOverrides: false,
      freeformGeometry: false,
    },
  }
}

describe('Non-HTML SlidePreviewPayload rendering and capability gating', () => {
  test('renders SVG image preview in stage and thumbnail and gates format bar and freeform grips', async () => {
    configureApiClient({ origin: 'http://127.0.0.1:4321', token: 'tok' })
    const initialSlide = pptxSlide(1, 'Initial PPTX')
    const updatedSlide = pptxSlide(2, 'Edited PPTX')
    const snapshot: DeckSnapshot = {
      sessionId: 'chat-pptx',
      deckId: 'chat-pptx',
      outlineId: 'out-1',
      version: 1,
      slides: [{ slideId: 's1', title: 'Initial PPTX', order: 0, status: 'published', revision: 1 }],
    }

    server.use(
      http.get('http://127.0.0.1:4321/api/sessions/chat-pptx/deck/slides/s1/revisions/1', () =>
        HttpResponse.json(initialSlide),
      ),
      http.patch('http://127.0.0.1:4321/api/sessions/chat-pptx/deck/slides/s1', () =>
        HttpResponse.json({ version: 2, slide: updatedSlide }),
      ),
    )

    const model = new DeckModel({
      snapshot: async () => snapshot,
      content: async (_sessionId, _slideId, revision) => (revision === 2 ? updatedSlide : initialSlide),
      async *watch(_sessionId, signal): AsyncGenerator<DeckChange> {
        yield { sessionId: 'chat-pptx', deckId: 'chat-pptx', version: 1 }
        await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      },
    })
    model.open('chat-pptx')

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const { container, unmount } = render(
      <QueryClientProvider client={client}>
        <PublishedDeck model={model} open onClose={vi.fn()} />
      </QueryClientProvider>,
    )

    try {
      await waitFor(() => {
        const img = container.querySelector('.deck-stage img') as HTMLImageElement | null
        expect(img?.getAttribute('src')).toBe(
          initialSlide.preview?.kind === 'image' ? initialSlide.preview.dataUrl : '',
        )
      })
      expect(container.querySelector('.deck-stage iframe')).toBeNull()
      expect(container.querySelector('.deck-placeholder')?.hasAttribute('hidden')).toBe(true)

      fireEvent.click(screen.getByRole('button', { name: 'Edit slide' }))

      await waitFor(() => {
        expect(container.querySelector('[data-region-key="__title"]')).not.toBeNull()
      })
      const titleRegion = container.querySelector('[data-region-key="__title"]') as HTMLElement
      fireEvent.click(titleRegion)
      expect(screen.queryByRole('toolbar', { name: 'Text formatting' })).toBeNull()
      expect(container.querySelectorAll('[data-resize-grip]').length).toBe(0)

      fireEvent.doubleClick(titleRegion)
      const editor = container.querySelector('textarea') as HTMLTextAreaElement
      fireEvent.change(editor, { target: { value: 'Edited PPTX' } })
      fireEvent.blur(editor)
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        const img = container.querySelector('.deck-stage img') as HTMLImageElement | null
        expect(img?.getAttribute('src')).toBe(
          updatedSlide.preview?.kind === 'image' ? updatedSlide.preview.dataUrl : '',
        )
      })
    } finally {
      unmount()
      model.close()
    }
  })

  test('resets back to View mode when reopening the deck panel or switching chats', async () => {
    configureApiClient({ origin: 'http://127.0.0.1:4321', token: 'tok' })
    const slideA = pptxSlide(1, 'Chat A Slide')
    const slideB: SlideContent = { ...pptxSlide(1, 'Chat B Slide'), sessionId: 'chat-other' }
    const snapshotA: DeckSnapshot = {
      sessionId: 'chat-pptx',
      deckId: 'chat-pptx',
      outlineId: 'out-1',
      version: 1,
      slides: [{ slideId: 's1', title: 'Chat A Slide', order: 0, status: 'published', revision: 1 }],
    }
    const snapshotB: DeckSnapshot = {
      sessionId: 'chat-other',
      deckId: 'chat-other',
      outlineId: 'out-2',
      version: 1,
      slides: [{ slideId: 's1', title: 'Chat B Slide', order: 0, status: 'published', revision: 1 }],
    }

    server.use(
      http.get('http://127.0.0.1:4321/api/sessions/chat-pptx/deck/slides/s1/revisions/1', () =>
        HttpResponse.json(slideA),
      ),
      http.get('http://127.0.0.1:4321/api/sessions/chat-other/deck/slides/s1/revisions/1', () =>
        HttpResponse.json(slideB),
      ),
    )

    const model = new DeckModel({
      snapshot: async id => (id === 'chat-other' ? snapshotB : snapshotA),
      content: async id => (id === 'chat-other' ? slideB : slideA),
      async *watch(id, signal): AsyncGenerator<DeckChange> {
        yield { sessionId: id, deckId: id, version: 1 }
        await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      },
    })
    model.open('chat-pptx')

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const { rerender, unmount } = render(
      <QueryClientProvider client={client}>
        <PublishedDeck model={model} open onClose={vi.fn()} />
      </QueryClientProvider>,
    )

    try {
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Edit slide' }).hasAttribute('disabled')).toBe(false)
      })
      fireEvent.click(screen.getByRole('button', { name: 'Edit slide' }))
      expect(screen.getByRole('button', { name: 'View mode' })).toBeTruthy()

      rerender(
        <QueryClientProvider client={client}>
          <PublishedDeck model={model} open={false} onClose={vi.fn()} />
        </QueryClientProvider>,
      )
      rerender(
        <QueryClientProvider client={client}>
          <PublishedDeck model={model} open onClose={vi.fn()} />
        </QueryClientProvider>,
      )
      expect(screen.getByRole('button', { name: 'Edit slide' })).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: 'Edit slide' }))
      expect(screen.getByRole('button', { name: 'View mode' })).toBeTruthy()

      model.open('chat-other')
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Edit slide' })).toBeTruthy()
      })
    } finally {
      unmount()
      model.close()
    }
  })
})
