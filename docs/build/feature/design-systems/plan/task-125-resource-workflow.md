# Task 125: Exercise the pricing workflow through the Host

Read this file to exercise the pricing workflow through the Host.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-search.ts` (searchResources)
- `apps/host/src/modules/design-systems/resource-binding-validation.ts` (decodeSlots and bindSlots)
- `apps/host/src/modules/design-systems/resource-graph.ts` (resolvePackages)
- `apps/host/src/modules/design-systems/index.ts` (Host exports)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-workflow.ts` for the Host preparation boundary.
- Test: `apps/host/tests/resource-workflow.test.mjs`
- Change: `apps/host/src/modules/design-systems/index.ts` (Host exports).

**Interfaces:**
- Uses: `decodeNeed(value: unknown): Need`, `decodeSlots(value: unknown): SlotInput`, `bindSlots(row: ResourceRow, value: unknown)`.
- Uses: `searchResources(need: Need, members: ResourceRow[], search: SharedSearch)`, `resolvePackages(root: Pin, read: (ref: ResourceRef) => Promise<Package | null>, limits: { depth: number, nodes: number, bytes: number })`.
- Export `prepareResource(input: unknown, slots: unknown, members: ResourceRow[], search: SharedSearch, read: Parameters<typeof resolvePackages>[1], limits: Parameters<typeof resolvePackages>[2]): Promise<{ status: 'ready', match: LayoutMatch, pins: Pin[], data: ReturnType<typeof bindSlots> } | { status: 'draft' | 'invalid' | 'partial' | 'forbidden' }>`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-workflow.test.mjs`.

```js
/**
 * Tests the Host preparation boundary with a fake external catalog and in-memory packages.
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
    ...html, ref: { origin: 'server', id, version: 2 }, intent: 'pricing', slot: 'plans',
    min: 2, max: 4, variant: 'cards', ratio: '16:9', digest: 'a'.repeat(64), state: 'passed', ...patch,
  }
}

test('select the priced layout or draft on a complete miss', async () => {
  const bytes = Buffer.from('fixture')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const slots = { title: 'Plans', ratio: '16:9',
    plans: ['a','b','c'].map(id => ({ id, label: id, value: 0, unit: 'USD' })) }
  const run = (rows, status = 200) => prepareResource(need, slots, [],
    async () => ({ status, rows }), async () => ({ bytes, children: [] }), { depth: 1, nodes: 1, bytes: 7 })
  const result = await run([row('shared', { digest })])
  assert.equal(result.status, 'ready')
  assert.deepEqual(result.data.items.map(x => x.nodeId), ['plans.a', 'plans.b', 'plans.c'])
  assert.deepEqual(result.pins.map(x => x.ref.id), ['shared'])
  assert.deepEqual(await run([]), { status: 'draft' })
  assert.deepEqual(await run([], 503), { status: 'partial' })
  assert.deepEqual(await run([row('a'), row('shared', { digest })]).then(x => x.status), 'ready')
  assert.deepEqual(await run([], 403), { status: 'forbidden' })
  assert.deepEqual(await run([row('shared')]), { status: 'invalid' })
})
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-workflow.test.mjs`

Expected: exit code 1. The output contains `resource-workflow.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Create the Host entry point for trusted member metadata, a scoped catalog reader and a package reader.
Decode the request and the slots. Check count and slot against the data before lookup.
Use `searchResources`. Resolve each candidate in order. Bind against its first verified support row.
Return `draft` on a complete miss. Do not treat an outage or a denied scope as a complete miss.
Skip a candidate with a graph failure. Return `invalid` when all candidates fail.
For invalid inputs return `invalid` before search. Propagate a denied read as `forbidden`.
Stop at the first valid match. Do not store a member merely because a preview is possible.
Re-export `prepareResource` and `applySavedChange` from the module index for the next Host integration.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-workflow.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
