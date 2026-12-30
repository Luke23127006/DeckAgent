import type { EditableRegion, SlideDocument } from '@deckagent/host-contracts'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { SlideOverlay } from '../../src/components/slide-overlay.tsx'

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
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 1280,
    height: 720,
    right: 1280,
    bottom: 720,
    toJSON: () => ({}),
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

    const stage = screen.getByRole('region', { name: 'Interactive slide overlay' })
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

  test('opens inline textarea at draft boxOverride coordinates and avoids shrinking preview box with borders', () => {
    const onApplyEdit = vi.fn()
    const movedBox = { x: 114, y: 78, width: 600, height: 72 }
    const { container } = render(
      <SlideOverlay
        {...baseProps}
        freeformEnabled
        draft={{ ...sampleDraft, titleBoxOverride: movedBox }}
        onApplyEdit={onApplyEdit}
      />,
    )

    const titleBox = container.querySelector('[data-region-key="__title"]') as HTMLElement
    fireEvent.click(titleBox)
    expect(titleBox.className).not.toContain('border-2')
    const preview = titleBox.firstElementChild as HTMLElement
    expect(preview.className).toContain('overflow-visible')
    expect(preview.className).not.toContain('overflow-hidden')

    fireEvent.doubleClick(titleBox)
    const editor = screen.getByRole('textbox', { name: 'Edit slide text' })
    expect(editor.className).toContain('border-0')
    expect(editor.className).toContain('p-0')
    expect(editor.style.left).toBe('114px')
    expect(editor.style.top).toBe('78px')
    expect(editor.style.width).toBe('600px')
    expect(editor.style.height).toBe('72px')
  })

  test('does not emit update-node-box on plain click or tiny jitter over fractional CDP bounds', () => {
    const onApplyEdit = vi.fn()
    const fractionalRegions: readonly EditableRegion[] = [
      { nodeId: '__title', bounds: { x: 64.25, y: 295.4, width: 579.4, height: 64.8 } },
    ]
    const { container } = render(
      <SlideOverlay
        {...baseProps}
        regions={fractionalRegions}
        freeformEnabled
        draft={sampleDraft}
        onApplyEdit={onApplyEdit}
      />,
    )

    const stage = screen.getByRole('region', { name: 'Interactive slide overlay' })
    mockStageRect(stage)
    const titleBox = container.querySelector('[data-region-key="__title"]') as HTMLElement

    fireEvent.pointerDown(titleBox, { clientX: 100, clientY: 310, button: 0, pointerId: 1 })
    fireEvent.pointerUp(window, { clientX: 100, clientY: 310, pointerId: 1 })
    expect(onApplyEdit).not.toHaveBeenCalled()

    fireEvent.pointerDown(titleBox, { clientX: 100, clientY: 310, button: 0, pointerId: 2 })
    fireEvent.pointerMove(window, { clientX: 101, clientY: 311, pointerId: 2 })
    fireEvent.pointerUp(window, { clientX: 101, clientY: 311, pointerId: 2 })
    expect(onApplyEdit).not.toHaveBeenCalled()
  })

  test('masks original saved position while a region box is moved and unsaved', () => {
    const onApplyEdit = vi.fn()
    const movedBox = { x: 120, y: 240, width: 600, height: 72 }
    const { container, rerender } = render(
      <SlideOverlay {...baseProps} freeformEnabled draft={sampleDraft} onApplyEdit={onApplyEdit} />,
    )
    expect(container.querySelector('[data-box-mask="__title"]')).toBeNull()

    rerender(
      <SlideOverlay
        {...baseProps}
        freeformEnabled
        draft={{ ...sampleDraft, titleBoxOverride: movedBox }}
        onApplyEdit={onApplyEdit}
      />,
    )
    const mask = container.querySelector('[data-box-mask="__title"]') as HTMLElement | null
    expect(mask).not.toBeNull()
    expect(mask?.style.left).toBe('62px')
    expect(mask?.style.top).toBe('46px')
    const movedPreview = container.querySelector('[data-region-key="__title"] > div') as HTMLElement | null
    expect(movedPreview?.style.backgroundColor).toBe('transparent')

    rerender(
      <SlideOverlay
        {...baseProps}
        freeformEnabled
        savedDraft={{ ...sampleDraft, titleBoxOverride: movedBox }}
        draft={{ ...sampleDraft, titleBoxOverride: movedBox }}
        onApplyEdit={onApplyEdit}
      />,
    )
    expect(container.querySelector('[data-box-mask="__title"]')).toBeNull()
  })
})
