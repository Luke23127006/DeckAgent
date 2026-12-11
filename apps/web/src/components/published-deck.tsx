import type { DeckSnapshot, MarkedSlideRegion } from '@deckagent/host-contracts'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Minimize,
  Plus,
  Redo2,
  RotateCcw,
  StickyNote,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDeckEditor, useSlideContent } from '../hooks/use-deck-editor.ts'
import type { DeckModel, DeckViewState } from '../hooks/use-deck-model.ts'
import { useDeckModel } from '../hooks/use-deck-model.ts'
import { useBrandFontCss } from '../hooks/use-brand-assets.ts'
import { useLoadedChats } from '../hooks/use-chats.ts'
import { designSystemName, useDesignSystemList } from '../hooks/use-design-systems.ts'
import { usePanelResizer } from '../hooks/use-panel-resizer.ts'
import { usePresentation } from '../hooks/use-presentation.ts'
import { useSlidePreviews } from '../hooks/use-slide-previews.ts'
import type { SlidePreview } from '../hooks/use-slide-previews.ts'
import { chatListText, deckText, errorText } from '../text.ts'
import { DeckDesignNotice, DeckDesignPicker } from './deck-design-picker.tsx'
import type { DesignOutcome } from './deck-design-picker.tsx'
import { Button } from './ui/button.tsx'
import { SlideFormatBar } from './slide-format-bar.tsx'
import { SlideFrame, type SlideChrome, slideChromeTexts, slidePartNumber } from './slide-frame.tsx'
import { SlideOverlay } from './slide-overlay.tsx'

const text = deckText.canvas
const editorText = deckText.editor
/** Published HTML lays out at this viewport. Each view scales the same canvas without a new layout. */
const slideWidth = 1280
const slideHeight = 720
const widthKey = 'deckagent-canvas-width'

function savedWidth(): number {
  try {
    const saved = localStorage.getItem(widthKey)
    if (saved && Number(saved) >= 320 && Number(saved) <= 1000) return Number(saved)
  } catch {
    /* The width is optional. */
  }
  return 400
}

function saveWidth(width: number): void {
  try {
    localStorage.setItem(widthKey, String(width))
  } catch {
    /* The layout stays usable. */
  }
}

function placeholderText(state: DeckViewState, pending: boolean): string {
  if (pending) return text.pendingSlide
  return state.connection === 'error' ? text.loadFailed : text.loadingSlide
}

/** One button of the filmstrip. Its ref stays the same between renders, so the thumbnail observer keeps its node. */
function SlideButton(props: {
  readonly slide: DeckSnapshot['slides'][number]
  readonly selected: boolean
  readonly preview: SlidePreview | undefined
  readonly fontCss: string
  readonly chrome?: SlideChrome | undefined
  readonly draggable?: boolean
  readonly dragging?: boolean
  readonly dropTarget?: boolean
  readonly register: (slideId: string, node: HTMLElement | null) => void
  readonly onSelect: (slideId: string) => void
  readonly onDragStart?: (slideId: string) => void
  readonly onDragOver?: (slideId: string) => void
  readonly onDragLeave?: (slideId: string) => void
  readonly onDrop?: (targetSlideId: string) => void
  readonly onDragEnd?: () => void
}) {
  const { slide, preview, register } = props
  const slideId = slide.slideId
  const ref = useCallback((node: HTMLButtonElement | null) => register(slideId, node), [register, slideId])

  const pending = slide.status === 'pending'
  const label = text.slideLabel(slide.order + 1, slide.title, text.slideState(pending, slide.revision))

  return (
    <Button
      variant="thumbnail"
      ref={ref}
      type="button"
      title={label}
      aria-label={label}
      aria-current={props.selected ? 'true' : 'false'}
      data-slide-id={slideId}
      data-status={slide.status}
      data-preview={preview?.key}
      draggable={props.draggable}
      className={
        props.draggable
          ? `cursor-grab active:cursor-grabbing ${props.dragging ? 'opacity-45' : ''} ${props.dropTarget ? 'rounded-md ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`
          : undefined
      }
      onClick={() => props.onSelect(slideId)}
      onDragStart={event => {
        if (!props.draggable) return
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', slideId)
        props.onDragStart?.(slideId)
      }}
      onDragOver={event => {
        if (!props.draggable) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        props.onDragOver?.(slideId)
      }}
      onDragLeave={() => {
        if (props.draggable) props.onDragLeave?.(slideId)
      }}
      onDrop={event => {
        if (!props.draggable) return
        event.preventDefault()
        props.onDrop?.(slideId)
      }}
      onDragEnd={() => {
        if (props.draggable) props.onDragEnd?.()
      }}
    >
      <span className="thumbnail-index" aria-hidden="true">
        {slide.order + 1}
      </span>
      <span className={preview ? 'thumbnail has-preview' : 'thumbnail'} aria-hidden="true">
        <i />
        <i />
        {preview && (
          <SlideFrame
            html={preview.html}
            preview={preview.preview}
            fontCss={props.fontCss}
            chrome={props.chrome}
            decorative
          />
        )}
      </span>
      <span className="thumbnail-label">{text.slideShort(slide.order + 1, pending)}</span>
    </Button>
  )
}

