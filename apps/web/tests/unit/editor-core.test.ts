/**
 * Tests: Pure TypeScript Browser editor core (`EditorState`, local edit commands, Undo/Redo,
 * operation coalescing, single-flight commit queue with draft preservation on failure, SSE
 * notice deduplication, 1280x720 region hit-testing, and `FR-131` marked regions).
 *
 * Environment: Vitest (pure TypeScript, no DOM or network).
 * Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts`
 * Expected values source: `docs/build/direct-edit/plan/task-07-build-browser-editor-core-and-commit-queue.md`.
 */
import type { SlideContent } from '@deckagent/host-contracts'
import { describe, expect, it } from 'vitest'
import {
  applyLocalEdit,
  beginCommitBatch,
  clampBoxOverride,
  coalesceOperations,
  createEditorState,
  failCommitBatch,
  hitTestRegion,
  moveBoxOverride,
  redoEdit,
  resizeBoxOverride,
  resolveCommitBatch,
  shouldIgnoreDeckNotice,
  toggleMarkedRegion,
  undoEdit,
} from '../../src/editor/index.ts'

const baseSlide: SlideContent = {
  sessionId: 'chat-1',
  slideId: 's1',
  revision: 1,
  html: '<h1>Hello</h1>',
  document: {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Hello',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Body' }],
    provenance: [],
  },
  regions: [
    { nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } },
    { nodeId: 'n1', bounds: { x: 64, y: 160, width: 1152, height: 200 } },
    { nodeId: 'n1', subPath: 'items.0', bounds: { x: 80, y: 180, width: 400, height: 40 } },
  ],
}

