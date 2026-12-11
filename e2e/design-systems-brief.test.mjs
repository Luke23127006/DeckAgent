// Sources: docs/UCs/deck.md (FR-021.g, FR-021.k), docs/UCs/design-systems.md (FR-106).
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { builtInDesignCatalog } from '@deckagent/design'
import { startApp, finished, MemoryCredentials } from '../apps/host/tests/fixtures/b02-helpers.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'
import { brief } from '../packages/presentation/deck/tests/fixtures/brief.mjs'

test('A deleted design system keeps the Brief readable and the interview asks again', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-systems-brief-'))
  const options = { providerAccess: { check: async () => {}, catalog: async () => ['model-a'] } }
  const credentials = new MemoryCredentials()
  await (await startApp(dir, { options, credentials })).app.close()
  const web = join(dir, 'data', 'db', 'web.sqlite')
  insertDesignSystemRow(web, { id: 'custom-a1', version: 2, name: 'Acme', payload: acmePayload })
  insertDesignSystemRow(web, { id: 'custom-b2', version: 1, name: 'Garden', payload: acmePayload })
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
  const id = (await f.call('sessions', 'POST', { selection: { provider: 'test', model: 'model-a' } })).data.sessionId
  const draft = { ...brief(), designSystem: { id: 'custom-a1', version: 2 } }
  const saved = await f.call(`sessions/${id}/brief`, 'PUT', { expectedVersion: 0, draft })
  assert.equal(saved.status, 200)
  assert.equal(saved.data.current.design.theme['color.accent'], '#F26B1D')
  const listVersion = (await f.call('design-systems')).data.version
  assert.equal((await f.call('design-systems/custom-a1', 'DELETE', { expectedVersion: listVersion })).status, 200)
  const kept = await f.call(`sessions/${id}/brief`)
  assert.equal(kept.status, 200)
  assert.deepEqual(kept.data.current.draft.designSystem, { id: 'custom-a1', version: 2 })
  assert.equal((await f.call(`sessions/${id}/interview`)).status, 200)
  const next = { ...brief() }
  delete next.designSystem
  await writeFile(`${f.log}.workflow.json`, JSON.stringify({ brief: next, forbiddenPromptText: 'custom-a1' }))
  const request = await f.call('requests', 'POST', {
    sessionId: id,
    input: 'Make the deck [workflow]',
    deck: { action: 'collect', expectedBriefVersion: 1, expectedOutline: null },
  })
  assert.equal(request.status, 202)
  assert.equal((await finished(f.client, request.data.requestId)).at(-1).status, 'completed')
  const view = (await f.call(`sessions/${id}/interview`)).data
  assert.equal(view.brief.version, 2)
  assert.deepEqual(
    view.state.questions.find(q => q.topic === 'design-system').suggestions,
    [...builtInDesignCatalog.designSystems.map(item => item.name), 'Garden'],
  )
})
