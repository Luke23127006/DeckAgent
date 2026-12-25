/**
 * Tests private design revisions with real in-memory SQLite.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-members.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 122.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { ResourceMembers } from '../lib/types/modules/design-systems/resource-members.store.js'

test('reuse, fork and preserve both history and other systems', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const store = new ResourceMembers(db)
  const shared = { ref: { origin: 'server', id: 'table', version: 2 }, digest: 'a'.repeat(64) }
  const local = { ref: { origin: 'local', id: 'private', version: 1 }, digest: 'b'.repeat(64) }
  assert.equal(store.put('A', 0, 'pricing', shared), 1)
  assert.equal(store.put('A', 1, 'pricing', shared), 1)
  assert.equal(store.put('B', 0, 'pricing', shared), 1)
  assert.equal(store.put('A', 1, 'other', shared), 2)
  assert.equal(store.put('A', 2, 'pricing', local), 3)
  assert.throws(() => store.put('A', 2, 'pricing', shared), { message: 'STALE_DESIGN' })
  assert.equal(store.head('A'), 3)
  assert.deepEqual(store.get('A', 1, 'pricing'), shared)
  assert.deepEqual(store.get('A', 3, 'pricing'), local)
  assert.deepEqual(store.get('A', 3, 'other'), shared)
  assert.deepEqual(store.get('B', 1, 'pricing'), shared)
})

test('a corrupt member aborts the transaction without advancing the head', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const store = new ResourceMembers(db)
  const pin = { ref: { origin: 'local', id: 'table', version: 1 }, digest: 'a'.repeat(64) }
  store.put('A', 0, 'pricing', pin)
  db.exec("UPDATE design_members SET pin='{}'")
  assert.throws(() => store.put('A', 1, 'pricing', pin), { message: 'INVALID_PIN' })
  assert.equal(store.head('A'), 1)
  assert.equal(store.put('B', 0, 'pricing', pin), 1)
})
