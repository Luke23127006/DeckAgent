import type {
  EditableRegion,
  LayoutWarning,
  MarkedSlideRegion,
  NodeBoxOverride,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
} from '@deckagent/host-contracts'
import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { clampBoxOverride, hitTestRegion, moveBoxOverride, resizeBoxOverride } from '../editor/index.ts'
import type { ResizeGrip } from '../editor/index.ts'
import { deckText } from '../text.ts'
import { Button } from './ui/button.tsx'

const SLIDE_WIDTH = 1280
const SLIDE_HEIGHT = 720
const DRAG_THRESHOLD_PX = 3
const text = deckText.editor

function regionKey(region: { readonly nodeId: string; readonly subPath?: string }): string {
  return region.subPath ? `${region.nodeId}:${region.subPath}` : region.nodeId
}

function readRegionText(doc: SlideDocument | undefined, region: EditableRegion): string | undefined {
  if (!doc) return undefined
  if (region.nodeId === '__title') return doc.title
  const node = doc.nodes.find(item => item.id === region.nodeId)
  if (!node) return undefined

  if (node.kind === 'subtitle' || node.kind === 'lead' || node.kind === 'text' || node.kind === 'source-note') {
    return node.text
  }
  if (node.kind === 'bullets') {
    if (region.subPath?.startsWith('items.')) {
      const index = Number(region.subPath.slice('items.'.length))
      return Number.isSafeInteger(index) ? node.items[index] : undefined
    }
    return node.items.join('\n')
  }
  if (node.kind === 'image' && region.subPath === 'caption') {
    return node.caption ?? ''
  }
  return undefined
}

function buildEditOperation(
  doc: SlideDocument | undefined,
  region: EditableRegion,
  nextValue: string,
): SlideEditOperation | undefined {
  if (!doc) return undefined
  if (region.nodeId === '__title') return { kind: 'update-title', title: nextValue }
  const node = doc.nodes.find(item => item.id === region.nodeId)
  if (!node) return undefined

  if (node.kind === 'subtitle' || node.kind === 'lead' || node.kind === 'text' || node.kind === 'source-note') {
    return { kind: 'update-node-text', nodeId: node.id, text: nextValue }
  }
  if (node.kind === 'bullets') {
    if (region.subPath?.startsWith('items.')) {
      const index = Number(region.subPath.slice('items.'.length))
      if (!Number.isSafeInteger(index) || index < 0 || index >= node.items.length) return undefined
      const items = node.items.map((item, current) => (current === index ? nextValue : item))
      return { kind: 'update-bullets', nodeId: node.id, items }
    }
    const items = nextValue
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
    return items.length > 0 ? { kind: 'update-bullets', nodeId: node.id, items } : undefined
  }
  if (node.kind === 'image' && region.subPath === 'caption') {
    const trimmed = nextValue.trim()
    return trimmed
      ? { kind: 'update-image-caption', nodeId: node.id, caption: trimmed }
      : { kind: 'update-image-caption', nodeId: node.id }
  }
  return undefined
}

function toSlidePoint(event: MouseEvent<HTMLDivElement>): { readonly x: number; readonly y: number } {
  const rect = event.currentTarget.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return { x: -1, y: -1 }
  return {
    x: ((event.clientX - rect.left) / rect.width) * SLIDE_WIDTH,
    y: ((event.clientY - rect.top) / rect.height) * SLIDE_HEIGHT,
  }
}

export interface SlideOverlayProps {
  readonly slideId: string
  readonly active: boolean
  readonly freeformEnabled?: boolean
  readonly draft: SlideDocument | undefined
  readonly savedDraft?: SlideDocument | undefined
  readonly regions: readonly EditableRegion[]
  readonly warnings: readonly LayoutWarning[]
  readonly markedRegions: readonly MarkedSlideRegion[]
  readonly autoFlushOnBlur?: boolean
  readonly onSelectNode?: (nodeId: string | undefined) => void
  readonly onApplyEdit: (op: SlideEditOperation) => void
  readonly onFlush: () => void
  readonly onToggleMark: (region: MarkedSlideRegion) => void
}

const WEIGHT_MAP = { normal: '400', medium: '500', semibold: '600', bold: '700' } as const

