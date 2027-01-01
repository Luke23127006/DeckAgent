import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, readdir, writeFile, readFile, mkdir, symlink } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeckStore, outlineImageNeeds } from '../lib/index.js'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { brief } from './fixtures/brief.mjs'

async function fixture(t, options = {}, image) {
  const dir = await mkdtemp(join(tmpdir(), 'artifact-publication-'))
  let active = true
  const closeAfter = []
  const decks = new DeckStore(join(dir, 'deck.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    activeRequest: () => active,
    artifactRoot: join(dir, 'artifacts'),
    renderCheck: async () => {},
    ...options,
  })
  t.after(async () => {
    decks.close()
    for (const owned of closeAfter) owned.close()
    await rm(dir, { recursive: true, force: true })
  })
  const draft = brief()
  draft.sources.modelKnowledge = true
  draft.proposedSlideCount = 1
  draft.purpose = 'Explain'
  draft.answers = [{ topic: 'images', value: 'None' }]
  if (image?.web) {
    draft.images = { mode: 'public-research', attachmentIds: [], unmetRequirements: [] }
  } else if (image) {
    draft.images = { mode: 'attachments', attachmentIds: [image.attachmentId], unmetRequirements: [] }
    draft.sources.refs = [image.source]
  }
  const b = decks.saveBrief('chat', { expectedVersion: 0, draft })
  const p = decks.proposeBoundOutline('chat', {
    requestId: 'review',
    responseIndex: 1,
    expectedOutline: null,
    expectedBrief: { briefId: b.briefId, version: 1 },
    draft: {
      overview: 'Plan',
      revisionSuggestions: [],
      slides: [
        {
          title: 'Purpose',
          content: 'Explain the purpose',
          blocks: [
            { kind: 'bullets', items: ['Explain the purpose'] },
            ...(image?.web
              ? [{ kind: 'web-image', query: 'solar energy', required: image.required !== false }]
              : image
                ? [{ kind: 'image', attachmentId: image.attachmentId }]
                : []),
          ],
          sources: image && !image.web ? [image.source] : [],
        },
      ],
    },
  })
  const receipt = decks.confirmGeneration(
    'chat',
    { confirmationId: 'confirm', outlineId: p.outlineId, outlineVersion: 1, briefId: b.briefId, briefVersion: 1 },
    { provider: 'test', model: 'model' },
  )
  decks.admitGeneration('chat', receipt.intentId, receipt.requestId)
  const grant = decks.startGeneration('chat', receipt.intentId, receipt.requestId)
  const cap = decks.generationCapability(grant, new AbortController().signal)
  return {
    dir,
    decks,
    grant,
    cap,
    p,
    closeAfter,
    stop() {
      active = false
    },
  }
}

/** Records the origin of each text of the planned slide, as the generation run does before publication. */
const ready = (cap, stage) =>
  cap.provenance(stage.stageId, [
    { text: 'Purpose', kind: 'wording', origin: 'general-knowledge' },
    { text: 'Explain the purpose', kind: 'wording', origin: 'general-knowledge' },
  ])

test('published provenance keeps real locations and rejects facts attributed only to model knowledge', async t => {
  const f = await fixture(t)
  const cap = f.decks.generationCapability(f.grant, new AbortController().signal)
  const slide = f.p.slides[0]
  const stage = cap.begin(slide.slideId, 'title-body')
  assert.throws(
    () => cap.provenance(stage.stageId, [{ text: 'Explain the purpose', kind: 'fact', origin: 'general-knowledge' }]),
    { code: 'PROVENANCE_INVALID' },
  )
  cap.provenance(
    stage.stageId,
    [
      { text: 'Purpose', kind: 'wording', origin: 'general-knowledge' },
      { text: 'Explain the purpose', kind: 'wording', origin: 'general-knowledge' },
    ],
    'Explain the purpose to the audience with a concrete example.',
  )
  cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
  await cap.publish({
    stageId: stage.stageId,
    slideId: slide.slideId,
    expectedRevision: 0,
    publicationId: 'with-provenance',
  })
  assert.deepEqual(f.decks.content('chat', slide.slideId, 1).provenance, [
    { text: 'Purpose', kind: 'wording', origin: 'general-knowledge' },
    { text: 'Explain the purpose', kind: 'wording', origin: 'general-knowledge' },
  ])
  assert.equal(
    f.decks.content('chat', slide.slideId, 1).notes,
    'Explain the purpose to the audience with a concrete example.',
  )
  assert.equal(f.decks.content('chat', slide.slideId, 1).html.includes('concrete example'), false)
})