describe('editor core', () => {
  it('coalesces edits, preserves draft on failure, and deduplicates SSE notices', () => {
    let state = createEditorState(2, baseSlide)
    state = applyLocalEdit(state, { kind: 'update-title', title: 'H' })
    state = applyLocalEdit(state, { kind: 'update-title', title: 'Hi' })
    expect(state.draft?.title).toBe('Hi')
    expect(coalesceOperations(state.pendingOps)).toEqual([{ kind: 'update-title', title: 'Hi' }])

    state = undoEdit(state)
    expect(state.draft?.title).toBe('H')
    state = redoEdit(state)
    expect(state.draft?.title).toBe('Hi')

    const started = beginCommitBatch(state, 'edit-1')
    expect(started.batch?.expectedVersion).toBe(2)
    expect(started.batch?.expectedRevision).toBe(1)
    expect(started.batch?.operations).toEqual([{ kind: 'update-title', title: 'Hi' }])

    // Single-flight guard: second beginCommitBatch while inFlight returns no batch.
    const blocked = beginCommitBatch(started.state, 'edit-blocked')
    expect(blocked.batch).toBeUndefined()

    const failed = failCommitBatch(started.state, 'SESSION_BUSY')
    expect(failed.draft?.title).toBe('Hi')
    expect(failed.pendingOps.length).toBe(1)
    expect(failed.lastErrorCode).toBe('SESSION_BUSY')

    const restarted = beginCommitBatch(failed, 'edit-2')
    expect(restarted.batch?.editId).toBe('edit-1')
    const committed = resolveCommitBatch(restarted.state, 3, {
      ...baseSlide,
      revision: 2,
      ...(restarted.state.draft ? { document: restarted.state.draft } : {}),
    })
    expect(shouldIgnoreDeckNotice(committed, 3)).toBe(true)
    expect(shouldIgnoreDeckNotice(committed, 4)).toBe(false)
  })

  it('keeps edits queued while a commit is in flight and handles all local operations', () => {
    let state = createEditorState(2, baseSlide)
    state = applyLocalEdit(state, { kind: 'update-title', title: 'First' })
    const started = beginCommitBatch(state, 'edit-1')

    // User types while edit-1 is in flight.
    const duringFlight = applyLocalEdit(started.state, { kind: 'update-node-text', nodeId: 'n1', text: 'Next body' })
    expect(duringFlight.draft?.title).toBe('First')
    const n1During = duringFlight.draft?.nodes[0]
    expect(n1During?.kind === 'text' ? n1During.text : '').toBe('Next body')

    // Server resolves edit-1 with old body; local draft must keep the queued in-flight edit!
    const afterResolve = resolveCommitBatch(duringFlight, 3, {
      ...baseSlide,
      revision: 2,
      document: {
        ...baseSlide.document!,
        title: 'First',
      },
    })
    expect(afterResolve.baseVersion).toBe(3)
    expect(afterResolve.baseRevision).toBe(2)
    expect(afterResolve.pendingOps).toHaveLength(1)
    const n1After = afterResolve.draft?.nodes[0]
    expect(n1After?.kind === 'text' ? n1After.text : '').toBe('Next body')
  })

  it('hit-tests normalized 1280x720 regions with smallest-area priority and toggles FR-131 marked regions', () => {
    expect(hitTestRegion(baseSlide.regions ?? [], 100, 60)?.nodeId).toBe('__title')
    // Inside nested items.0 region: smallest-area subPath wins over parent n1.
    const nested = hitTestRegion(baseSlide.regions ?? [], 100, 190)
    expect(nested?.nodeId).toBe('n1')
    expect(nested?.subPath).toBe('items.0')
    // Outside nested items.0 but inside parent n1: parent wins.
    const parentOnly = hitTestRegion(baseSlide.regions ?? [], 700, 300)
    expect(parentOnly?.nodeId).toBe('n1')
    expect(parentOnly?.subPath).toBeUndefined()
    expect(hitTestRegion(baseSlide.regions ?? [], 10, 10)).toBeUndefined()

    let state = createEditorState(2, baseSlide)
    state = toggleMarkedRegion(state, { slideId: 's1', nodeId: 'n1', label: 'Body' })
    expect(state.markedRegions).toHaveLength(1)
    state = toggleMarkedRegion(state, { slideId: 's1', nodeId: 'n1', label: 'Body' })
    expect(state.markedRegions).toHaveLength(0)
  })

  it('applies, undoes, redoes, and coalesces update-node-style edits on title and nodes', () => {
    let state = createEditorState(1, baseSlide)
    state = applyLocalEdit(state, {
      kind: 'update-node-style',
      nodeId: '__title',
      styleOverrides: { color: '#dc2626' },
    })
    state = applyLocalEdit(state, {
      kind: 'update-node-style',
      nodeId: '__title',
      styleOverrides: { color: '#2563eb', fontWeight: 'bold' },
    })
    state = applyLocalEdit(state, {
      kind: 'update-node-style',
      nodeId: 'n1',
      styleOverrides: { textAlign: 'center', fontStyle: 'italic' },
    })

    expect(state.draft?.titleStyleOverrides).toEqual({ color: '#2563eb', fontWeight: 'bold' })
    expect(state.draft?.nodes[0]?.styleOverrides).toEqual({ textAlign: 'center', fontStyle: 'italic' })

    const coalesced = coalesceOperations(state.pendingOps)
    expect(coalesced).toEqual([
      { kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#2563eb', fontWeight: 'bold' } },
      { kind: 'update-node-style', nodeId: 'n1', styleOverrides: { textAlign: 'center', fontStyle: 'italic' } },
    ])

    state = undoEdit(state)
    expect(state.draft?.nodes[0]?.styleOverrides).toBeUndefined()
    state = undoEdit(state)
    expect(state.draft?.titleStyleOverrides).toEqual({ color: '#dc2626' })
    state = redoEdit(state)
    expect(state.draft?.titleStyleOverrides).toEqual({ color: '#2563eb', fontWeight: 'bold' })
  })

  it('clamps, moves, resizes, undoes, redoes, and coalesces update-node-box edits', () => {
    expect(clampBoxOverride({ x: -20, y: 700, width: 20, height: 10 })).toEqual({
      x: 0,
      y: 696,
      width: 48,
      height: 24,
    })
    expect(clampBoxOverride({ x: 64, y: 48, width: 579.01, height: 64.2 })).toEqual({
      x: 64,
      y: 48,
      width: 580,
      height: 65,
    })
    expect(moveBoxOverride({ x: 100, y: 100, width: 300, height: 120 }, 1500, -200)).toEqual({
      x: 980,
      y: 0,
      width: 300,
      height: 120,
    })
    expect(resizeBoxOverride({ x: 200, y: 150, width: 200, height: 100 }, 'nw', 300, 200)).toEqual({
      x: 352,
      y: 226,
      width: 48,
      height: 24,
    })
    expect(resizeBoxOverride({ x: 200, y: 150, width: 200, height: 100 }, 'se', 1200, 900)).toEqual({
      x: 200,
      y: 150,
      width: 1080,
      height: 570,
    })

    let state = createEditorState(1, baseSlide)
    state = applyLocalEdit(state, {
      kind: 'update-node-box',
      nodeId: '__title',
      boxOverride: { x: 80, y: 40, width: 600, height: 80 },
    })
    state = applyLocalEdit(state, {
      kind: 'update-node-box',
      nodeId: '__title',
      boxOverride: { x: 120, y: 60, width: 600, height: 80 },
    })
    state = applyLocalEdit(state, {
      kind: 'update-node-box',
      nodeId: 'n1',
      boxOverride: { x: 90, y: 200, width: 480, height: 180 },
    })

    expect(state.draft?.titleBoxOverride).toEqual({ x: 120, y: 60, width: 600, height: 80 })
    expect(state.draft?.nodes[0]?.boxOverride).toEqual({ x: 90, y: 200, width: 480, height: 180 })
    expect(coalesceOperations(state.pendingOps)).toEqual([
      { kind: 'update-node-box', nodeId: '__title', boxOverride: { x: 120, y: 60, width: 600, height: 80 } },
      { kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 90, y: 200, width: 480, height: 180 } },
    ])

    const relayout = applyLocalEdit(state, { kind: 'change-layout', layoutIntent: 'two-column' })
    expect(relayout.draft?.titleBoxOverride).toBeUndefined()
    expect(relayout.draft?.nodes[0]?.boxOverride).toBeUndefined()

    state = undoEdit(state)
    expect(state.draft?.nodes[0]?.boxOverride).toBeUndefined()
    state = undoEdit(state)
    expect(state.draft?.titleBoxOverride).toEqual({ x: 80, y: 40, width: 600, height: 80 })
    state = redoEdit(state)
    expect(state.draft?.titleBoxOverride).toEqual({ x: 120, y: 60, width: 600, height: 80 })
  })
})
