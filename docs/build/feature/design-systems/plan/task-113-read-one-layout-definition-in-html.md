# Task 113: Read one layout definition in HTML

Read this file to learn the steps of Task 113, which gives the HTML renderer one definition of each layout.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/build/feature/design-systems/reports/task-106-investigate-the-layout-definitions.md` (the headings `Layouts` and `Repeated values`)
- `packages/presentation/design/src/contracts.ts` (the interfaces `Layout` and `Template`)
- `packages/presentation/design/src/index.ts` (the constant `templateV4`)
- `packages/presentation/html/src/controlled-template.ts` (the function `controlledStarter`)
- `packages/presentation/pptx/src/layout-solver.ts` (the constant `SUPPORTED_PPTX_LAYOUTS`)
- `.agents/skills/tdd/SKILL.md`, `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Create: `packages/presentation/design/src/layouts.ts`
- Change: `packages/presentation/design/src/contracts.ts` (the interface `Layout`), `packages/presentation/design/src/index.ts` (the constant `templateV4` and the exports)
- Change: `packages/presentation/html/src/controlled-template.ts` (the function `controlledStarter`)
- Change: `packages/presentation/pptx/src/layout-solver.ts` (the constant `SUPPORTED_PPTX_LAYOUTS`)
- Test: `packages/presentation/design/tests/layout-definitions.test.mjs`, `package.json` (add the test file to `test:layouts`)

**Interfaces:**
- Produces in `layouts.ts`, exported from `@deckagent/design`:
  - `export const layoutIds = ['cover', 'section', 'title-body', 'two-column', 'key-figures', 'image-text', 'image-pair', 'agenda', 'cards', 'big-number', 'timeline', 'quote', 'table', 'closing'] as const`
  - `export type LayoutId = (typeof layoutIds)[number]`
  - `export type LayoutComposition = 'words' | 'composition-words' | 'composition' | 'metric-words' | 'image-text' | 'image-pair'`
  - `export interface LayoutDefinition { readonly contentKinds: Layout['contentKinds']; readonly capacity: Layout['capacity']; readonly composition: LayoutComposition; readonly images: 0 | 1 | 2 }`
  - `export const layoutDefinitions: Readonly<Record<LayoutId, LayoutDefinition>>`
  - `export function isLayoutId(value: string): value is LayoutId`
- Changes: `Layout['id']` is `LayoutId`. `templateV4.layouts` is `layoutIds.map(id => ({ id, contentKinds: layoutDefinitions[id].contentKinds, capacity: layoutDefinitions[id].capacity }))`. `SUPPORTED_PPTX_LAYOUTS` is `layoutIds`.

**STOP when:** Task protocol only

**Forbidden:** Change a capacity or a content kind. Change the geometry of the PPTX solver. Add `composition` or `images` to `Template['layouts']`, because the prompts show that data to the model.

The composition of each layout is the `case` of the `switch (visualLayout)` of `controlledStarter`:

| Composition | HTML of the content | Layouts | Images |
| --- | --- | --- | --- |
| `words` | `<div class="da3-words">` | `cover`, `section`, `closing`, `quote` | 0 |
| `composition-words` | `<div class="da3-composition"><div class="da3-words">` | `title-body`, `agenda` | 0 |
| `composition` | `<div class="da3-composition">` | `two-column`, `cards`, `table` | 0 |
| `metric-words` | `<div class="da3-composition da3-words">` | `key-figures`, `big-number`, `timeline` | 0 |
| `image-text` | words, then the image | `image-text` | 1 |
| `image-pair` | the pair of images, then words | `image-pair` | 2 |

- [x] **Step 1: Write the failing test**

Create `packages/presentation/design/tests/layout-definitions.test.mjs`:

```js
/**
 * Tests: one data definition for each layout of template HTML Basic v4.
 * Environment: the built design package. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/layout-definitions.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-018.V4), the report of Task 106 (the table Layouts),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutDefinitions, layoutIds, listTemplates } from '../lib/index.js'

const ids = ['cover', 'section', 'title-body', 'two-column', 'key-figures', 'image-text', 'image-pair', 'agenda', 'cards', 'big-number', 'timeline', 'quote', 'table', 'closing']

test('Template v4 has the 14 layouts in the order of the definition', () => {
  assert.deepEqual([...layoutIds], ids)
  assert.deepEqual(listTemplates('html')[0].layouts.map(layout => layout.id), ids)
})

test('Each layout has the composition and the image count of the HTML renderer', () => {
  const composition = Object.fromEntries(ids.map(id => [id, layoutDefinitions[id].composition]))
  assert.deepEqual(composition, {
    cover: 'words', section: 'words', closing: 'words', quote: 'words',
    'title-body': 'composition-words', agenda: 'composition-words',
    'two-column': 'composition', cards: 'composition', table: 'composition',
    'key-figures': 'metric-words', 'big-number': 'metric-words', timeline: 'metric-words',
    'image-text': 'image-text', 'image-pair': 'image-pair',
  })
  const images = Object.fromEntries(ids.map(id => [id, layoutDefinitions[id].images]))
  assert.deepEqual(images, { ...Object.fromEntries(ids.map(id => [id, 0])), 'image-text': 1, 'image-pair': 2 })
})

test('The template layouts have no composition and no image count', () => {
  for (const layout of listTemplates('html')[0].layouts) assert.deepEqual(Object.keys(layout).toSorted(), ['capacity', 'contentKinds', 'id'])
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/layout-definitions.test.mjs`
Expected: FAIL. The output contains `does not provide an export named`.

- [x] **Step 3: Implement `layouts.ts` and read it**

Move the 14 layouts of `templateV4` into `layoutDefinitions` with the same `contentKinds` and `capacity`. In `controlledStarter`, replace the local array `layouts` with `isLayoutId(input.layoutId)`. `expectedImages` is `isLayoutId(input.layoutId) ? layoutDefinitions[input.layoutId].images : 0`, so an unknown id still gives `ARTIFACT_LAYOUT_CAPACITY`. Replace the `switch (visualLayout)` with a `switch` on the composition of `visualLayout`. Keep the HTML of each case.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/layout-definitions.test.mjs packages/presentation/design/tests/*.test.mjs packages/presentation/html/tests/*.test.mjs packages/presentation/pptx/tests/*.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `git grep -n -E "'image-pair',?$" -- packages/presentation/html/src packages/presentation/pptx/src packages/presentation/design/src/contracts.ts packages/presentation/design/src/index.ts`
Expected: no line.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit`
Expected: exit code 0 and `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