// Expected values source: docs/UCs/deck.md (FR-024, FR-024.c).
test('a remark that is not on the slide does not refuse the slide and is not saved as an origin', async t => {
  /** The rule of the real render check: the page shows each necessary text. */
  const renderCheck = async (html, required) => {
    const shown = html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    assert.deepEqual(
      required.filter(text => !shown.includes(text)),
      [],
    )
  }
  const f = await fixture(t, { renderCheck })
  const slideId = f.p.slides[0].slideId
  const stage = f.cap.begin(slideId, 'title-body')
  const origins = [
    { text: 'Purpose', kind: 'wording', origin: 'general-knowledge' },
    { text: 'Explain the purpose', kind: 'wording', origin: 'general-knowledge' },
    { text: 'the purpose', kind: 'placeholder', origin: 'unknown' },
  ]
  const remark = { text: 'The schedule is not known yet.', kind: 'placeholder', origin: 'unknown' }
  f.cap.provenance(stage.stageId, [...origins, remark])
  f.cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
  const input = { stageId: stage.stageId, slideId, expectedRevision: 0, publicationId: 'with-remark' }
  assert.deepEqual(await f.cap.validate(input), [])
  await f.cap.publish(input)
  assert.deepEqual(f.decks.content('chat', slideId, 1).provenance, origins)
})

test('chunk retries are exact, only finalized validated artifacts publish, and late writes preserve the last-good revision', async t => {
  const f = await fixture(t)
  const slideId = f.p.slides[0].slideId
  const stage = f.cap.begin(slideId, 'title-body')
  ready(f.cap, stage)
  const html = stage.starter
  const chunk = { sequence: 0, text: html, final: true }
  const final = f.cap.append(stage.stageId, chunk)
  assert.deepEqual(f.cap.append(stage.stageId, chunk), final)
  assert.throws(() => f.cap.append(stage.stageId, { ...chunk, text: '<h1>Other</h1>' }), {
    code: 'STAGE_CHUNK_CONFLICT',
  })
  const publication = { stageId: stage.stageId, slideId, publicationId: 'pub-1', expectedRevision: 0 }
  const both = await Promise.all([f.cap.publish(publication), f.cap.publish(publication)])
  const first = both[0]
  assert.deepEqual(both[1], first)
  assert.deepEqual(f.cap.append(stage.stageId, chunk), final)
  assert.deepEqual(await f.cap.publish(publication), first)
  assert.match(f.decks.content('chat', slideId, 1).html, /--color-accent/)
  assert.ok((await readdir(join(f.dir, 'artifacts'))).some(n => n.endsWith('.html')))
  f.stop()
  await assert.rejects(f.cap.publish({ ...publication, publicationId: 'late', expectedRevision: 1 }), {
    code: 'GENERATION_REQUEST_INACTIVE',
  })
  assert.equal(f.decks.snapshot('chat').slides[0].revision, 1)
})

