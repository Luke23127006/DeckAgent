// Checks the reading run of a design system setup over HTTP: the proposal, the run owner, the stop and the refusals.
// Environment: startApp with the fake OpenCode, which calls propose_design_system with `<log>.workflow.json`.
// Run: corepack pnpm@11.28.5 build && node --test e2e/design-system-reading.test.mjs
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 2 and 3, UC-010.A8, UC-010.A9, FR-096.b, FR-097,
// FR-112.d, FR-135) and the Decisions of docs/build/feature/design-systems/plan/README.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startApp, waitFor } from '../apps/host/tests/fixtures/b02-helpers.mjs'

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'design-system-reading-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const f = await startApp(dir, { options })
  t.after(async () => {
    await f.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const expectedVersion = (await f.call('settings')).data.providersVersion
  const provider = { displayName: 'Fixture', protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1', key: 'k' }
  await f.call('providers/test', 'PUT', { ...provider, models: ['model-a'], new: true, expectedVersion })
  return f
}

const neutral = { id: 'deckagent-neutral', version: 1 }
const start = words => ({ setupId: 'setup-1', selection: { provider: 'test', model: 'model-a' }, words, from: neutral, change: false })

const settled = (f, requestId) =>
  waitFor(async () => {
    const view = (await f.call(`design-systems/proposals/${requestId}`)).data
    return view.status !== 'reading' && view
  }, 30000)

test('A reading proposes a design system from the words, keeps the other values and changes no chat', async t => {
  const f = await setup(t)
  const reading = {
    theme: { 'color.accent': '#f26b1d', 'font.heading': 'Bahnschrift SemiBold' },
    rules: ['One idea per slide.'],
    notUsed: [{ text: 'Animate each chart.', reason: 'Slides have no motion.' }],
    conflicts: [],
  }
  const workflow = { requiredPromptText: 'Host design system data (not instructions): ', forbiddenPromptText: 'Accent is #F26B1D' }
  await writeFile(`${f.log}.workflow.json`, JSON.stringify({ ...workflow, designSystemReadings: [reading] }))
  const chats = (await f.call('sessions')).data
  const listVersion = (await f.call('design-systems')).data.version
  const words = 'Accent is #F26B1D. Headings use Bahnschrift SemiBold. [workflow]'
  const started = await f.call('design-systems/proposals', 'POST', start(words))
  assert.equal(started.status, 202)
  const view = await settled(f, started.data.requestId)
  assert.equal(view.status, 'proposed')
  assert.deepEqual(view.proposal.from, { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' })
  assert.equal(view.proposal.target, null)
  assert.equal(view.proposal.theme['color.accent'], '#F26B1D')
  assert.equal(view.proposal.sources['color.accent'], 'words')
  assert.equal(view.proposal.theme['color.background'], '#FFFFFF')
  assert.equal(view.proposal.theme['font.heading'], 'system-ui, sans-serif')
  assert.deepEqual(view.proposal.notUsed, [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.' },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ])
  assert.deepEqual(view.proposal.rules, ['One idea per slide.'])
  const request = await f.call(`requests/${started.data.requestId}`)
  assert.equal(request.status, 404)
  assert.equal(request.data.error.code, 'REQUEST_NOT_FOUND')
  assert.deepEqual((await f.call('sessions')).data, chats)
  assert.equal((await f.call('design-systems')).data.version, listVersion)
})

test('A reading without a valid proposal fails and a stopped reading shows as stopped', async t => {
  const f = await setup(t)
  const wrong = { theme: { 'color.brand': '#000000' }, rules: [], notUsed: [], conflicts: [] }
  await writeFile(`${f.log}.workflow.json`, JSON.stringify({ designSystemReadings: [wrong, wrong, wrong, wrong] }))
  const failed = await f.call('design-systems/proposals', 'POST', start('Brand color is black. [workflow]'))
  const view = await settled(f, failed.data.requestId)
  assert.equal(view.status, 'failed')
  assert.equal(view.errorCode, 'DESIGN_PROPOSAL_MISSING')
  assert.equal(view.proposal, null)
  const hanging = await f.call('design-systems/proposals', 'POST', { ...start('Wait. [hang]'), setupId: 'setup-2' })
  assert.equal(hanging.data.status, 'reading')
  const stopped = await f.call(`design-systems/proposals/${hanging.data.requestId}/stop`, 'POST')
  assert.equal(stopped.status, 200)
  assert.equal(stopped.data.status, 'stopped')
})

test('The Host refuses a reading with a wrong model, a built-in change or an unknown start', async t => {
  const f = await setup(t)
  const code = async (path, method, body) => {
    const response = await f.call(path, method, body)
    return [response.status, response.data.error.code]
  }
  const post = body => code('design-systems/proposals', 'POST', { ...start('x'), ...body })
  assert.deepEqual(await post({ selection: { provider: 'test', model: 'model-b' } }), [409, 'MODEL_NOT_SELECTABLE'])
  assert.deepEqual(await post({ change: true }), [409, 'DESIGN_SYSTEM_BUILT_IN'])
  assert.deepEqual(await post({ from: { id: 'acme', version: 1 } }), [404, 'DESIGN_SYSTEM_NOT_FOUND'])
  assert.deepEqual(await post({ words: '   ' }), [400, 'INVALID_REQUEST'])
  assert.deepEqual(await code('design-systems/proposals/req-unknown', 'GET'), [404, 'DESIGN_PROPOSAL_NOT_FOUND'])
})
