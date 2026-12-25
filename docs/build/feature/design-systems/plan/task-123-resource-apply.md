# Task 123: Apply a saved slide change exactly once

Read this file to apply a saved slide change exactly once.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-members.store.ts` (ResourceMembers.put)
- `apps/host/src/modules/design-systems/resource-graph.ts` (Pin)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-apply.ts` for replay after a slide commit.
- Test: `apps/host/tests/resource-apply.test.mjs`
- Change: `apps/host/src/modules/design-systems/resource-members.store.ts` (ResourceMembers and its transaction).

**Interfaces:**
- Uses: `ResourceMembers` and `Pin`.
- Export `SavedChange = { id: string, sessionId: string, slideId: string, revision: number, design: string, expected: number, role: string, kind: 'use' | 'style' | 'content', pin: Pin }`.
- Export `applySavedChange(store: ResourceMembers, change: SavedChange): number`. Call the new `ResourceMembers.apply(change: SavedChange): number`.
- Errors: `Error('CHANGE_CONFLICT')`, `Error('PRIVATE_PIN_REQUIRED')` and `Error('STALE_DESIGN')`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-apply.test.mjs`.

```js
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
    id: 'u', sessionId: 'c', slideId: 's', revision: 1, expected: 0, design: 'A', role: 'pricing', kind: 'use',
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
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-apply.test.mjs`

Expected: exit code 1. The output contains `resource-apply.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Use the fixed order id, sessionId, slideId, revision, design, expected, role, kind, origin, resource ID, resource version and digest.
Serialize that tuple with JSON.stringify.
Share the transaction of the membership write with a strict `applied_changes(id, body, revision)` table.
Refactor the common member insert into a private method. Do not nest SQLite transactions.
Record a receipt for each committed change including content-only changes. Compare a stable tuple of all inputs for retries.
Return the receipt before checking the head on an identical retry. Reject key reuse with different input.
The Host supplies the effective system of the slide. Only `use` and `style` may change membership.
Accept only events from committed revisions. A style change must carry a private pin.
A conflict leaves the event available for reconciliation. Do not change another slide.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-apply.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
