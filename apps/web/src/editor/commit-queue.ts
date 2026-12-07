import type { SlideContent, SlideEditOperation } from '@deckagent/host-contracts'
import { applyOperationToDocument } from './editor-commands.ts'
import type { CommitBatch, EditorState } from './editor-state.ts'

function coalesceKey(op: SlideEditOperation): string | undefined {
  switch (op.kind) {
    case 'update-title':
      return 'title'
    case 'update-notes':
      return 'notes'
    case 'change-layout':
      return 'layout'
    case 'reorder-nodes':
      return 'reorder'
    case 'update-node-text':
    case 'update-bullets':
    case 'update-columns':
    case 'update-metrics':
    case 'update-image-caption':
    case 'update-node-style':
    case 'update-node-box':
      return `${op.kind}:${op.nodeId}`
    case 'insert-node':
    case 'remove-node':
      return undefined
  }
}

/** Coalesces repeated updates targeting the same field or node without crossing structural barriers. */
export function coalesceOperations(ops: readonly SlideEditOperation[]): readonly SlideEditOperation[] {
  const result: SlideEditOperation[] = []
  const indexByKey = new Map<string, number>()

  for (const op of ops) {
    const key = coalesceKey(op)
    if (key === undefined) {
      result.push(op)
      indexByKey.clear()
      continue
    }

    const existingIndex = indexByKey.get(key)
    if (existingIndex !== undefined) {
      result[existingIndex] = op
    } else {
      indexByKey.set(key, result.length)
      result.push(op)
    }
  }

  return result
}

export function beginCommitBatch(
  state: EditorState,
  editId: string,
): { readonly state: EditorState; readonly batch?: CommitBatch } {
  if (state.inFlight !== undefined) return { state }
  const operations = coalesceOperations(state.pendingOps)
  if (operations.length === 0) return { state }

  const batch: CommitBatch = state.retryBatch ?? {
    editId,
    expectedVersion: state.baseVersion,
    expectedRevision: state.baseRevision,
    operations,
  }

  return {
    state: {
      ...state,
      inFlight: batch,
      retryBatch: undefined,
      pendingOps: state.retryBatch ? state.pendingOps.slice(batch.operations.length) : [],
      lastErrorCode: undefined,
    },
    batch,
  }
}

export function resolveCommitBatch(state: EditorState, version: number, slide: SlideContent): EditorState {
  let nextDraft = slide.document ?? state.draft
  if (nextDraft && state.pendingOps.length > 0) {
    for (const op of state.pendingOps) {
      nextDraft = applyOperationToDocument(nextDraft, op)
    }
  }

  return {
    ...state,
    baseVersion: version,
    baseRevision: slide.revision,
    lastCommittedVersion: Math.max(state.lastCommittedVersion, version),
    draft: nextDraft,
    regions: slide.regions ?? state.regions,
    warnings: slide.layoutWarnings ?? [],
    capabilities: slide.capabilities ?? state.capabilities,
    inFlight: undefined,
    retryBatch: undefined,
    lastErrorCode: undefined,
  }
}

export function failCommitBatch(state: EditorState, errorCode: string): EditorState {
  if (!state.inFlight) {
    return { ...state, lastErrorCode: errorCode }
  }

  const mergedPending = [...state.inFlight.operations, ...state.pendingOps]
  return {
    ...state,
    inFlight: undefined,
    retryBatch: state.inFlight,
    pendingOps: mergedPending,
    lastErrorCode: errorCode,
  }
}

export function shouldIgnoreDeckNotice(state: EditorState, noticeVersion: number): boolean {
  return noticeVersion <= state.lastCommittedVersion
}
