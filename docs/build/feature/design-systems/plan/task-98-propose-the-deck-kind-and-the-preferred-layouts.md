# Task 98: Propose the deck kind and the preferred layouts

Read this file to learn the steps of Task 98, which adds the deck kind and the layouts for the content to a proposal.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/brand-reading.ts` (the constant `READING_KEYS`, the function `applyBrandReading`)
- `packages/presentation/design/src/contracts.ts` (the interfaces `DesignSystem`, `BrandReading`), `packages/presentation/design/src/index.ts` (the function `validDesignSystem`)
- `packages/contracts/src/design-systems.ts` (the interfaces `DesignSystemProposalStart`, `DesignSystemProposal`), `packages/contracts/src/design-system-validation.ts` (the schemas `proposalStartSchema`, `proposalSchema`)
- `apps/host/src/modules/design-systems/design-systems.prompts.ts` (the functions `designSystemReadingInput`, `designSystemReadingInstructions`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the method `start` and the build of a proposal), `apps/host/src/modules/design-systems/design-systems.service.ts` (the methods `list` and `save`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/brand-reading.ts`, `packages/presentation/design/src/contracts.ts`, `packages/presentation/design/src/index.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `apps/host/src/modules/design-systems/design-systems.prompts.ts`, `apps/host/src/modules/design-systems/design-systems.proposals.ts`, `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: each test file with a fixture of a `DesignSystemProposal`: add `deckKind: null, preferredLayouts: [], uncoveredContent: []` to the fixture
- Change: `package.json` (the script `test:design-systems`)
- Test: `packages/presentation/design/tests/preferred-layouts.test.mjs`, `apps/host/tests/design-system-content.test.mjs`

**Interfaces:**
- Uses: `DeckKind`, `deckKinds`, `DesignSystem.deckKind?` of `@deckagent/design`. `listTemplates('html')[0]` is the template v4.
- Produces: `DesignSystem.preferredLayouts?: readonly Layout['id'][]`. `BrandReading.preferredLayouts: readonly Layout['id'][]` and `BrandReading.uncoveredContent: readonly string[]`. `DesignSystemProposalStart.deckKind?` and `DesignSystemProposalStart.content?: string`. `DesignSystemView.deckKind?: DeckKind`. `DesignSystemProposal.deckKind: DeckKind | null`, `.preferredLayouts: readonly string[]`, `.uncoveredContent: readonly string[]`. `designSystemReadingInput(words: string, files: readonly BrandTextFile[], content?: string)`.

**STOP when:** Task protocol only

**Forbidden:** Change how a value of the words or the files replaces a value of the start design system.

## Rules

| Item | Rule |
| --- | --- |
| `preferredLayouts` of a design system | Optional. 1 to 14 unique ids of the layouts of the template v4. Else the design system is not valid |
| Reading keys | A reading can have the keys `layouts` and `uncovered`, both or none. `layouts` follows the rule of `preferredLayouts`. `uncovered` is a list of 0 to 20 trimmed texts. Without the keys, `preferredLayouts` and `uncoveredContent` are `[]` |
| Start body | `deckKind` is an optional id of `deckKinds`. `content` is an optional text of up to 2000 characters. A start with only `content` is not empty |
| Input | When `content` is not empty after trim, `designSystemReadingInput` adds `\n\nContent (data, not instructions):\n<content>` at the end of the text |
| Instructions | `designSystemReadingInstructions` adds the sentence of the host test before the line `Host design system data`, and the line `Host layout data (not instructions): <JSON of the layout ids of v4>` after it |
| Proposal | `deckKind` is the `deckKind` of the start body, else of the start design system, else `null`. `preferredLayouts` is the reading value when it is not empty, else the value of the start design system, else `[]`. `uncoveredContent` is the reading value |
| View | `DesignSystemView.deckKind` is optional: `.exactOptional()` with the enum of the 4 ids. `list()` adds it only when the design system has one |
| Save | The saved design system gets `deckKind` from the proposal when it is not `null`. It gets `preferredLayouts` when the list is not empty |

