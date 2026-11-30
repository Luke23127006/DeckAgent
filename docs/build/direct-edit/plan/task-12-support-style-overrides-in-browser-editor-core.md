# Task 12: Support style overrides in Browser editor core

Read this file to learn the steps of Task 12, which adds `update-node-style` command application, Undo/Redo inversion, and commit coalescing to `apps/web/src/editor/`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/editor/editor-commands.ts` (the functions `applyOperationToDocument` and `buildInverseOperation`)
- `apps/web/src/editor/commit-queue.ts` (the function `coalesceKey`)
- `apps/web/tests/editor-core.test.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/web/src/editor/editor-commands.ts` (`applyOperationToDocument`, `buildInverseOperation`)
- Change: `apps/web/src/editor/commit-queue.ts` (`coalesceKey`)
- Test: `apps/web/tests/editor-core.test.ts`

**Interfaces:**
- Uses from `@deckagent/host-contracts`: `NodeStyleOverrides`, `SlideDocument`, `SlideEditOperation`.
- Keeps `apps/web/src/editor/` free of React, TanStack Query, DOM, and `api/` imports.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [ ] **Step 1: Add failing tests for style override apply, Undo/Redo, and coalescing**

Append this test to `apps/web/tests/editor-core.test.ts`:

```ts
test('applies, undoes, redoes, and coalesces update-node-style edits on title and nodes', () => {
  let state = createEditorState(1, sampleSlide)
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
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts`
Expected: FAIL. `titleStyleOverrides` is `undefined`.

- [ ] **Step 3: Implement `update-node-style` in editor core**

1. In `apps/web/src/editor/editor-commands.ts`:
   - Add a helper `normalizeOverrides(overrides: NodeStyleOverrides | undefined): NodeStyleOverrides | undefined` that removes keys with `undefined` values and returns `undefined` when no keys remain.
   - In `applyOperationToDocument`, when `op.kind === 'update-node-style'`:
     - If `op.nodeId === '__title'`, omit `titleStyleOverrides` when normalized is `undefined`, otherwise set `titleStyleOverrides: normalized`.
     - Otherwise locate `op.nodeId` in `doc.nodes`, and omit or set `styleOverrides` on that node.
   - In `buildInverseOperation`, when `op.kind === 'update-node-style'`:
     - Read the prior overrides from `before.titleStyleOverrides` (when `op.nodeId === '__title'`) or the matching node in `before.nodes`.
     - Return `{ kind: 'update-node-style', nodeId: op.nodeId, ...(previous ? { styleOverrides: previous } : {}) }`.
2. In `apps/web/src/editor/commit-queue.ts`:
   - In `coalesceKey`, add `case 'update-node-style': return \`update-node-style:\${op.nodeId}\``.

- [ ] **Step 4: Run tests and checks**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-core.test.ts tests/editor-performance.test.ts`
Expected: PASS. All tests pass with 0 failures.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
