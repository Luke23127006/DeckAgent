# Task 18: Add capability-gated drag, resize, and reset to Overlay

Read this file to learn the steps of Task 18, which adds freeform drag, resize grips, and position reset to `SlideOverlay`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/components/slide-overlay.tsx`
- `apps/web/src/components/published-deck.tsx` (the function `PublishedDeckEditor`)
- `apps/web/src/text.ts` (the object `deckText.editor`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/text.ts` (`deckText.editor`)
- Change: `apps/web/src/components/slide-overlay.tsx` (`SlideOverlayProps`, pointer drag, 8 resize grips, Reset position button)
- Change: `apps/web/src/components/published-deck.tsx` (`PublishedDeckEditor`)
- Test: `apps/web/tests/slide-overlay-geometry.test.tsx`

**Interfaces:**
- Uses from `../editor/index.ts`: `ResizeGrip`, `clampBoxOverride`, `hitTestRegion`, `moveBoxOverride`, `resizeBoxOverride`.
- Adds to `SlideOverlayProps` in `apps/web/src/components/slide-overlay.tsx`:
  - `readonly freeformEnabled?: boolean`

**STOP when:** Task protocol only.

**Forbidden:**
- Never add raw `<button>` tags or hardcoded hex colors in `apps/web/src/components/`. Reuse the `Button` primitive and semantic theme tokens.
- Never put Vietnamese text inside `apps/web/src/`. All labels in `apps/web/src/text.ts` must be English.
- Never unmount `<iframe sandbox="">` in `SlideFrame`.

- [x] **Step 1: Write failing component tests for capability gating, drag, resize, and reset**

Create `apps/web/tests/slide-overlay-geometry.test.tsx`:

```tsx
import type { EditableRegion, SlideDocument } from '@deckagent/host-contracts'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { SlideOverlay } from '../src/components/slide-overlay.tsx'

afterEach(cleanup)

const sampleDraft: SlideDocument = {
  schemaVersion: 1,
  slideId: 's1',
  title: 'Hello Slide',
  layoutIntent: 'title-body',
  nodes: [{ id: 'n1', kind: 'text', text: 'Body text' }],
  provenance: [],
}

const sampleRegions: readonly EditableRegion[] = [
  { nodeId: '__title', bounds: { x: 64, y: 48, width: 600, height: 72 } },
  { nodeId: 'n1', bounds: { x: 64, y: 160, width: 500, height: 200 } },
]

function mockStageRect(element: HTMLElement) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720, toJSON: () => ({}),
  })
}

const baseProps = {
  slideId: 's1',
  active: true,
  savedDraft: sampleDraft,
  regions: sampleRegions,
  warnings: [],
  markedRegions: [],
  onFlush: vi.fn(),
  onToggleMark: vi.fn(),
}

describe('SlideOverlay freeform geometry', () => {
  test('gates drag, resize grips, and reset position by freeformGeometry capability', () => {
    const onApplyEdit = vi.fn()
    const { container } = render(
      <SlideOverlay
        {...baseProps}
        freeformEnabled={false}
        draft={{ ...sampleDraft, titleBoxOverride: { x: 100, y: 60, width: 500, height: 80 } }}
        onApplyEdit={onApplyEdit}
      />,
    )

    const titleBox = container.querySelector('[data-region-key="__title"]') as HTMLElement
    fireEvent.click(titleBox)
    expect(container.querySelectorAll('[data-resize-grip]').length).toBe(0)
    expect(screen.queryByRole('button', { name: 'Reset position' })).toBeNull()
    expect(onApplyEdit).not.toHaveBeenCalled()
  })

  test('drags, resizes, and resets boxOverride without emitting edits on plain click', () => {
    const onApplyEdit = vi.fn()
    const { container, rerender } = render(
      <SlideOverlay {...baseProps} freeformEnabled draft={sampleDraft} onApplyEdit={onApplyEdit} />,
    )

    const stage = screen.getByRole('region', { name: 'Slide editor overlay' })
    mockStageRect(stage)
    const titleBox = container.querySelector('[data-region-key="__title"]') as HTMLElement

    fireEvent.pointerDown(titleBox, { clientX: 100, clientY: 60, button: 0, pointerId: 1 })
    fireEvent.pointerUp(window, { clientX: 100, clientY: 60, pointerId: 1 })
    fireEvent.click(titleBox)
    expect(onApplyEdit).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-resize-grip]').length).toBe(8)

    fireEvent.pointerDown(titleBox, { clientX: 100, clientY: 60, button: 0, pointerId: 1 })
    fireEvent.pointerMove(window, { clientX: 150, clientY: 90, pointerId: 1 })
    fireEvent.pointerUp(window, { clientX: 150, clientY: 90, pointerId: 1 })
    expect(onApplyEdit).toHaveBeenLastCalledWith({
      kind: 'update-node-box',
      nodeId: '__title',
      boxOverride: { x: 114, y: 78, width: 600, height: 72 },
    })

    const seGrip = container.querySelector('[data-resize-grip="se"]') as HTMLElement
    fireEvent.pointerDown(seGrip, { clientX: 664, clientY: 120, button: 0, pointerId: 2 })
    fireEvent.pointerMove(window, { clientX: 704, clientY: 140, pointerId: 2 })
    fireEvent.pointerUp(window, { clientX: 704, clientY: 140, pointerId: 2 })
    expect(onApplyEdit).toHaveBeenLastCalledWith({
      kind: 'update-node-box',
      nodeId: '__title',
      boxOverride: { x: 64, y: 48, width: 640, height: 92 },
    })

    rerender(
      <SlideOverlay
        {...baseProps}
        freeformEnabled
        draft={{ ...sampleDraft, titleBoxOverride: { x: 114, y: 78, width: 600, height: 72 } }}
        onApplyEdit={onApplyEdit}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reset position' }))
    expect(onApplyEdit).toHaveBeenLastCalledWith({ kind: 'update-node-box', nodeId: '__title' })
  })
})
```

