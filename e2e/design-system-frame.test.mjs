// Checks the frame of a design system proposal over HTTP: the frame from a sample PPTX, the shapes that it does not
// use, the removal of the frame in the review and the save of the frame.
// Environment: the Host of startApp with the fake OpenCode and a temporary data folder. The fake calls the tool
// propose_design_system with the reading of `<log>.workflow.json`. The sample PPTX comes from
// `apps/host/tests/fixtures/sample-pptx.mjs`.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-frame.test.mjs
// Expected values source: docs/UCs/design-systems.md (BR-017.V9, FR-096.g, FR-099.j, FR-144.d) and the rules table of
// docs/build/feature/design-systems/plan/task-68-propose-and-save-the-frame.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeDesignSystemList, decodeDesignSystemSaveResult } from '@deckagent/host-contracts'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'
import { samplePptx } from '../apps/host/tests/fixtures/sample-pptx.mjs'

const neutral = { id: 'deckagent-neutral', version: 1 }
const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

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
  const read = async (setupId, reading, from = neutral, change = false) => {
    await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [reading] }))
    const started = await f.call('design-systems/proposals', 'POST', {
      setupId,
      selection: { provider: 'test', model: 'model-a' },
      words: 'Brand rules. [workflow]',
      from,
      change,
    })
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

const bytes = Uint8Array.from([1, 2, 3, 4])
const light = ['ellipse', 10119360, -2400300, 4023360, 4046220, 'E8F6F8']
const dark = ['rect', 609600, 342900, 9753600, 480060, '0F6B57']
const label = ['rect', 7924800, 274320, 3657600, 274320, 'FFFFFF', { text: 'Project', font: 'Metropolis', size: 1100, color: '33414A' }]
const frame = [{ kind: 'ellipse', x: 10119360 / 12192000, y: -2400300 / 6858000, width: 4023360 / 12192000, height: 4046220 / 6858000, fill: '#E8F6F8' }]
const from = { file: 'brand.pptx', location: 'slides' }
const framedPptx = () =>
  samplePptx({ logo: bytes, other: bytes, slides: [[], []], slideShapes: [[light, dark, label], [light, dark, label]] })

test('A sample PPTX gives the frame, and the proposal tells which shapes it does not use', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-f', 'brand.pptx', await framedPptx())
  const proposal = (await read('setup-f', empty)).proposal
  assert.deepEqual(proposal.frame, frame)
  assert.equal(proposal.frameFrom, 'file')
  assert.deepEqual(proposal.frameFile, from)
  assert.deepEqual(proposal.notUsed.slice(-2), [
    { kind: 'other', text: 'Repeated text', reason: 'A design system does not take the text of a presentation. Each slide shows its own text.', from },
    { kind: 'other', text: 'Frame shape', reason: 'The shape is behind the text, and the text is hard to read on its colour.', from },
  ])
})

test('A saved frame is kept by the next proposal', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-g', 'brand.pptx', await framedPptx())
  const view = await read('setup-g', empty)
  const saved = await save({ requestId: view.requestId, name: 'Framed', expectedVersion: await version() })
  assert.equal(saved.status, 200)
  // The Browser decodes the save result and the list with these decoders. A view shows the frame (FR-144.d).
  assert.deepEqual(decodeDesignSystemSaveResult(saved.data).saved, saved.data.saved)
  const list = decodeDesignSystemList((await f.call('design-systems')).data)
  assert.deepEqual(list.designSystems.find(item => item.name === 'Framed').frame, frame)
  assert.deepEqual(list.designSystems.find(item => item.name === 'DeckAgent Neutral').frame, [])
  const next = (await read('setup-h', empty, saved.data.saved)).proposal
  assert.deepEqual(next.frame, frame)
  assert.equal(next.frameFrom, 'kept')
  assert.equal(next.frameFile, null)
})

test('The review removes the frame, and the save stores no frame', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-i', 'brand.pptx', await framedPptx())
  const view = await read('setup-i', empty)
  const removed = await f.call(`design-systems/proposals/${view.requestId}/frame`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.data.proposal.frame, [])
  assert.equal(removed.data.proposal.frameFrom, null)
  const saved = await save({ requestId: view.requestId, name: 'Plain', expectedVersion: await version() })
  const next = (await read('setup-j', empty, saved.data.saved)).proposal
  assert.deepEqual(next.frame, [])
  assert.equal(next.frameFrom, null)
  const missing = await f.call('design-systems/proposals/dsr-missing/frame', 'DELETE')
  assert.equal(missing.status, 404)
  assert.equal(missing.data.error.code, 'DESIGN_PROPOSAL_NOT_FOUND')
})