function errorMessageForCode(code: string | undefined): string | undefined {
  if (!code) return undefined
  if (Object.hasOwn(errorText, code)) return errorText[code as keyof typeof errorText]
  return code
}

function PublishedDeckEditor(props: {
  readonly editor: ReturnType<typeof useDeckEditor>
  readonly toolbarHost: HTMLElement | null
  readonly overlayHost: HTMLElement | null
  readonly slides: DeckSnapshot['slides']
  readonly selected: DeckSnapshot['slides'][number]
  readonly selectedIndex: number
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly onToggleMark?: (region: MarkedSlideRegion) => void
  readonly onRegisterReorder: (handler: ((slideIds: readonly string[]) => void) | undefined) => void
}) {
  const [notesOpen, setNotesOpen] = useState(false)
  const [selectedNode, setSelectedNode] = useState<{ readonly slideId: string; readonly nodeId: string } | undefined>(
    undefined,
  )
  const { editor } = props

  const selectedNodeId = selectedNode?.slideId === props.selected.slideId ? selectedNode.nodeId : undefined

  // Save the queued edits of the selected slide with Ctrl+S or Cmd+S.
  const flushEditor = editor.flush
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void flushEditor()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [flushEditor])

  const applyDeckEdit = editor.applyDeckEdit
  const registerReorder = props.onRegisterReorder
  useEffect(() => {
    registerReorder(slideIds => {
      void applyDeckEdit([{ kind: 'reorder-slides', slideIds }])
    })
    return () => registerReorder(undefined)
  }, [applyDeckEdit, registerReorder])

  const activeMarked = props.markedRegions ?? editor.state.markedRegions
  const handleToggleMark = (region: MarkedSlideRegion) => {
    editor.toggleMark(region)
    props.onToggleMark?.(region)
  }

  const selectedOverrides =
    selectedNodeId === '__title'
      ? editor.state.draft?.titleStyleOverrides
      : selectedNodeId
        ? editor.state.draft?.nodes.find(node => node.id === selectedNodeId)?.styleOverrides
        : undefined
  const selectedRegionStyle = selectedNodeId
    ? (editor.state.regions.find(region => region.nodeId === selectedNodeId && !region.subPath)?.style ??
      editor.state.regions.find(region => region.nodeId === selectedNodeId)?.style)
    : undefined

  const errorBanner = errorMessageForCode(editor.state.lastErrorCode)
  const overlay = (
    <SlideOverlay
      slideId={props.selected.slideId}
      active
      freeformEnabled={editor.state.capabilities?.freeformGeometry === true}
      draft={editor.state.draft}
      savedDraft={editor.savedDraft}
      regions={editor.state.regions}
      warnings={editor.state.warnings}
      markedRegions={activeMarked}
      autoFlushOnBlur={false}
      onSelectNode={nodeId => setSelectedNode(nodeId ? { slideId: props.selected.slideId, nodeId } : undefined)}
      onApplyEdit={op => editor.apply(op)}
      onFlush={() => void editor.flush()}
      onToggleMark={handleToggleMark}
    />
  )

  const topToolbar = (
    <div className="flex flex-col border-b border-border bg-card text-foreground">
      <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5" role="toolbar" aria-label={editorText.editMode}>
        <Button
          variant="ghost"
          type="button"
          size="compact"
          title={editorText.undo}
          aria-label={editorText.undo}
          disabled={!editor.canUndo}
          onClick={() => editor.undo()}
        >
          <Undo2 strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          type="button"
          size="compact"
          title={editorText.redo}
          aria-label={editorText.redo}
          disabled={!editor.canRedo}
          onClick={() => editor.redo()}
        >
          <Redo2 strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>

        <span className="mx-1 h-4 w-px bg-muted" aria-hidden="true" />

        <Button
          variant="ghost"
          type="button"
          size="compact"
          title={editorText.addSlide}
          aria-label={editorText.addSlide}
          onClick={() =>
            void editor.applyDeckEdit([
              {
                kind: 'insert-slide',
                slideId: `slide-${Date.now().toString(36)}`,
                title: editorText.newSlideTitle,
                layoutIntent: 'title-body',
                index: props.selectedIndex + 1,
              },
            ])
          }
        >
          <Plus strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{editorText.addSlide}</span>
        </Button>
        <Button
          variant="ghost"
          type="button"
          size="compact"
          title={editorText.deleteSlide}
          aria-label={editorText.deleteSlide}
          disabled={props.slides.length <= 1}
          onClick={() => void editor.applyDeckEdit([{ kind: 'delete-slide', slideId: props.selected.slideId }])}
        >
          <Trash2 strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>

        <span className="mx-1 h-4 w-px bg-muted" aria-hidden="true" />

        <Button
          variant="ghost"
          type="button"
          size="compact"
          aria-pressed={notesOpen ? 'true' : 'false'}
          title={editorText.notesLabel}
          onClick={() => setNotesOpen(open => !open)}
        >
          <StickyNote strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{editorText.notesToggle}</span>
        </Button>

        <div className="ml-auto flex items-center gap-1.5">
          <span className="px-1.5 text-[11px] text-muted-foreground" role="status">
            {editor.isSaving ? editorText.saving : editor.isDirty ? editorText.unsaved : editorText.saved}
          </span>
          {editor.isDirty && (
            <Button
              variant="ghost"
              type="button"
              size="compact"
              disabled={editor.isSaving}
              title={editorText.discard}
              onClick={() => editor.discard()}
            >
              <RotateCcw strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{editorText.discard}</span>
            </Button>
          )}
          <Button
            variant="primary"
            type="button"
            title={editorText.saveTitle}
            disabled={!editor.isDirty || editor.isSaving}
            onClick={() => void editor.flush()}
          >
            <Check strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{editorText.save}</span>
          </Button>
        </div>
      </div>

      <SlideFormatBar
        enabled={editor.state.capabilities?.nodeStyleOverrides === true}
        targetNodeId={selectedNodeId}
        overrides={selectedOverrides}
        computedStyle={selectedRegionStyle}
        onChangeStyle={(nodeId, next) =>
          editor.apply(
            next ? { kind: 'update-node-style', nodeId, styleOverrides: next } : { kind: 'update-node-style', nodeId },
          )
        }
      />

      {errorBanner && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted px-3 py-2 text-xs text-destructive"
          role="alert"
        >
          <span>
            <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="mr-1.5 inline align-text-bottom" />
            {errorBanner}
          </span>
          <Button variant="ghost" type="button" size="compact" onClick={() => void editor.retry()}>
            {editorText.retry}
          </Button>
        </div>
      )}

      {editor.state.warnings.length > 0 && (
        <div className="border-t border-border bg-muted px-3 py-2 text-xs text-destructive" role="status">
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="mr-1.5 inline align-text-bottom" />
          {editorText.overflowWarning}
        </div>
      )}
    </div>
  )

  return (
    <>
      {props.toolbarHost ? createPortal(topToolbar, props.toolbarHost) : topToolbar}
      {props.overlayHost ? createPortal(overlay, props.overlayHost) : overlay}
      {editor.state.draft && editor.state.regions.length === 0 && (
        <div className="flex flex-col gap-2 border-t border-border bg-card px-3 py-2 text-xs text-foreground">
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">{editorText.titleLabel}</span>
            <input
              type="text"
              className="w-full rounded border border-border bg-muted px-2 py-1 text-xs text-foreground outline-none focus:border-primary"
              value={editor.state.draft.title}
              onChange={event => editor.apply({ kind: 'update-title', title: event.target.value })}
            />
          </label>
          {editor.state.draft.nodes.map(node => {
            if (
              node.kind === 'subtitle' ||
              node.kind === 'lead' ||
              node.kind === 'text' ||
              node.kind === 'source-note'
            ) {
              return (
                <textarea
                  key={node.id}
                  rows={2}
                  className="w-full rounded border border-border bg-muted p-1.5 text-xs text-foreground outline-none focus:border-primary"
                  value={node.text}
                  onChange={event =>
                    editor.apply({ kind: 'update-node-text', nodeId: node.id, text: event.target.value })
                  }
                />
              )
            }
            if (node.kind === 'bullets') {
              return (
                <textarea
                  key={node.id}
                  rows={Math.max(2, node.items.length)}
                  className="w-full rounded border border-border bg-muted p-1.5 text-xs text-foreground outline-none focus:border-primary"
                  value={node.items.join('\n')}
                  onChange={event => {
                    const items = event.target.value
                      .split('\n')
                      .map(line => line.trim())
                      .filter(Boolean)
                    if (items.length > 0) editor.apply({ kind: 'update-bullets', nodeId: node.id, items })
                  }}
                />
              )
            }
            return null
          })}
        </div>
      )}
      {notesOpen && (
        <label className="flex flex-col gap-1 border-t border-border bg-card px-3 py-2 text-xs text-foreground">
          <span className="text-muted-foreground">{editorText.notesLabel}</span>
          <textarea
            rows={2}
            className="w-full rounded border border-border bg-muted p-1.5 text-xs text-foreground outline-none focus:border-primary"
            placeholder={editorText.notesPlaceholder}
            value={editor.state.draft?.notes ?? ''}
            disabled={!editor.state.draft}
            onChange={event => {
              const value = event.target.value
              editor.apply(value.trim() ? { kind: 'update-notes', notes: value } : { kind: 'update-notes' })
            }}
          />
        </label>
      )}
    </>
  )
}

