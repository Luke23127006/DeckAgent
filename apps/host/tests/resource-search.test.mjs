/**
 * Tests search scope and fallback with a fake external catalog and real selection.
 * Fault check: an empty catalog response failed the shared match assertion.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-search.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 120.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { searchResources } from '../lib/types/modules/design-systems/resource-search.js'

const html = { format: 'html', renderer: 'h1', profile: 'wide', editable: [], fallback: false }
const need = { intent: 'pricing', slot: 'plans', count: 3, ratio: '16:9', outputs: [html] }

function row(id, patch = {}) {
  return {
    ...html,
    ref: { origin: 'server', id, version: 2 },
    intent: 'pricing',
    slot: 'plans',
    min: 2,
    max: 4,
    variant: 'cards',
    ratio: '16:9',
    digest: 'a'.repeat(64),
    state: 'passed',
    ...patch,
  }
}

test('an exact member prevents remote lookup', async () => {
  let calls = 0
  const result = await searchResources(need, [row('p')], async () => {
    calls++
    return { status: 200, rows: [] }
  })
  assert.equal(calls, 0)
  assert.deepEqual(
    result.matches.map(m => m.ref.id),
    ['p'],
  )
})

test('automatic search sends only structural data and distinguishes an outage', async () => {
  const sent = []
  const result = await searchResources(need, [], async body => {
    sent.push(body)
    return { status: 200, rows: [row('shared')] }
  })
  assert.deepEqual(sent, [need])
  assert.deepEqual(
    result.matches.map(m => m.ref.id),
    ['shared'],
  )
  for (const [status, expected] of [
    [200, 'no_match'],
    [403, 'forbidden'],
    [503, 'partial'],
  ]) {
    assert.deepEqual(await searchResources(need, [], async () => ({ status, rows: [] })), {
      status: expected,
      matches: [],
    })
  }
  assert.deepEqual(await searchResources(need, [], async () => ({ status: 200, rows: [{}] })), {
    status: 'partial',
    matches: [],
  })
})

test('unregistered requests stay local and the catalog cannot introduce private refs', async () => {
  let calls = 0
  const search = async () => {
    calls++
    return { status: 200, rows: [row('p', { ref: { origin: 'local', id: 'p', version: 1 } })] }
  }
  for (const patch of [{ intent: 'unknown' }, { notes: 'private' }, { outputs: [{ ...html, title: 'private' }] }]) {
    assert.deepEqual(await searchResources({ ...need, ...patch }, [], search), { status: 'partial', matches: [] })
  }
  assert.equal(calls, 0)
  assert.deepEqual(await searchResources(need, [], search), { status: 'partial', matches: [] })
  assert.equal(calls, 1)
})
