# Task 15: Add freeform box override contracts

Read this file to learn the steps of Task 15, which adds `titleBoxOverride`, `allowUserBoxOverrides`, and `update-node-box` to document and host contracts.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/document/src/index.ts` (the functions `isBoxOverride` and `decodeSlideDocument`)
- `packages/presentation/document/src/edit.ts` (the function `applySingleOperation`)
- `packages/contracts/src/direct-edit-validation.ts`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Change: `packages/presentation/document/src/contracts.ts` (`SlideDocument`, `FormatContext`, `SlideEditOperation`)
- Change: `packages/presentation/document/src/index.ts` (`BOX_STAGE_WIDTH`, `BOX_STAGE_HEIGHT`, `BOX_MIN_WIDTH`, `BOX_MIN_HEIGHT`, `isNodeBoxOverride`, `decodeSlideDocument`)
- Change: `packages/presentation/document/src/edit.ts` (`applySingleOperation`)
- Change: `packages/contracts/src/direct-edit-validation.ts` (`nodeBoxOverrideSchema`, `slideEditOperationSchema`, `buildSlideEditOperation`)
- Change: `packages/contracts/src/index.ts` (export `BOX_STAGE_WIDTH`, `BOX_STAGE_HEIGHT`, `BOX_MIN_WIDTH`, `BOX_MIN_HEIGHT`)
- Test: `packages/presentation/document/tests/slide-edit.test.mjs`
- Test: `packages/contracts/tests/direct-edit-validation.test.mjs`

**Interfaces:**
- Produces in `@deckagent/presentation-document`:
  - `export const BOX_STAGE_WIDTH = 1280`
  - `export const BOX_STAGE_HEIGHT = 720`
  - `export const BOX_MIN_WIDTH = 48`
  - `export const BOX_MIN_HEIGHT = 24`
  - `SlideDocument.titleBoxOverride?: NodeBoxOverride`
  - `FormatContext.allowUserBoxOverrides?: boolean`
  - `SlideEditOperation` adds `{ readonly kind: 'update-node-box'; readonly nodeId: string; readonly boxOverride?: NodeBoxOverride }`
- Produces in `@deckagent/host-contracts`:
  - Re-exports `BOX_STAGE_WIDTH`, `BOX_STAGE_HEIGHT`, `BOX_MIN_WIDTH`, and `BOX_MIN_HEIGHT` from `@deckagent/presentation-document`.

**STOP when:** Task protocol only.

**Forbidden:**
- Do not add the `48x24` minimum check to `decodeEditableRegions`. Keep `EditableRegion.bounds` validation as finite coordinates with positive width and height.

- [x] **Step 1: Add failing tests for `update-node-box`, bounds validation, and `change-layout` box clearing**

Append this test to `packages/presentation/document/tests/slide-edit.test.mjs`:

```js
test('applies, clears, and validates update-node-box while clearing boxes on change-layout', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Deck Title',
    titleStyleOverrides: { color: '#1d4ed8' },
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Key fact 42%', styleOverrides: { fontWeight: 'bold' } }],
    provenance: [{ text: 'Key fact 42%', kind: 'wording', origin: 'user' }],
  })

  const positioned = applySlideEditOperations(base, [
    { kind: 'update-node-box', nodeId: '__title', boxOverride: { x: 80, y: 40, width: 600, height: 80 } },
    { kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 100, y: 180, width: 500, height: 240 } },
  ])
  assert.deepEqual(positioned.titleBoxOverride, { x: 80, y: 40, width: 600, height: 80 })
  assert.deepEqual(positioned.nodes[0]?.boxOverride, { x: 100, y: 180, width: 500, height: 240 })

  const relayout = applySlideEditOperations(positioned, [{ kind: 'change-layout', layoutIntent: 'two-column' }])
  assert.equal(relayout.titleBoxOverride, undefined)
  assert.equal(relayout.nodes[0]?.boxOverride, undefined)
  assert.deepEqual(relayout.titleStyleOverrides, { color: '#1d4ed8' })
  assert.deepEqual(relayout.nodes[0]?.styleOverrides, { fontWeight: 'bold' })

  const reset = applySlideEditOperations(positioned, [
    { kind: 'update-node-box', nodeId: '__title' },
    { kind: 'update-node-box', nodeId: 'n1' },
  ])
  assert.equal(reset.titleBoxOverride, undefined)
  assert.equal(reset.nodes[0]?.boxOverride, undefined)

  assert.throws(
    () =>
      applySlideEditOperations(base, [
        { kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 1200, y: 100, width: 200, height: 80 } },
      ]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
  assert.throws(
    () =>
      applySlideEditOperations(base, [
        { kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 40, y: 40, width: 32, height: 20 } },
      ]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
})
```

Append this test to `packages/contracts/tests/direct-edit-validation.test.mjs`:

```js
test('decodes valid update-node-box requests and rejects out-of-bounds boxes', () => {
  const valid = decodeSlideEditRequest({
    editId: 'edit-box-1',
    expectedVersion: 2,
    expectedRevision: 1,
    operations: [
      { kind: 'update-node-box', nodeId: '__title', boxOverride: { x: 64, y: 48, width: 500, height: 72 } },
      { kind: 'update-node-box', nodeId: 'n1' },
    ],
  })
  assert.deepEqual(valid.operations[0], {
    kind: 'update-node-box',
    nodeId: '__title',
    boxOverride: { x: 64, y: 48, width: 500, height: 72 },
  })
  assert.deepEqual(valid.operations[1], { kind: 'update-node-box', nodeId: 'n1' })

  assert.throws(
    () =>
      decodeSlideEditRequest({
        editId: 'edit-box-bad',
        expectedVersion: 2,
        expectedRevision: 1,
        operations: [
          { kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 1200, y: 0, width: 200, height: 80 } },
        ],
      }),
    error => error?.code === 'INVALID_REQUEST',
  )
})
```

- [x] **Step 2: Run the tests and check that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs`
Expected: FAIL. The new assertions fail because `update-node-box` and `titleBoxOverride` do not exist yet.

