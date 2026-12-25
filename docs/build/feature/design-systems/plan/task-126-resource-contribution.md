# Task 126: Classify contributions before upload

Read this file to classify contributions before upload.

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

**Files:**
- Create: `apps/host/src/modules/design-systems/resource-contribution.ts` for the private contribution preflight.
- Test: `apps/host/tests/resource-contribution.test.mjs`
- Change: `apps/host/src/modules/design-systems/index.ts` (export classifyContribution).

**Interfaces:**
- Export `ProposalInput = { requested: boolean, clean: boolean, permitted: boolean, open: boolean, limited: boolean, difference: 'equal' | 'values' | 'theme' | 'parameters' | 'correction' | 'semantics' | 'structure' }`.
- Export `classifyContribution(input: ProposalInput): 'private' | 'blocked' | 'reuse' | 'revise' | 'limited' | 'variant' | 'release' | 'compare' | 'new'`.
- `equal` requires the same canonical content and compatible usage rights.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Write the failing test**

Create `apps/host/tests/resource-contribution.test.mjs`.

```js
/**
 * Tests the private contribution preflight with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-contribution.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 126.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyContribution } from '../lib/types/modules/design-systems/resource-contribution.js'

test('avoid duplicate proposals and block disclosure before upload', () => {
  const base = { requested: true, clean: true, permitted: true, open: false, limited: false, difference: 'structure' }
  const cases = [
    [{ requested: false }, 'private'], [{ clean: false, open: true }, 'blocked'],
    [{ permitted: false, difference: 'equal' }, 'blocked'], [{ difference: 'equal' }, 'reuse'],
    [{ difference: 'values' }, 'private'], [{ difference: 'theme' }, 'private'],
    [{ open: true, limited: true }, 'revise'], [{ limited: true }, 'limited'],
    [{ difference: 'parameters' }, 'variant'], [{ difference: 'correction' }, 'release'],
    [{ difference: 'semantics' }, 'compare'], [{}, 'new'],
  ]
  for (const [patch, expected] of cases) assert.equal(classifyContribution({ ...base, ...patch }), expected)
})
```

- [x] **Step 2: Check the failure**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-contribution.test.mjs`

Expected: exit code 1. The output contains `resource-contribution.js` and `ERR_MODULE_NOT_FOUND`.

- [x] **Step 3: Implement the interfaces**

Export the classifier from the Host module for the submission preview. Implement a local preflight. It receives trusted comparison results for a single authorized target.
Apply the first matching rule. Never upload a package or grant publication in this function.

| Signal | Action |
| --- | --- |
| The user did not request sharing | Return `private` |
| Private data remains or a dependency lacks permission | Return `blocked` |
| The normalized content matches an allowed active release and the rights match | Return `reuse` |
| The change affects only values or theme | Return `private` |
| The sender already has an open proposal for this source and target | Return `revise` |
| The user exceeded a configured limit | Return `limited` |
| The layout has the same role and schema | Return `variant` for new parameters and `release` for a correction |
| A structure matches with different semantics | Return `compare` |
| The input is a new structure | Return `new` |
| No row matches | Add the item to the report. Do not change it. |

Require server validation before any later upload or publication. Never include raw data or a private hash in a search request.

- [x] **Step 4: Check the result**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-contribution.test.mjs`

Expected: exit code 0 and `# fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
