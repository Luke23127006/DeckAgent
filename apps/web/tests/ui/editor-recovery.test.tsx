/**
 * Checks draft retention, response ownership, and retries after network failure.
 * Uses the real editor hook and MSW at the HTTP boundary in jsdom.
 * Run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-recovery.test.tsx
 * Expected behavior comes from the merge workstream and the owner's request to fix the three diagnosed defects.
 * Before the fix, these scenarios lost a draft, applied another slide's response, and changed the retry identity.
 */
import type { SlideContent } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { configureApiClient } from '../../src/api/client.ts'
import { useDeckEditor } from '../../src/hooks/use-deck-editor.ts'

const server = setupServer()
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

const first: SlideContent = {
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
  document: { schemaVersion: 1, slideId: 's1', title: 'Start', layoutIntent: 'title-body', nodes: [], provenance: [] },
}

const second: SlideContent = {
  ...first,
  slideId: 's2',
  document: { ...first.document!, slideId: 's2', title: 'Second' },
}

function setup(slide = first) {
  configureApiClient({ origin: 'http://127.0.0.1:4321', token: 'tok' })
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(
    ({ content, version }) => useDeckEditor(content.sessionId, version, content, { autoCommit: false }),
    { initialProps: { content: slide, version: 2 }, wrapper },
  )
}

it('retains a failed draft and undo history after selecting another slide', async () => {
  server.use(
    http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/s1', () =>
      HttpResponse.json(
        { error: { code: 'SESSION_BUSY', message: 'The chat has an active request' } },
        { status: 409 },
      ),
    ),
  )
  const { result, rerender } = setup()
  act(() => result.current.apply({ kind: 'update-title', title: 'Keep this draft' }))
  await act(async () => {
    await result.current.flush()
  })
  expect(result.current.state.lastErrorCode).toBe('SESSION_BUSY')
  rerender({ content: second, version: 2 })
  rerender({ content: first, version: 2 })
  expect(result.current.state.draft?.title).toBe('Keep this draft')
  expect(result.current.isDirty).toBe(true)
  expect(result.current.canUndo).toBe(true)
})

it('applies a delayed save response only to its original slide', async () => {
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const received = new Promise<void>(resolve => {
    started = resolve
  })
  server.use(
    http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/s1', async () => {
      started()
      await gate
      return HttpResponse.json({
        version: 3,
        slide: { ...first, revision: 2, document: { ...first.document!, title: 'Saved first' } },
      })
    }),
  )
  const { result, rerender } = setup()
  act(() => result.current.apply({ kind: 'update-title', title: 'Saved first' }))
  let pending!: Promise<void>
  await act(async () => {
    pending = result.current.flush()
    await received
  })
  rerender({ content: second, version: 2 })
  act(() => result.current.apply({ kind: 'update-title', title: 'Second draft' }))
  await act(async () => {
    release()
    await pending
  })
  expect(result.current.state.slideId).toBe('s2')
  expect(result.current.state.draft?.slideId).toBe('s2')
  expect(result.current.state.draft?.title).toBe('Second draft')
  rerender({ content: first, version: 3 })
  expect(result.current.state.draft?.title).toBe('Saved first')
  expect(result.current.isDirty).toBe(false)
})

it('retries the original batch after a committed response is lost, then saves newer edits', async () => {
  const bodies: unknown[] = []
  server.use(
    http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/s1', async ({ request }) => {
      const body = (await request.json()) as { operations: { title: string }[] }
      bodies.push(body)
      if (bodies.length === 1) return HttpResponse.error()
      const revision = bodies.length === 2 ? 2 : 3
      return HttpResponse.json({
        version: revision + 1,
        slide: { ...first, revision, document: { ...first.document!, title: body.operations[0]!.title } },
      })
    }),
  )
  const { result } = setup()
  act(() => result.current.apply({ kind: 'update-title', title: 'First edit' }))
  await act(async () => {
    await result.current.flush()
  })
  expect(result.current.isDirty).toBe(true)
  act(() => result.current.apply({ kind: 'update-title', title: 'Newer edit' }))
  await act(async () => {
    await result.current.retry()
  })
  expect(bodies[1]).toEqual(bodies[0])
  expect(result.current.state.draft?.title).toBe('Newer edit')
  await act(async () => {
    await result.current.flush()
  })
  expect(result.current.state.baseRevision).toBe(3)
  expect(result.current.state.draft?.title).toBe('Newer edit')
  expect(result.current.isDirty).toBe(false)
})

it('keeps drafts separate when two chats use the same slide ID', () => {
  const { result, rerender } = setup()
  act(() => result.current.apply({ kind: 'update-title', title: 'Private first draft' }))
  const otherChat = { ...first, sessionId: 'chat-2', document: { ...first.document!, title: 'Other chat' } }
  rerender({ content: otherChat, version: 2 })
  expect(result.current.state.draft?.title).toBe('Other chat')
  rerender({ content: first, version: 2 })
  expect(result.current.state.draft?.title).toBe('Private first draft')
})

it('serializes saves across slides and uses the committed deck version', async () => {
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const received = new Promise<void>(resolve => {
    started = resolve
  })
  const requests: string[] = []
  server.use(
    http.patch('http://127.0.0.1:4321/api/sessions/chat-1/deck/slides/:slideId', async ({ request, params }) => {
      requests.push(String(params.slideId))
      const body = (await request.json()) as { expectedVersion: number }
      if (params.slideId === 's1') {
        started()
        await gate
        return HttpResponse.json({
          version: 3,
          slide: { ...first, revision: 2, document: { ...first.document!, title: 'Saved first' } },
        })
      }
      expect(body.expectedVersion).toBe(3)
      return HttpResponse.json({
        version: 4,
        slide: { ...second, revision: 2, document: { ...second.document!, title: 'Saved second' } },
      })
    }),
  )
  const { result, rerender } = setup()
  act(() => result.current.apply({ kind: 'update-title', title: 'Saved first' }))
  let firstSave!: Promise<void>
  await act(async () => {
    firstSave = result.current.flush()
    await received
  })
  rerender({ content: second, version: 2 })
  act(() => result.current.apply({ kind: 'update-title', title: 'Saved second' }))
  let secondSave!: Promise<void>
  act(() => {
    secondSave = result.current.flush()
  })
  expect(requests).toEqual(['s1'])
  await act(async () => {
    release()
    await firstSave
    await secondSave
  })
  expect(requests).toEqual(['s1', 's2'])
  expect(result.current.state.draft?.title).toBe('Saved second')
  expect(result.current.isDirty).toBe(false)
})
