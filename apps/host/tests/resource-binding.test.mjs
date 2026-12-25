/**
 * Tests slot validation before preview with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-binding.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 124.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { bindSlots } from '../lib/types/modules/design-systems/resource-binding-validation.js'

const html = { format: 'html', renderer: 'h1', profile: 'wide', editable: [], fallback: false }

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

test('bind raw values by stable item ID and reject overflow', () => {
  const item = { id: 'pro', label: 'Pro', value: 0, unit: 'USD' }
  const value = { title: 'Plans', ratio: '16:9', plans: [item, { ...item, id: 'basic', value: -1 }], featured: 'pro' }
  const before = structuredClone(value)
  assert.deepEqual(bindSlots(row('p'), value).items, [
    { id: 'pro', label: 'Pro', value: 0, unit: 'USD', nodeId: 'plans.pro', featured: true },
    { id: 'basic', label: 'Pro', value: -1, unit: 'USD', nodeId: 'plans.basic', featured: false },
  ])
  assert.deepEqual(value, before)
  assert.throws(() => bindSlots(row('p'), { ...value, featured: 'missing' }), { message: 'SLOT_INVALID' })
  assert.throws(() => bindSlots(row('p'), { ...value, plans: [item, item] }), { message: 'SLOT_INVALID' })
  assert.throws(() => bindSlots(row('p', { min: 3 }), value), { message: 'CAPACITY' })
})
