/**
 * Tests: `useDeckEditor` hook debounced commit coalescing (`500 ms`), single-flight mutation,
 * `409 SESSION_BUSY` draft preservation + retry, and SSE notice deduplication.
 *
 * Environment: Vitest (`jsdom` + `@testing-library/react` + MSW `setupServer`).
 * Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/deck-editor-hook.test.tsx`
 * Expected values source: `docs/build/direct-edit/plan/task-08-wire-browser-api-hooks-and-overlay-ui.md`.
 */
import type { SlideContent } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { useDeckEditor } from '../../src/hooks/use-deck-editor.ts'

const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  server.resetHandlers()
  vi.useRealTimers()
})

afterAll(() => server.close())

const initialSlide: SlideContent = {
  sessionId: 'chat-1',
  slideId: 's1',
  revision: 1,
  html: '<h1>Start</h1>',
  artifact: {
    format: 'html',
    mediaType: 'text/html',
    extension: 'html',
    policyVersion: 'html-layout-v3',
    documentVersion: 1,
    template: { id: 'html-basic', version: 3 },
  },
  document: {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Start',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Body' }],
    provenance: [],
  },
  regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
  layoutWarnings: [],
}

describe('useDeckEditor', () => {
  it('coalesces edits, preserves draft on failure, and deduplicates SSE notices', async () => {
    vi.useFakeTimers()
    configureApiClient({ origin: 'http://127.0.0.1:4321', token: 'tok' })
    let patchCount = 0
    server.use(
      http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/s1', async ({ request }) => {
        patchCount++
        const body = (await request.json()) as { operations: unknown[] }
        expect(body.operations).toHaveLength(1)
        return HttpResponse.json({
          version: 3,
          slide: {
            ...initialSlide,
            revision: 2,
            html: '<h1>Final</h1>',
            document: {
              ...initialSlide.document!,
              title: 'Final',
            },
          },
        })
      }),
    )

    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(() => useDeckEditor('chat-1', 2, initialSlide), { wrapper })
    act(() => {
      result.current.apply({ kind: 'update-title', title: 'Fi' })
      result.current.apply({ kind: 'update-title', title: 'Fin' })
      result.current.apply({ kind: 'update-title', title: 'Final' })
    })
    expect(patchCount).toBe(0)
    expect(result.current.state.draft?.title).toBe('Final')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(patchCount).toBe(1)
    expect(result.current.state.baseVersion).toBe(3)
    expect(result.current.state.baseRevision).toBe(2)
    expect(result.current.shouldIgnoreNotice(3)).toBe(true)
    expect(result.current.shouldIgnoreNotice(4)).toBe(false)
  })

  it('preserves local draft text on 409 SESSION_BUSY and succeeds on retry', async () => {
    vi.useFakeTimers()
    configureApiClient({ origin: 'http://127.0.0.1:4321', token: 'tok' })
    let attempts = 0
    server.use(
      http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/s1', () => {
        attempts++
        if (attempts === 1) {
          return HttpResponse.json(
            { error: { code: 'SESSION_BUSY', message: 'The chat has an active request' } },
            { status: 409 },
          )
        }
        return HttpResponse.json({
          version: 3,
          slide: {
            ...initialSlide,
            revision: 2,
            html: '<h1>Saved After Retry</h1>',
            document: {
              ...initialSlide.document!,
              title: 'Saved After Retry',
            },
          },
        })
      }),
    )

    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(() => useDeckEditor('chat-1', 2, initialSlide), { wrapper })
    act(() => {
      result.current.apply({ kind: 'update-title', title: 'Saved After Retry' })
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(attempts).toBe(1)
    expect(result.current.state.draft?.title).toBe('Saved After Retry')
    expect(result.current.state.lastErrorCode).toBe('SESSION_BUSY')
    expect(result.current.state.pendingOps).toHaveLength(1)

    await act(async () => {
      await result.current.retry()
    })
    expect(attempts).toBe(2)
    expect(result.current.state.lastErrorCode).toBeUndefined()
    expect(result.current.state.baseVersion).toBe(3)
    expect(result.current.state.baseRevision).toBe(2)
  })
})
