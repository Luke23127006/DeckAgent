import type {
  EditableRegion,
  LayoutWarning,
  MarkedSlideRegion,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
} from '@deckagent/host-contracts'
import type { MouseEvent } from 'react'
import { useState } from 'react'
import { hitTestRegion } from '../editor/index.ts'
import { deckText } from '../text.ts'
import { Button } from './ui/button.tsx'

const SLIDE_WIDTH = 1280
const SLIDE_HEIGHT = 720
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
  const [selectedKey, setSelectedKey] = useState<string | undefined>(undefined)
  const [editingKey, setEditingKey] = useState<string | undefined>(undefined)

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
        const isSelected = key === selectedKey
        const isOverflow = warningNodeIds.has(region.nodeId)
        const isMarked = markedKeys.has(key)
        const isEditing = key === editingKey
        const draftValue = readRegionText(props.draft, region)
        const savedValue = readRegionText(props.savedDraft, region)
        const draftStyle = readNodeStyleOverrides(props.draft, region.nodeId)
        const savedStyle = readNodeStyleOverrides(props.savedDraft, region.nodeId)
        const isStyleDirty = !sameStyleOverrides(draftStyle, savedStyle)
        const isLeaf =
          region.subPath !== undefined || !props.regions.some(other => other.nodeId === region.nodeId && other.subPath)
        const isLeafDirty =
          !isEditing &&
          draftValue !== undefined &&
          isLeaf &&
          ((savedValue !== undefined && draftValue !== savedValue) || isStyleDirty)

        return (
          <div
            key={key}
            data-region-key={key}
            data-overflow={isOverflow ? 'true' : undefined}
            data-marked={isMarked ? 'true' : undefined}
            data-dirty={isLeafDirty ? 'true' : undefined}
            className={`absolute box-border transition-colors ${
              isOverflow
                ? 'border-2 border-destructive bg-destructive/10'
                : isSelected
                  ? 'border-2 border-primary bg-primary/10'
                  : isLeafDirty
                    ? 'border border-dashed border-primary'
                    : isMarked
                      ? 'border-2 border-primary bg-primary/10'
                      : 'border border-transparent hover:border-primary/70'
            }`}
            style={{
              left: `${region.bounds.x}px`,
              top: `${region.bounds.y}px`,
              width: `${region.bounds.width}px`,
              height: `${region.bounds.height}px`,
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
                className="h-full w-full overflow-hidden whitespace-pre-wrap"
                style={{
                  backgroundColor: draftStyle?.backgroundColor ?? opaquePreviewBg(region.style?.backgroundColor),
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
              <Button
                variant="ghost"
                type="button"
                className="absolute -top-7 left-0 rounded bg-card px-2 py-0.5 text-xs text-foreground shadow"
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
            )}
          </div>
        )
      })}

      {editingRegion &&
        (() => {
          const editStyle = readNodeStyleOverrides(props.draft, editingRegion.nodeId)
          return (
            <textarea
              aria-label={text.inlineEditorLabel}
              className="absolute box-border resize-none rounded border-2 border-primary bg-card p-1 text-foreground shadow-lg outline-none"
              style={{
                left: `${editingRegion.bounds.x}px`,
                top: `${editingRegion.bounds.y}px`,
                width: `${editingRegion.bounds.width}px`,
                height: `${editingRegion.bounds.height}px`,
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