- [x] **Step 3: Implement `NodeBoxOverride` constraints and `update-node-box`**

1. In `packages/presentation/document/src/contracts.ts`, add `readonly titleBoxOverride?: NodeBoxOverride` to `SlideDocument`. Add `readonly allowUserBoxOverrides?: boolean` to `FormatContext`. Add `{ readonly kind: 'update-node-box'; readonly nodeId: string; readonly boxOverride?: NodeBoxOverride }` to `SlideEditOperation`.
2. In `packages/presentation/document/src/index.ts`, export `BOX_STAGE_WIDTH = 1280`, `BOX_STAGE_HEIGHT = 720`, `BOX_MIN_WIDTH = 48`, and `BOX_MIN_HEIGHT = 24`. Add `isNodeBoxOverride(value)` that checks `isBoxOverride(value)`, safe integers for `x`, `y`, `width`, and `height`, `x >= 0`, `y >= 0`, `width >= 48`, `height >= 24`, `x + width <= 1280`, and `y + height <= 720`. Keep `isBoxOverride` unchanged for `decodeEditableRegions`. Update `decodeSlideDocument` to allow `titleBoxOverride` and check `titleBoxOverride` and every `node.boxOverride` with `isNodeBoxOverride`.
3. In `packages/presentation/document/src/edit.ts`, update `change-layout` in `applySingleOperation` to remove `titleBoxOverride` from `doc` and remove `boxOverride` from every node while keeping `titleStyleOverrides` and `styleOverrides`. Add `op.kind === 'update-node-box'` to set or omit `titleBoxOverride` (for `'__title'`) or `target.boxOverride` (for a node).
4. In `packages/contracts/src/direct-edit-validation.ts`, restrict `nodeBoxOverrideSchema` to safe integers with `x >= 0`, `y >= 0`, `width >= 48`, `height >= 24`, `x + width <= 1280`, and `y + height <= 720`. Add `update-node-box` to `slideEditOperationSchema` and `buildSlideEditOperation`.
5. In `packages/contracts/src/index.ts`, re-export `BOX_STAGE_WIDTH`, `BOX_STAGE_HEIGHT`, `BOX_MIN_WIDTH`, and `BOX_MIN_HEIGHT`.

- [x] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs`
Expected: PASS. Both suites contain `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
