# Task 120: Search the active design before the shared catalog

Read this file to search the active design before the shared catalog.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-index-validation.ts` (decodeNeed and decodeResourceRows)
- `apps/host/src/modules/design-systems/resource-selection.ts` (selectResources)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-search.ts` for search scope and fallback.
- Test: `apps/host/tests/resource-search.test.mjs`

**Interfaces:**
- Uses: `decodeNeed(value: unknown): Need`, `decodeResourceRows(value: unknown): ResourceRow[]`, `selectResources(need: Need, rows: ResourceRow[]): LayoutMatch[]`.
- Produces: `type SharedSearch = (need: Need) => Promise<{ status: 200 | 403 | 503, rows: unknown }>`.
- Export `searchResources(need: Need, members: ResourceRow[], search: SharedSearch): Promise<{ status: 'ok' | 'partial' | 'forbidden' | 'no_match', matches: LayoutMatch[] }>`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-search.test.mjs`.

```js
/**
 * Tests search scope and fallback with a fake external catalog and real selection.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-search.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 120.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { searchResources } from '../lib/types/modules/design-systems/resource-search.js'
const html = { format: 'html', renderer: 'h1', profile: 'wide', editable: [], fallback: false }
const need = { intent: 'pricing', slot: 'plans', count: 3, ratio: '16:9', outputs: [html] }
function row(id, patch = {}) {
  return {
    ...html, ref: { origin: 'server', id, version: 2 }, intent: 'pricing', slot: 'plans',
    min: 2, max: 4, variant: 'cards', ratio: '16:9', digest: 'a'.repeat(64), state: 'passed', ...patch,
  }
}

test('an exact member prevents remote lookup', async () => {
  let calls = 0
  const result = await searchResources(need, [row('p')], async () => {
    calls++
    return { status: 200, rows: [] }
  })
  assert.equal(calls, 0)
  assert.deepEqual(result.matches.map(m => m.ref.id), ['p'])
})

test('automatic search sends only structural data and distinguishes an outage', async () => {
  const sent = []
  const result = await searchResources(need, [], async body => {
    sent.push(body)
    return { status: 200, rows: [row('shared')] }
  })
  assert.deepEqual(sent, [need])
  assert.deepEqual(result.matches.map(m => m.ref.id), ['shared'])
  for (const [status, expected] of [[200, 'no_match'], [403, 'forbidden'], [503, 'partial']]) {
    assert.deepEqual(await searchResources(need, [], async () => ({ status, rows: [] })),
      { status: expected, matches: [] })
  }
  assert.deepEqual(await searchResources(need, [], async () => ({ status: 200, rows: [{}] })),
    { status: 'partial', matches: [] })
})
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-search.test.mjs`

Expected: exit code 1. The output contains `resource-search.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Read only the authorized member rows for the selected revision. Check them before selection.
Return local matches immediately, even when a newer shared version exists.
For a miss, send only normalized structural fields. Construct a distinct object for each output.
Never send the local design ID, query text, assets, notes, or content. Use registered intent and slot keys only.
For this integration fixture, register `pricing/plans` and `highlight-metrics/metrics`.
For an unregistered pair return `partial` locally. The registry grows with the import contract.
Decode successful responses.
For successful responses, check that each row has the server origin. Reject unrelated intent or slot pairs.
A denied request returns `forbidden`. Network failures and invalid payloads return `partial`.
Return `no_match` only after a complete empty result. A full miss instructs the caller to draft a layout.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-search.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