const RESIZE_GRIPS: readonly { readonly grip: ResizeGrip; readonly className: string }[] = [
  { grip: 'nw', className: '-left-1 -top-1 cursor-nwse-resize' },
  { grip: 'n', className: 'left-1/2 -top-1 -translate-x-1/2 cursor-ns-resize' },
  { grip: 'ne', className: '-right-1 -top-1 cursor-nesw-resize' },
  { grip: 'e', className: '-right-1 top-1/2 -translate-y-1/2 cursor-ew-resize' },
  { grip: 'se', className: '-bottom-1 -right-1 cursor-nwse-resize' },
  { grip: 's', className: '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize' },
  { grip: 'sw', className: '-bottom-1 -left-1 cursor-nesw-resize' },
  { grip: 'w', className: '-left-1 top-1/2 -translate-y-1/2 cursor-ew-resize' },
]

interface ActiveDrag {
  readonly nodeId: string
  readonly regionKey: string
  readonly mode: 'move' | ResizeGrip
  readonly startBox: NodeBoxOverride
  readonly startClientX: number
  readonly startClientY: number
  readonly scaleX: number
  readonly scaleY: number
}

function readNodeBoxOverride(doc: SlideDocument | undefined, nodeId: string): NodeBoxOverride | undefined {
  if (!doc) return undefined
  if (nodeId === '__title') return doc.titleBoxOverride
  return doc.nodes.find(item => item.id === nodeId)?.boxOverride
}

function sameBoxOverride(left: NodeBoxOverride | undefined, right: NodeBoxOverride | undefined): boolean {
  return left?.x === right?.x && left?.y === right?.y && left?.width === right?.width && left?.height === right?.height
}

function readNodeStyleOverrides(doc: SlideDocument | undefined, nodeId: string): NodeStyleOverrides | undefined {
  if (!doc) return undefined
  if (nodeId === '__title') return doc.titleStyleOverrides
  return doc.nodes.find(item => item.id === nodeId)?.styleOverrides
}

function sameStyleOverrides(left: NodeStyleOverrides | undefined, right: NodeStyleOverrides | undefined): boolean {
  return JSON.stringify(left ?? {}) === JSON.stringify(right ?? {})
}

function opaquePreviewBg(color: string | undefined): string {
  if (!color || color === 'transparent' || (color.startsWith('rgba') && color.endsWith(', 0)')))
    return 'var(--slide-editor-surface)'
  return color
}

/**
 * Interactive 1280x720 overlay positioned over the sandboxed `SlideFrame` iframe.
 * Renders selection outlines, overflow warning badges, FR-131 markers, and inline text editing.
 */
