// Checks the save of a design system proposal over HTTP: the refusals, the new design system and the change of a
// custom design system.
// Environment: the Host of startApp with the fake OpenCode and a temporary data folder. The fake calls the tool
// propose_design_system with the reading of `<log>.workflow.json`. A seeded row gives a custom design system.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs
// Expected values source: docs/UCs/design-systems.md (UC-010 step 4, UC-010.A2, UC-010.A7, UC-010.A10, FR-097.b to
// FR-097.g, FR-099.f) and the Decisions of docs/build/feature/design-systems/plan/README.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'
import { samplePptx } from '../apps/host/tests/fixtures/sample-pptx.mjs'
import { encodePng } from '../scripts/lib/png.mjs'

const neutral = { id: 'deckagent-neutral', version: 1 }
const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {} }

async function setup(t, row) {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-save-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  if (row) {
    await (await startApp(dir, { options, credentials })).app.close()
    insertDesignSystemRow(join(dir, 'data', 'db', 'web.sqlite'), row)
  }
  const f = await startApp(dir, { options, credentials })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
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
  const read = async (setupId, reading, from = neutral, change = false, words = 'Brand rules. [workflow]') => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [reading] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId,
      selection: { provider: 'test', model: 'model-a' },
      words,
      from,
      change,
    })
    assert.equal(started.status, 202, JSON.stringify(started.data.error))
    const view = await waitFor(async () => {
      const value = (await f.call(`design-systems/proposals/${started.data.requestId}`)).data
      return value.status !== 'reading' && value
    }, 30000)
    assert.equal(view.status, 'proposed')
    return view
  }
  const save = body => f.call('design-systems', 'POST', body)
  const version = async () => (await f.call('design-systems')).data.version
  return { read, save, version, f }
}

test('A save refuses a conflict, a taken name and a stale list, and saves a new design system once', async t => {
  const { read, save, version } = await setup(t)
  const conflict = { ...empty, conflicts: [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }] }
  const conflicted = await read('setup-1', conflict)
  let response = await save({ requestId: conflicted.requestId, name: 'Acme Brand', expectedVersion: await version() })
  assert.deepEqual([response.status, response.data.error.code], [409, 'DESIGN_PROPOSAL_CONFLICT'])

  const valid = await read('setup-2', {
    ...empty,
    theme: { 'color.accent': '#F26B1D' },
    rules: [{ text: 'One idea per slide.', kind: 'preferred', from: null }],
  })
  const listVersion = await version()
  response = await save({ requestId: valid.requestId, name: ' deckagent   NEUTRAL ', expectedVersion: listVersion })
  assert.deepEqual(
    [response.status, response.data.error.code, response.data.error.detail],
    [409, 'DESIGN_SYSTEM_NAME_TAKEN', { designSystemId: 'deckagent-neutral' }],
  )
  response = await save({ requestId: valid.requestId, name: 'a'.repeat(201), expectedVersion: listVersion })
  assert.deepEqual([response.status, response.data.error.code], [400, 'DESIGN_SYSTEM_NAME_INVALID'])
  response = await save({ requestId: valid.requestId, name: 'Acme Brand', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.code], [409, 'DESIGN_SYSTEMS_STALE'])

  response = await save({ requestId: valid.requestId, name: '  Acme   Brand ', expectedVersion: listVersion })
  assert.equal(response.status, 200)
  assert.match(response.data.saved.id, /^ds-[0-9a-f-]{36}$/)
  assert.equal(response.data.saved.version, 1)
  assert.equal(response.data.list.version, listVersion + 1)
  const saved = response.data.list.designSystems.find(item => item.id === response.data.saved.id)
  assert.equal(saved.name, 'Acme Brand')
  assert.equal(saved.origin, 'custom')
  assert.equal(saved.theme['color.accent'], '#F26B1D')
  assert.deepEqual(saved.rules, ['One idea per slide.'])

  response = await save({ requestId: valid.requestId, name: 'Acme Brand 2', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])
  const another = await read('setup-3', empty)
  response = await save({ requestId: another.requestId, name: 'ACME brand', expectedVersion: listVersion + 1 })
  assert.deepEqual([response.status, response.data.error.detail], [409, { designSystemId: saved.id }])
})

