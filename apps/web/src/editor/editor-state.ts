import type {
  EditableRegion,
  FormatEditCapabilities,
  LayoutWarning,
  MarkedSlideRegion,
  SlideContent,
  SlideDocument,
  SlideEditOperation,
} from '@deckagent/host-contracts'

export interface CommitBatch {
  readonly editId: string
  readonly expectedVersion: number
  readonly expectedRevision: number
  readonly operations: readonly SlideEditOperation[]
}

export interface EditorHistoryEntry {
  readonly before: SlideDocument
  readonly after: SlideDocument
  readonly op: SlideEditOperation
  readonly inverseOp: SlideEditOperation | undefined
}

export interface EditorState {
  readonly slideId: string
  readonly baseVersion: number
  readonly baseRevision: number
  readonly lastCommittedVersion: number
  readonly draft: SlideDocument | undefined
  readonly regions: readonly EditableRegion[]
  readonly warnings: readonly LayoutWarning[]
  readonly capabilities: FormatEditCapabilities | undefined
  readonly undoStack: readonly EditorHistoryEntry[]
  readonly redoStack: readonly EditorHistoryEntry[]
  readonly inFlight: CommitBatch | undefined
  readonly retryBatch: CommitBatch | undefined
  readonly pendingOps: readonly SlideEditOperation[]
  readonly markedRegions: readonly MarkedSlideRegion[]
  readonly lastErrorCode: string | undefined
}

export function createEditorState(version: number, slide: SlideContent): EditorState {
  return {
    slideId: slide.slideId,
    baseVersion: version,
    baseRevision: slide.revision,
    lastCommittedVersion: version,
    draft: slide.document,
    regions: slide.regions ?? [],
    warnings: slide.layoutWarnings ?? [],
    capabilities: slide.capabilities,
    undoStack: [],
    redoStack: [],
    inFlight: undefined,
    retryBatch: undefined,
    pendingOps: [],
    markedRegions: [],
    lastErrorCode: undefined,
  }
}
