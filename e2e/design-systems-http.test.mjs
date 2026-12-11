/**
 * Tests: GET /api/design-systems and DELETE /api/design-systems/:designSystemId of the Local Web Host.
 * Environment: a real Host from `startLocalWeb` on a temporary data folder. `insertDesignSystemRow` seeds a custom
 * design system into `web.sqlite` while the Host is closed, because no route creates one in Revision 1.
 * Run: corepack pnpm@11.28.5 build && node --test e2e/design-systems-http.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-098, FR-112.c), docs/architecture/30-decisions.md (ADR-004),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startLocalWeb } from '@deckagent/host'
import { builtInDesignCatalog } from '@deckagent/design'
import { fetchAuthorized } from './fixtures/browser-driver/http.mjs'
import { acmePayload, insertDesignSystemRow } from '../apps/host/tests/fixtures/design-system-rows.mjs'

const builtIns = builtInDesignCatalog.designSystems

async function startSeededHost(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-design-systems-http-'))
  const apps = []
  t.after(async () => {
    for (const app of apps) await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const dataDir = join(dir, 'data')
  await (await startLocalWeb({ dataDir })).close()
  insertDesignSystemRow(join(dataDir, 'db', 'web.sqlite'), {
    id: 'custom-a1',
    version: 2,
    name: 'Acme',
    payload: acmePayload,
  })
  const app = await startLocalWeb({ dataDir })
  apps.push(app)
  return (path, init) => fetchAuthorized(app.origin, app.token, path, init)
}

const remove = (call, id, body) =>
  call(`/api/design-systems/${id}`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const listOf = async call => (await call('/api/design-systems')).json()

test('GET /api/design-systems lists the built-in design system first, then the custom ones', async t => {
  const call = await startSeededHost(t)
  const response = await call('/api/design-systems')
  assert.equal(response.status, 200)
  const list = await response.json()
  assert.equal(list.version, 0)
  assert.deepEqual(
    list.designSystems.map(item => [item.id, item.version, item.origin]),
    [...builtIns.map(item => [item.id, 1, 'built-in']), ['custom-a1', 2, 'custom']],
  )
  assert.deepEqual(
    list.designSystems.map(item => item.savedAt),
    [...builtIns.map(() => null), '2026-11-28T09:00:00.000Z'],
  )
})

test('DELETE removes a custom design system and adds 1 to the list version', async t => {
  const call = await startSeededHost(t)
  const response = await remove(call, 'custom-a1', { expectedVersion: 0 })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).version, 1)
  const list = await listOf(call)
  assert.equal(list.version, 1)
  assert.deepEqual(
    list.designSystems.map(item => item.id),
    builtIns.map(item => item.id),
  )
})

test('A delete with an old version changes nothing', async t => {
  const call = await startSeededHost(t)
  const response = await remove(call, 'custom-a1', { expectedVersion: 4 })
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'DESIGN_SYSTEMS_STALE')
  const list = await listOf(call)
  assert.equal(list.version, 0)
  assert.equal(list.designSystems.length, builtIns.length + 1)
})

test('The built-in design system, an unknown id and an invalid body are not deleted', async t => {
  const call = await startSeededHost(t)
  const builtIn = await remove(call, 'deckagent-neutral', { expectedVersion: 0 })
  assert.equal(builtIn.status, 409)
  assert.equal((await builtIn.json()).error.code, 'DESIGN_SYSTEM_BUILT_IN')
  const unknown = await remove(call, 'custom-missing', { expectedVersion: 0 })
  assert.equal(unknown.status, 404)
  assert.equal((await unknown.json()).error.code, 'DESIGN_SYSTEM_NOT_FOUND')
  const invalid = await remove(call, 'custom-a1', {})
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'INVALID_REQUEST')
  assert.equal((await listOf(call)).designSystems.length, builtIns.length + 1)
})