test('A change of a custom design system keeps its ID and name and adds 1 to the version', async t => {
  const { read, save, version } = await setup(t, { id: 'custom-a1', version: 2, name: 'Acme', payload: acmePayload })
  const reading = {
    ...empty,
    theme: { 'color.accent': '#E4572E' },
    rules: [{ text: 'One idea per slide.', kind: 'preferred', from: null }],
  }
  const view = await read('setup-1', reading, { id: 'custom-a1', version: 2 }, true)
  assert.deepEqual(view.proposal.target, { id: 'custom-a1', version: 2, name: 'Acme' })
  const listVersion = await version()
  let response = await save({ requestId: view.requestId, name: 'Acme 2', expectedVersion: listVersion })
  assert.deepEqual([response.status, response.data.error.code], [400, 'DESIGN_SYSTEM_NAME_INVALID'])
  response = await save({ requestId: view.requestId, name: null, expectedVersion: listVersion })
  assert.equal(response.status, 200)
  assert.deepEqual(response.data.saved, { id: 'custom-a1', version: 3 })
  const custom = response.data.list.designSystems.filter(item => item.origin === 'custom')
  assert.equal(custom.length, 1)
  assert.equal(custom[0].name, 'Acme')
  assert.equal(custom[0].version, 3)
  assert.equal(custom[0].theme['color.accent'], '#E4572E')
  assert.deepEqual(custom[0].rules, ['One idea per slide.', 'Put the logo in the bottom-right corner.'])
  assert.notEqual(custom[0].savedAt, '2026-11-28T09:00:00.000Z')
})

const fontPath = createRequire(new URL('../apps/host/package.json', import.meta.url)).resolve(
  'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf',
)

test('A saved design system keeps its fonts and logo, and the bytes stay after a delete', async t => {
  const { read, save, version, f } = await setup(t)
  const font = await readFile(fontPath)
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
  for (const [name, bytes] of [['Head.ttf', font], ['logo.png', png]]) {
    const body = new FormData()
    body.append('expectedRevision', '0')
    body.append('file', new Blob([bytes]), name)
    const response = await fetch(`${f.app.origin}/api/design-systems/setups/setup-a/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${f.app.token}` },
      body,
    })
    assert.equal(response.status, 201)
  }
  const proposed = await read('setup-a', empty)
  const assets = proposed.proposal.brandAssets
  assert.deepEqual(assets.map(item => [item.kind, item.name, item.mediaType, item.role]), [
    ['logo', 'logo.png', 'image/png', null],
    ['font', 'Head.ttf', 'font/ttf', 'font.heading'],
  ])
  const fontId = assets[1].id
  assert.match(fontId, /^ba-[0-9a-f]{64}$/)
  assert.equal(proposed.proposal.theme['font.heading'], `"da-${fontId.slice(3, 19)}", system-ui, sans-serif`)
  assert.equal(proposed.proposal.sources['font.heading'], 'file')
  assert.deepEqual(proposed.proposal.fileSources['font.heading'], { file: 'Head.ttf', location: 'font file' })

  const placement = { corner: 'top-right', size: 'medium' }
  const saved = await save({
    requestId: proposed.requestId,
    name: 'Font Brand',
    expectedVersion: await version(),
    logoPlacement: placement,
  })
  assert.equal(saved.status, 200)
  const listed = saved.data.list.designSystems.find(item => item.id === saved.data.saved.id)
  const placed = assets.map(item => (item.kind === 'logo' ? { ...item, placement } : item))
  assert.deepEqual(listed.brandAssets, placed)

  const changed = await read('setup-b', empty, saved.data.saved, true)
  assert.deepEqual(changed.proposal.brandAssets, placed)

  const deleted = await f.call(`design-systems/${saved.data.saved.id}`, 'DELETE', {
    expectedVersion: await version(),
  })
  assert.equal(deleted.status, 200)
  const response = await fetch(`${f.app.origin}/api/design-systems/assets/${fontId}`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'font/ttf')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), font)
  const missing = await fetch(`${f.app.origin}/api/design-systems/assets/ba-${'0'.repeat(64)}`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(missing.status, 404)
})

const logoPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
const otherPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 50) })
const topRight = ['logo', 10972800, 228600, 914400, 381000]
const bottomLeft = ['logo', 609600, 6172200, 914400, 342900]

