/**
 * Tests package integrity and dependency traversal with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-graph.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 121.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { resolvePackages } from '../lib/types/modules/design-systems/resource-graph.js'

test('resolve shared nodes once and reject corrupt graphs', async () => {
  const pin = id => ({
    ref: { origin: 'server', id, version: 1 },
    digest: createHash('sha256').update(id).digest('hex'),
  })
  const limits = { depth: 3, nodes: 3, bytes: 3 }
  const graph = { a: [pin('b'), pin('c')], b: [pin('c')], c: [] }
  const read = async ref => (graph[ref.id] ? { bytes: Buffer.from(ref.id), children: graph[ref.id] } : null)
  const run = () => resolvePackages(pin('a'), read, limits)
  assert.deepEqual(
    (await run()).map(item => item.ref.id),
    ['c', 'b', 'a'],
  )
  await assert.rejects(resolvePackages(pin('a'), read, { ...limits, bytes: 2 }), { message: 'LIMIT' })
  graph.a[1] = { ...pin('c'), digest: '0'.repeat(64) }
  await assert.rejects(run(), { message: 'DIGEST' })
  graph.c = [pin('a')]
  await assert.rejects(run(), { message: 'CYCLE' })
  graph.c = []
  graph.a = [pin('d')]
  await assert.rejects(run(), { message: 'MISSING' })
  graph.a = [{ ...pin('c'), ref: { ...pin('c').ref, origin: 'local' } }]
  await assert.rejects(run(), { message: 'SCOPE' })
})

test('a cached subtree still counts toward the depth on a longer path', async () => {
  const pin = id => ({
    ref: { origin: 'server', id, version: 1 },
    digest: createHash('sha256').update(id).digest('hex'),
  })
  const graph = { a: ['b', 'c'], b: ['d'], c: ['b'], d: [] }
  const read = async ({ id }) => ({ bytes: Buffer.from(id), children: graph[id].map(pin) })
  for (const limits of [
    { depth: 3, nodes: 4, bytes: 4 },
    { depth: 4, nodes: 3, bytes: 4 },
  ]) {
    await assert.rejects(resolvePackages(pin('a'), read, limits), { message: 'LIMIT' })
  }
})
