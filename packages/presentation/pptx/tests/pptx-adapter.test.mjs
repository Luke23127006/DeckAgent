import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { applySlideEditOperations, decodeSlideDocument } from '@deckagent/presentation-document'
import { PptxFormatAdapter, inspectPptx } from '../lib/index.js'

const design = resolveDesign()
const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })

test('builds native pptx, SVG previewPayload, EditableRegion list, patch, and readPreview', async () => {
  const png = await readFile(new URL('../../../../apps/host/tests/fixtures/attachments/sample.png', import.meta.url))
  const assets = [{ assetId: 'img-1', byteSize: png.length, bytes: new Uint8Array(png) }]
  const doc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Launch Overview',
    layoutIntent: 'image-text',
    nodes: [
      { id: 'n1', kind: 'bullets', items: ['Ship v1', 'Measure adoption'] },
      { id: 'n2', kind: 'image', assetId: 'img-1', caption: 'Rollout plan' },
    ],
    provenance: [
      { text: 'Launch Overview', kind: 'wording', origin: 'user' },
      { text: 'Ship v1', kind: 'wording', origin: 'user' },
      { text: 'Measure adoption', kind: 'wording', origin: 'user' },
      { text: 'Rollout plan', kind: 'wording', origin: 'user' },
    ],
    notes: 'Speak to milestones.',
  })

  assert.deepEqual(adapter.capabilities(design), {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  })

  const context = { design, layoutId: doc.layoutIntent, assets, document: doc }
  const built = await adapter.build(adapter.context(context).starter, context)
  assert.equal(built.preview, undefined)
  assert.equal(built.previewPayload?.kind, 'image')
  assert.equal(built.previewPayload?.mediaType, 'image/svg+xml')
  assert.ok(Array.isArray(built.regions) && built.regions.length >= 4)
  assert.deepEqual(built.layoutWarnings, [])

  const inspected = await inspectPptx(built.bytes)
  assert.match(inspected.slideXml[0], /<a:t>Launch Overview<\/a:t>/)
  assert.match(inspected.slideXml[0], /Ship v1/)
  assert.match(inspected.notesXml[0], /Speak to milestones/)
  assert.equal(inspected.imageCount, 1)

  const readBack = adapter.readPreview({ bytes: built.bytes, assets, design, document: doc })
  assert.deepEqual(readBack, built.previewPayload)

  const edited = applySlideEditOperations(doc, [{ kind: 'update-title', title: 'Updated Launch' }])
  const nextContext = { design, layoutId: edited.layoutIntent, assets, document: edited, editMode: 'user-edit' }
  const patchedSource = adapter.patch(adapter.context(context).starter, nextContext)
  assert.equal(JSON.parse(patchedSource).title, 'Updated Launch')

  const rebuilt = await adapter.build(patchedSource, nextContext)
  const rebuiltInspect = await inspectPptx(rebuilt.bytes)
  assert.match(rebuiltInspect.slideXml[0], /<a:t>Updated Launch<\/a:t>/)
})

test('rejects overflow in strict mode and records layoutWarnings in user-edit mode', async () => {
  const longText = 'Dense bullet point text '.repeat(70)
  const doc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Capacity Check',
    layoutIntent: 'cover',
    nodes: [{ id: 'n1', kind: 'subtitle', text: longText }],
    provenance: [{ text: 'Capacity Check', kind: 'wording', origin: 'user' }],
  })

  await assert.rejects(
    adapter.build('', { design, layoutId: 'cover', assets: [], document: doc }),
    error => error?.code === 'FORMAT_CAPACITY_EXCEEDED',
  )

  const userBuilt = await adapter.build('', {
    design,
    layoutId: 'cover',
    assets: [],
    document: doc,
    editMode: 'user-edit',
  })
  assert.ok(userBuilt.layoutWarnings?.some(warning => warning.code === 'ARTIFACT_OVERFLOW'))
  assert.equal(userBuilt.previewPayload?.kind, 'image')
})
