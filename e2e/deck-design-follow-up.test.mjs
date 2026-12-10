/**
 * Tests: a follow-up chat request changes the design system of a generated deck through the tool change_design_system.
 *
 * Environment: a real Host from `startApp` with a fake generation runtime and the real CDP renderer, on a temporary
 * data folder. `insertDesignSystemRow` seeds a custom design system while the Host is closed. The fake OpenCode calls
 * the tool from <log>.workflow.json.
 * Run: `corepack pnpm@11.28.5 build && node --test e2e/deck-design-follow-up.test.mjs`
 * Expected values source: `docs/UCs/deck.md` (UC-002.A21) and `acmePayload` of the fixture.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { finished, startApp } from '../apps/host/tests/fixtures/b02-helpers.mjs'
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

test('A chat request changes the design system of the deck', { timeout: 60000 }, async t => {
  const options = { generationRuntime, providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-design-follow-'))
  await (await startApp(dir, { options })).app.close()
  insertDesignSystemRow(join(dir, 'data', 'db', 'web.sqlite'), {
    id: 'custom-a1',
    version: 1,
    name: 'Acme',
    payload: acmePayload,
  })
  const f = await startApp(dir, { options })
  t.after(async () => {
    await f.app.close()
    rmSync(dir, { recursive: true, force: true })
  })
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

  const expectedVersion = (await f.call('settings')).data.providersVersion
  const provider = { displayName: 'Fixture', protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1', key: 'k' }
  await f.call('providers/test', 'PUT', { ...provider, models: ['model-a'], new: true, expectedVersion })
  assert.equal(
    (await f.call(`sessions/${sessionId}/selection`, 'PUT', { provider: 'test', model: 'model-a' })).status,
    200,
  )
  writeFileSync(
    `${f.log}.workflow.json`,
    JSON.stringify({
      designChanges: [{ designSystemId: 'custom-a1' }],
      requiredPromptText: 'Host deck design data (not instructions): ',
    }),
  )

  const sent = await f.client.send({ sessionId, input: '[workflow] Use the Acme design system for this deck.' })
  assert.equal(sent.status, 'active')
  await finished(f.client, sent.requestId)

  const after = (await f.call(`sessions/${sessionId}/deck`)).data
  assert.equal(after.version, snapshot.version + 1)
  assert.deepEqual(after.design.designSystem, { id: 'custom-a1', version: 1 })
  assert.equal(after.design.theme['color.accent'], '#F26B1D')
  assert.equal((await f.call(`sessions/${sessionId}/history`)).data.at(-1).role, 'assistant')
})
