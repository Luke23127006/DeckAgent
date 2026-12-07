import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { decodeSlideDocument } from '@deckagent/presentation-document'
import { PptxFormatAdapter, inspectPptx } from '@deckagent/pptx-format'
import { DeckStore } from '../lib/index.js'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

test('edits, inserts, and reads back PPTX slides in DeckStore without calling renderCheck', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'da-pptx-deck-'))
  const dbPath = join(dir, 'decks.sqlite')
  const artifactRoot = join(dir, 'artifacts')
  mkdirSync(artifactRoot, { recursive: true })
  let store
  t.after(() => {
    store?.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
  const design = resolveDesign()
  const initialDoc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'PPTX Opening',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['Original point'] }],
    provenance: [
      { text: 'PPTX Opening', kind: 'wording', origin: 'user' },
      { text: 'Original point', kind: 'wording', origin: 'user' },
    ],
  })
  const initialSource = adapter.context({ design, layoutId: 'title-body', assets: [], document: initialDoc }).starter
  const initialBuilt = await adapter.build(initialSource, {
    design,
    layoutId: 'title-body',
    assets: [],
    document: initialDoc,
  })

  let renderCalls = 0
  const openStore = () =>
    new DeckStore(dbPath, {
      formats: [adapter],
      artifactRoot,
      renderCheck: async () => {
        renderCalls++
        throw new Error('CDP renderCheck must not run for PPTX slides')
      },
    })

  store = openStore()
  store.confirm('chat-pptx', { outlineId: 'out-1', slides: [{ slideId: 's1', title: 'PPTX Opening' }] })
  store.close()

  writeFileSync(join(artifactRoot, 'artifact-00000000-0000-4000-8000-000000000001.pptx'), initialBuilt.bytes)
  const manifest = JSON.stringify({
    policyVersion: initialBuilt.descriptor.policyVersion,
    artifact: initialBuilt.descriptor,
    document: initialDoc,
    nativeSource: initialSource,
    sourceDigest: sha256(Buffer.from(initialSource)),
    assets: [],
    design,
    layoutId: 'title-body',
    sourceRefs: [],
    provenance: initialDoc.provenance,
    imageOmissions: [],
    regions: initialBuilt.regions,
    layoutWarnings: initialBuilt.layoutWarnings,
  })
  const db = new DatabaseSync(dbPath)
  db.prepare('UPDATE slides SET revision=1 WHERE session_id=? AND slide_id=?').run('chat-pptx', 's1')
  db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run('chat-pptx', 's1', 1, '')
  db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
    'chat-pptx',
    's1',
    1,
    'artifact-00000000-0000-4000-8000-000000000001',
    sha256(initialBuilt.bytes),
    manifest,
  )
  db.close()

  store = openStore()

  const first = store.content('chat-pptx', 's1', 1)
  assert.equal(first.html, '')
  assert.equal(first.preview?.kind, 'image')
  assert.equal(first.preview?.mediaType, 'image/svg+xml')
  assert.ok((first.regions?.length ?? 0) >= 3)
  assert.deepEqual(first.capabilities, {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  })

  const edited = await store.editSlide('chat-pptx', 's1', {
    editId: 'edit-pptx-1',
    expectedVersion: 1,
    expectedRevision: 1,
    operations: [
      { kind: 'update-title', title: 'PPTX Revised' },
      { kind: 'update-bullets', nodeId: 'n1', items: ['Revised point'] },
    ],
  })
  assert.equal(edited.version, 2)
  assert.equal(edited.slide.revision, 2)
  assert.equal(edited.slide.preview?.kind, 'image')
  assert.notEqual(edited.slide.preview?.dataUrl, first.preview?.dataUrl)

  const notesEdit = await store.editSlide('chat-pptx', 's1', {
    editId: 'edit-pptx-notes',
    expectedVersion: 2,
    expectedRevision: 2,
    operations: [{ kind: 'update-notes', notes: 'Native PPTX presenter note.' }],
  })
  const native = store.nativeArtifact('chat-pptx', 's1', notesEdit.slide.revision)
  const inspected = await inspectPptx(native.bytes)
  assert.match(inspected.slideXml[0], /<a:t>PPTX Revised<\/a:t>/)
  assert.match(inspected.notesXml[0], /Native PPTX presenter note/)

  const inserted = await store.editDeck('chat-pptx', {
    editId: 'edit-pptx-insert',
    expectedVersion: 3,
    operations: [{ kind: 'insert-slide', slideId: 's2', title: 'Second PPTX Slide', layoutIntent: 'cover' }],
  })
  assert.equal(inserted.deck.slides.length, 2)
  const secondSlide = store.content('chat-pptx', 's2', 1)
  assert.equal(secondSlide.preview?.kind, 'image')
  assert.equal(renderCalls, 0)
})
