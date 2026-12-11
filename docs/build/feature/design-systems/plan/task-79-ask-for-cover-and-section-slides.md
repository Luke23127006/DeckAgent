# Task 79: Ask for cover and section slides

Read this file to learn the steps of Task 79, which asks the outline model for cover and section slides.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/deck/brief/brief-prompts.ts` (the functions `buildDeckWorkflowContext` and `buildDeckInstructions`)
- `apps/host/tests/deck-run-plan.test.mjs` (the calls of `buildDeckWorkflowContext`)
- `packages/presentation/design/src/index.ts` (the function `findCompatibleLayouts`: `cover` takes one `subtitle` block, `section` takes one `lead` block)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/deck/brief/brief-prompts.ts`
- Change: `package.json` (the script `test:design-systems`)
- Test: `apps/host/tests/outline-slide-kinds.test.mjs`

**Interfaces:**
- Uses: `DesignSystem.slideLayout?: SlideLayout` of `@deckagent/design`.

**STOP when:** Task protocol only

**Forbidden:** Change the prompt text of now, except the one sentence that this task adds.

## Rules

| Item | Rule |
| --- | --- |
| Catalog entry | Each entry of `catalog.designSystems` in the workflow context gets `slideKinds: ('cover' \| 'section')[]` in this order, only for the kinds that `slideLayout` has. No key when the list is empty |
| Instruction | `buildDeckInstructions` adds this sentence after the sentence about `designSystemMatch`: `When the designSystem of the Brief has slideKinds in catalog.designSystems, plan the outline with them: with cover, slide 1 is a cover slide with one subtitle block; with section, a deck of 6 or more slides opens each main part with a section slide with one lead block.` |

- [ ] **Step 1: Write the failing test**

```js
/**
 * Tests: the outline workflow context names the slide kinds of a design system, and the instructions ask for them.
 * Environment: the built Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-slide-kinds.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-099.l) and the rules table of
 * docs/build/feature/design-systems/plan/task-79-ask-for-cover-and-section-slides.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'
import { brief } from '../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { buildDeckInstructions, buildDeckWorkflowContext } from '../lib/types/modules/deck/brief/brief-prompts.js'

const neutral = builtInDesignCatalog.designSystems[0]
const style = { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false }
const system = (id, slideLayout) => ({
  id, version: 1, name: id, theme: neutral.theme, rules: [], brandAssets: [], ...(slideLayout ? { slideLayout } : {}),
})
const catalog = createDesignCatalog([
  system('ds-both', { section: style, cover: style }),
  system('ds-section', { section: style }),
  system('ds-margin', { margin: 58 }),
])
const command = { action: 'collect', expectedBriefVersion: 0, expectedOutline: null }
const review = { staged: undefined, outline: undefined, previousReviews: undefined, resumeImages: false, imageReview: undefined }

test('Each design system entry names the slide kinds that it styles', () => {
  const context = buildDeckWorkflowContext(command, brief(), undefined, review, null, catalog)
  assert.deepEqual(context.catalog.designSystems, [
    { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
    { id: 'ds-both', version: 1, name: 'ds-both', slideKinds: ['cover', 'section'] },
    { id: 'ds-margin', version: 1, name: 'ds-margin' },
    { id: 'ds-section', version: 1, name: 'ds-section', slideKinds: ['section'] },
  ])
})

test('The instructions ask for cover and section slides', () => {
  assert.ok(
    buildDeckInstructions({}).includes(
      'When the designSystem of the Brief has slideKinds in catalog.designSystems, plan the outline with them: with cover, slide 1 is a cover slide with one subtitle block; with section, a deck of 6 or more slides opens each main part with a section slide with one lead block.',
    ),
  )
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-slide-kinds.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add `apps/host/tests/outline-slide-kinds.test.mjs` to the end of the script `test:design-systems` in `package.json`.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/outline-slide-kinds.test.mjs apps/host/tests/deck-run-plan.test.mjs && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
