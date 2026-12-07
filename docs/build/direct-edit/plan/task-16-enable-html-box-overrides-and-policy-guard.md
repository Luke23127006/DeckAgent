# Task 16: Enable HTML box overrides and policy guard

Read this file to learn the steps of Task 16, which renders recorded `NodeBoxOverride` geometry in `@deckagent/html-format` and guards `position:fixed` in `compileArtifact`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/style-overrides.ts`
- `packages/presentation/html/src/policy.ts` (the functions `css` and `compileArtifact`)
- `packages/presentation/html/src/controlled-template.ts` (the functions `node`, `controlledStarter`, and `verifyControlledLayout`)
- `packages/presentation/html/src/patch.ts` (the function `patchHtmlSource`)
- `packages/presentation/html/src/index.ts` (the class `HtmlFormatAdapter`)
- `packages/presentation/deck/src/deck-editing.ts` (the method `prepareRebuiltArtifact`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/html/src/box-overrides.ts`
- Change: `packages/presentation/html/src/policy.ts` (`css`, `compileArtifact`)
- Change: `packages/presentation/html/src/controlled-template.ts` (`node`, `controlledStarter`)
- Change: `packages/presentation/html/src/patch.ts` (`patchHtmlSource`)
- Change: `packages/presentation/html/src/index.ts` (`nodeHtml`, `starter`, `HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.build`)
- Change: `packages/presentation/deck/src/deck-editing.ts` (`prepareRebuiltArtifact`)
- Test: `packages/presentation/html/tests/html-patch.test.mjs`

**Interfaces:**
- Uses from `@deckagent/presentation-document`: `NodeBoxOverride`, `SlideDocument.titleBoxOverride`, `SlideNodeMetadata.boxOverride`, `FormatContext.allowUserBoxOverrides`.
- Produces in `packages/presentation/html/src/box-overrides.ts`:
  - `export function renderBoxDeclarations(box: NodeBoxOverride | undefined): string`
  - `export function mergeInlineBoxOverrides(existing: string | undefined, box: NodeBoxOverride | undefined): string | undefined`
  - `export function collectAllowedBoxOverrides(doc: SlideDocument | undefined): ReadonlyMap<string, ReadonlyMap<string, string>>`

**STOP when:** Task protocol only.

**Forbidden:**
- Never permit `position:fixed` in `<style>` blocks or when `FormatContext.allowUserBoxOverrides !== true`.
- Never strip custom inline geometry properties (such as `width:50%` or `padding:4px`) on `html-document-v2` elements when `boxOverride` is `undefined` and no prior `position:fixed` exists.

- [x] **Step 1: Add failing tests for HTML box overrides, policy guard, and theme switch**

In `packages/presentation/html/tests/html-patch.test.mjs`, update the existing `adapter.capabilities(v3Design)` assertion in `patches v3 controlled and v2 custom HTML without losing styles` to expect `freeformGeometry: true` while `pptx.capabilities(v3Design).freeformGeometry` remains `false`.

Append this test to `packages/presentation/html/tests/html-patch.test.mjs`:

```js
test('applies user box overrides on v3 and v2, blocks Agent position fixed, and preserves overrides across theme switch', () => {
  const adapter = new HtmlFormatAdapter()
  const v3Design = resolveDesign({ template: { id: 'html-basic', version: 3 } })
  const v2Design = resolveDesign({ template: { id: 'html-basic', version: 2 } })
  const doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Positioned Title',
    titleBoxOverride: { x: 80, y: 40, width: 640, height: 88 },
    layoutIntent: 'title-body',
    nodes: [
      {
        id: 'n1',
        kind: 'bullets',
        items: ['Placed bullet'],
        boxOverride: { x: 100, y: 200, width: 520, height: 220 },
      },
    ],
    provenance: [],
  }

  assert.equal(adapter.capabilities(v3Design).freeformGeometry, true)

  const userV3 = {
    design: v3Design,
    layoutId: 'title-body',
    assets: [],
    document: doc,
    allowUserStyleOverrides: true,
    allowUserBoxOverrides: true,
  }
  const patchedV3 = adapter.patch('', userV3)
  const builtV3 = adapter.build(patchedV3, userV3)
  assert.ok(builtV3.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
  assert.ok(builtV3.preview?.includes('position:fixed;left:100px;top:200px;width:520px;height:220px'))

  const agentV3 = { design: v3Design, layoutId: 'title-body', assets: [], document: doc }
  assert.throws(
    () => adapter.build(patchedV3, agentV3),
    error => error?.code === 'ARTIFACT_UNSAFE_CSS',
  )

  const customV2 =
    '<style>.card{padding:16px}</style><section class="card"><h1 data-node-id="__title" style="padding:4px">Old</h1><ul data-node-id="n1" style="padding:6px"><li>Old</li></ul></section>'
  const userV2 = { ...userV3, design: v2Design }
  const patchedV2 = adapter.patch(customV2, userV2)
  const builtV2 = adapter.build(patchedV2, userV2)
  assert.ok(builtV2.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
  assert.ok(builtV2.preview?.includes('padding:4px'))

  const clearedDoc = { ...doc, titleBoxOverride: undefined, nodes: [{ id: 'n1', kind: 'bullets', items: ['Placed bullet'] }] }
  const clearedV2 = adapter.patch(patchedV2, { ...userV2, document: clearedDoc })
  assert.equal(clearedV2.includes('position:fixed'), false)
  assert.ok(clearedV2.includes('padding:4px'))

  const darkDesign = {
    ...v3Design,
    theme: { ...v3Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
  }
  const themeCtx = { ...userV3, design: darkDesign }
  const themeBuilt = adapter.build(adapter.patch('', themeCtx), themeCtx)
  assert.ok(themeBuilt.preview?.includes('--color-background:#0f172a'))
  assert.ok(themeBuilt.preview?.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))
})
```

- [x] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs`
Expected: FAIL. `freeformGeometry` is `false` and `position:fixed` is missing from rendered HTML.

- [x] **Step 3: Implement HTML box overrides, policy guard, and DeckEditing wiring**

1. Create `packages/presentation/html/src/box-overrides.ts`:
   - `renderBoxDeclarations(box)` returns `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;margin:0;box-sizing:border-box` or `''`.
   - `mergeInlineBoxOverrides(existing, box)` parses `existing` with `css-tree`. Define managed box keys: `position`, `left`, `top`, `width`, `height`, `margin`, `box-sizing`. When `box` exists, strip managed box keys and append the declarations from `renderBoxDeclarations(box)`. When `box` is `undefined`, strip managed box keys only when `existing` contains `position:fixed`. Otherwise return `existing` unchanged.
   - `collectAllowedBoxOverrides(doc)` returns `Map<nodeId, Map<property, canonicalValue>>` for `__title` (`doc.titleBoxOverride`) and every node with `node.boxOverride`.
2. In `packages/presentation/html/src/policy.ts`, inside `css(...)`, when `property === 'position'` and `value === 'fixed'`, throw `DeckError('ARTIFACT_UNSAFE_CSS')` unless `inline === true` and `allowedForNode?.get('position') === 'fixed'`.
3. In `packages/presentation/html/src/controlled-template.ts` and `packages/presentation/html/src/index.ts`, emit merged `styleOverrides` and `boxOverride` declarations on `__title` and every `SlideNode` only when `input.allowUserBoxOverrides === true` (for box declarations).
4. In `packages/presentation/html/src/patch.ts`, apply `mergeInlineBoxOverrides` after `mergeInlineStyleOverrides` on `titleBinding.element` and every node `binding.element` when `input.allowUserBoxOverrides === true`.
5. In `packages/presentation/html/src/index.ts`, set `freeformGeometry: true` in `HtmlFormatAdapter.capabilities`. In `HtmlFormatAdapter.build`, merge `collectAllowedStyleOverrides(input.document)` (when `input.allowUserStyleOverrides`) and `collectAllowedBoxOverrides(input.document)` (when `input.allowUserBoxOverrides`) into `allowedOverrides` passed to `compileArtifact`.
6. In `packages/presentation/deck/src/deck-editing.ts`, set `allowUserBoxOverrides: true` alongside `allowUserStyleOverrides: true` in `prepareRebuiltArtifact`.

- [x] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs`
Expected: PASS. Both suites contain `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