export function SlideOverlay(props: SlideOverlayProps) {
  const { onApplyEdit } = props
  const [selectedKey, setSelectedKey] = useState<string | undefined>(undefined)
  const [editingKey, setEditingKey] = useState<string | undefined>(undefined)
  const [dragState, setDragState] = useState<ActiveDrag | undefined>(undefined)
  const [liveBox, setLiveBox] = useState<{ readonly regionKey: string; readonly box: NodeBoxOverride } | undefined>(
    undefined,
  )
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!dragState) return

    const hasMoved = (clientX: number, clientY: number): boolean =>
      Math.hypot(clientX - dragState.startClientX, clientY - dragState.startClientY) >= DRAG_THRESHOLD_PX

    const computeNextBox = (clientX: number, clientY: number): NodeBoxOverride => {
      const deltaX = (clientX - dragState.startClientX) / dragState.scaleX
      const deltaY = (clientY - dragState.startClientY) / dragState.scaleY
      return dragState.mode === 'move'
        ? moveBoxOverride(dragState.startBox, deltaX, deltaY)
        : resizeBoxOverride(dragState.startBox, dragState.mode, deltaX, deltaY)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!hasMoved(event.clientX, event.clientY)) return
      const nextBox = computeNextBox(event.clientX, event.clientY)
      setLiveBox({ regionKey: dragState.regionKey, box: nextBox })
    }

    const onPointerUp = (event: PointerEvent) => {
      const moved = hasMoved(event.clientX, event.clientY)
      const nextBox = moved ? computeNextBox(event.clientX, event.clientY) : dragState.startBox
      setDragState(undefined)
      setLiveBox(undefined)
      if (moved && !sameBoxOverride(nextBox, dragState.startBox)) {
        onApplyEdit({ kind: 'update-node-box', nodeId: dragState.nodeId, boxOverride: nextBox })
      }
    }

    const onPointerCancel = () => {
      setDragState(undefined)
      setLiveBox(undefined)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [dragState, onApplyEdit])

  if (!props.active) return null

  const warningNodeIds = new Set(
    props.warnings.filter(item => item.path.startsWith('document.')).map(item => item.path.slice('document.'.length)),
  )
  const markedKeys = new Set(
    props.markedRegions.filter(item => item.slideId === props.slideId).map(item => regionKey(item)),
  )

  const selectedRegion = props.regions.find(item => regionKey(item) === selectedKey)
  const editingRegion = props.regions.find(item => regionKey(item) === editingKey)

  const selectRegion = (region: EditableRegion | undefined) => {
    setSelectedKey(region ? regionKey(region) : undefined)
    props.onSelectNode?.(region?.nodeId)
  }

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    region: EditableRegion,
    startBox: NodeBoxOverride,
    mode: 'move' | ResizeGrip,
  ) => {
    if (event.button !== 0 || props.freeformEnabled !== true || region.subPath !== undefined) return
    event.stopPropagation()
    selectRegion(region)
    const rect = stageRef.current?.getBoundingClientRect()
    const scaleX = rect && rect.width > 0 ? rect.width / SLIDE_WIDTH : 1
    const scaleY = rect && rect.height > 0 ? rect.height / SLIDE_HEIGHT : 1
    const normalizedStart = clampBoxOverride(startBox)
    setDragState({
      nodeId: region.nodeId,
      regionKey: regionKey(region),
      mode,
      startBox: normalizedStart,
      startClientX: event.clientX,
      startClientY: event.clientY,
      scaleX,
      scaleY,
    })
  }

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    const point = toSlidePoint(event)
    const hit = hitTestRegion(props.regions, point.x, point.y)
    selectRegion(hit)
    if (!hit || regionKey(hit) !== editingKey) setEditingKey(undefined)
  }

  const handleStageDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    const point = toSlidePoint(event)
    const hit = hitTestRegion(props.regions, point.x, point.y)
    if (!hit) return
    const key = regionKey(hit)
    selectRegion(hit)
    if (readRegionText(props.draft, hit) !== undefined) {
      setEditingKey(key)
    }
  }

  return (
    <div
      ref={stageRef}
      className="pointer-events-auto absolute left-1/2 top-1/2 origin-center"
      style={{
        width: `${SLIDE_WIDTH}px`,
        height: `${SLIDE_HEIGHT}px`,
        transform: 'translate(-50%, -50%) scale(var(--slide-scale, 1))',
      }}
      role="region"
      aria-label={text.overlayLabel}
      onClick={handleStageClick}
      onDoubleClick={handleStageDoubleClick}
    >
      {props.regions.map(region => {
        const key = regionKey(region)
        const isTopLevel = region.subPath === undefined
        if (!isTopLevel) return null
        const draftBox = readNodeBoxOverride(props.draft, region.nodeId)
        const savedBox = readNodeBoxOverride(props.savedDraft, region.nodeId)
        const isBoxDirty = !sameBoxOverride(draftBox, savedBox)
        const isDragging = liveBox?.regionKey === key
        if (!isBoxDirty && !isDragging) return null
        return (
          <div
            key={`mask-${key}`}
            data-box-mask={key}
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{
              left: `${Math.max(0, region.bounds.x - 2)}px`,
              top: `${Math.max(0, region.bounds.y - 2)}px`,
              width: `${region.bounds.width + 4}px`,
              height: `${region.bounds.height + 4}px`,
              backgroundColor: opaquePreviewBg(region.style?.backgroundColor),
            }}
          />
        )
      })}
      {props.regions.map(region => {
        const key = regionKey(region)
        const isSelected = key === selectedKey
        const isOverflow = warningNodeIds.has(region.nodeId)
        const isMarked = markedKeys.has(key)
        const isEditing = key === editingKey
        const draftValue = readRegionText(props.draft, region)
        const savedValue = readRegionText(props.savedDraft, region)
        const draftStyle = readNodeStyleOverrides(props.draft, region.nodeId)
        const savedStyle = readNodeStyleOverrides(props.savedDraft, region.nodeId)
        const isStyleDirty = !sameStyleOverrides(draftStyle, savedStyle)
        const isTopLevel = region.subPath === undefined
        const draftBox = isTopLevel ? readNodeBoxOverride(props.draft, region.nodeId) : undefined
        const savedBox = isTopLevel ? readNodeBoxOverride(props.savedDraft, region.nodeId) : undefined
        const isBoxDirty = isTopLevel && !sameBoxOverride(draftBox, savedBox)
        const liveDragBox = liveBox?.regionKey === key ? liveBox.box : undefined
        const activeBounds = isTopLevel ? (liveDragBox ?? draftBox ?? region.bounds) : region.bounds
        const canFreeform = props.freeformEnabled === true && isSelected && !isEditing && isTopLevel
        const isLeaf =
          region.subPath !== undefined || !props.regions.some(other => other.nodeId === region.nodeId && other.subPath)
        const isLeafDirty =
          !isEditing &&
          draftValue !== undefined &&
          isLeaf &&
          ((savedValue !== undefined && draftValue !== savedValue) ||
            isStyleDirty ||
            isBoxDirty ||
            liveDragBox !== undefined)

        return (
          <div
            key={key}
            data-region-key={key}
            data-overflow={isOverflow ? 'true' : undefined}
            data-marked={isMarked ? 'true' : undefined}
            data-dirty={isLeafDirty ? 'true' : undefined}
            className={`absolute box-border transition-colors ${
              isOverflow
                ? 'ring-2 ring-destructive bg-destructive/10'
                : isSelected
                  ? 'ring-2 ring-primary bg-primary/10'
                  : isLeafDirty
                    ? 'outline outline-1 outline-dashed outline-primary'
                    : isMarked
                      ? 'ring-2 ring-primary bg-primary/10'
                      : 'hover:ring-1 hover:ring-primary/70'
            }`}
            style={{
              left: `${activeBounds.x}px`,
              top: `${activeBounds.y}px`,
              width: `${activeBounds.width}px`,
              height: `${activeBounds.height}px`,
            }}
            onPointerDown={event => {
              if (!isEditing && isTopLevel && props.freeformEnabled === true) {
                startDrag(event, region, draftBox ?? region.bounds, 'move')
              }
            }}
            onClick={event => {
              event.stopPropagation()
              selectRegion(region)
              if (editingKey && editingKey !== key) setEditingKey(undefined)
            }}
            onDoubleClick={event => {
              event.stopPropagation()
              selectRegion(region)
              if (draftValue !== undefined) setEditingKey(key)
            }}
          >
            {isLeafDirty && (
              <div
                className="h-full w-full overflow-visible whitespace-pre-wrap"
                style={{
                  backgroundColor:
                    isBoxDirty || liveDragBox !== undefined
                      ? (draftStyle?.backgroundColor ?? region.style?.backgroundColor ?? 'transparent')
                      : (draftStyle?.backgroundColor ?? opaquePreviewBg(region.style?.backgroundColor)),
                  color: draftStyle?.color ?? region.style?.color ?? 'var(--slide-editor-foreground)',
                  fontFamily: draftStyle?.fontFamily ?? region.style?.fontFamily,
                  fontSize:
                    draftStyle?.fontSizePx !== undefined
                      ? `${draftStyle.fontSizePx}px`
                      : region.style?.fontSizePx
                        ? `${region.style.fontSizePx}px`
                        : undefined,
                  fontWeight: draftStyle?.fontWeight ? WEIGHT_MAP[draftStyle.fontWeight] : region.style?.fontWeight,
                  fontStyle: draftStyle?.fontStyle,
                  lineHeight: region.style?.lineHeightPx ? `${region.style.lineHeightPx}px` : undefined,
                  textAlign: draftStyle?.textAlign ?? region.style?.textAlign,
                }}
              >
                {draftValue}
              </div>
            )}
            {isOverflow && (
              <span
                className="absolute -top-6 right-0 rounded bg-destructive px-1.5 py-0.5 text-xs font-medium text-foreground"
                title={text.overflowWarning}
              >
                !
              </span>
            )}
            {isSelected && !isEditing && (
              <div className="absolute -top-7 left-0 flex items-center gap-1">
                <Button
                  variant="ghost"
                  type="button"
                  className="rounded bg-card px-2 py-0.5 text-xs text-foreground shadow"
                  onClick={event => {
                    event.stopPropagation()
                    props.onToggleMark({
                      slideId: props.slideId,
                      nodeId: region.nodeId,
                      ...(region.subPath ? { subPath: region.subPath } : {}),
                      label: region.nodeId === '__title' ? 'Title' : (region.subPath ?? region.nodeId),
                    })
                  }}
                >
                  {isMarked ? text.unmarkRegion : text.markRegion}
                </Button>
                {canFreeform && draftBox !== undefined && (
                  <Button
                    variant="ghost"
                    type="button"
                    className="rounded bg-card px-2 py-0.5 text-xs text-foreground shadow"
                    onClick={event => {
                      event.stopPropagation()
                      props.onApplyEdit({ kind: 'update-node-box', nodeId: region.nodeId })
                    }}
                  >
                    {text.resetPosition}
                  </Button>
                )}
              </div>
            )}
            {canFreeform &&
              RESIZE_GRIPS.map(({ grip, className }) => (
                <div
                  key={grip}
                  data-resize-grip={grip}
                  aria-label={text.resizeGrip(grip)}
                  className={`absolute h-2.5 w-2.5 rounded-sm border border-primary bg-card ${className}`}
                  onPointerDown={event => startDrag(event, region, draftBox ?? region.bounds, grip)}
                />
              ))}
          </div>
        )
      })}

      {editingRegion &&
        (() => {
          const editStyle = readNodeStyleOverrides(props.draft, editingRegion.nodeId)
          const editBounds =
            editingRegion.subPath === undefined
              ? (readNodeBoxOverride(props.draft, editingRegion.nodeId) ?? editingRegion.bounds)
              : editingRegion.bounds
          return (
            <textarea
              aria-label={text.inlineEditorLabel}
              className="absolute box-border resize-none overflow-hidden rounded border-0 bg-card p-0 text-foreground shadow-lg ring-2 ring-primary outline-none"
              style={{
                left: `${editBounds.x}px`,
                top: `${editBounds.y}px`,
                width: `${editBounds.width}px`,
                height: `${editBounds.height}px`,
                color: editStyle?.color ?? editingRegion.style?.color ?? 'var(--slide-editor-foreground)',
                fontFamily: editStyle?.fontFamily ?? editingRegion.style?.fontFamily,
                fontSize:
                  editStyle?.fontSizePx !== undefined
                    ? `${editStyle.fontSizePx}px`
                    : editingRegion.style?.fontSizePx
                      ? `${editingRegion.style.fontSizePx}px`
                      : undefined,
                fontWeight: editStyle?.fontWeight ? WEIGHT_MAP[editStyle.fontWeight] : editingRegion.style?.fontWeight,
                fontStyle: editStyle?.fontStyle,
                lineHeight: editingRegion.style?.lineHeightPx ? `${editingRegion.style.lineHeightPx}px` : undefined,
                textAlign: editStyle?.textAlign ?? editingRegion.style?.textAlign,
              }}
              value={readRegionText(props.draft, editingRegion) ?? ''}
              autoFocus
              onChange={event => {
                const op = buildEditOperation(props.draft, editingRegion, event.target.value)
                if (op) props.onApplyEdit(op)
              }}
              onBlur={() => {
                setEditingKey(undefined)
                if (props.autoFlushOnBlur !== false) props.onFlush()
              }}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setEditingKey(undefined)
                  if (props.autoFlushOnBlur !== false) props.onFlush()
                }
              }}
            />
          )
        })()}

      {selectedRegion && props.warnings.length > 0 && warningNodeIds.has(selectedRegion.nodeId) && (
        <div role="status" className="sr-only">
          {text.overflowWarning}
        </div>
      )}
    </div>
  )
}
