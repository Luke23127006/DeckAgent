# Task 7: Build Browser editor core and commit queue

Read this file to learn the steps of Task 7, which builds the pure TypeScript `apps/web/src/editor/` core and commit queue.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `docs/build/direct-edit/performance-budget.md`
- `packages/host/contracts/src/deck.ts`
- `packages/host/contracts/src/direct-edit-validation.ts`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Create: `apps/web/src/editor/editor-state.ts`
- Create: `apps/web/src/editor/editor-commands.ts`
- Create: `apps/web/src/editor/hit-test.ts`
- Create: `apps/web/src/editor/commit-queue.ts`
- Create: `apps/web/src/editor/index.ts`
- Test: `apps/web/tests/editor-core.test.ts`

**Interfaces:**
- Uses: `SlideContent`, `SlideDocument`, `SlideEditOperation`, `EditableRegion`, `LayoutWarning`, `FormatEditCapabilities`, `MarkedSlideRegion` from `@deckagent/host-contracts`.
- Produces:
  - `apps/web/src/editor/index.ts`: `EditorState`, `createEditorState(version: number, slide: SlideContent): EditorState`, `applyLocalEdit(state: EditorState, op: SlideEditOperation): EditorState`, `undoEdit(state: EditorState): EditorState`, `redoEdit(state: EditorState): EditorState`, `coalesceOperations(ops: readonly SlideEditOperation[]): readonly SlideEditOperation[]`, `hitTestRegion(regions: readonly EditableRegion[], x: number, y: number): EditableRegion | undefined`, `toggleMarkedRegion(state: EditorState, region: MarkedSlideRegion): EditorState`, `beginCommitBatch(state: EditorState, editId: string): { readonly state: EditorState; readonly batch?: CommitBatch }`, `resolveCommitBatch(state: EditorState, version: number, slide: SlideContent): EditorState`, `failCommitBatch(state: EditorState, errorCode: string): EditorState`, `shouldIgnoreDeckNotice(state: EditorState, noticeVersion: number): boolean`.

**STOP when:** `oxlint` reports any React, TanStack Query, DOM, `api/`, or non-contracts import inside `apps/web/src/editor/`.

**Forbidden:** Do not import `react`, `react-dom`, `@tanstack/*`, `../api/`, `../hooks/`, `../components/`, or `node:*` in `apps/web/src/editor/`.

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/editor-core.test.ts` with a header comment following `docs/conventions/testware.md`:

```ts
import type { SlideContent } from '@deckagent/host-contracts'
import { describe, expect, it } from 'vitest'
import {
  applyLocalEdit,
  beginCommitBatch,
  coalesceOperations,
  createEditorState,
  failCommitBatch,
  hitTestRegion,
  redoEdit,
  resolveCommitBatch,
  shouldIgnoreDeckNotice,
  toggleMarkedRegion,
  undoEdit,
} from '../src/editor/index.ts'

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

    const failed = failCommitBatch(started.state, 'SESSION_BUSY')
    expect(failed.draft?.title).toBe('Hi')
    expect(failed.pendingOps.length).toBe(1)
    expect(failed.lastErrorCode).toBe('SESSION_BUSY')

    const restarted = beginCommitBatch(failed, 'edit-2')
    const committed = resolveCommitBatch(restarted.state, 3, { ...baseSlide, revision: 2, document: restarted.state.draft })
    expect(shouldIgnoreDeckNotice(committed, 3)).toBe(true)
    expect(shouldIgnoreDeckNotice(committed, 4)).toBe(false)
  })

  it('hit-tests normalized 1280x720 regions and toggles FR-131 marked regions', () => {
    expect(hitTestRegion(baseSlide.regions ?? [], 100, 60)?.nodeId).toBe('__title')
    expect(hitTestRegion(baseSlide.regions ?? [], 100, 200)?.nodeId).toBe('n1')
    expect(hitTestRegion(baseSlide.regions ?? [], 10, 10)).toBeUndefined()

    let state = createEditorState(2, baseSlide)
    state = toggleMarkedRegion(state, { slideId: 's1', nodeId: 'n1', label: 'Body' })
    expect(state.markedRegions).toHaveLength(1)
    state = toggleMarkedRegion(state, { slideId: 's1', nodeId: 'n1', label: 'Body' })
    expect(state.markedRegions).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts`
Expected: FAIL. The output reports that `../src/editor/index.ts` does not exist.

- [ ] **Step 3: Implement `apps/web/src/editor/` modules**

1. Create `apps/web/src/editor/editor-state.ts` defining immutable `EditorState` (`baseVersion`, `baseRevision`, `lastCommittedVersion`, `draft`, `regions`, `warnings`, `capabilities`, `undoStack`, `redoStack`, `inFlight`, `pendingOps`, `markedRegions`, `lastErrorCode`) and `createEditorState`.
2. Create `apps/web/src/editor/editor-commands.ts` implementing pure `applyLocalEdit`, `undoEdit`, `redoEdit`, and `toggleMarkedRegion` (working on `SlideDocument` with zero side effects and without mutating input objects).
3. Create `apps/web/src/editor/hit-test.ts` implementing `hitTestRegion(regions, x, y)` picking the smallest-area `EditableRegion` containing `(x, y)` in `1280x720` coordinates (so nested `subPath` regions win over container regions).
4. Create `apps/web/src/editor/commit-queue.ts` implementing `coalesceOperations`, `beginCommitBatch` (single-flight guard: returns no batch while `inFlight` is set), `resolveCommitBatch` (updates `baseVersion`, `baseRevision`, `lastCommittedVersion`, `regions`, `warnings`, keeps any `pendingOps` queued during flight), `failCommitBatch` (prepends failed batch operations back into `pendingOps`, preserves `draft`, sets `lastErrorCode`), and `shouldIgnoreDeckNotice`.
5. Export the public editor API from `apps/web/src/editor/index.ts`.

- [ ] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
