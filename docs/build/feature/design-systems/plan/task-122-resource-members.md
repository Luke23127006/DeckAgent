# Task 122: Keep immutable design memberships in SQLite

Read this file to keep immutable design memberships in SQLite.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-graph.ts` (Pin)
- `apps/host/src/modules/design-systems/resource-index-validation.ts` (ResourceRef)
- `apps/host/src/modules/design-systems/design-systems.store.ts` (saveDesignSystem)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-members.store.ts` for private design revisions.
- Test: `apps/host/tests/resource-members.test.mjs`
- Change: `apps/host/src/modules/design-systems/resource-index-validation.ts` (add a decoder for stored pins).

**Interfaces:**
- Uses: `DatabaseSync` from `node:sqlite` and `Pin` from `resource-graph.ts`.
- Produces: `decodePin(value: unknown): Pin` and `class ResourceMembers`.
- Public methods: `constructor(db: DatabaseSync)`, `head(design: string): number`, `get(design: string, revision: number, role: string): Pin | null`, `put(design: string, expected: number, role: string, pin: Pin): number`.
- Throw `Error('STALE_DESIGN')` for a stale head.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-members.test.mjs`.

```js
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
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-members.test.mjs`

Expected: exit code 1. The output contains `resource-members.store.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Use one database per local account. Initialize only the private design database with handwritten SQL.
Use strict tables `design_heads(design, revision)` and `design_members(design, revision, role, pin)`.
Use the design as the head key. Use the first three member columns as the member key.
The zero revision has no members. Store each complete pin as checked JSON.
Use `BEGIN IMMEDIATE`. Check the expected revision before a write. Roll back every failed transaction.
An identical assignment returns the existing revision. For a change copy the previous members except the target role.
Insert the new member and update the head in that transaction. Keep all historical members.
Reject an invalid stored pin with `INVALID_PIN`. Use a strict Zod decoder for stored pins.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-members.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
