export { clampBoxOverride, moveBoxOverride, resizeBoxOverride } from './box-geometry.ts'
export type { ResizeGrip } from './box-geometry.ts'
export { createEditorState } from './editor-state.ts'
export type { CommitBatch, EditorHistoryEntry, EditorState } from './editor-state.ts'
export { applyLocalEdit, applyOperationToDocument, redoEdit, toggleMarkedRegion, undoEdit } from './editor-commands.ts'
export { hitTestRegion } from './hit-test.ts'

export {
  beginCommitBatch,
  coalesceOperations,
  failCommitBatch,
  resolveCommitBatch,
  shouldIgnoreDeckNotice,
} from './commit-queue.ts'
