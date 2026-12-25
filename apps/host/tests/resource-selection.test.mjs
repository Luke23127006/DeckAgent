/**
 * Tests the intersection of output capabilities with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-selection.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 119.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { selectResources } from '../lib/types/modules/design-systems/resource-selection.js'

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

test('intersect before the cap and keep one variant', () => {
  const pptx = { format: 'pptx', renderer: 'p1', profile: 'wide', editable: ['text'], fallback: false }
  const request = { ...need, outputs: [pptx, html] }
  const rows = ['a', 'b', 'c', 'd', 'e'].map(id => row(id))
  const valid = [row('z', pptx), row('z')]
  const cases = [
    { variant: 'other' },
    { digest: 'b'.repeat(64) },
    { renderer: 'p0' },
    { state: 'stale' },
    { fallback: true },
    { editable: [] },
    { profile: 'old' },
    { ref: { origin: 'server', id: 'z', version: 3 } },
  ]
  for (const patch of cases) assert.deepEqual(selectResources(request, [row('z'), row('z', { ...pptx, ...patch })]), [])
  assert.deepEqual(selectResources(request, [...rows, ...valid, ...valid]), [
    { ref: { origin: 'server', id: 'z', version: 2 }, digest: 'a'.repeat(64), variant: 'cards', supports: valid },
  ])
})

test('four independent metrics exclude a timeline and a three-item grid', () => {
  const metrics = { ...need, intent: 'highlight-metrics', slot: 'metrics', count: 4 }
  const grid = { intent: 'highlight-metrics', slot: 'metrics' }
  const result = selectResources(metrics, [
    row('time', { ...grid, intent: 'timeline' }),
    row('small', { ...grid, max: 3 }),
    row('grid', grid),
  ])
  assert.deepEqual(
    result.map(x => x.ref.id),
    ['grid'],
  )
  assert.deepEqual(
    selectResources(
      need,
      ['f', 'b', 'a', 'e', 'c', 'd'].map(id => row(id)),
    ).map(x => x.ref.id),
    ['a', 'b', 'c', 'd', 'e'],
  )
})
