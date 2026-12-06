# Task 17: Build Browser editor box geometry and commands

Read this file to learn the steps of Task 17, which adds pure box geometry helpers and `update-node-box` command, Undo/Redo, and coalescing support to `apps/web/src/editor/`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/editor/editor-commands.ts` (the functions `applyOperationToDocument` and `buildInverseOperation`)
- `apps/web/src/editor/commit-queue.ts` (the function `coalesceKey`)
- `apps/web/src/editor/index.ts`
- `apps/web/tests/editor-core.test.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/web/src/editor/box-geometry.ts`
- Change: `apps/web/src/editor/editor-commands.ts` (`applyOperationToDocument`, `buildInverseOperation`)
- Change: `apps/web/src/editor/commit-queue.ts` (`coalesceKey`)
- Change: `apps/web/src/editor/index.ts` (re-export `ResizeGrip`, `clampBoxOverride`, `moveBoxOverride`, `resizeBoxOverride`)
- Test: `apps/web/tests/editor-core.test.ts`

**Interfaces:**
- Uses from `@deckagent/host-contracts`: `BOX_MIN_HEIGHT`, `BOX_MIN_WIDTH`, `BOX_STAGE_HEIGHT`, `BOX_STAGE_WIDTH`, `NodeBoxOverride`, `SlideDocument`, `SlideEditOperation`.
- Produces in `apps/web/src/editor/box-geometry.ts` (re-exported from `apps/web/src/editor/index.ts`):
  - `export type ResizeGrip = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'`
  - `export function clampBoxOverride(box: NodeBoxOverride): NodeBoxOverride`
  - `export function moveBoxOverride(start: NodeBoxOverride, deltaX: number, deltaY: number): NodeBoxOverride`
  - `export function resizeBoxOverride(start: NodeBoxOverride, grip: ResizeGrip, deltaX: number, deltaY: number): NodeBoxOverride`
- Keeps `apps/web/src/editor/` free of React, TanStack Query, DOM, and `api/` imports.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Add failing tests for box clamping, move, resize, Undo/Redo, and coalescing**

Import `clampBoxOverride`, `moveBoxOverride`, and `resizeBoxOverride` from `../src/editor/index.ts` in `apps/web/tests/editor-core.test.ts` and append this test:

```ts
it('clamps, moves, resizes, undoes, redoes, and coalesces update-node-box edits', () => {
  expect(clampBoxOverride({ x: -20, y: 700, width: 20, height: 10 })).toEqual({
    x: 0,
    y: 696,
    width: 48,
    height: 24,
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
```

- [x] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts`
Expected: FAIL. `box-geometry.ts` does not exist yet.

- [x] **Step 3: Implement box geometry helpers and editor commands**

1. Create `apps/web/src/editor/box-geometry.ts`:
   - `clampBoxOverride(box)`: round `width` and `height`, clamp `width` to `[BOX_MIN_WIDTH, BOX_STAGE_WIDTH]` and `height` to `[BOX_MIN_HEIGHT, BOX_STAGE_HEIGHT]`, round `x` and `y`, then clamp `x` to `[0, BOX_STAGE_WIDTH - width]` and `y` to `[0, BOX_STAGE_HEIGHT - height]`.
   - `moveBoxOverride(start, deltaX, deltaY)`: preserve `start.width` and `start.height`, add `deltaX` and `deltaY` to `start.x` and `start.y`, and return `clampBoxOverride(...)`.
   - `resizeBoxOverride(start, grip, deltaX, deltaY)`: compute `left = start.x`, `top = start.y`, `right = start.x + start.width`, `bottom = start.y + start.height`. For grips containing `'w'`, move `left` by `deltaX` and clamp to `[0, right - BOX_MIN_WIDTH]`. For grips containing `'e'`, move `right` by `deltaX` and clamp to `[left + BOX_MIN_WIDTH, BOX_STAGE_WIDTH]`. For grips containing `'n'`, move `top` by `deltaY` and clamp to `[0, bottom - BOX_MIN_HEIGHT]`. For grips containing `'s'`, move `bottom` by `deltaY` and clamp to `[top + BOX_MIN_HEIGHT, BOX_STAGE_HEIGHT]`. Return integer `{ x: Math.round(left), y: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) }` passed through `clampBoxOverride`.
2. In `apps/web/src/editor/editor-commands.ts`:
   - Update `change-layout` in `applyOperationToDocument` to omit `titleBoxOverride` on `doc` and omit `boxOverride` on every node.
   - Add `op.kind === 'update-node-box'` in `applyOperationToDocument` to set `clampBoxOverride(op.boxOverride)` or omit `titleBoxOverride` / `node.boxOverride`.
   - Add `op.kind === 'update-node-box'` in `buildInverseOperation` to restore the prior `titleBoxOverride` or `node.boxOverride`.
3. In `apps/web/src/editor/commit-queue.ts`, add `case 'update-node-box':` in `coalesceKey` returning `` `${op.kind}:${op.nodeId}` ``.
4. In `apps/web/src/editor/index.ts`, export `ResizeGrip`, `clampBoxOverride`, `moveBoxOverride`, and `resizeBoxOverride`.

- [x] **Step 4: Run tests and checks**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts tests/editor-performance.test.ts`
Expected: PASS. All tests pass with 0 failures.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
