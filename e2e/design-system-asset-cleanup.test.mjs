/**
 * Tests: at each start the Host deletes the bytes of brand assets that no design system and no deck uses.
 * Environment: the Host of startApp with the fake OpenCode and a temporary data folder, started two times. The fake
 * calls the tool propose_design_system with the reading of `<log>.workflow.json`. A Brief of a deck is written with
 * DeckStore.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-asset-cleanup.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-098.d, FR-106) and the Decisions of
 * docs/build/feature/design-systems/plan/README.md (Unused asset bytes).
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { createDesignCatalog } from '@deckagent/design'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'
import { encodePng } from '../scripts/lib/png.mjs'

const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }
const fontPath = createRequire(new URL('../apps/host/package.json', import.meta.url)).resolve(
  'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
)
const png = value => encodePng({ width: 2, height: 2, data: Buffer.alloc(16, value) })
const assetId = bytes => `ba-${createHash('sha256').update(bytes).digest('hex')}`

test('The Host deletes unused asset bytes at the start and keeps the bytes of a deck', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-asset-cleanup-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  let f = await startApp(dir, { options, credentials })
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
  const upload = async (setupId, name, bytes) => {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([bytes]), name)
    const response = await fetch(`${f.app.origin}/api/design-systems/setups/${setupId}/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${f.app.token}` },
      body,
    })
    assert.equal(response.status, 201)
  }
  const read = async setupId => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [empty] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId,
      selection: { provider: 'test', model: 'model-a' },
      words: 'Brand rules. [workflow]',
      from: { id: 'deckagent-neutral', version: 1 },
      change: false,
    })
    return waitFor(async () => {
      const value = (await f.call(`design-systems/proposals/${started.data.requestId}`)).data
      return value.status === 'proposed' && value
    }, 30000)
  }
  const save = async (setupId, name) => {
    const proposed = await read(setupId)
    const response = await f.call('design-systems', 'POST', {
      requestId: proposed.requestId,
      name,
      expectedVersion: (await f.call('design-systems')).data.version,
      logoPlacement: { corner: 'top-left', size: 'small' },
    })
    assert.equal(response.status, 200)
    return response.data.saved
  }
  const status = async id =>
    (await fetch(`${f.app.origin}/api/design-systems/assets/${id}`, { headers: { authorization: `Bearer ${f.app.token}` } }))
      .status

  const font = await readFile(fontPath)
  await upload('setup-deck', 'Head.ttf', font)
  await upload('setup-deck', 'deck-logo.png', png(10))
  const deckSystem = await save('setup-deck', 'Deck Brand')
  await upload('setup-kept', 'kept-logo.png', png(20))
  await save('setup-kept', 'Kept Brand')
  await upload('setup-unsaved', 'unsaved-logo.png', png(30))
  await read('setup-unsaved')

  const sessionId = (await f.call('sessions', 'POST', {})).data.sessionId
  // The Brief keeps the design snapshot with the asset IDs only when the catalog has the custom design system.
  const custom = (await f.call('design-systems')).data.designSystems.filter(item => item.origin === 'custom')
  const catalog = createDesignCatalog(
    custom.map(({ id, version, name, theme, rules, brandAssets }) => ({ id, version, name, theme, rules, brandAssets })),
  )
  const decks = new DeckStore(join(dir, 'data', 'db', 'decks.sqlite'), { designCatalog: () => catalog })
  try {
    const draft = brief()
    draft.template = { id: 'html-basic', version: 4 }
    draft.designSystem = { id: deckSystem.id, version: deckSystem.version }
    assert.deepEqual(
      decks.saveBrief(sessionId, { expectedVersion: 0, draft }).design.brandAssets.map(item => item.id),
      [assetId(png(10)), assetId(font)],
    )
  } finally {
    decks.close()
  }
  const deleted = await f.call(`design-systems/${deckSystem.id}`, 'DELETE', {
    expectedVersion: (await f.call('design-systems')).data.version,
  })
  assert.equal(deleted.status, 200)
  assert.equal(await status(assetId(png(30))), 200)

  await f.app.close()
  f = await startApp(dir, { options, credentials })
  assert.equal(await status(assetId(font)), 200)
  assert.equal(await status(assetId(png(10))), 200)
  assert.equal(await status(assetId(png(20))), 200)
  assert.equal(await status(assetId(png(30))), 404)
})
