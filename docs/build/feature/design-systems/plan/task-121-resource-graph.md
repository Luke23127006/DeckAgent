# Task 121: Check pinned packages and their dependencies

Read this file to check pinned packages and their dependencies.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-index-validation.ts` (ResourceRef)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-graph.ts` for package integrity and dependency traversal.
- Test: `apps/host/tests/resource-graph.test.mjs`

**Interfaces:**
- Uses: `ResourceRef` and `createHash('sha256')` from `node:crypto`.
- Export `Pin = { ref: ResourceRef, digest: string }` and `Package = { bytes: Uint8Array, children: Pin[] }`.
- Export `resolvePackages(root: Pin, read: (ref: ResourceRef) => Promise<Package | null>, limits: { depth: number, nodes: number, bytes: number }): Promise<Pin[]>`.
- Throw `Error` with message `CYCLE`, `MISSING`, `DIGEST`, `SCOPE` or `LIMIT` respectively.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-graph.test.mjs`.

```js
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
    ref: { origin: 'server', id, version: 1 }, digest: createHash('sha256').update(id).digest('hex'),
  })
  const limits = { depth: 3, nodes: 3, bytes: 3 }
  const graph = { a: [pin('b'), pin('c')], b: [pin('c')], c: [] }
  const read = async ref => graph[ref.id] ? { bytes: Buffer.from(ref.id), children: graph[ref.id] } : null
  const run = () => resolvePackages(pin('a'), read, limits)
  assert.deepEqual((await run()).map(item => item.ref.id), ['c', 'b', 'a'])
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
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-graph.test.mjs`

Expected: exit code 1. The output contains `resource-graph.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Load the requested version only. Use a JSON array of origin, ID and version for the traversal key.
Compute SHA-256 over the exact package bytes. Compare with the trusted digest on every incoming edge.
Visit children in manifest order. Track active nodes separately from completed nodes.
On a repeated completed node check the digest again. Return each node once after all its children.
Check active nodes before depth limits. Reject a cycle, a missing package, a changed digest or a server dependency on a local ref.
Stop when the caller's positive limits for depth, unique nodes or total bytes would be exceeded.
The root has depth one. The caller authorizes reads before returning bytes.
The reader must decode children from the same bytes that the digest covers.
Use the pinned manifest as the authority for the root digest. Never execute source code.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-graph.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
