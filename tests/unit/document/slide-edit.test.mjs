/**
 * Checks direct-edit document operations and decoders in `@deckagent/presentation-document`:
 * applying typed `SlideEditOperation` batches, preserving unchanged provenance (`FR-138`),
 * tagging user-authored text with `origin: 'user'`, rejecting invalid node targets, and
 * decoding `EditableRegion[]` and `LayoutWarning[]`.
 *
 * Environment: pure Node.js (`node:test`) with no filesystem, network, or external fakes.
 * Run: `pnpm build && node --test tests/unit/document/slide-edit.test.mjs` or `pnpm test:unit`.
 * Expected results: derived from `docs/build/direct-edit/plan/task-01-generalize-format-and-document-edit-contracts.md`.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applySlideEditOperations,
  decodeEditableRegions,
  decodeLayoutWarnings,
  decodeSlideDocument,
  decodeSlidePreviewPayload,
} from '@deckagent/presentation-document'

test('applies slide edits and preserves unchanged provenance', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Original Title',
    layoutIntent: 'title-body',
    nodes: [
      { id: 'n1', kind: 'text', text: 'Keep fact 42%' },
      { id: 'n2', kind: 'bullets', items: ['First', 'Second'] },
    ],
    provenance: [
      { text: 'Original Title', kind: 'wording', origin: 'general-knowledge' },
      {
        text: 'Keep fact 42%',
        kind: 'fact',
        origin: 'material',
        source: { sourceId: 'src-1', version: 1, kind: 'attachment' },
        label: 'report.pdf',
        location: 'p.1',
        quote: 'Keep fact 42%',
      },
      { text: 'First', kind: 'wording', origin: 'general-knowledge' },
      { text: 'Second', kind: 'wording', origin: 'general-knowledge' },
    ],
  })

  const updated = applySlideEditOperations(base, [
    { kind: 'update-title', title: 'Edited Title' },
    { kind: 'update-bullets', nodeId: 'n2', items: ['First edited', 'Second'] },
    { kind: 'update-notes', notes: 'Speak slowly.' },
  ])

  assert.equal(updated.title, 'Edited Title')
  assert.deepEqual(updated.nodes[1], { id: 'n2', kind: 'bullets', items: ['First edited', 'Second'] })
  assert.equal(updated.notes, 'Speak slowly.')
  assert.equal(updated.provenance.find(p => p.text === 'Keep fact 42%')?.origin, 'material')
  assert.equal(updated.provenance.find(p => p.text === 'Second')?.origin, 'general-knowledge')
  assert.equal(updated.provenance.find(p => p.text === 'Edited Title')?.origin, 'user')
  assert.equal(updated.provenance.find(p => p.text === 'First edited')?.origin, 'user')
  assert.equal(
    updated.provenance.some(p => p.text === 'Original Title'),
    false,
  )
})

test('rejects edit operation for unknown nodeId with FormatError', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Body' }],
    provenance: [],
  })

  assert.throws(
    () => applySlideEditOperations(base, [{ kind: 'update-node-text', nodeId: 'missing', text: 'New' }]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
})

test('supports insert, reorder, remove, image replace, layout change, and decodes regions and warnings', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Deck',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'image', assetId: 'asset-old', caption: 'Old caption' }],
    provenance: [],
  })

  const updated = applySlideEditOperations(base, [
    { kind: 'update-image-caption', nodeId: 'n1', caption: 'New caption' },
    { kind: 'replace-image', nodeId: 'n1', assetId: 'asset-new' },
    { kind: 'insert-node', node: { id: 'n2', kind: 'lead', text: 'Lead copy' }, index: 0 },
    { kind: 'reorder-nodes', nodeIds: ['n1', 'n2'] },
    { kind: 'change-layout', layoutIntent: 'image-text' },
    { kind: 'remove-node', nodeId: 'n2' },
  ])

  assert.equal(updated.layoutIntent, 'image-text')
  assert.deepEqual(updated.nodes, [{ id: 'n1', kind: 'image', assetId: 'asset-new', caption: 'New caption' }])

  const regions = decodeEditableRegions([
    {
      nodeId: '__title',
      bounds: { x: 64, y: 48, width: 1152, height: 72 },
      style: { fontSizePx: 48, textAlign: 'left', color: '#0F172A' },
    },
  ])
  assert.equal(regions.length, 1)
  assert.equal(regions[0]?.nodeId, '__title')

  const warnings = decodeLayoutWarnings([
    { code: 'ARTIFACT_OVERFLOW', path: 'document.n1', message: 'Text exceeds viewport.' },
  ])
  assert.equal(warnings.length, 1)
  assert.equal(warnings[0]?.code, 'ARTIFACT_OVERFLOW')

  assert.throws(() => decodeEditableRegions([{ nodeId: '__title', bounds: { x: -1, y: 0, width: 0, height: 10 } }]), {
    code: 'SLIDE_DOCUMENT_INVALID',
  })
  assert.throws(() => decodeLayoutWarnings([{ code: 'UNKNOWN', path: 'document.n1', message: 'Bad' }]), {
    code: 'SLIDE_DOCUMENT_INVALID',
  })
})

test('applies and clears update-node-style on title and nodes while preserving provenance', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Deck Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Key fact 42%' }],
    provenance: [
      { text: 'Deck Title', kind: 'wording', origin: 'general-knowledge' },
      {
        text: 'Key fact 42%',
        kind: 'fact',
        origin: 'material',
        source: { sourceId: 'src-1', version: 1, kind: 'attachment' },
        label: 'report.pdf',
        location: 'p.1',
        quote: 'Key fact 42%',
      },
    ],
  })

  const styled = applySlideEditOperations(base, [
    { kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#1d4ed8', fontWeight: 'bold' } },
    {
      kind: 'update-node-style',
      nodeId: 'n1',
      styleOverrides: { fontFamily: 'Georgia, serif', fontSizePx: 24, fontStyle: 'italic', textAlign: 'center' },
    },
  ])

  assert.deepEqual(styled.titleStyleOverrides, { color: '#1d4ed8', fontWeight: 'bold' })
  assert.deepEqual(styled.nodes[0]?.styleOverrides, {
    fontFamily: 'Georgia, serif',
    fontSizePx: 24,
    fontStyle: 'italic',
    textAlign: 'center',
  })
  assert.equal(styled.provenance.find(p => p.text === 'Key fact 42%')?.origin, 'material')

  const cleared = applySlideEditOperations(styled, [
    { kind: 'update-node-style', nodeId: '__title' },
    { kind: 'update-node-style', nodeId: 'n1', styleOverrides: {} },
  ])
  assert.equal(cleared.titleStyleOverrides, undefined)
  assert.equal(cleared.nodes[0]?.styleOverrides, undefined)

  assert.throws(
    () =>
      applySlideEditOperations(base, [
        { kind: 'update-node-style', nodeId: 'n1', styleOverrides: { color: 'red;position:fixed' } },
      ]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
})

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

test('decodes valid html and image SlidePreviewPayload values and rejects unsafe data URLs', () => {
  const htmlPayload = decodeSlidePreviewPayload({ kind: 'html', html: '<h1>Slide</h1>' })
  assert.deepEqual(htmlPayload, { kind: 'html', html: '<h1>Slide</h1>' })

  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`
  const svgPayload = decodeSlidePreviewPayload({
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl: svgDataUrl,
  })
  assert.deepEqual(svgPayload, {
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl: svgDataUrl,
  })

  const pngPayload = decodeSlidePreviewPayload({
    kind: 'image',
    mediaType: 'image/png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  })
  assert.equal(pngPayload.kind, 'image')

  assert.throws(
    () =>
      decodeSlidePreviewPayload({
        kind: 'image',
        mediaType: 'image/svg+xml',
        dataUrl: 'https://example.com/slide.svg',
      }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
  assert.throws(
    () =>
      decodeSlidePreviewPayload({
        kind: 'image',
        mediaType: 'image/svg+xml',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
  assert.throws(
    () => decodeSlidePreviewPayload({ kind: 'html', html: '<p>ok</p>', extra: true }),
    error => error?.code === 'ARTIFACT_PREVIEW_INVALID',
  )
})
