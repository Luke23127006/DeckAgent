/**
 * Tests: `PUT /api/sessions/:sessionId/deck/design-system` changes the design system of a generated deck. It checks the
 * body, the idempotent retry, the same version and a design system outside the catalog.
 *
 * Environment: a real Host from `startApp` with a fake generation runtime and the real CDP renderer, on a temporary
 * data folder. `insertDesignSystemRow` seeds a custom design system while the Host is closed.
 * Run: `corepack pnpm@11.28.5 build && node --test e2e/deck-design-change.test.mjs`
 * Expected values source: `docs/UCs/deck.md` (FR-093.c, FR-093.f, FR-093.g), `docs/UCs/design-systems.md` (BR-017.V9, FR-099.l) and `acmePayload` of the fixture.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { decodeDeckSnapshot } from '@deckagent/host-contracts'
import { startApp } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'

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
        return { status: 'completed' }
      },
    }
  },
}

test('A generated deck changes to a custom design system over HTTP', { timeout: 60000 }, async t => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#FFF4EC' }]
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-design-http-'))
  await (await startApp(dir, { options: { generationRuntime } })).app.close()
  insertDesignSystemRow(join(dir, 'data', 'db', 'web.sqlite'), {
    id: 'custom-a1',
    version: 1,
    name: 'Acme',
    payload: JSON.stringify({ ...JSON.parse(acmePayload), frame }),
  })
  const f = await startApp(dir, { options: { generationRuntime } })
  t.after(async () => {
    await f.app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  const sessionId = (await f.call('sessions', 'POST', {})).data.sessionId

  const decks = new DeckStore(join(dir, 'data', 'db', 'decks.sqlite'))
  let b
  let p
  try {
    const draft = brief()
    draft.template = { id: 'html-basic', version: 4 }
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

  const confirmed = await f.call(`sessions/${sessionId}/deck/confirm`, 'POST', {
    confirmationId: 'confirm-design-test',
    outlineId: p.outlineId,
    outlineVersion: 1,
    briefId: b.briefId,
    briefVersion: 1,
  })
  assert.equal(confirmed.status, 200)

  let snapshot
  for (let i = 0; i < 100; i++) {
    snapshot = (await f.call(`sessions/${sessionId}/deck`)).data
    if (snapshot?.generation?.state === 'generated') break
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.equal(snapshot.generation?.state, 'generated')
  assert.deepEqual(
    snapshot.slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )
  assert.deepEqual(
    decodeDeckSnapshot(snapshot, sessionId).slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )

  const route = `sessions/${sessionId}/deck/design-system`
  const body = { changeId: 'change-1', expectedVersion: snapshot.version, designSystem: { id: 'custom-a1', version: 1 } }
  const changed = await f.call(route, 'PUT', body)
  assert.equal(changed.status, 200, JSON.stringify(changed.data))
  assert.equal(changed.data.deck.version, snapshot.version + 1)
  assert.deepEqual(changed.data.deck.design.designSystem, { id: 'custom-a1', version: 1 })
  assert.equal(changed.data.deck.design.theme['color.accent'], '#F26B1D')
  assert.deepEqual(changed.data.replaced, [])
  assert.equal(changed.data.checked.slides, 2)
  assert.deepEqual(
    changed.data.deck.slides.map(slide => slide.layout),
    ['title-body', 'title-body'],
  )
  assert.deepEqual(changed.data.deck.design.frame, frame)

  const retry = await f.call(route, 'PUT', body)
  assert.equal(retry.status, 200)
  assert.deepEqual(retry.data, changed.data)

  const version = changed.data.deck.version
  const same = await f.call(route, 'PUT', { ...body, changeId: 'change-2', expectedVersion: version })
  assert.equal(same.status, 409)
  assert.equal(same.data.error.code, 'DESIGN_SYSTEM_UNCHANGED')

  const missing = await f.call(route, 'PUT', {
    changeId: 'change-3',
    expectedVersion: version,
    designSystem: { id: 'custom-missing', version: 1 },
  })
  assert.equal(missing.status, 404)
  assert.equal(missing.data.error.code, 'DESIGN_SYSTEM_NOT_FOUND')

  const invalid = await f.call(route, 'PUT', { changeId: 'change-4' })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.data.error.code, 'EDIT_INVALID')

  const first = p.slides[0].slideId
  const response = await fetch(`${f.app.origin}/api/sessions/${sessionId}/deck/slides/${first}/revisions/2`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(response.status, 200)
  assert.match(await response.text(), /F26B1D/i)
})
