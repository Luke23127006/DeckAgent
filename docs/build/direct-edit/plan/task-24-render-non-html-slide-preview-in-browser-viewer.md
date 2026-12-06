# Task 24: Render non-HTML SlidePreviewPayload in Browser viewer

Read this file to learn the steps of Task 24, which carries `SlidePreviewPayload` through Browser state and components so non-HTML image previews render with capability gating.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/hooks/use-deck-model.ts`
- `apps/web/src/hooks/use-slide-previews.ts`
- `apps/web/src/components/slide-frame.tsx`
- `apps/web/src/components/published-deck.tsx` (`SlideButton` and `PublishedDeck`)
- `apps/web/src/styles/legacy.css` (`.deck-stage iframe` and `.thumbnail iframe` rules)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/hooks/use-deck-model.ts` (`DeckViewState`, `DeckModel`)
- Change: `apps/web/src/hooks/use-slide-previews.ts` (`SlidePreview`, `PreviewQueue`, `loadSlide`)
- Change: `apps/web/src/components/slide-frame.tsx` (`SlideFrame`)
- Change: `apps/web/src/components/published-deck.tsx` (`SlideButton`, `PublishedDeck`)
- Change: `apps/web/src/styles/legacy.css` (`.deck-stage img` and `.thumbnail img` selectors)
- Create: `apps/web/tests/non-html-preview.test.tsx`

**Interfaces:**
- Uses from `@deckagent/host-contracts`: `SlidePreviewPayload`, `SlideContent`.
- Produces in `apps/web/src/hooks/use-deck-model.ts`: `DeckViewState.preview?: SlidePreviewPayload`.
- Produces in `apps/web/src/hooks/use-slide-previews.ts`: `SlidePreview.preview?: SlidePreviewPayload`.

**STOP when:** Task protocol only.

**Forbidden:**
- Do not weaken `sandbox=""` or `slideCsp` on `SlideFrame`'s HTML `<iframe>` branch.
- Do not add inline styles or non-semantic Tailwind colors. `check:ui-style` must pass.

- [ ] **Step 1: Create the failing Browser non-HTML preview test**

Create `apps/web/tests/non-html-preview.test.tsx`:

```tsx
import type { DeckChange, DeckSnapshot, SlideContent } from '@deckagent/host-contracts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { PublishedDeck } from '../src/components/published-deck.tsx'
import { DeckModel } from '../src/hooks/use-deck-model.ts'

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
        expect(img?.getAttribute('src')).toBe(initialSlide.preview?.kind === 'image' ? initialSlide.preview.dataUrl : '')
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
        expect(img?.getAttribute('src')).toBe(updatedSlide.preview?.kind === 'image' ? updatedSlide.preview.dataUrl : '')
      })
    } finally {
      unmount()
      model.close()
    }
  })
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/non-html-preview.test.tsx`
Expected: FAIL. `.deck-stage img` is null because `DeckModel` and `PublishedDeck` do not pass `preview` to `SlideFrame`.

- [ ] **Step 3: Wire `SlidePreviewPayload` through Browser state, `SlideFrame`, `PublishedDeck`, and CSS**

1. In `apps/web/src/hooks/use-deck-model.ts`, add `readonly preview?: SlidePreviewPayload` to `DeckViewState`. Preserve `preview` across `refresh` (`sameSlide`), update `preview: slide.preview` in `applyCommittedSlide`, preserve `preview` in `applyCommittedDeck` (`sameRevision`), and store `preview: content.preview` in `readSelected`.
2. In `apps/web/src/hooks/use-slide-previews.ts`, add `readonly preview?: SlidePreviewPayload` to `SlidePreview`, cache `{ html, preview }` in `PreviewQueue`, and read both fields from `readSlide` in `loadSlide`.
3. In `apps/web/src/components/slide-frame.tsx`, set `width={1280}`, `height={720}`, and `draggable={false}` on the `<img>` rendered for `props.preview?.kind === 'image'`.
4. In `apps/web/src/components/published-deck.tsx`:
   - In `SlideButton`, pass `preview={preview.preview}` to `<SlideFrame />`.
   - In `PublishedDeck`, read `const preview = snapshot ? state.preview : undefined` and `const hasSlide = preview !== undefined || html !== undefined`. Pass `preview={preview}` and `hidden={!hasSlide}` to `<SlideFrame />` and `hidden={hasSlide}` to `.deck-placeholder`.
5. In `apps/web/src/styles/legacy.css`, extend `.deck-stage iframe`, `.thumbnail iframe`, and `.published-deck-sidebar .deck-panel:fullscreen .deck-stage iframe` selectors to include `.deck-stage img` and `.thumbnail img`.

- [ ] **Step 4: Run tests and checks**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/non-html-preview.test.tsx tests/deck-model.test.ts tests/slide-overlay-geometry.test.tsx tests/slide-format-bar.test.tsx`
Expected: PASS. All 4 test files pass with 0 failures.

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:ui-style`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
