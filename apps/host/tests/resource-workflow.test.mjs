/**
 * Tests the Host preparation boundary with a fake external catalog and in-memory packages.
 * Fault check: an empty catalog response failed the shared match assertion.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-workflow.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 125.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { prepareResource } from '../lib/types/modules/design-systems/resource-workflow.js'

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

test('select the priced layout or draft on a complete miss', async () => {
  const bytes = Buffer.from('fixture')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const slots = {
    title: 'Plans',
    ratio: '16:9',
    plans: ['a', 'b', 'c'].map(id => ({ id, label: id, value: 0, unit: 'USD' })),
  }
  const run = (rows, status = 200) =>
    prepareResource(
      need,
      slots,
      [],
      async () => ({ status, rows }),
      async () => ({ bytes, children: [] }),
      { depth: 1, nodes: 1, bytes: 7 },
    )
  const result = await run([row('shared', { digest })])
  assert.equal(result.status, 'ready')
  assert.deepEqual(
    result.data.items.map(x => x.nodeId),
    ['plans.a', 'plans.b', 'plans.c'],
  )
  assert.deepEqual(
    result.pins.map(x => x.ref.id),
    ['shared'],
  )
  assert.deepEqual(await run([]), { status: 'draft' })
  assert.deepEqual(await run([], 503), { status: 'partial' })
  assert.deepEqual(await run([row('a'), row('shared', { digest })]).then(x => x.status), 'ready')
  assert.deepEqual(await run([], 403), { status: 'forbidden' })
  assert.deepEqual(await run([row('shared')]), { status: 'invalid' })
})

test('reject invalid prices before search and stop on a denied package read', async () => {
  const slots = {
    title: 'Pricing',
    ratio: '16:9',
    plans: ['a', 'b', 'c'].map(id => ({ id, label: id, value: 1, unit: 'USD' })),
  }
  let calls = 0
  const search = async () => {
    calls++
    return { status: 200, rows: [row('a'), row('b')] }
  }
  let reads = 0
  const run = input =>
    prepareResource(
      need,
      input,
      [],
      search,
      async () => {
        reads++
        throw new Error('FORBIDDEN')
      },
      { depth: 1, nodes: 1, bytes: 7 },
    )
  assert.deepEqual(await run({ ...slots, plans: slots.plans.slice(1) }), { status: 'invalid' })
  assert.equal(calls, 0)
  assert.deepEqual(await run(slots), { status: 'forbidden' })
  assert.equal(reads, 1)
})
