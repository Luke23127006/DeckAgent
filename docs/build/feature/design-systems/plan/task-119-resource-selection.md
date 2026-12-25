# Task 119: Select one compatible variant across outputs

Read this file to select one compatible variant across outputs.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `packages/presentation/design/src/content-plan.ts` (findCompatibleLayouts)
- `apps/host/src/modules/design-systems/resource-index-validation.ts` (Need, ResourceRow and ResourceRef)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-selection.ts` for the intersection of output capabilities.
- Test: `apps/host/tests/resource-selection.test.mjs`
- Create: `packages/presentation/design/src/resource-selection.ts` for compatibility and ordering.
- Change: `packages/presentation/design/src/index.ts` (export the selector and its structural types).

**Interfaces:**
- Uses: `Need`, `ResourceRef`, `ResourceRow` from `resource-index-validation.ts` in the Host.
- Produces in design: `selectVariants(need: LayoutNeed, rows: readonly LayoutRow[]): LayoutMatch[]`.
- Export `LayoutNeed` and `LayoutRow` with the fields of `Need` and `ResourceRow`. Export `LayoutMatch = { ref: LayoutRow['ref'], digest: string, variant: string, supports: LayoutRow[] }`.
- Produces in Host: `selectResources(need: Need, rows: ResourceRow[]): LayoutMatch[]`. Call `selectVariants` from `@deckagent/design`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-selection.test.mjs`.

```js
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
    ...html, ref: { origin: 'server', id, version: 2 }, intent: 'pricing', slot: 'plans',
    min: 2, max: 4, variant: 'cards', ratio: '16:9', digest: 'a'.repeat(64), state: 'passed', ...patch,
  }
}

test('intersect before the cap and keep one variant', () => {
  const pptx = { format: 'pptx', renderer: 'p1', profile: 'wide', editable: ['text'], fallback: false }
  const request = { ...need, outputs: [pptx, html] }
  const rows = ['a', 'b', 'c', 'd', 'e'].map(id => row(id))
  const valid = [row('z', pptx), row('z')]
  const cases = [
    { variant: 'other' }, { digest: 'b'.repeat(64) }, { renderer: 'p0' },
    { state: 'stale' }, { fallback: true }, { editable: [] }, { profile: 'old' },
    { ref: { origin: 'server', id: 'z', version: 3 } },
  ]
  for (const patch of cases)
    assert.deepEqual(selectResources(request, [row('z'), row('z', { ...pptx, ...patch })]), [])
  assert.deepEqual(selectResources(request, [...rows, ...valid, ...valid]), [
    { ref: { origin: 'server', id: 'z', version: 2 }, digest: 'a'.repeat(64), variant: 'cards', supports: valid },
  ])
})

test('four independent metrics exclude a timeline and a three-item grid', () => {
  const metrics = { ...need, intent: 'highlight-metrics', slot: 'metrics', count: 4 }
  const grid = { intent: 'highlight-metrics', slot: 'metrics' }
  const result = selectResources(metrics, [
    row('time', { ...grid, intent: 'timeline' }), row('small', { ...grid, max: 3 }), row('grid', grid),
  ])
  assert.deepEqual(result.map(x => x.ref.id), ['grid'])
  assert.deepEqual(selectResources(need, ['f','b','a','e','c','d'].map(id => row(id))).map(x => x.ref.id),
    ['a','b','c','d','e'])
})
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-selection.test.mjs`

Expected: exit code 1. The output contains `resource-selection.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

At the Host boundary, reject conflicting digests for one release before selection. Apply the rule to rows that the Host already authorized. The design package owns compatibility.
Define structural input types in the design package. Do not import Host code.
Match intent, slot, ratio and the inclusive count range. Exclude each state other than `passed`.
Group by origin, ID, version, digest and variant. Reject conflicting capacities or different results for the same format, renderer and profile.
Ignore other profiles and renderers. Collapse identical duplicate rows. Match renderer and profile for each output.
Require every requested editable type. Permit fallback only for outputs that allow it.
Return one choice per origin and ID. Prefer the latest compatible version within the input set.
Then sort by fewer fallbacks, less unused capacity, ID, origin and variant. Use ascending code unit order for strings.
Keep the first five choices after the intersection. The cap comes from the search guide to limit model context.
Preserve request order in `supports`. The Host supplies only locked rows for a design.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-selection.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
