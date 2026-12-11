# Task 100: Use the preferred layouts in the outline

Read this file to learn the steps of Task 100, which tells the model the preferred layouts of the design system of the deck.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/deck/brief/brief-prompts.ts` (the functions `buildDeckWorkflowContext`, `buildDeckInstructions`)
- `apps/host/tests/outline-slide-kinds.test.mjs`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `apps/host/tests/outline-preferred-layouts.test.mjs`

**Interfaces:**
- Uses: `DesignSystem.preferredLayouts?: readonly Layout['id'][]` and `DesignSystem.deckKind?` of `@deckagent/design`.

**STOP when:** Task protocol only

**Forbidden:** Change another entry key of `catalog.designSystems`.

## Rules

| Item | Rule |
| --- | --- |
| Context | Each entry of `catalog.designSystems` adds `preferredLayouts` when the design system has it, after `slideKinds` |
| Instruction | `buildDeckInstructions` adds the sentence of the test after the sentence that starts with `When the designSystem of the Brief has slideKinds` |

- [x] **Step 1: Write the failing test**

```js
/**
 * Tests: the outline workflow context names the preferred layouts of a design system, and the instructions ask for them.
 * Environment: the built Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-preferred-layouts.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.n) and the rules table of
 * docs/build/feature/design-systems/plan/task-100-use-the-preferred-layouts-in-the-outline.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]
const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }
const review = { staged: undefined, outline: undefined, previousReviews: undefined, resumeImages: false, imageReview: undefined }
const catalog = createDesignCatalog([
  { id: 'ds-p', version: 1, name: 'P', theme: neutral.theme, rules: [], brandAssets: [], deckKind: 'pitch', preferredLayouts: ['big-number', 'timeline'] },
])

test('A design system entry names its preferred layouts', () => {
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  assert.deepEqual(context.catalog.designSystems.find(entry => entry.id === 'ds-p'), {
    id: 'ds-p',
    version: 1,
    name: 'P',
    deckKind: 'pitch',
    preferredLayouts: ['big-number', 'timeline'],
  })
})

test('The instructions ask for the preferred layouts', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'When the designSystem of the Brief has preferredLayouts in catalog.designSystems, use a preferred layout for each slide whose content fits that layout.',
    ),
  )
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-preferred-layouts.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

Add `apps/host/tests/outline-preferred-layouts.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
