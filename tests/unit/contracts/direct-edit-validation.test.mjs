/**
 * Tests: direct-edit Zod decoders in `@deckagent/host-contracts` validate slide/deck edit
 * requests, edit results, extended `SlideContent` fields (`preview`, `regions`, `layoutWarnings`,
 * `capabilities`), and optional `markedRegions` (`FR-131`) on `AgentRequest`.
 *
 * Environment: compiled `@deckagent/host-contracts` `lib/index.js` in Node.js with zero external I/O.
 * Run: `pnpm build && node --test tests/unit/contracts/direct-edit-validation.test.mjs` or `pnpm test:unit`.
 * Expected values source: `docs/build/direct-edit/plan/task-02-add-host-contracts-direct-edit-decoders.md`.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeAgentRequest,
  decodeDeckEditRequest,
  decodeDeckEditResult,
  decodeDeckSnapshot,
  decodeSlideContent,
  decodeSlideEditRequest,
  decodeSlideEditResult,
} from '@deckagent/host-contracts'

test('decodes valid SlideEditRequest and rejects missing expectedVersion or empty operations', () => {
  const valid = decodeSlideEditRequest({
    editId: 'edit-1',
    expectedVersion: 3,
    expectedRevision: 1,
    operations: [
      { kind: 'update-title', title: 'New Slide Title' },
      { kind: 'update-bullets', nodeId: 'n1', items: ['One', 'Two'] },
    ],
  })
  assert.equal(valid.editId, 'edit-1')
  assert.equal(valid.expectedVersion, 3)
  assert.equal(valid.expectedRevision, 1)
  assert.equal(valid.operations.length, 2)

  assert.throws(() => decodeSlideEditRequest({ editId: 'edit-1', expectedRevision: 1, operations: [] }), {
    name: 'RequestValidationError',
    code: 'INVALID_REQUEST',
  })
  assert.throws(
    () =>
      decodeSlideEditRequest({
        editId: 'edit-1',
        expectedVersion: 3,
        expectedRevision: 1,
        operations: [],
      }),
    { code: 'INVALID_REQUEST' },
  )
})

test('decodes DeckEditRequest for slide reorder, insert, and delete', () => {
  const valid = decodeDeckEditRequest({
    editId: 'edit-2',
    expectedVersion: 4,
    operations: [
      { kind: 'reorder-slides', slideIds: ['s2', 's1'] },
      { kind: 'insert-slide', slideId: 's3', title: 'Summary', layoutIntent: 'title-body', index: 2 },
      { kind: 'delete-slide', slideId: 's1' },
    ],
  })
  assert.deepEqual(valid.operations[0], { kind: 'reorder-slides', slideIds: ['s2', 's1'] })
  assert.equal(valid.operations.length, 3)

  assert.throws(
    () =>
      decodeDeckEditRequest({
        editId: 'edit-2',
        expectedVersion: 4,
        operations: [{ kind: 'reorder-slides', slideIds: [] }],
      }),
    { code: 'INVALID_REQUEST' },
  )
})

test('decodes SlideContent, SlideEditResult, DeckEditResult, and AgentRequest with markedRegions', () => {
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
  assert.equal(slide.capabilities?.text, true)
  assert.deepEqual(slide.preview, { kind: 'html', html: '<h1>Title</h1>' })

  const slideResult = decodeSlideEditResult({ version: 5, slide }, 'chat-1', 's1')
  assert.equal(slideResult.version, 5)
  assert.equal(slideResult.slide.revision, 2)

  const deckResult = decodeDeckEditResult(
    {
      deck: {
        sessionId: 'chat-1',
        deckId: 'chat-1',
        outlineId: 'out-1',
        version: 6,
        slides: [{ slideId: 's1', title: 'Title', order: 0, status: 'published', revision: 2 }],
      },
    },
    'chat-1',
  )
  assert.equal(deckResult.deck.version, 6)

  const req = decodeAgentRequest(
    {
      sessionId: 'chat-1',
      input: 'Tighten this bullet',
      markedRegions: [{ slideId: 's1', nodeId: 'n1', subPath: 'items.0', label: 'Bullet 1' }],
    },
    5,
  )
  assert.deepEqual(req.markedRegions, [{ slideId: 's1', nodeId: 'n1', subPath: 'items.0', label: 'Bullet 1' }])
})

test('decodes update-node-style in SlideEditRequest and rejects unsafe style values', () => {
  const valid = decodeSlideEditRequest({
    editId: 'edit-style-1',
    expectedVersion: 2,
    expectedRevision: 1,
    operations: [
      {
        kind: 'update-node-style',
        nodeId: '__title',
        styleOverrides: { color: '#dc2626', fontSizePx: 40, textAlign: 'right' },
      },
      { kind: 'update-node-style', nodeId: 'n1' },
    ],
  })
  assert.deepEqual(valid.operations[0], {
    kind: 'update-node-style',
    nodeId: '__title',
    styleOverrides: { color: '#dc2626', fontSizePx: 40, textAlign: 'right' },
  })
  assert.deepEqual(valid.operations[1], { kind: 'update-node-style', nodeId: 'n1' })

  assert.throws(
    () =>
      decodeSlideEditRequest({
        editId: 'edit-style-2',
        expectedVersion: 2,
        expectedRevision: 1,
        operations: [{ kind: 'update-node-style', nodeId: 'n1', styleOverrides: { fontFamily: 'Comic Sans; url(x)' } }],
      }),
    { code: 'INVALID_REQUEST' },
  )
})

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
        operations: [{ kind: 'update-node-box', nodeId: 'n1', boxOverride: { x: 1200, y: 0, width: 200, height: 80 } }],
      }),
    error => error?.code === 'INVALID_REQUEST',
  )
})

test('decodeDeckSnapshot accepts user-edited titles up to 1000 chars and rejects titles above 1000 chars', () => {
  const longTitle = 'A'.repeat(450)
  const snapshot = decodeDeckSnapshot(
    {
      sessionId: 'chat-1',
      deckId: 'chat-1',
      outlineId: 'out-1',
      version: 2,
      slides: [{ slideId: 's1', title: longTitle, order: 0, revision: 2, status: 'published' }],
    },
    'chat-1',
  )
  assert.equal(snapshot.slides[0]?.title, longTitle)

  assert.throws(() =>
    decodeDeckSnapshot(
      {
        sessionId: 'chat-1',
        deckId: 'chat-1',
        outlineId: 'out-1',
        version: 2,
        slides: [{ slideId: 's1', title: 'B'.repeat(1001), order: 0, revision: 2, status: 'published' }],
      },
      'chat-1',
    ),
  )
})
