// Checks the slide layout of a design system proposal over HTTP: the slide layout from a sample PPTX, the chrome item
// at the corner of the logo, the removal of the slide layout in the review and the save of the slide layout.
// Environment: the Host of startApp with the fake OpenCode and a temporary data folder. The fake calls the tool
// propose_design_system with the reading of `<log>.workflow.json`. The sample PPTX comes from
// `apps/host/tests/fixtures/sample-pptx.mjs`.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-slide-layout.test.mjs
// Expected values source: docs/UCs/design-systems.md (BR-017.V10, FR-096.h, FR-099.k) and the rules table of
// docs/build/feature/design-systems/plan/task-76-propose-and-save-the-slide-layout.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryCredentials, startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { samplePptx } from '../apps/host/tests/fixtures/sample-pptx.mjs'
import { encodePng } from '../scripts/lib/png.mjs'

const neutral = { id: 'deckagent-neutral', version: 1 }
const empty = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-layout-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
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

const logoPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
const otherPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 50) })
const topRight = ['logo', 10972800, 228600, 914400, 381000]
const run = (text, size, color, align) => ({ text, font: 'Metropolis', size, color, ...(align ? { align } : {}) })
const title = (text, color, align, y = 457200) => ['rect', 548640, y, 10241280, 822960, null, run(text, 3400, color, align)]
const band = k => [
  ['rect', 7985760, 294894, 3657600, 274320, null, run('Smart Hub', 1100, '33414A', 'r')],
  ['rect', 10911840, 6400800, 731520, 274320, null, run(String(k), 1000, '33414A', 'r')],
]
const deckPptx = () =>
  samplePptx({
    logo: logoPng,
    other: otherPng,
    master: [topRight],
    slides: [[], [], [], []],
    backgrounds: ['1D262B', 'FFFFFF', 'FFFFFF', '1D262B'],
    slideShapes: [
      [title('Brand deck', 'FFFFFF', 'l', 1371600)],
      [title('Agenda', '111A1F', 'l'), ...band(2)],
      [title('Scope', '111A1F', 'l'), ...band(3)],
      [title('Requirements', 'FFFFFF', 'ctr', 2331720), ...band(4)],
    ],
  })
const from = { file: 'brand.pptx', location: 'slides' }
const layout = {
  margin: 58,
  titleAlign: 'left',
  cover: { background: '#1D262B', text: '#FFFFFF', align: 'left', frame: false },
  section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
  chrome: [{ role: 'page-number', corner: 'bottom-right' }],
}

test('A sample PPTX gives the slide layout, and the corner of the logo is not used', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-l', 'logo.png', logoPng)
  await uploadFile(f, 'setup-l', 'brand.pptx', await deckPptx())
  const proposal = (await read('setup-l', empty)).proposal
  assert.deepEqual(proposal.slideLayout, layout)
  assert.equal(proposal.slideLayoutFrom, 'file')
  assert.deepEqual(proposal.slideLayoutFile, from)
  assert.deepEqual(
    proposal.notUsed.filter(item => item.text === 'Deck title'),
    [{ kind: 'other', text: 'Deck title', reason: 'The logo is in this corner.', from }],
  )
})

test('A saved slide layout is kept, and a removed one is not saved', async t => {
  const { read, save, version, f } = await setup(t)
  await uploadFile(f, 'setup-m', 'brand.pptx', await deckPptx())
  const view = await read('setup-m', empty)
  const saved = await save({ requestId: view.requestId, name: 'Layout', expectedVersion: await version() })
  assert.equal(saved.status, 200)
  const kept = (await read('setup-n', empty, saved.data.saved)).proposal
  assert.deepEqual(kept.slideLayout, { ...layout, chrome: [layout.chrome[0], { role: 'deck-title', corner: 'top-right' }] })
  assert.equal(kept.slideLayoutFrom, 'kept')
  await uploadFile(f, 'setup-o', 'brand.pptx', await deckPptx())
  const other = await read('setup-o', empty)
  assert.notEqual(other.proposal.slideLayout, null)
  const removed = await f.call(`design-systems/proposals/${other.requestId}/slide-layout`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.equal(removed.data.proposal.slideLayout, null)
  const plain = await save({ requestId: other.requestId, name: 'Plain', expectedVersion: await version() })
  assert.equal((await read('setup-p', empty, plain.data.saved)).proposal.slideLayout, null)
  const missing = await f.call('design-systems/proposals/req-missing/slide-layout', 'DELETE')
  assert.deepEqual([missing.status, missing.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])
})
