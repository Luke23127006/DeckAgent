/**
 * Tests replay after a slide commit with real SQLite with a second connection after close.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-apply.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 123.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applySavedChange } from '../lib/types/modules/design-systems/resource-apply.js'
import { ResourceMembers } from '../lib/types/modules/design-systems/resource-members.store.js'

test('replay after reconnect preserves the newer private pin', t => {
  const dir = mkdtempSync(join(tmpdir(), 'resource-'))
  const path = join(dir, 'design.sqlite')
  let db = new DatabaseSync(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  let store = new ResourceMembers(db)
  const use = {
    id: 'u',
    sessionId: 'c',
    slideId: 's',
    revision: 1,
    expected: 0,
    design: 'A',
    role: 'pricing',
    kind: 'use',
    pin: { ref: { origin: 'server', id: 'table', version: 1 }, digest: 'a'.repeat(64) },
  }
  assert.equal(applySavedChange(store, use), 1)
  db.close()
  db = new DatabaseSync(path)
  store = new ResourceMembers(db)
  const edit = { ...use, kind: 'style', id: 'e', expected: 1, revision: 2 }
  assert.throws(() => applySavedChange(store, edit), { message: 'PRIVATE_PIN_REQUIRED' })
  const pin = { ref: { origin: 'local', id: 'mine', version: 1 }, digest: 'b'.repeat(64) }
  assert.equal(applySavedChange(store, { ...edit, pin }), 2)
  assert.equal(applySavedChange(store, use), 1)
  assert.throws(() => applySavedChange(store, { ...use, pin }), { message: 'CHANGE_CONFLICT' })
  assert.equal(applySavedChange(store, { ...use, id: 'c', kind: 'content', expected: 2, revision: 3 }), 2)
  assert.deepEqual(store.get('A', 2, 'pricing'), pin)
  assert.equal(store.head('A'), 2)
})