/**
 * The published deck of the open chat: a stage with the selected slide above a filmstrip of slide thumbnails, and a
 * presentation mode that fills the screen. The stage reads the deck model; the thumbnails read the same public routes.
 */
export function PublishedDeck(props: {
  readonly model: DeckModel
  readonly open: boolean
  readonly onClose: () => void
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly onToggleMark?: (region: MarkedSlideRegion) => void
}) {
  const { model } = props
  const state = useDeckModel(model)
  const designSystems = useDesignSystemList()
  const fontCss = useBrandFontCss(state.snapshot?.design?.brandAssets ?? [])
  const [designOutcome, setDesignOutcome] = useState<DesignOutcome | undefined>()
  const snapshot = state.snapshot
  const slides = snapshot?.slides ?? []
  const sessionId = snapshot?.sessionId
  const selectedIndex = slides.findIndex(slide => slide.slideId === state.selectedId)
  const selected = slides[selectedIndex]
  const chats = useLoadedChats()
  const deckTitle = chats.data?.find(chat => chat.sessionId === sessionId)?.title || chatListText.untitled
  const partOf = (design: NonNullable<typeof snapshot>['design'], index: number) => {
    const part = slidePartNumber(design ?? undefined, slides, index)
    return part === undefined ? {} : { part }
  }
  const chromeOf = (index: number): SlideChrome | undefined =>
    snapshot?.design
      ? {
          texts: slideChromeTexts(snapshot.design, slides, index, deckTitle),
          design: snapshot.design,
          layout: slides[index]?.layout,
          ...partOf(snapshot.design, index),
        }
      : undefined
  const { data: slideContent } = useSlideContent(sessionId, selected?.slideId, selected?.revision ?? 0)
  const editor = useDeckEditor(sessionId, snapshot?.version ?? 0, slideContent, {
    autoCommit: false,
    onSlideCommitted: result => model.applyCommittedSlide(result.version, result.slide),
    onDeckCommitted: result => model.applyCommittedDeck(result.deck),
  })
  const panel = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const [initialWidth] = useState(savedWidth)
  const [editingSessionId, setEditingSessionId] = useState<string | undefined>(undefined)
  if (editingSessionId !== undefined && (!props.open || (sessionId !== undefined && editingSessionId !== sessionId))) {
    setEditingSessionId(undefined)
  }
  const editMode = props.open && sessionId !== undefined && editingSessionId === sessionId
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null)
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null)
  const [draggedSlideId, setDraggedSlideId] = useState<string | undefined>(undefined)
  const [dropTargetId, setDropTargetId] = useState<string | undefined>(undefined)
  const reorderRef = useRef<((slideIds: readonly string[]) => void) | undefined>(undefined)
  const registerReorder = useCallback((handler: ((slideIds: readonly string[]) => void) | undefined) => {
    reorderRef.current = handler
  }, [])
  const [failure, setFailure] = useState<{ readonly state: DeckViewState; readonly text: string }>()
  const { previews, register } = useSlidePreviews(list, snapshot)

  const fitStage = useCallback(() => {
    const node = stage.current
    if (!node) return
    const scale = Math.min(node.clientWidth / slideWidth, node.clientHeight / slideHeight)
    if (scale > 0) node.style.setProperty('--slide-scale', String(scale))
  }, [])
  const presentation = usePresentation(panel, stage, model, fitStage)
  const { container, divider } = usePanelResizer({
    initial: initialWidth,
    save: saveWidth,
    valueText: deckText.resizer.value,
  })

  const rescale = useCallback(() => {
    const node = list.current
    // offsetWidth ignores the entrance transform that the motion layer puts on a new thumbnail.
    const width = node?.querySelector<HTMLElement>('.thumbnail')?.offsetWidth
    if (node && width) node.style.setProperty('--preview-scale', String(width / slideWidth))
  }, [])

  useEffect(() => {
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(() => {
      fitStage()
      rescale()
    })
    if (stage.current) observer.observe(stage.current)
    if (list.current) observer.observe(list.current)
    return () => observer.disconnect()
  }, [fitStage, rescale])

  useLayoutEffect(rescale)

  // A new chat starts the filmstrip at its start.
  useLayoutEffect(() => {
    const node = list.current
    if (!node || sessionId === undefined) return
    node.scrollTop = 0
    node.scrollLeft = 0
  }, [sessionId])

  // A new selection, also the first selection of another chat, scrolls its button into view.
  const selectedId = state.selectedId
  const selection = sessionId && selectedId ? `${sessionId}/${selectedId}` : undefined
  useEffect(() => {
    if (!selection) return
    const id = selection.slice(selection.indexOf('/') + 1)
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    list.current
      ?.querySelector<HTMLElement>(`[data-slide-id="${id}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [selection])

  const published = slides.filter(slide => slide.status === 'published').length
  const generation = snapshot?.generation
  const html = snapshot ? state.html : undefined
  const preview = snapshot ? state.preview : undefined
  const hasSlide = preview !== undefined || html !== undefined
  const caption = !snapshot
    ? text.loading
    : selected
      ? text.caption(
          selected.order + 1,
          slides.length,
          text.slideState(selected.status === 'pending', selected.revision),
        )
      : text.noDeck
  const notice = failure?.state === state ? failure.text : text.connection[state.connection]
  const present = () => presentation.toggle().catch(() => setFailure({ state, text: text.noFullscreen }))
  return (
    <aside ref={container} className="deck-sidebar published-deck-sidebar" hidden={!props.open}>
      <section
        ref={panel}
        className="deck-panel"
        aria-label={text.label}
        tabIndex={-1}
        data-presenting={String(presentation.presenting)}
        data-idle={String(presentation.idle)}
      >
        <header>
          <div className="deck-heading">
            <h2>{text.title}</h2>
            <small
              className="deck-progress"
              aria-live="polite"
              title={
                generation
                  ? text.design(
                      (snapshot?.design ?? generation.design).template.id,
                      designSystemName((snapshot?.design ?? generation.design).designSystem.id, designSystems),
                      generation.formatLocked,
                    )
                  : ''
              }
            >
              {text.progress(published, slides.length, generation ? text.generation[generation.state] : '')}
            </small>
          </div>
          <div className="deck-actions">
            {snapshot && (
              <DeckDesignPicker
                sessionId={snapshot.sessionId}
                version={snapshot.version}
                design={snapshot.design}
                ready={generation?.state === 'generated' && slides.every(slide => slide.status === 'published')}
                disabled={editMode}
                onApplied={deck => model.applyCommittedDeck(deck)}
                onOutcome={setDesignOutcome}
              />
            )}
            <Button
              variant="ghost"
              type="button"
              className="deck-edit-toggle"
              disabled={!selected || selected.status !== 'published'}
              aria-pressed={editMode ? 'true' : 'false'}
              onClick={() => setEditingSessionId(current => (current === sessionId ? undefined : sessionId))}
            >
              {editMode ? editorText.viewMode : editorText.editMode}
            </Button>
            <Button
              variant="primary"
              type="button"
              className="deck-present"
              disabled={!slides.length}
              onClick={() => void present()}
            >
              {text.present}
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                setEditingSessionId(undefined)
                props.onClose()
              }}
            >
              {text.close}
            </Button>
          </div>
        </header>
        {designOutcome && <DeckDesignNotice outcome={designOutcome} onDismiss={() => setDesignOutcome(undefined)} />}
        <p
          className="deck-connection"
          role="status"
          hidden={!snapshot || (state.connection === 'live' && failure?.state !== state)}
        >
          {snapshot ? notice : ''}
        </p>
        <div className="deck-workspace">
          <div className="deck-viewer">
            <div ref={setToolbarHost} className="flex-none" />
            <div ref={stage} className="deck-stage">
              <SlideFrame
                title={text.frame}
                html={html}
                preview={preview}
                fontCss={fontCss}
                chrome={chromeOf(selectedIndex)}
                hidden={!hasSlide}
                interactive={!editMode}
              />
              <div className="deck-placeholder" role="status" hidden={hasSlide}>
                {placeholderText(state, selected?.status === 'pending')}
              </div>
              <div ref={setOverlayHost} className="pointer-events-none absolute inset-0 z-10" />
            </div>
            {editMode && sessionId && snapshot && selected && selected.status === 'published' && (
              <PublishedDeckEditor
                editor={editor}
                toolbarHost={toolbarHost}
                overlayHost={overlayHost}
                slides={slides}
                selected={selected}
                selectedIndex={selectedIndex}
                {...(props.markedRegions ? { markedRegions: props.markedRegions } : {})}
                {...(props.onToggleMark ? { onToggleMark: props.onToggleMark } : {})}
                onRegisterReorder={registerReorder}
              />
            )}
            <nav className="deck-controls" aria-label={text.navigation}>
              <Button
                variant="ghost"
                type="button"
                className="deck-prev"
                size="icon"
                aria-label={text.previous}
                disabled={selectedIndex <= 0}
                onClick={() => model.navigate(-1)}
              >
                <ChevronLeft size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
              </Button>
              <span className="deck-counter" aria-hidden="true">
                {text.position(selectedIndex + 1, slides.length)}
              </span>
              <Button
                variant="ghost"
                type="button"
                className="deck-next"
                size="icon"
                aria-label={text.next}
                disabled={selectedIndex < 0 || selectedIndex >= slides.length - 1}
                onClick={() => model.navigate(1)}
              >
                <ChevronRight size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
              </Button>
              <span className="deck-divider" aria-hidden="true" />
              <Button
                variant="ghost"
                type="button"
                className="deck-restart"
                title={text.restartTitle}
                disabled={selectedIndex <= 0}
                onClick={() => model.go(0)}
              >
                <RotateCcw size={14} strokeWidth={1.75} aria-hidden />
                {text.restart}
                <kbd aria-hidden="true">{text.restartKey}</kbd>
              </Button>
              <Button
                variant="ghost"
                type="button"
                className="deck-exit"
                hidden={!presentation.presenting}
                onClick={() => {
                  document.exitFullscreen().catch(() => {})
                }}
              >
                <Minimize size={14} strokeWidth={1.75} aria-hidden />
                {text.exit}
              </Button>
              <p className="slide-caption" aria-live="polite">
                {caption}
              </p>
            </nav>
          </div>
          <nav ref={list} className="deck-slide-list" aria-label={text.slides}>
            {slides.map((slide, index) => (
              <SlideButton
                key={slide.slideId}
                slide={slide}
                selected={slide.slideId === selectedId}
                preview={previews.get(slide.slideId)}
                fontCss={fontCss}
                chrome={chromeOf(index)}
                draggable={editMode && slides.length > 1}
                dragging={draggedSlideId === slide.slideId}
                dropTarget={dropTargetId === slide.slideId && draggedSlideId !== slide.slideId}
                register={register}
                onSelect={slideId => model.select(slideId)}
                onDragStart={slideId => setDraggedSlideId(slideId)}
                onDragOver={slideId => {
                  if (draggedSlideId && draggedSlideId !== slideId) setDropTargetId(slideId)
                }}
                onDragLeave={slideId => {
                  if (dropTargetId === slideId) setDropTargetId(undefined)
                }}
                onDrop={targetSlideId => {
                  const sourceSlideId = draggedSlideId
                  setDraggedSlideId(undefined)
                  setDropTargetId(undefined)
                  if (!sourceSlideId || sourceSlideId === targetSlideId) return
                  const ids = slides.map(item => item.slideId)
                  const from = ids.indexOf(sourceSlideId)
                  const to = ids.indexOf(targetSlideId)
                  if (from === -1 || to === -1) return
                  const [moved] = ids.splice(from, 1)
                  if (!moved) return
                  ids.splice(to, 0, moved)
                  reorderRef.current?.(ids)
                }}
                onDragEnd={() => {
                  setDraggedSlideId(undefined)
                  setDropTargetId(undefined)
                }}
              />
            ))}
          </nav>
        </div>
      </section>
      <div
        ref={divider}
        className="deck-resizer"
        role="separator"
        aria-label={deckText.resizer.label}
        aria-orientation="vertical"
        title={deckText.resizer.title}
      />
    </aside>
  )
}
