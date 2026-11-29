# Task 3: Implement HTML adapter patch and capabilities

Read this file to learn the steps of Task 3, which adds `capabilities()` and `patch()` to `HtmlFormatAdapter` and updates `PptxFormatAdapter` to expose its capabilities.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/html/src/index.ts`
- `packages/presentation/html/src/controlled-template.ts`
- `packages/presentation/html/src/policy.ts`
- `packages/presentation/pptx/src/index.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/html/src/patch.ts` (`patchHtmlSource`)
- Change: `packages/presentation/html/src/index.ts` (`HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.patch`)
- Change: `packages/presentation/pptx/src/index.ts` (`PptxFormatAdapter.capabilities`)
- Test: `packages/presentation/html/tests/html-patch.test.mjs`

**Interfaces:**
- Uses: `FormatAdapter`, `FormatContext`, `FormatEditCapabilities`, `SlideDocument` from `@deckagent/presentation-document`, and `controlledStarter` from `./controlled-template.ts`.
- Produces:
  - `HtmlFormatAdapter.capabilities(design): FormatEditCapabilities`
  - `HtmlFormatAdapter.patch(previousSource: string, input: FormatContext): string`
  - `PptxFormatAdapter.capabilities(design): FormatEditCapabilities`

**STOP when:** `patchHtmlSource` weakens any `policy.ts` HTML/CSS check or allows unescaped text injection.

**Forbidden:** Do not import `@deckagent/deck` or `apps/host/` in `packages/presentation/html/` or `packages/presentation/pptx/`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/html/tests/html-patch.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { createDesignSnapshot } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'

test('patches v3 controlled and v2 custom HTML without losing styles', () => {
  const adapter = new HtmlFormatAdapter()
  const v3Design = createDesignSnapshot({ template: { id: 'html-basic', version: 3 } })
  const v2Design = createDesignSnapshot({ template: { id: 'html-basic', version: 2 } })

  assert.deepEqual(adapter.capabilities(v3Design), {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  })

  const doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Updated Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Updated Body <safe>' }],
    provenance: [],
  }

  const v3Source = adapter.patch('<section></section>', { design: v3Design, layoutId: 'title-body', assets: [], document: doc })
  const v3Built = adapter.build(v3Source, { design: v3Design, layoutId: 'title-body', assets: [], document: doc })
  assert.equal(v3Built.descriptor.policyVersion, 'html-layout-v3')

  const customV2 =
    '<style>.custom-box{padding:24px}</style><section class="custom-box"><h1 data-node-id="__title">Old</h1><p data-node-id="n1">Old body</p></section>'
  const v2Patched = adapter.patch(customV2, { design: v2Design, layoutId: 'title-body', assets: [], document: doc })
  assert.match(v2Patched, /\.custom-box\{padding:24px\}/)
  const v2Built = adapter.build(v2Patched, { design: v2Design, layoutId: 'title-body', assets: [], document: doc })
  assert.equal(v2Built.descriptor.policyVersion, 'html-document-v2')
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs`
Expected: FAIL. The output reports that `adapter.capabilities` or `adapter.patch` is not a function.

- [x] **Step 3: Implement `patchHtmlSource`, `HtmlFormatAdapter.patch`, and `capabilities`**

1. Create `packages/presentation/html/src/patch.ts` exporting `patchHtmlSource(previousSource, input, fallbackStarter)`:
   - Decode `input.document` via `decodeSlideDocument`.
   - Parse `previousSource` with `parse5` (`parseFragment`).
   - For `__title` and each node in `document.nodes`, locate the element with matching `data-node-id`. Replace its inner children with escaped markup for the updated node (`h1` text, `p` text, `ul > li`, `columns`, `metrics`, or `figure > img + figcaption`).
   - Remove any element whose `data-node-id` no longer exists in `document.nodes`.
   - If a newly inserted node has no existing `[data-node-id]` anchor, or if `layoutIntent` changed from the previous source, fall back to `fallbackStarter(input)` so the output stays valid.
   - Serialize the updated AST with `parse5` `serialize`.
2. In `packages/presentation/html/src/index.ts`:
   - Add `capabilities(design)` returning `{ text: true, notes: true, layoutSwitch: true, nodeStyleOverrides: false, freeformGeometry: false }`. Phase 1B enables `nodeStyleOverrides`. Phase 2 enables `freeformGeometry` for non-controlled templates.
   - Add `patch(previousSource, input)`. For controlled `html-basic` v3 return `controlledStarter(input)`. For v1/v2 call `patchHtmlSource(previousSource, input, ctx => starter(ctx, this.template?.style))`.
3. In `packages/presentation/pptx/src/index.ts`, add `capabilities()` returning `{ text: true, notes: true, layoutSwitch: true, nodeStyleOverrides: false, freeformGeometry: false }`.

- [x] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs packages/presentation/html/tests/html-template.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