- [x] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/slide-overlay-geometry.test.tsx`
Expected: FAIL. `SlideOverlay` does not render resize grips or a Reset position button yet.

- [x] **Step 3: Implement pointer drag, 8 resize grips, and Reset position**

1. In `apps/web/src/text.ts`, add English labels to `deckText.editor`: `resetPosition: 'Reset position'` and `resizeGrip: (grip: string) => \`Resize \${grip}\``.
2. In `apps/web/src/components/slide-overlay.tsx`:
   - Add `readonly freeformEnabled?: boolean` to `SlideOverlayProps`.
   - Add `readNodeBoxOverride(doc, nodeId)` reading `doc.titleBoxOverride` for `'__title'` or `node.boxOverride`.
   - For top-level regions (`region.subPath === undefined`), compute active bounds as `liveDragBox ?? draftBox ?? region.bounds`. Mark the region dirty when `draftBox` differs from `savedBox`.
   - When `props.freeformEnabled === true`, `isSelected === true`, `!isEditing`, and `region.subPath === undefined`:
     - Start a move drag on primary-button `onPointerDown` on the region box. Convert pointer deltas to `1280x720` using the stage `getBoundingClientRect()` scale. Track `pointermove` and `pointerup` on `window`. Apply `moveBoxOverride` during move and emit `{ kind: 'update-node-box', nodeId, boxOverride }` on `pointerup` only when coordinates changed.
     - Render 8 non-button `<div>` grips (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) with `data-resize-grip={grip}`, `aria-label={text.resizeGrip(grip)}`, semantic border/background classes, and `onPointerDown` starting a resize drag using `resizeBoxOverride`.
     - When `draftBox !== undefined`, render a `<Button variant="ghost" type="button">` labeled `{text.resetPosition}` next to the Mark/Unmark button that calls `props.onApplyEdit({ kind: 'update-node-box', nodeId: region.nodeId })`.
3. In `apps/web/src/components/published-deck.tsx`, pass `freeformEnabled={editor.state.capabilities?.freeformGeometry === true}` to `<SlideOverlay>` inside `PublishedDeckEditor`.

- [x] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. All web test files pass with 0 failures.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:ui-style`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
