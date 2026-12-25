# Task 124: Bind typed values without changing slide content

Read this file to bind typed values without changing slide content.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/resource-index-validation.ts` (ResourceRow)
- `packages/presentation/document/src/contracts.ts` (SlideDocument and SlideNode)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-binding-validation.ts` for slot validation before preview.
- Test: `apps/host/tests/resource-binding.test.mjs`

**Interfaces:**
- Uses: `ResourceRow` and `z` from `zod`.
- Export `Item = { id: string, label: string, value: number, unit: string }`.
- Export `SlotInput = { title: string, ratio: string } & ({ plans: Item[], featured?: string } | { metrics: Item[] })`.
- Export `decodeSlots(value: unknown): SlotInput` and `bindSlots(row: ResourceRow, value: unknown): { title: string, items: (Item & { nodeId: string, featured: boolean })[] }`.
- The only pairs in this fixture are `pricing/plans` and `highlight-metrics/metrics`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-binding.test.mjs`.

```js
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
    ...html, ref: { origin: 'server', id, version: 2 }, intent: 'pricing', slot: 'plans',
    min: 2, max: 4, variant: 'cards', ratio: '16:9', digest: 'a'.repeat(64), state: 'passed', ...patch,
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
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-binding.test.mjs`

Expected: exit code 1. The output contains `resource-binding-validation.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Create a strict schema for the first compiler input. Keep it separate from the existing document decoder.
Use the two fixture intents below. Preserve item order, zero, negative values and units verbatim.
Reject extra fields, blank labels, a missing unit, duplicate item IDs and nonfinite values.
Require a featured ID to occur in the pricing array. Match the slot, intent, ratio and count against the selected row.
Use `SLOT_INVALID` for invalid input and `CAPACITY` for a length outside the inclusive interval.
Build stable item IDs from the slot and item ID. Keep the value and unit separate for later formatting.
Treat the slot values as data. No HTML interpolation occurs in this step.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-binding.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