test('foreign grants, partial chunks, bounds, revision conflicts and interrupted rendering cannot publish', async t => {
  let stop
  const f = await fixture(t, {
    renderCheck: async () => {
      if (stop) stop()
    },
  })
  const slideId = f.p.slides[0].slideId
  assert.throws(() => f.decks.generationCapability({ ...f.grant }, new AbortController().signal), {
    code: 'GENERATION_GRANT_INVALID',
  })
  assert.throws(() => f.cap.begin('foreign', 'title-body'), { code: 'DECK_SLIDE_NOT_FOUND' })
  assert.throws(() => f.cap.begin(slideId, 'custom'), { code: 'DESIGN_LAYOUT_INCOMPATIBLE' })
  const a = f.cap.begin(slideId, 'title-body')
  const b = f.cap.begin(slideId, 'title-body')
  assert.throws(() => f.cap.begin(slideId, 'title-body'), { code: 'STAGE_LIMIT' })
  assert.throws(() => f.cap.append(a.stageId, { sequence: 0, text: 'x'.repeat(8193), final: true }), {
    code: 'STAGE_CHUNK_INVALID',
  })
  assert.throws(() => f.cap.append(a.stageId, { sequence: 1, text: 'x', final: true }), {
    code: 'STAGE_SEQUENCE_CONFLICT',
  })
  ready(f.cap, a)
  ready(f.cap, b)
  const half = a.starter.indexOf('</h1>') + 5
  f.cap.append(a.stageId, { sequence: 0, text: a.starter.slice(0, half), final: false })
  await assert.rejects(f.cap.publish({ stageId: a.stageId, slideId, publicationId: 'partial', expectedRevision: 0 }), {
    code: 'STAGE_INCOMPLETE',
  })
  f.cap.append(a.stageId, { sequence: 1, text: a.starter.slice(half), final: true })
  await assert.rejects(f.cap.publish({ stageId: a.stageId, slideId, publicationId: 'stale', expectedRevision: 1 }), {
    code: 'DECK_CONFLICT',
  })
  assert.equal(f.decks.snapshot('chat').slides[0].revision, 0)
  f.cap.append(b.stageId, { sequence: 0, text: b.starter, final: true })
  stop = () => f.stop()
  await assert.rejects(f.cap.publish({ stageId: b.stageId, slideId, publicationId: 'stopped', expectedRevision: 0 }), {
    code: 'GENERATION_REQUEST_INACTIVE',
  })
  assert.equal(f.decks.snapshot('chat').slides[0].revision, 0)
})

test('metadata commit failure leaves last-good pointers intact; restart removes only managed orphans and detects missing published bytes', async t => {
  const f = await fixture(t)
  const slideId = f.p.slides[0].slideId
  const make = () => {
    const s = f.cap.begin(slideId, 'title-body')
    ready(f.cap, s)
    f.cap.append(s.stageId, { sequence: 0, text: s.starter, final: true })
    return s
  }
  const first = make()
  await f.cap.publish({
    stageId: first.stageId,
    slideId,
    publicationId: 'first',
    expectedRevision: 0,
  })
  const good = f.decks.content('chat', slideId, 1)
  const db = new DatabaseSync(join(f.dir, 'deck.sqlite'))
  db.exec("CREATE TRIGGER fail_artifact BEFORE INSERT ON artifact_revisions BEGIN SELECT RAISE(ABORT,'fault'); END")
  const second = make()
  await assert.rejects(
    f.cap.publish({
      stageId: second.stageId,
      slideId,
      publicationId: 'second',
      expectedRevision: 1,
    }),
    { code: 'DECK_STORAGE' },
  )
  assert.deepEqual(f.decks.content('chat', slideId, 1), good)
  assert.equal(f.decks.snapshot('chat').slides[0].revision, 1)
  db.close()
  f.decks.close()
  await writeFile(join(f.dir, 'artifacts', 'keep-user-file.txt'), 'keep')
  const reopened = new DeckStore(join(f.dir, 'deck.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    artifactRoot: join(f.dir, 'artifacts'),
  })
  f.closeAfter.push(reopened)
  assert.deepEqual(reopened.content('chat', slideId, 1), good)
  const files = await readdir(join(f.dir, 'artifacts'))
  assert.equal(files.filter(f => f.endsWith('.html')).length, 1)
  assert.equal(
    files.some(f => f.endsWith('.part')),
    false,
  )
  assert.ok(files.includes('keep-user-file.txt'))
  await writeFile(
    join(
      f.dir,
      'artifacts',
      files.find(f => f.endsWith('.html')),
    ),
    'corrupt',
  )
  assert.throws(() => reopened.content('chat', slideId, 1), { code: 'ARTIFACT_CORRUPT' })
})

