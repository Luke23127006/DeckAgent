# Task 2: Add host contracts direct edit decoders

Read this file to learn the steps of Task 2, which adds Zod schemas, wire types, and decoders for direct editing in `@deckagent/host-contracts` and updates `contract-sync.ts`.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `packages/host/contracts/src/deck.ts`
- `packages/host/contracts/src/deck-validation.ts`
- `packages/host/contracts/src/requests.ts`
- `packages/host/contracts/src/index.ts`
- `apps/host/src/contract-sync.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/host/contracts/src/direct-edit-validation.ts`
- Change: `packages/host/contracts/src/deck.ts` (extend `SlideContent`, generalize `GenerationSnapshot['format']`, export edit wire DTOs)
- Change: `packages/host/contracts/src/deck-validation.ts` (decode optional `regions`, `layoutWarnings`, `capabilities`, `preview` on `SlideContent`)
- Change: `packages/host/contracts/src/requests.ts` (optional `markedRegions?: readonly MarkedSlideRegion[]` on `AgentRequest`)
- Change: `packages/host/contracts/src/request-validation.ts` (decode optional `markedRegions`)
- Change: `packages/host/contracts/src/index.ts` (export direct edit types and decoders)
- Change: `apps/host/src/contract-sync.ts` (check compile-time parity for `SlideContent` and `DeckFormat`)
- Test: `packages/host/contracts/tests/direct-edit-validation.test.mjs`

**Interfaces:**
- Uses: `EditableRegion`, `LayoutWarning`, `FormatEditCapabilities`, `SlidePreviewPayload`, `SlideEditOperation`, `DeckEditOperation`, `MarkedSlideRegion` from `@deckagent/presentation-document`.
- Produces:
  - `@deckagent/host-contracts`: `SlideEditRequest`, `DeckEditRequest`, `SlideEditResult`, `DeckEditResult`, `decodeSlideEditRequest(value: unknown): SlideEditRequest`, `decodeDeckEditRequest(value: unknown): DeckEditRequest`, `decodeSlideEditResult(value: unknown): SlideEditResult`, `decodeDeckEditResult(value: unknown): DeckEditResult`.

**STOP when:** `check:boundaries` reports a `contracts-runtime-import` violation.

**Forbidden:** Do not import `@deckagent/deck`, `@deckagent/html-format`, `@deckagent/host`, or `node:*` in `packages/host/contracts/`.

- [ ] **Step 1: Write the failing test**

Create `packages/host/contracts/tests/direct-edit-validation.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeDeckEditRequest,
  decodeSlideContent,
  decodeSlideEditRequest,
  decodeSlideEditResult,
} from '@deckagent/host-contracts'

test('decodes valid SlideEditRequest and rejects missing expectedVersion or empty operations', () => {
  const valid = decodeSlideEditRequest({
    editId: 'edit-1',
    expectedVersion: 3,
    expectedRevision: 1,
    operations: [{ kind: 'update-title', title: 'New Slide Title' }],
  })
  assert.equal(valid.editId, 'edit-1')
  assert.equal(valid.expectedVersion, 3)

  assert.throws(() =>
    decodeSlideEditRequest({ editId: 'edit-1', expectedRevision: 1, operations: [] }),
  )
})

test('decodes DeckEditRequest for slide reorder, insert, and delete', () => {
  const valid = decodeDeckEditRequest({
    editId: 'edit-2',
    expectedVersion: 4,
    operations: [{ kind: 'reorder-slides', slideIds: ['s2', 's1'] }],
  })
  assert.deepEqual(valid.operations[0], { kind: 'reorder-slides', slideIds: ['s2', 's1'] })
})

test('decodes SlideContent and SlideEditResult with regions, layoutWarnings, and capabilities', () => {
  const slide = decodeSlideContent(
    {
      sessionId: 'chat-1',
      slideId: 's1',
      revision: 2,
      html: '<h1>Title</h1>',
      preview: { kind: 'html', html: '<h1>Title</h1>' },
      regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
      layoutWarnings: [{ code: 'ARTIFACT_OVERFLOW', path: 'document.__title', message: 'Overflow' }],
      capabilities: {
        text: true,
        notes: true,
        layoutSwitch: true,
        nodeStyleOverrides: false,
        freeformGeometry: false,
      },
    },
    'chat-1',
    's1',
    2,
  )
  assert.equal(slide.regions?.length, 1)
  assert.equal(slide.layoutWarnings?.length, 1)

  const result = decodeSlideEditResult({ version: 5, slide })
  assert.equal(result.version, 5)
  assert.equal(result.slide.revision, 2)
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/host/contracts/tests/direct-edit-validation.test.mjs`
Expected: FAIL. The output reports missing decoder exports.

- [ ] **Step 3: Implement Zod schemas, wire DTOs, and parity checks**

1. Create `packages/host/contracts/src/direct-edit-validation.ts` using Zod 4 schemas for `slideEditRequestSchema`, `deckEditRequestSchema`, `slideEditResultSchema`, `deckEditResultSchema`, `editableRegionSchema`, `layoutWarningSchema`, `formatEditCapabilitiesSchema`, `slidePreviewPayloadSchema`, and `markedSlideRegionSchema`. Export `decodeSlideEditRequest`, `decodeDeckEditRequest`, `decodeSlideEditResult`, and `decodeDeckEditResult`. Enforce non-empty `operations` (max 50 per batch), safe non-negative integers for `expectedVersion` and `expectedRevision`, and valid ID regex `/^[\w-]{1,100}$/` for `editId`.
2. Update `packages/host/contracts/src/deck.ts` and `deck-validation.ts` to allow optional `preview`, `regions`, `layoutWarnings`, and `capabilities` on `SlideContent` and generalize `GenerationSnapshot['format']` to `'html' | 'pptx'`.
3. Update `packages/host/contracts/src/requests.ts` and `request-validation.ts` to accept optional `markedRegions` (`FR-131`) on `AgentRequest`.
4. Re-export all new types and decoders from `packages/host/contracts/src/index.ts`.
5. Update `apps/host/src/contract-sync.ts` so `tsc -b` checks type equality between `@deckagent/host-contracts` and `@deckagent/deck`.

- [ ] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/host/contracts/tests/direct-edit-validation.test.mjs packages/host/contracts/tests/validation.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
