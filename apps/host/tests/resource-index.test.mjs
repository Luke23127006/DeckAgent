/**
 * Tests the input boundary for resource search with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-index.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 118.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeResourceRows, decodeNeed } from '../lib/types/modules/design-systems/resource-index-validation.js'

test('validate a layout row and reject ambiguous outputs', () => {
  const output = { format: 'html', renderer: 'h1', profile: 'wide', editable: [], fallback: false }
  const need = { intent: 'pricing', slot: 'plans', count: 3, ratio: '16:9', outputs: [output] }
  const row = {
    ...output,
    ref: { origin: 'server', id: 'price', version: 2 },
    digest: 'a'.repeat(64),
    intent: 'pricing',
    slot: 'plans',
    min: 2,
    max: 3,
    variant: 'cards',
    ratio: '16:9',
    state: 'passed',
  }
  assert.deepEqual(decodeNeed(need), need)
  assert.deepEqual(decodeResourceRows([row]), [row])
  for (const patch of [{ max: 1 }, { digest: 'bad' }, { allowed: true }, { ref: { ...row.ref, version: 0 } }])
    assert.throws(() => decodeResourceRows([{ ...row, ...patch }]), { name: 'ZodError' })
  for (const patch of [{ outputs: [] }, { outputs: [output, output] }, { count: 0 }, { brief: 'private' }])
    assert.throws(() => decodeNeed({ ...need, ...patch }), { name: 'ZodError' })
})