async function uploadFile(f, setupId, name, bytes) {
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

test('A sample PPTX gives the logo placement, and the words come first', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-p', 'logo.png', logoPng)
  const pptx = await samplePptx({ logo: logoPng, other: otherPng, master: [topRight], slides: [[topRight]] })
  await uploadFile(f, 'setup-p', 'brand.pptx', pptx)
  const placed = (await read('setup-p', empty)).proposal
  assert.deepEqual(placed.brandAssets.find(item => item.kind === 'logo').placement, { corner: 'top-right', size: 'large' })
  assert.equal(placed.logoPlacementFrom, 'file')
  assert.deepEqual(placed.logoPlacementFile, { file: 'brand.pptx', location: 'slide master 1' })
  const request = 'Use a small bottom-right logo.'
  const words = (await read('setup-p', { ...empty, logo: { corner: 'bottom-right', size: 'small', quote: request, from: null } },
    neutral, false, request + ' [workflow]')).proposal
  assert.deepEqual(words.brandAssets.find(item => item.kind === 'logo').placement, { corner: 'bottom-right', size: 'small' })
  assert.equal(words.logoPlacementFrom, 'words')
})

test('A logo in two corners of a sample PPTX has no placement, and the proposal tells why', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-q', 'logo.png', logoPng)
  const pptx = await samplePptx({ logo: logoPng, other: otherPng, master: [topRight], slides: [[bottomLeft]] })
  await uploadFile(f, 'setup-q', 'brand.pptx', pptx)
  const unclear = (await read('setup-q', empty)).proposal
  assert.equal(unclear.brandAssets.find(item => item.kind === 'logo').placement, undefined)
  assert.equal(unclear.logoPlacementFrom, null)
  assert.deepEqual(unclear.notUsed.at(-1), {
    kind: 'other',
    text: 'Logo position',
    reason: 'The logo is not in the same corner on each slide of this file.',
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
})

test('The review takes away a font, and the save keeps the other assets', async t => {
  const { read, save, version, f } = await setup(t)
  const font = await readFile(fontPath)
  await uploadFile(f, 'setup-r', 'Head.ttf', font)
  await uploadFile(f, 'setup-r', 'logo.png', logoPng)
  const proposed = await read('setup-r', empty)
  const [logoAsset, fontAsset] = proposed.proposal.brandAssets
  assert.deepEqual([logoAsset.kind, fontAsset.role], ['logo', 'font.heading'])
  const route = id => `design-systems/proposals/${proposed.requestId}/assets/${id}`

  const removed = await f.call(route(fontAsset.id), 'DELETE')
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.data.proposal.brandAssets.map(item => item.id), [logoAsset.id])
  assert.equal(removed.data.proposal.theme['font.heading'], 'system-ui, sans-serif')
  assert.equal(removed.data.proposal.sources['font.heading'], 'kept')
  assert.equal(removed.data.proposal.fileSources['font.heading'], undefined)
  const again = await f.call(route(fontAsset.id), 'DELETE')
  assert.deepEqual([again.status, again.data.error.code], [404, 'BRAND_ASSET_NOT_FOUND'])
  const unknown = await f.call(`design-systems/proposals/req-unknown/assets/${fontAsset.id}`, 'DELETE')
  assert.deepEqual([unknown.status, unknown.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])

  const saved = await save({
    requestId: proposed.requestId,
    name: 'Logo Brand',
    expectedVersion: await version(),
    logoPlacement: { corner: 'top-left', size: 'small' },
  })
  assert.equal(saved.status, 200)
  const listed = saved.data.list.designSystems.find(item => item.id === saved.data.saved.id)
  assert.deepEqual(listed.brandAssets.map(item => item.id), [logoAsset.id])
  assert.equal(listed.theme['font.heading'], 'system-ui, sans-serif')
})

test('Agent styles survive save while exclusions stay in the report', async t => {
  const { read, save, version, f } = await setup(t)
  const input = {
    ...empty,
    rules: [{ text: 'Never use gradients.', kind: 'forbidden', from: null }],
    notUsed: [{ text: 'Video', reason: 'Static output only.', from: null }],
    profile: {
      layouts: [{ id: 'cards', radius: 12 }, { id: 'timeline' }],
      tokens: { gap: 18, gridColumns: 12 },
      visual: { chart: 'Direct labels' },
    },
  }
  const first = await read('profile-first', input, neutral, false, 'Never use gradients. [workflow]')
  assert.equal(first.proposal.profile.layouts[0].id, 'cards')
  const created = await save({ requestId: first.requestId, name: 'Campaign', expectedVersion: await version() })
  assert.equal(created.status, 200)
  const { saved, list } = created.data
  const item = list.designSystems.find(d => d.id === saved.id)
  assert.equal(item.profile.ruleKinds[0], 'forbidden')
  assert.equal(item.profile.layouts[0].radius, 12)
  assert.equal('notUsed' in item, false)
  const report = await f.call(`design-systems/${saved.id}/report`)
  assert.equal(report.status, 200)
  assert.equal(report.data.notUsed[0].reason, 'Static output only.')
})
