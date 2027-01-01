/**
 * Tests: the deck list, the start of a setup from the theme of a deck, logo placement and image limits by use.
 * A reference image can exceed the 256 KiB logo limit up to the 20 MiB upload limit.
 * Environment: the Host of startApp with the fake OpenCode, a fake generation runtime, the real CDP renderer and a
 * temporary data folder. The fake calls the tool propose_design_system with the reading of `<log>.workflow.json`.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-deck-start.test.mjs
 * Expected values source: docs/UCs/design-systems.md (UC-010.A11, BR-017.V6, BR-017.V8, BR-017.V15, FR-097.h,
 * FR-099.h) and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { syntheticSfnt } from '../apps/host/tests/fixtures/synthetic-font.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'
import { encodePng } from '../scripts/lib/png.mjs'

const neutral = { id: 'deckagent-neutral', version: 1 }
const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {} }
const png = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 255) })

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

async function makeDeck(f, dir, accent) {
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
    draft.themeOverrides = { 'color.accent': accent }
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
          { title: 'Intro', content: 'Opening summary', blocks: [{ kind: 'bullets', items: ['Opening summary'] }], sources: [] },
          { title: 'Next', content: 'Second slide point', blocks: [{ kind: 'bullets', items: ['Second slide point'] }], sources: [] },
        ],
      },
    })
  } finally {
    decks.close()
  }
  const confirmed = await f.call(`sessions/${sessionId}/deck/confirm`, 'POST', {
    confirmationId: 'confirm-deck-start',
    outlineId: p.outlineId,
    outlineVersion: 1,
    briefId: b.briefId,
    briefVersion: 1,
  })
  assert.equal(confirmed.status, 200)
  await waitFor(async () => (await f.call(`sessions/${sessionId}/deck`)).data?.generation?.state === 'generated', 30000)
  return sessionId
}

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-deck-start-'))
  const options = { generationRuntime, providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const f = await startApp(dir, { options, credentials: new MemoryCredentials() })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await f.call('providers/test', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key: 'fixture',
    models: ['model-a'],
    new: true,
    expectedVersion: (await f.call('settings')).data.providersVersion,
  })
  const start = async (fields, reading) => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [reading] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId: 'setup-1',
      selection: { provider: 'test', model: 'model-a' },
      words: 'Brand rules. [workflow]',
      from: neutral,
      change: false,
      ...fields,
    })
    assert.equal(started.status, 202, JSON.stringify(started.data))
    const view = await waitFor(async () => {
      const value = (await f.call(`design-systems/proposals/${started.data.requestId}`)).data
      return value.status !== 'reading' && value
    }, 30000)
    assert.equal(view.status, 'proposed', JSON.stringify(view))
    return view
  }
  const save = body => f.call('design-systems', 'POST', body)
  const version = async () => (await f.call('design-systems')).data.version
  const upload = async (setupId, name, bytes) => {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([bytes]), name)
    const response = await fetch(`${f.app.origin}/api/design-systems/setups/${setupId}/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${f.app.token}` },
      body,
    })
    return { status: response.status, data: await response.json() }
  }
  return { f, dir, start, save, version, upload }
}


test('A setup starts from the theme of a deck', { timeout: 120000 }, async t => {
  const { f, dir, start } = await setup(t)
  const sessionId = await makeDeck(f, dir, '#123456')
  // The Host gives a chat the title of its first user message: here the message that confirms the outline.
  const title = 'Generate the explicitly confirmed Outline.'
  const list = (await f.call('design-systems/decks')).data.decks
  assert.deepEqual(
    list.map(item => [item.sessionId, item.theme['color.accent'], item.title]),
    [[sessionId, '#123456', title]],
  )
  const view = await start({ setupId: 'setup-deck', deck: sessionId }, empty)
  assert.equal(view.proposal.deck, sessionId)
  assert.equal(view.proposal.from.name, title)
  assert.equal(view.proposal.theme['color.accent'], '#123456')
  assert.equal(view.proposal.sources['color.accent'], 'kept')
  const code = async body => {
    const response = await f.call('design-systems/proposals', 'POST', body)
    return [response.status, response.data.error?.code]
  }
  const body = {
    setupId: 'setup-x',
    selection: { provider: 'test', model: 'model-a' },
    words: 'x',
    from: neutral,
    change: false,
  }
  assert.deepEqual(await code({ ...body, deck: 'chat-missing' }), [404, 'DESIGN_START_DECK_NOT_FOUND'])
  assert.deepEqual(await code({ ...body, deck: sessionId, change: true }), [400, 'INVALID_REQUEST'])
})

test('A save needs a placement for the logo', { timeout: 60000 }, async t => {
  const { start, save, version, upload } = await setup(t)
  assert.equal((await upload('setup-logo', 'logo.png', png)).data.use, 'logo')
  const unplaced = await start({ setupId: 'setup-logo' }, empty)
  assert.equal(unplaced.proposal.logoPlacementFrom, null)
  const body = { requestId: unplaced.requestId, name: 'Logo Brand', expectedVersion: await version() }
  const missing = await save(body)
  assert.deepEqual([missing.status, missing.data.error.code], [400, 'DESIGN_LOGO_PLACEMENT_MISSING'])
  const placement = { corner: 'top-right', size: 'medium' }
  const saved = await save({ ...body, logoPlacement: placement })
  assert.equal(saved.status, 200)
  const system = saved.data.list.designSystems.find(item => item.name === 'Logo Brand')
  assert.deepEqual(system.brandAssets[0].placement, placement)
  assert.equal((await upload('setup-words', 'logo.png', png)).status, 201)
  const words = await start(
    { setupId: 'setup-words', words: 'Use a small bottom-left logo. [workflow]' },
    { ...empty, logo: { corner: 'bottom-left', size: 'small', quote: 'Use a small bottom-left logo.', from: null } },
  )
  assert.equal(words.proposal.logoPlacementFrom, 'words')
  assert.deepEqual(words.proposal.brandAssets[0].placement, { corner: 'bottom-left', size: 'small' })
})

test('a logo assignment enforces 256 KiB and the setup keeps the font', async t => {
  const { upload, f } = await setup(t)
  const sized = size => Buffer.concat([png.subarray(0, 8), Buffer.alloc(size - 8)])
  const assign = (file, use) => f.call('design-systems/setups/setup-size/files/' + file.fileId + '/use', 'PUT', { use })
  const big = (await upload('setup-size', 'big.png', sized(262145))).data
  assert.deepEqual([big.state, big.rejectionCode, big.use], ['ready', null, null])
  assert.equal((await assign(big, 'reference')).status, 200)
  const refused = await assign(big, 'logo')
  assert.deepEqual([refused.status, refused.data.error.code], [400, 'BRAND_ASSET_TOO_LARGE'])
  const edge = (await upload('setup-size', 'edge.png', sized(262144))).data
  assert.equal(edge.state, 'ready')
  const accepted = await assign(edge, 'logo')
  assert.deepEqual(accepted.data.files.map(row => row.use), ['reference', 'logo'])
  const font = Buffer.concat([syntheticSfnt({ flavor: 'otf' }), Buffer.alloc(300000)])
  assert.equal((await upload('setup-size', 'Brand.otf', font)).data.state, 'ready')
})
