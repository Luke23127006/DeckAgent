# Task 8: Wire Browser API, hooks, and Overlay UI

Read this file to learn the steps of Task 8, which wires Browser direct edit API calls, hooks, Overlay UI, and error copy.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `apps/web/src/api/deck.ts`
- `apps/web/src/api/client.ts`
- `apps/web/src/hooks/use-deck-model.ts`
- `apps/web/src/components/slide-frame.tsx`
- `apps/web/src/components/published-deck.tsx`
- `apps/web/src/components/chat-screen.tsx`
- `apps/web/src/text.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/api/client.ts` (add `DECK_STALE`, `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, `EDIT_INVALID` to `CLIENT_ERROR_CODES`)
- Change: `apps/web/src/api/deck.ts` (`deckKeys`, `editSlide`, `editDeck`)
- Create: `apps/web/src/hooks/use-deck-editor.ts` (`useDeckEditor`)
- Change: `apps/web/src/components/slide-frame.tsx` (accept optional `preview?: SlidePreviewPayload` while keeping empty `sandbox=""` iframe mounted)
- Create: `apps/web/src/components/slide-overlay.tsx` (`SlideOverlay`)
- Change: `apps/web/src/components/published-deck.tsx` (mount `SlideOverlay`, Undo/Redo, notes panel, layout switcher, slide add/delete/reorder controls, overflow warning banner, and `FR-131` mark-region button)
- Change: `apps/web/src/components/chat-screen.tsx` (display and attach `markedRegions` to composer request)
- Change: `apps/web/src/text.ts` (add Vietnamese text and error copy for all new `ClientErrorCode` entries)
- Test: `apps/web/tests/deck-editor-hook.test.tsx`

**Interfaces:**
- Uses: `apps/web/src/editor/index.ts`, and `decodeSlideEditResult`, `decodeDeckEditResult`, `SlideEditRequest`, `DeckEditRequest` from `@deckagent/host-contracts`.
- Produces:
  - `apps/web/src/api/deck.ts`: `deckKeys`, `editSlide(sessionId, slideId, body, signal?)`, `editDeck(sessionId, body, signal?)`.
  - `apps/web/src/hooks/use-deck-editor.ts`: `useDeckEditor(sessionId, version, slide, options)`.
  - `apps/web/src/components/slide-overlay.tsx`: `SlideOverlay`.

**STOP when:** `SlideFrame` unmounts its `<iframe>` when toggling View/Edit mode, or any component in `components/` imports `api/` directly.

**Forbidden:** Do not use `dangerouslySetInnerHTML`, inline English user-visible strings outside `text.ts`, or separate CSS files for components.

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/deck-editor-hook.test.tsx` with a header comment following `docs/conventions/testware.md`:

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { useDeckEditor } from '../src/hooks/use-deck-editor.ts'

const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  vi.useRealTimers()
})
afterAll(() => server.close())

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
            sessionId: 'chat-1',
            slideId: 's1',
            revision: 2,
            html: '<h1>Final</h1>',
            document: { schemaVersion: 1, slideId: 's1', title: 'Final', layoutIntent: 'title-body', nodes: [], provenance: [] },
            regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
            layoutWarnings: [],
          },
        })
      }),
    )

    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const initial = {
      sessionId: 'chat-1',
      slideId: 's1',
      revision: 1,
      html: '<h1>Start</h1>',
      document: { schemaVersion: 1, slideId: 's1', title: 'Start', layoutIntent: 'title-body', nodes: [], provenance: [] },
      regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
    }

    const { result } = renderHook(() => useDeckEditor('chat-1', 2, initial), { wrapper })
    act(() => {
      result.current.apply({ kind: 'update-title', title: 'Fi' })
      result.current.apply({ kind: 'update-title', title: 'Fin' })
      result.current.apply({ kind: 'update-title', title: 'Final' })
    })
    expect(patchCount).toBe(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(patchCount).toBe(1)
    expect(result.current.shouldIgnoreNotice(3)).toBe(true)
    expect(result.current.shouldIgnoreNotice(4)).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/deck-editor-hook.test.tsx`
Expected: FAIL. The output reports that `../src/hooks/use-deck-editor.ts` does not exist.

- [ ] **Step 3: Implement Browser API, editor hook, Overlay UI, and text entries**

1. Add `DECK_STALE`, `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, and `EDIT_INVALID` to `CLIENT_ERROR_CODES` in `apps/web/src/api/client.ts` and map each to Vietnamese copy in `apps/web/src/text.ts`.
2. In `apps/web/src/api/deck.ts`, export `deckKeys` (`['chats', sessionId, 'deck']` matching `queryKeyPrefixesForNotice`), `editSlide`, and `editDeck` decoded via `decodeSlideEditResult` and `decodeDeckEditResult`.
3. Create `apps/web/src/hooks/use-deck-editor.ts` wrapping `apps/web/src/editor/` with TanStack Query `useMutation`: debounce text/note commits by `500 ms`, flush immediately on blur/structural edits, enforce single-flight queue, preserve draft on error, expose `retry`, `undo`, `redo`, `toggleMark`, and `shouldIgnoreNotice(version)`.
4. Update `apps/web/src/components/slide-frame.tsx` to support `preview?: SlidePreviewPayload` (`html` in `<iframe sandbox="">` or `image` in `<img>`) while keeping the iframe mounted across mode changes.
5. Create `apps/web/src/components/slide-overlay.tsx` using Tailwind classes and theme variables, scaled by `--slide-scale` inside `.deck-stage`. Draw selection frames, overflow warning badges (`layoutWarnings`), `FR-131` markers, and an inline editor on double-click.
6. Wire `SlideOverlay`, notes editor, layout selector, image picker, slide controls, and Undo/Redo into `apps/web/src/components/published-deck.tsx`. Wire `markedRegions` chips into `apps/web/src/components/chat-screen.tsx`.
7. Add a test case to `apps/web/tests/deck-editor-hook.test.tsx` proving `409 SESSION_BUSY` preserves local draft text and allows retry.

- [ ] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/deck-editor-hook.test.tsx tests/editor-core.test.ts`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