test('managed PNG assets retain provenance, materialize only published bytes and reject foreign attachment identities', async t => {
  const bytes = await readFile(new URL('../../../../apps/host/tests/fixtures/attachments/sample.png', import.meta.url))
  const attachmentId = 'att-00000000-0000-0000-0000-000000000001'
  const source = { sourceId: 'src-00000000-0000-0000-0000-000000000001', version: 1, kind: 'attachment' }
  const f = await fixture(
    t,
    { preparedImage: async () => ({ bytes, source, originalDigest: 'a'.repeat(64), parsedDigest: 'b'.repeat(64) }) },
    { attachmentId, source },
  )
  const slideId = f.p.slides[0].slideId
  const stage = f.cap.begin(slideId, 'image-text')
  await assert.rejects(f.cap.image(stage.stageId, slideId, 'att-00000000-0000-0000-0000-000000000002'), {
    code: 'ARTIFACT_ASSET_UNAVAILABLE',
  })
  const asset = await f.cap.image(stage.stageId, slideId, attachmentId)
  assert.deepEqual(asset.source, source)
  assert.equal(asset.originalDigest, 'a'.repeat(64))
  ready(f.cap, stage)
  f.cap.append(stage.stageId, { sequence: 0, text: f.cap.draft(stage.stageId).starter, final: true })
  await f.cap.publish({
    stageId: stage.stageId,
    slideId,
    publicationId: 'image',
    expectedRevision: 0,
  })
  const html = f.decks.content('chat', slideId, 1).html
  assert.match(html, /data:image\/png;base64,/)
  assert.equal(html.includes(`asset:${asset.assetId}`), false)
})

test('artifact storage refuses a redirected managed parent before creating files inside a project folder', async t => {
  const f = await fixture(t)
  const project = join(f.dir, 'project'),
    redirect = join(f.dir, 'redirect')
  await mkdir(project)
  await writeFile(join(project, 'notes.txt'), 'unchanged source')
  await symlink(project, redirect, process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => new DeckStore(join(f.dir, 'deck.sqlite'), { artifactRoot: join(redirect, 'decks') }), {
    code: 'ARTIFACT_STORAGE_UNAVAILABLE',
  })
  assert.deepEqual(await readdir(project), ['notes.txt'])
  assert.equal(await readFile(join(project, 'notes.txt'), 'utf8'), 'unchanged source')
})

test('corrupt prepared_images JSON fails with ARTIFACT_CORRUPT instead of DECK_STORAGE', async t => {
  const f = await fixture(t, {}, { web: true, required: false })
  const db = new DatabaseSync(join(f.dir, 'deck.sqlite'))
  f.closeAfter.push(db)
  db.prepare('INSERT INTO prepared_images VALUES(?,?,?,?)').run('chat', f.p.outlineId, 'corrupt-key', '{not-valid-json')
  const needId = outlineImageNeeds(f.p)[0].needId
  assert.throws(() => f.decks.restoredOutlineImage('chat', f.p.outlineId, needId), { code: 'ARTIFACT_CORRUPT' })
})

test('corrupt artifact_revisions manifest JSON fails with ARTIFACT_CORRUPT on notes and provenance readback', async t => {
  const f = await fixture(t)
  const db = new DatabaseSync(join(f.dir, 'deck.sqlite'))
  f.closeAfter.push(db)
  const slideId = f.p.slides[0].slideId
  db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run('chat', slideId, 1, '')
  db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
    'chat',
    slideId,
    1,
    'artifact-00000000-0000-0000-0000-000000000001',
    'a'.repeat(64),
    '{not-valid-json',
  )
  assert.throws(() => f.decks.provenance('chat', slideId, 1), { code: 'ARTIFACT_CORRUPT' })
  assert.throws(() => f.decks.slideMetadata('chat', slideId, 1), { code: 'ARTIFACT_CORRUPT' })
})