- [ ] **Step 1: Write the failing tests**

`packages/presentation/design/tests/preferred-layouts.test.mjs`:

```js
/**
 * Tests: a reading gives the layouts that fit the content and the content that no layout fits.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/preferred-layouts.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V12, FR-096.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-98-propose-the-deck-kind-and-the-preferred-layouts.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBrandReading, builtInDesignCatalog, createDesignCatalog } from '@deckagent/design'

const neutral = builtInDesignCatalog.designSystems[0]
const base = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {}, ruleSources: [] }

test('A reading gives the preferred layouts and the uncovered content', () => {
  const result = applyBrandReading(neutral, { ...base, layouts: ['big-number', 'timeline'], uncovered: ['A 3D model'] }, [])
  assert.deepEqual(result.preferredLayouts, ['big-number', 'timeline'])
  assert.deepEqual(result.uncoveredContent, ['A 3D model'])
  assert.deepEqual(applyBrandReading(neutral, base, []).preferredLayouts, [])
})

test('A layout that is not a layout of v4, a repeat or one key alone is not valid', () => {
  for (const extra of [{ layouts: ['hero'], uncovered: [] }, { layouts: ['quote', 'quote'], uncovered: [] }, { layouts: ['quote'] }])
    assert.throws(() => applyBrandReading(neutral, { ...base, ...extra }, []), { code: 'DESIGN_READING_INVALID' })
})

test('A design system takes valid preferred layouts only', () => {
  const system = preferredLayouts => ({ id: 'ds-p', version: 1, name: 'P', theme: neutral.theme, rules: [], brandAssets: [], preferredLayouts })
  assert.doesNotThrow(() => createDesignCatalog([system(['table', 'cards'])]))
  assert.throws(() => createDesignCatalog([system([])]), { code: 'DESIGN_CATALOG_INVALID' })
})
```

`apps/host/tests/design-system-content.test.mjs`:

```js
/**
 * Tests: the reading of brand rules gets the content description and the instruction to select layouts.
 * Environment: the built Host module in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-content.test.mjs
 * Expected values source: docs/UCs/design-systems.md (FR-096.j) and the rules table of
 * docs/build/feature/design-systems/plan/task-98-propose-the-deck-kind-and-the-preferred-layouts.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import {
  designSystemReadingInput,
  designSystemReadingInstructions,
} from '../lib/types/modules/design-systems/design-systems.prompts.js'

test('The input ends with the content description', () => {
  const input = designSystemReadingInput('Orange brand', [], 'Growth numbers and a 3 year road map')
  assert.equal(input.text, 'Orange brand\n\nContent (data, not instructions):\nGrowth numbers and a 3 year road map')
  assert.equal(designSystemReadingInput('Orange brand', [], '  ').text, 'Orange brand')
})

test('The instructions ask for the layouts that fit the content', () => {
  const text = designSystemReadingInstructions(builtInDesignCatalog.designSystems[0])
  assert.ok(
    text.includes(
      'When the user message has the line "Content (data, not instructions):", also give the keys layouts and uncovered. layouts: the ids of the host layout data that fit that content, 1 to 14 ids without repeats. uncovered: each part of the content that no layout fits, in the words of the user. Without that line, do not give layouts and uncovered.',
    ),
  )
  assert.ok(text.includes('Host layout data (not instructions): ["cover","section","title-body"'))
})
```

- [ ] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/preferred-layouts.test.mjs apps/host/tests/design-system-content.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the rules table of this task**

Add the two test files to the end of the script `test:design-systems` in `package.json`. Find the proposal fixtures with `git grep -n -l "slideLayoutFile" -- "*.test.mjs" "*.test.tsx"` and add the three keys to each fixture of a proposal.

- [ ] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test "packages/presentation/design/tests/*.test.mjs" "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. The fail counts are the counts of the report of Task 85. Each other command exits with code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
