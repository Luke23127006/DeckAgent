import type {
  DeckEditOperation,
  DeckEditResult,
  MarkedSlideRegion,
  SlideContent,
  SlideEditOperation,
  SlideEditResult,
} from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiClientError } from '../api/client.ts'
import { deckKeys, editDeck, editSlide, readSlide } from '../api/deck.ts'
import {
  applyLocalEdit,
  beginCommitBatch,
  createEditorState,
  failCommitBatch,
  redoEdit,
  resolveCommitBatch,
  shouldIgnoreDeckNotice,
  toggleMarkedRegion,
  undoEdit,
} from '../editor/index.ts'
import type { EditorState } from '../editor/index.ts'

const TEXT_DEBOUNCE_MS = 500

export interface UseDeckEditorOptions {
  readonly debounceMs?: number
  readonly autoCommit?: boolean
  readonly onSlideCommitted?: (result: SlideEditResult) => void
  readonly onDeckCommitted?: (result: DeckEditResult) => void
}

function isImmediateOperation(op: SlideEditOperation): boolean {
  return (
    op.kind === 'change-layout' || op.kind === 'insert-node' || op.kind === 'remove-node' || op.kind === 'reorder-nodes'
  )
}

function nextEditId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `edit-${crypto.randomUUID()}`
  }
  return `edit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function extractErrorCode(error: unknown): string {
  if (error instanceof ApiClientError) return error.code
  if (error instanceof Error && error.message) return error.message
  return 'HOST_REQUEST_FAILED'
}

export function useSlideContent(sessionId: string | undefined, slideId: string | undefined, revision: number) {
  return useQuery({
    queryKey: deckKeys.slide(sessionId ?? '', slideId ?? '', revision),
    queryFn: ({ signal }) => readSlide(sessionId!, slideId!, revision, signal),
    enabled: Boolean(sessionId && slideId && revision > 0),
    staleTime: Number.POSITIVE_INFINITY,
  })
}

export function useDeckEditor(
  sessionId: string | undefined,
  version: number,
  slide: SlideContent | undefined,
  options: UseDeckEditorOptions = {},
) {
  const debounceMs = options.debounceMs ?? TEXT_DEBOUNCE_MS
  const autoCommit = options.autoCommit ?? true
  const queryClient = useQueryClient()
  const emptySlide: SlideContent = slide ?? {
    sessionId: sessionId ?? '',
    slideId: '',
    revision: 0,
    html: '',
  }

  const [state, setState] = useState<EditorState>(() => createEditorState(version, emptySlide))
  const [savedDraft, setSavedDraft] = useState(() => slide?.document)
  const stateRef = useRef<EditorState>(state)
  const lastSavedSlideRef = useRef<SlideContent>(emptySlide)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const optionsRef = useRef(options)

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  const updateState = useCallback((updater: (prev: EditorState) => EditorState): EditorState => {
    const next = updater(stateRef.current)
    stateRef.current = next
    setState(next)
    return next
  }, [])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current)
      timerRef.current = undefined
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  // Sync editor state when switching slides or receiving a newer external slide revision while clean.
  const slideId = slide?.slideId
  const slideRevision = slide?.revision ?? 0
  useEffect(() => {
    if (!slide || !slideId) return
    const current = stateRef.current
    if (current.slideId !== slideId) {
      clearTimer()
      lastSavedSlideRef.current = slide
      setSavedDraft(slide.document)
      updateState(() => createEditorState(version, slide))
      return
    }
    if (
      current.inFlight === undefined &&
      current.pendingOps.length === 0 &&
      (slideRevision > current.baseRevision || version > current.baseVersion)
    ) {
      lastSavedSlideRef.current = slide
      setSavedDraft(slide.document)
      updateState(prev => ({
        ...createEditorState(version, slide),
        markedRegions: prev.markedRegions,
        lastCommittedVersion: Math.max(prev.lastCommittedVersion, version),
      }))
    }
  }, [clearTimer, slide, slideId, slideRevision, updateState, version])

  const slideMutation = useMutation({
    mutationFn: (payload: {
      readonly sessionId: string
      readonly slideId: string
      readonly body: {
        readonly editId: string
        readonly expectedVersion: number
        readonly expectedRevision: number
        readonly operations: readonly SlideEditOperation[]
      }
    }) => editSlide(payload.sessionId, payload.slideId, payload.body),
  })

  const deckMutation = useMutation({
    mutationFn: (payload: {
      readonly sessionId: string
      readonly body: {
        readonly editId: string
        readonly expectedVersion: number
        readonly operations: readonly DeckEditOperation[]
      }
    }) => editDeck(payload.sessionId, payload.body),
  })

  const flushRef = useRef<() => Promise<void>>(async () => {})

  const flush = useCallback(async () => {
    clearTimer()
    if (!sessionId) return
    const current = stateRef.current
    if (!current.slideId || current.inFlight !== undefined || current.pendingOps.length === 0) return

    const started = beginCommitBatch(current, nextEditId())
    if (!started.batch) return
    stateRef.current = started.state
    setState(started.state)

    try {
      const result = await slideMutation.mutateAsync({
        sessionId,
        slideId: current.slideId,
        body: started.batch,
      })
      queryClient.setQueryData(deckKeys.slide(sessionId, result.slide.slideId, result.slide.revision), result.slide)
      lastSavedSlideRef.current = result.slide
      setSavedDraft(result.slide.document)
      const resolved = updateState(prev => resolveCommitBatch(prev, result.version, result.slide))
      optionsRef.current.onSlideCommitted?.(result)
      if (autoCommit && resolved.pendingOps.length > 0) {
        void flushRef.current()
      }
    } catch (error) {
      const code = extractErrorCode(error)
      updateState(prev => failCommitBatch(prev, code))
    }
  }, [autoCommit, clearTimer, queryClient, sessionId, slideMutation, updateState])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  const scheduleFlush = useCallback(() => {
    clearTimer()
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      void flushRef.current()
    }, debounceMs)
  }, [clearTimer, debounceMs])

  const apply = useCallback(
    (op: SlideEditOperation, immediate = false) => {
      const next = updateState(prev => applyLocalEdit(prev, op))
      if (next.pendingOps.length === 0 || !autoCommit) return
      if (immediate || isImmediateOperation(op)) {
        void flushRef.current()
      } else {
        scheduleFlush()
      }
    },
    [autoCommit, scheduleFlush, updateState],
  )

  const undo = useCallback(() => {
    const next = updateState(prev => undoEdit(prev))
    if (autoCommit && next.pendingOps.length > 0) scheduleFlush()
  }, [autoCommit, scheduleFlush, updateState])

  const redo = useCallback(() => {
    const next = updateState(prev => redoEdit(prev))
    if (autoCommit && next.pendingOps.length > 0) scheduleFlush()
  }, [autoCommit, scheduleFlush, updateState])

  const discard = useCallback(() => {
    clearTimer()
    const base = lastSavedSlideRef.current
    updateState(prev => ({
      ...createEditorState(prev.baseVersion, base),
      baseRevision: prev.baseRevision,
      lastCommittedVersion: prev.lastCommittedVersion,
      markedRegions: prev.markedRegions,
    }))
  }, [clearTimer, updateState])

  const retry = useCallback(async () => {
    await flushRef.current()
  }, [])

  const toggleMark = useCallback(
    (region: MarkedSlideRegion) => {
      updateState(prev => toggleMarkedRegion(prev, region))
    },
    [updateState],
  )

  const applyDeckEdit = useCallback(
    async (operations: readonly DeckEditOperation[]) => {
      if (!sessionId || operations.length === 0) return undefined
      await flushRef.current()
      const result = await deckMutation.mutateAsync({
        sessionId,
        body: {
          editId: nextEditId(),
          expectedVersion: stateRef.current.baseVersion,
          operations,
        },
      })
      queryClient.setQueryData(deckKeys.deck(sessionId), result.deck)
      updateState(prev => ({
        ...prev,
        baseVersion: result.deck.version,
        lastCommittedVersion: Math.max(prev.lastCommittedVersion, result.deck.version),
      }))
      optionsRef.current.onDeckCommitted?.(result)
      return result
    },
    [deckMutation, queryClient, sessionId, updateState],
  )

  const shouldIgnoreNotice = useCallback(
    (noticeVersion: number) => shouldIgnoreDeckNotice(stateRef.current, noticeVersion),
    [],
  )

  return {
    state,
    savedDraft,
    isDirty: state.pendingOps.length > 0,
    isSaving: state.inFlight !== undefined || slideMutation.isPending || deckMutation.isPending,
    canUndo: state.undoStack.length > 0,
    canRedo: state.redoStack.length > 0,
    apply,
    flush,
    discard,
    retry,
    undo,
    redo,
    toggleMark,
    applyDeckEdit,
    shouldIgnoreNotice,
  }
}
