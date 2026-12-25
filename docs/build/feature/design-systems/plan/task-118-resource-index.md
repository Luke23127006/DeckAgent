# Task 118: Decode the resource index and output requirements

Read this file to decode the resource index and output requirements.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (Principles)
- `docs/conventions/code.md` (Validation) and `docs/conventions/project-structure.md` (Runtime ownership)
- `docs/conventions/testware.md` (test inputs and assertions)
- `apps/host/src/modules/design-systems/index.ts` (module surface)
- `packages/presentation/design/src/contracts.ts` (CatalogRef and Layout)

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-index-validation.ts` for the input boundary for resource search.
- Test: `apps/host/tests/resource-index.test.mjs`

**Interfaces:**
- Uses: `z` from `zod`.
- Produces: `decodeResourceRows(value: unknown): ResourceRow[]`, `decodeNeed(value: unknown): Need`.
- Export `ResourceRef = { origin: 'local' | 'server', id: string, version: number }`.
- Export `Format = 'html' | 'pptx' | 'pdf' | 'svg' | 'png' | 'google-slides'`.
- Export `Output = { format: Format, renderer: string, profile: string, editable: string[], fallback: boolean }`.
- Export `Need = { intent: string, slot: string, count: number, ratio: string, outputs: Output[] }`.
- Export `ResourceRow = Output & { ref: ResourceRef, variant: string, intent: string, slot: string, min: number, max: number, ratio: string, state: 'passed' | 'stale' | 'pending' | 'failed' | 'unsupported', digest: string }`.
- Digest syntax is a lowercase SHA-256 hex string. The row flag `fallback` means that the variant needs a substitute. The request flag permits one.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-index.test.mjs`.

```js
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
    ...output, ref: { origin: 'server', id: 'price', version: 2 }, digest: 'a'.repeat(64),
    intent: 'pricing', slot: 'plans', min: 2, max: 3, variant: 'cards', ratio: '16:9', state: 'passed',
  }
  assert.deepEqual(decodeNeed(need), need)
  assert.deepEqual(decodeResourceRows([row]), [row])
  for (const patch of [{ max: 1 }, { digest: 'bad' }, { allowed: true }, { ref: { ...row.ref, version: 0 } }])
    assert.throws(() => decodeResourceRows([{ ...row, ...patch }]), { name: 'ZodError' })
  for (const patch of [{ outputs: [] }, { outputs: [output, output] }, { count: 0 }, { brief: 'private' }])
    assert.throws(() => decodeNeed({ ...need, ...patch }), { name: 'ZodError' })
})
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-index.test.mjs`

Expected: exit code 1. The output contains `resource-index-validation.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Use strict Zod objects. Reject unknown keys, blank identifiers, unsafe integers and reversed bounds.
Use positive versions and counts. Allow zero for the lower capacity.
Use unique format names in a request and unique types in each list. Require at least one output.
A public ref contains origin, id and version. A row represents one variant and one output.
The service supplies the renderer and profile. Never accept an access decision from a model.
Keep the package bytes and credentials outside this projection.
Infer the exported types from the schemas. Throw the Zod error on invalid input.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-index.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
