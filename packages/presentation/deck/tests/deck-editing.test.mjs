/**
 * Tests: `DeckStore.editSlide` and `DeckStore.editDeck` immutable revision commits,
 * metadata-only fast paths (skipping CDP), overflow warning persistence, idempotency receipts,
 * and optimistic locking (`DECK_STALE`, `DECK_CONFLICT`).
 *
 * Environment: pure Node.js (`node:test`) with temp SQLite database and artifact directory.
 * Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-editing.test.mjs`
 * Expected values source: `docs/build/direct-edit/plan/task-05-implement-shared-revision-pipeline-in-deck-store.md`.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { DeckStore } from '../lib/index.js'
import { brief } from './fixtures/brief.mjs'

async function setupPublishedDeck(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-edit-'))
  let renderCalls = 0
  const renderModes = []
  const notices = []
  const store = new DeckStore(join(dir, 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    activeRequest: () => true,
    artifactRoot: join(dir, 'artifacts'),
    onDeckChanged: (id, version) => notices.push({ id, version }),
    renderCheck: async (_html, _text, _signal, mode) => {
      renderCalls++
      renderModes.push(mode ?? 'strict')
      return {
        regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
        warnings:
          mode === 'user-edit'
            ? [{ code: 'ARTIFACT_OVERFLOW', path: 'document.__title', message: 'Title overflows container.' }]
            : [],
      }
    },
    ...options,
  })
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const draft = brief()
  draft.template = { id: 'html-basic', version: 3 }
  draft.sources.modelKnowledge = true
  draft.proposedSlideCount = 2
  draft.purpose = 'Explain'
  draft.answers = [{ topic: 'images', value: 'None' }]
  const b = store.saveBrief('chat-1', { expectedVersion: 0, draft })
  const p = store.proposeBoundOutline('chat-1', {
    requestId: 'review',
    responseIndex: 1,
    expectedOutline: null,
    expectedBrief: { briefId: b.briefId, version: 1 },
    draft: {
      overview: 'Plan',
      revisionSuggestions: [],
      slides: [
        {
          title: 'Intro',
          content: 'Opening summary',
          blocks: [{ kind: 'bullets', items: ['Opening summary'] }],
          sources: [],
        },
        {
          title: 'Details',
          content: 'Supporting points',
          blocks: [{ kind: 'bullets', items: ['Supporting points'] }],
          sources: [],
        },
      ],
    },
  })
  const receipt = store.confirmGeneration(
    'chat-1',
    { confirmationId: 'confirm', outlineId: p.outlineId, outlineVersion: 1, briefId: b.briefId, briefVersion: 1 },
    { provider: 'test', model: 'model' },
  )
  store.admitGeneration('chat-1', receipt.intentId, receipt.requestId)
  const grant = store.startGeneration('chat-1', receipt.intentId, receipt.requestId)
  const cap = store.generationCapability(grant, new AbortController().signal)

  for (const [index, slide] of p.slides.entries()) {
    const stage = cap.begin(slide.slideId, 'title-body')
    cap.provenance(stage.stageId, [
      { text: slide.title, kind: 'wording', origin: 'general-knowledge' },
      { text: slide.content, kind: 'wording', origin: 'general-knowledge' },
    ])
    cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
    await cap.publish({
      stageId: stage.stageId,
      slideId: slide.slideId,
      expectedRevision: 0,
      publicationId: `pub-${index + 1}`,
    })
  }
  store.finishGeneration('chat-1', receipt.intentId, receipt.requestId, 'completed')

  return {
    store,
    slides: p.slides,
    notices,
    get renderCalls() {
      return renderCalls
    },
    renderModes,
  }
}

test('editSlide rejects unconfirmed deck without calling renderer or listeners', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-edit-empty-'))
  let renderCalls = 0
  const notices = []
  const store = new DeckStore(join(dir, 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    artifactRoot: join(dir, 'artifacts'),
    onDeckChanged: (id, version) => notices.push({ id, version }),
    renderCheck: async () => {
      renderCalls++
    },
  })
  try {
    assert.equal(typeof store.editSlide, 'function')
    assert.equal(typeof store.editDeck, 'function')
    await assert.rejects(
      () =>
        store.editSlide('chat-1', 's1', {
          editId: 'edit-1',
          expectedVersion: 1,
          expectedRevision: 1,
          operations: [{ kind: 'update-title', title: 'Updated' }],
        }),
      error => error?.code === 'DECK_NOT_CONFIRMED',
    )
    assert.equal(renderCalls, 0)
    assert.equal(notices.length, 0)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('editSlide commits immutable revision, skips CDP on notes-only edit, and enforces idempotency and locks', async t => {
  const ctx = await setupPublishedDeck(t)
  const slideId = ctx.slides[0].slideId
  const initialSnapshot = ctx.store.snapshot('chat-1')
  const initialRenderCalls = ctx.renderCalls

  // 1. Content edit creates immutable revision 2, runs renderCheck in user-edit mode, persists regions + warnings.
  const edit1 = await ctx.store.editSlide('chat-1', slideId, {
    editId: 'edit-title-1',
    expectedVersion: initialSnapshot.version,
    expectedRevision: 1,
    operations: [{ kind: 'update-title', title: 'Updated Intro' }],
  })
  assert.equal(edit1.version, initialSnapshot.version + 1)
  assert.equal(edit1.slide.revision, 2)
  assert.equal(edit1.slide.document?.title, 'Updated Intro')
  assert.equal(edit1.slide.preview?.kind, 'html')
  assert.equal(edit1.slide.regions?.length, 1)
  assert.equal(edit1.slide.layoutWarnings?.length, 1)
  assert.equal(edit1.slide.layoutWarnings?.[0]?.code, 'ARTIFACT_OVERFLOW')
  assert.equal(edit1.slide.capabilities?.text, true)
  assert.equal(ctx.renderCalls, initialRenderCalls + 1)
  assert.equal(ctx.renderModes.at(-1), 'user-edit')

  // Previous revision 1 remains intact and immutable.
  const rev1 = ctx.store.content('chat-1', slideId, 1)
  assert.equal(rev1.document?.title, 'Intro')

  // 2. Idempotent retry returns saved receipt without another render or version bump.
  const retry = await ctx.store.editSlide('chat-1', slideId, {
    editId: 'edit-title-1',
    expectedVersion: initialSnapshot.version,
    expectedRevision: 1,
    operations: [{ kind: 'update-title', title: 'Updated Intro' }],
  })
  assert.equal(retry.version, edit1.version)
  assert.equal(retry.slide.revision, 2)
  assert.equal(ctx.renderCalls, initialRenderCalls + 1)

  // Reusing editId with different operations throws DECK_PUBLICATION_CONFLICT.
  await assert.rejects(
    () =>
      ctx.store.editSlide('chat-1', slideId, {
        editId: 'edit-title-1',
        expectedVersion: initialSnapshot.version,
        expectedRevision: 1,
        operations: [{ kind: 'update-title', title: 'Conflicting Title' }],
      }),
    error => error?.code === 'DECK_PUBLICATION_CONFLICT',
  )

  // 3. Optimistic lock checks: stale version -> DECK_STALE, stale revision -> DECK_CONFLICT.
  await assert.rejects(
    () =>
      ctx.store.editSlide('chat-1', slideId, {
        editId: 'edit-stale-ver',
        expectedVersion: initialSnapshot.version,
        expectedRevision: 2,
        operations: [{ kind: 'update-title', title: 'Stale' }],
      }),
    error => error?.code === 'DECK_STALE',
  )
  await assert.rejects(
    () =>
      ctx.store.editSlide('chat-1', slideId, {
        editId: 'edit-stale-rev',
        expectedVersion: edit1.version,
        expectedRevision: 1,
        operations: [{ kind: 'update-title', title: 'Stale rev' }],
      }),
    error => error?.code === 'DECK_CONFLICT',
  )

  // 4. Notes-only edit skips renderCheck (metadata-only fast path) and preserves regions/warnings.
  const rendersBeforeNotes = ctx.renderCalls
  const notesEdit = await ctx.store.editSlide('chat-1', slideId, {
    editId: 'edit-notes-1',
    expectedVersion: edit1.version,
    expectedRevision: 2,
    operations: [{ kind: 'update-notes', notes: 'Speak slowly on slide 1.' }],
  })
  assert.equal(notesEdit.version, edit1.version + 1)
  assert.equal(notesEdit.slide.revision, 3)
  assert.equal(notesEdit.slide.notes, 'Speak slowly on slide 1.')
  assert.equal(notesEdit.slide.regions?.length, 1)
  assert.equal(notesEdit.slide.layoutWarnings?.length, 1)
  assert.equal(ctx.renderCalls, rendersBeforeNotes)
})

test('editDeck supports reorder-slides, delete-slide without CDP, and insert-slide with CDP', async t => {
  const ctx = await setupPublishedDeck(t)
  const snap0 = ctx.store.snapshot('chat-1')
  const [s1, s2] = snap0.slides.map(s => s.slideId)
  const rendersBeforeReorder = ctx.renderCalls

  // 1. Reorder slides skips CDP.
  const reordered = await ctx.store.editDeck('chat-1', {
    editId: 'deck-reorder-1',
    expectedVersion: snap0.version,
    operations: [{ kind: 'reorder-slides', slideIds: [s2, s1] }],
  })
  assert.equal(reordered.deck.version, snap0.version + 1)
  assert.deepEqual(
    reordered.deck.slides.map(s => s.slideId),
    [s2, s1],
  )
  assert.equal(ctx.renderCalls, rendersBeforeReorder)

  // Idempotent retry returns same snapshot.
  const reorderRetry = await ctx.store.editDeck('chat-1', {
    editId: 'deck-reorder-1',
    expectedVersion: snap0.version,
    operations: [{ kind: 'reorder-slides', slideIds: [s2, s1] }],
  })
  assert.equal(reorderRetry.deck.version, reordered.deck.version)

  // Stale expectedVersion fails with DECK_STALE.
  await assert.rejects(
    () =>
      ctx.store.editDeck('chat-1', {
        editId: 'deck-stale',
        expectedVersion: snap0.version,
        operations: [{ kind: 'reorder-slides', slideIds: [s1, s2] }],
      }),
    error => error?.code === 'DECK_STALE',
  )

  // 2. Insert slide builds starter artifact via adapter + renderCheck.
  const inserted = await ctx.store.editDeck('chat-1', {
    editId: 'deck-insert-1',
    expectedVersion: reordered.deck.version,
    operations: [{ kind: 'insert-slide', slideId: 's-new', title: 'Summary', layoutIntent: 'title-body', index: 1 }],
  })
  assert.equal(inserted.deck.version, reordered.deck.version + 1)
  assert.deepEqual(
    inserted.deck.slides.map(s => s.slideId),
    [s2, 's-new', s1],
  )
  assert.equal(ctx.renderCalls, rendersBeforeReorder + 1)
  const insertedContent = ctx.store.content('chat-1', 's-new', 1)
  assert.equal(insertedContent.document?.title, 'Summary')
  assert.equal(insertedContent.regions?.length, 1)

  // 3. Delete slide skips CDP and cleans up slide rows.
  const rendersBeforeDelete = ctx.renderCalls
  const deleted = await ctx.store.editDeck('chat-1', {
    editId: 'deck-delete-1',
    expectedVersion: inserted.deck.version,
    operations: [{ kind: 'delete-slide', slideId: s1 }],
  })
  assert.equal(deleted.deck.version, inserted.deck.version + 1)
  assert.deepEqual(
    deleted.deck.slides.map(s => s.slideId),
    [s2, 's-new'],
  )
  assert.equal(ctx.renderCalls, rendersBeforeDelete)
})
