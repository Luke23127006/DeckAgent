/**
 * Tests: Host direct edit HTTP routes (`PATCH /api/sessions/:sessionId/deck/slides/:slideId` and
 * `PATCH /api/sessions/:sessionId/deck`), `409 SESSION_BUSY` run locking, optimistic locks
 * (`DECK_STALE`, `DECK_CONFLICT`), idempotent retries, and SSE `deck-changed` notifications.
 *
 * Environment: real local Host HTTP server (`startApp` on ephemeral port) with real CDP renderer
 * and temp `dataDir`.
 * Run: `pnpm build && node --test tests/integration/host/direct-edit-http.test.mjs` or `pnpm test:integration`.
 * Expected values source: `docs/build/direct-edit/plan/task-06-expose-direct-edit-host-routes-and-session-lock.md`.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { resolveDesign } from '@deckagent/design'
import { PptxFormatAdapter, inspectPptx } from '@deckagent/pptx-format'
import { decodeSlideDocument } from '@deckagent/presentation-document'
import { brief } from '../../fixtures/deck/brief.mjs'
import { startLocalWeb } from '../../../apps/host/lib/server.js'
import { startApp } from '../../fixtures/host/host-helpers.mjs'

async function readSseUntil(response, predicate, timeoutMs = 5000) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        const dataLine = chunk.split('\n').find(line => line.startsWith('data: '))
        if (!dataLine) continue
        const payload = JSON.parse(dataLine.slice(6))
        if (predicate(payload)) return payload
      }
    }
    throw new Error('Timed out waiting for matching SSE event')
  } finally {
    await reader.cancel().catch(() => {})
  }
}

test('rejects invalid edit bodies and unconfirmed decks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-http-basic-'))
  const app = await startLocalWeb({ dataDir: dir, port: 0 })
  try {
    const headers = {
      authorization: `Bearer ${app.token}`,
      'content-type': 'application/json',
    }
    const created = await fetch(`${app.origin}/api/sessions`, { method: 'POST', headers, body: '{}' }).then(r =>
      r.json(),
    )
    const sessionId = created.sessionId

    const bad = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ editId: 'e1', expectedVersion: 1, expectedRevision: 1, operations: [] }),
    })
    assert.equal(bad.status, 400)
    const badBody = await bad.json()
    assert.equal(badBody.error.code, 'EDIT_INVALID')

    const unconfirmed = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        editId: 'e2',
        expectedVersion: 1,
        expectedRevision: 1,
        operations: [{ kind: 'update-title', title: 'Updated' }],
      }),
    })
    assert.equal(unconfirmed.status, 409)
    const body = await unconfirmed.json()
    assert.equal(body.error.code, 'DECK_NOT_CONFIRMED')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rejects edits during active run and enforces idempotency, optimistic locks, and SSE notices', {
  timeout: 60000,
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-http-full-'))
  let signalPublished
  let releaseRun
  const publishedReady = new Promise(resolve => {
    signalPublished = resolve
  })
  const runGate = new Promise(resolve => {
    releaseRun = resolve
  })

  const generationRuntime = {
    async prepare() {
      return {
        selection: { provider: 'fixture', model: 'model' },
        async start(run) {
          const cap = run.presentation
          const slides = cap.plan().outline.slides
          for (const [index, slide] of slides.entries()) {
            const stage = cap.begin(slide.slideId, 'title-body')
            cap.provenance(stage.stageId, [
              { text: slide.title, kind: 'wording', origin: 'general-knowledge' },
              { text: slide.content, kind: 'wording', origin: 'general-knowledge' },
            ])
            cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
            await cap.publish({
              stageId: stage.stageId,
              slideId: slide.slideId,
              publicationId: `gen-pub-${index + 1}`,
              expectedRevision: 0,
            })
          }
          signalPublished()
          await runGate
          return { status: 'completed' }
        },
      }
    },
  }

  const f = await startApp(dir, { options: { generationRuntime } })
  try {
    const app = f.app
    const headers = {
      authorization: `Bearer ${app.token}`,
      'content-type': 'application/json',
    }
    const sessionId = (await f.call('sessions', 'POST', {})).data.sessionId

    const decks = new DeckStore(join(dir, 'data', 'db', 'decks.sqlite'))
    let b
    let p
    try {
      const draft = brief()
      draft.template = { id: 'html-basic', version: 3 }
      draft.sources.material = false
      draft.sources.modelKnowledge = true
      draft.proposedSlideCount = 2
      draft.purpose = 'Explain'
      draft.answers = [{ topic: 'images', value: 'None' }]
      b = decks.saveBrief(sessionId, { expectedVersion: 0, draft })
      p = decks.proposeBoundOutline(sessionId, {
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
              title: 'Next',
              content: 'Second slide point',
              blocks: [{ kind: 'bullets', items: ['Second slide point'] }],
              sources: [],
            },
          ],
        },
      })
    } finally {
      decks.close()
    }

    const confirmed = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/confirm`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        confirmationId: 'confirm-edit-test',
        outlineId: p.outlineId,
        outlineVersion: 1,
        briefId: b.briefId,
        briefVersion: 1,
      }),
    })
    assert.equal(confirmed.status, 200)
    await publishedReady

    const slideId = p.slides[0].slideId
    const slide2Id = p.slides[1].slideId

    // 1. Active Agent run locks both slide edit and deck edit with 409 SESSION_BUSY.
    const busySlide = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        editId: 'busy-1',
        expectedVersion: 3,
        expectedRevision: 1,
        operations: [{ kind: 'update-title', title: 'Blocked' }],
      }),
    })
    assert.equal(busySlide.status, 409)
    assert.equal((await busySlide.json()).error.code, 'SESSION_BUSY')

    const busyDeck = await fetch(`${app.origin}/api/sessions/${sessionId}/deck`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        editId: 'busy-2',
        expectedVersion: 3,
        operations: [{ kind: 'reorder-slides', slideIds: [slide2Id, slideId] }],
      }),
    })
    assert.equal(busyDeck.status, 409)
    assert.equal((await busyDeck.json()).error.code, 'SESSION_BUSY')

    // Release Agent run and wait for completion.
    releaseRun()
    for (let i = 0; i < 40; i++) {
      const snap = await fetch(`${app.origin}/api/sessions/${sessionId}/deck`, { headers }).then(r => r.json())
      if (snap.generation?.state === 'generated') break
      await new Promise(resolve => setTimeout(resolve, 50))
    }

    const snap0 = await fetch(`${app.origin}/api/sessions/${sessionId}/deck`, { headers }).then(r => r.json())
    assert.equal(snap0.generation?.state, 'generated')

    // 2. Open SSE deck-changed stream and perform a direct slide edit.
    const sseController = new AbortController()
    let noticePromise
    try {
      const sseRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/events`, {
        headers: { authorization: `Bearer ${app.token}` },
        signal: sseController.signal,
      })
      assert.equal(sseRes.status, 200)
      noticePromise = readSseUntil(sseRes, event => event.version === snap0.version + 1)

      const editRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-edit-1',
          expectedVersion: snap0.version,
          expectedRevision: 1,
          operations: [{ kind: 'update-title', title: 'Edited Via HTTP' }],
        }),
      })
      const editText = await editRes.text()
      assert.equal(editRes.status, 200, editText)
      const editBody = JSON.parse(editText)
      assert.equal(editBody.version, snap0.version + 1)
      assert.equal(editBody.slide.revision, 2)
      assert.equal(editBody.slide.document.title, 'Edited Via HTTP')
      assert.equal(editBody.slide.preview.kind, 'html')
      assert.ok(Array.isArray(editBody.slide.regions) && editBody.slide.regions.length > 0)
      assert.equal(editBody.slide.capabilities.text, true)

      const sseNotice = await noticePromise
      assert.equal(sseNotice.version, editBody.version)
      sseController.abort()

      // 3. Idempotent retry returns identical version and revision.
      const retryRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-edit-1',
          expectedVersion: snap0.version,
          expectedRevision: 1,
          operations: [{ kind: 'update-title', title: 'Edited Via HTTP' }],
        }),
      })
      assert.equal(retryRes.status, 200)
      const retryBody = await retryRes.json()
      assert.equal(retryBody.version, editBody.version)
      assert.equal(retryBody.slide.revision, 2)

      // 4. Stale expectedVersion -> 409 DECK_STALE; stale expectedRevision -> 409 DECK_CONFLICT.
      const staleVer = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-stale-ver',
          expectedVersion: snap0.version,
          expectedRevision: 2,
          operations: [{ kind: 'update-title', title: 'Stale' }],
        }),
      })
      assert.equal(staleVer.status, 409)
      assert.equal((await staleVer.json()).error.code, 'DECK_STALE')

      const staleRev = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-stale-rev',
          expectedVersion: editBody.version,
          expectedRevision: 1,
          operations: [{ kind: 'update-title', title: 'Stale rev' }],
        }),
      })
      assert.equal(staleRev.status, 409)
      assert.equal((await staleRev.json()).error.code, 'DECK_CONFLICT')

      // 5. PATCH /deck reorders slides without error.
      const reorderRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-reorder-1',
          expectedVersion: editBody.version,
          operations: [{ kind: 'reorder-slides', slideIds: [slide2Id, slideId] }],
        }),
      })
      assert.equal(reorderRes.status, 200)
      const reorderBody = await reorderRes.json()
      assert.equal(reorderBody.deck.version, editBody.version + 1)
      assert.deepEqual(
        reorderBody.deck.slides.map(s => s.slideId),
        [slide2Id, slideId],
      )

      // 6. Phase 1B: PATCH update-node-style persists overrides, returns capabilities.nodeStyleOverrides, and rejects unsafe values.
      const styleRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-style-1',
          expectedVersion: reorderBody.deck.version,
          expectedRevision: 2,
          operations: [
            {
              kind: 'update-node-style',
              nodeId: '__title',
              styleOverrides: { color: '#1d4ed8', fontWeight: 'bold', textAlign: 'center' },
            },
          ],
        }),
      })
      const styleText = await styleRes.text()
      assert.equal(styleRes.status, 200, styleText)
      const styleBody = JSON.parse(styleText)
      assert.equal(styleBody.slide.capabilities.nodeStyleOverrides, true)
      assert.deepEqual(styleBody.slide.document.titleStyleOverrides, {
        color: '#1d4ed8',
        fontWeight: 'bold',
        textAlign: 'center',
      })
      assert.ok(styleBody.slide.html.includes('color:#1d4ed8'))

      const reread = await fetch(
        `${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}/revisions/${styleBody.slide.revision}`,
        { headers },
      ).then(r => r.json())
      assert.equal(reread.capabilities.nodeStyleOverrides, true)
      assert.deepEqual(reread.document.titleStyleOverrides, {
        color: '#1d4ed8',
        fontWeight: 'bold',
        textAlign: 'center',
      })

      const unsafeStyle = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-style-bad',
          expectedVersion: styleBody.version,
          expectedRevision: styleBody.slide.revision,
          operations: [
            {
              kind: 'update-node-style',
              nodeId: '__title',
              styleOverrides: { color: 'javascript:alert(1)' },
            },
          ],
        }),
      })
      assert.equal(unsafeStyle.status, 400)
      assert.equal((await unsafeStyle.json()).error.code, 'EDIT_INVALID')

      // 7. Phase 2A: persists update-node-box overrides and rejects out-of-bounds boxes.
      const boxRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-box-1',
          expectedVersion: styleBody.version,
          expectedRevision: styleBody.slide.revision,
          operations: [
            {
              kind: 'update-node-box',
              nodeId: '__title',
              boxOverride: { x: 80, y: 40, width: 640, height: 88 },
            },
          ],
        }),
      })
      const boxText = await boxRes.text()
      assert.equal(boxRes.status, 200, boxText)
      const boxBody = JSON.parse(boxText)
      assert.equal(boxBody.slide.capabilities.freeformGeometry, true)
      assert.deepEqual(boxBody.slide.document.titleBoxOverride, { x: 80, y: 40, width: 640, height: 88 })
      assert.ok(boxBody.slide.html.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))

      const boxReread = await fetch(
        `${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}/revisions/${boxBody.slide.revision}`,
        { headers },
      ).then(r => r.json())
      assert.equal(boxReread.capabilities.freeformGeometry, true)
      assert.deepEqual(boxReread.document.titleBoxOverride, { x: 80, y: 40, width: 640, height: 88 })

      const badBox = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-box-bad',
          expectedVersion: boxBody.version,
          expectedRevision: boxBody.slide.revision,
          operations: [
            {
              kind: 'update-node-box',
              nodeId: '__title',
              boxOverride: { x: 1200, y: 40, width: 200, height: 88 },
            },
          ],
        }),
      })
      assert.equal(badBox.status, 400)
      assert.equal((await badBox.json()).error.code, 'EDIT_INVALID')
    } finally {
      sseController.abort()
      await noticePromise?.catch(() => {})
    }
  } finally {
    releaseRun()
    await f.app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('edits and inserts PPTX slides over Host HTTP routes without CDP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-http-pptx-'))
  const app = await startLocalWeb({ dataDir: dir, port: 0 })
  try {
    const headers = { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' }
    const created = await fetch(`${app.origin}/api/sessions`, { method: 'POST', headers, body: '{}' }).then(r =>
      r.json(),
    )
    const sessionId = created.sessionId
    await app.close()

    const dbPath = join(dir, 'db', 'decks.sqlite')
    const artifactRoot = join(dir, 'files', 'decks')
    mkdirSync(artifactRoot, { recursive: true })
    const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
    const design = resolveDesign()
    const doc = decodeSlideDocument({
      schemaVersion: 1,
      slideId: 's1',
      title: 'Host PPTX Title',
      layoutIntent: 'title-body',
      nodes: [{ id: 'n1', kind: 'bullets', items: ['First bullet'] }],
      provenance: [
        { text: 'Host PPTX Title', kind: 'wording', origin: 'user' },
        { text: 'First bullet', kind: 'wording', origin: 'user' },
      ],
    })
    const source = adapter.context({ design, layoutId: 'title-body', assets: [], document: doc }).starter
    const built = await adapter.build(source, { design, layoutId: 'title-body', assets: [], document: doc })
    const digest = createHash('sha256').update(built.bytes).digest('hex')

    const seedStore = new DeckStore(dbPath, { formats: [adapter], artifactRoot })
    seedStore.confirm(sessionId, { outlineId: 'out-pptx', slides: [{ slideId: 's1', title: 'Host PPTX Title' }] })
    seedStore.close()

    writeFileSync(join(artifactRoot, 'artifact-00000000-0000-4000-8000-000000000002.pptx'), built.bytes)

    const db = new DatabaseSync(dbPath)
    db.prepare('UPDATE slides SET revision=1 WHERE session_id=? AND slide_id=?').run(sessionId, 's1')
    db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(sessionId, 's1', 1, '')
    db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
      sessionId,
      's1',
      1,
      'artifact-00000000-0000-4000-8000-000000000002',
      digest,
      JSON.stringify({
        policyVersion: built.descriptor.policyVersion,
        artifact: built.descriptor,
        document: doc,
        nativeSource: source,
        sourceDigest: createHash('sha256').update(source).digest('hex'),
        assets: [],
        design,
        layoutId: 'title-body',
        sourceRefs: [],
        provenance: doc.provenance,
        imageOmissions: [],
        regions: built.regions,
        layoutWarnings: built.layoutWarnings,
      }),
    )
    db.close()

    const reopened = await startLocalWeb({ dataDir: dir, port: 0 })
    try {
      const authHeaders = { authorization: `Bearer ${reopened.token}`, 'content-type': 'application/json' }
      const readRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck/slides/s1/revisions/1`, {
        headers: authHeaders,
      })
      const readText = await readRes.text()
      assert.equal(readRes.status, 200, readText)
      const readBody = JSON.parse(readText)
      assert.equal(readBody.preview?.kind, 'image')
      assert.equal(readBody.preview?.mediaType, 'image/svg+xml')
      assert.deepEqual(readBody.capabilities, {
        text: true,
        notes: true,
        layoutSwitch: true,
        nodeStyleOverrides: false,
        freeformGeometry: false,
      })

      const patchRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          editId: 'http-pptx-edit-1',
          expectedVersion: 1,
          expectedRevision: 1,
          operations: [
            { kind: 'update-title', title: 'Updated Host PPTX' },
            { kind: 'update-notes', notes: 'HTTP speaker note' },
          ],
        }),
      })
      assert.equal(patchRes.status, 200)
      const patchBody = await patchRes.json()
      assert.equal(patchBody.slide.revision, 2)
      assert.equal(patchBody.slide.preview?.kind, 'image')

      const insertRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          editId: 'http-pptx-insert-1',
          expectedVersion: 2,
          operations: [{ kind: 'insert-slide', slideId: 's2', title: 'New PPTX Slide', layoutIntent: 'cover' }],
        }),
      })
      assert.equal(insertRes.status, 200)
      const insertBody = await insertRes.json()
      assert.equal(insertBody.deck.slides.length, 2)

      const verifyStore = new DeckStore(dbPath, { formats: [adapter], artifactRoot })
      try {
        const native = verifyStore.nativeArtifact(sessionId, 's1', 2)
        const inspected = await inspectPptx(native.bytes)
        assert.match(inspected.slideXml[0], /<a:t>Updated Host PPTX<\/a:t>/)
        assert.match(inspected.notesXml[0], /HTTP speaker note/)
      } finally {
        verifyStore.close()
      }
    } finally {
      await reopened.close()
    }
  } finally {
    await app.close().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})
