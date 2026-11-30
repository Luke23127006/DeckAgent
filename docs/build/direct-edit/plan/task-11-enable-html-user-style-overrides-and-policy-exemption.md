# Task 11: Enable HTML user style overrides and policy exemption

Read this file to learn the steps of Task 11, which implements `FR-092.b` and `FR-093.c` in `@deckagent/presentation-html` and enables `allowUserStyleOverrides` in `DeckEditing`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/policy.ts` (the functions `css` and `compileArtifact`)
- `packages/presentation/html/src/controlled-template.ts` (the functions `node`, `controlledStarter`, and `verifyControlledLayout`)
- `packages/presentation/html/src/patch.ts` (the function `patchHtmlSource`)
- `packages/presentation/html/src/index.ts` (the class `HtmlFormatAdapter`)
- `packages/presentation/deck/src/deck-editing.ts` (the method `prepareRebuiltArtifact`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `packages/presentation/html/src/style-overrides.ts`
- Change: `packages/presentation/html/src/policy.ts` (`css`, `compileArtifact`)
- Change: `packages/presentation/html/src/controlled-template.ts` (`node`, `controlledStarter`)
- Change: `packages/presentation/html/src/patch.ts` (`patchHtmlSource`)
- Change: `packages/presentation/html/src/index.ts` (`HtmlFormatAdapter.capabilities`, `HtmlFormatAdapter.build`)
- Change: `packages/presentation/deck/src/deck-editing.ts` (`prepareRebuiltArtifact`)
- Test: `packages/presentation/html/tests/html-patch.test.mjs`

**Interfaces:**
- Uses from `@deckagent/presentation-document`: `NodeStyleOverrides`, `FormatContext.allowUserStyleOverrides`, `SlideDocument.titleStyleOverrides`.
- Produces in `packages/presentation/html/src/style-overrides.ts`:
  - `export function renderStyleDeclarations(overrides: NodeStyleOverrides | undefined): string`
  - `export function renderStyleAttr(overrides: NodeStyleOverrides | undefined): string`
  - `export function mergeInlineStyleOverrides(existing: string | undefined, overrides: NodeStyleOverrides | undefined): string | undefined`
  - `export function collectAllowedStyleOverrides(doc: SlideDocument | undefined): ReadonlyMap<string, ReadonlyMap<string, string>>`

**STOP when:** Task protocol only.

**Forbidden:**
- Never allow raw unrecorded `color`, `background-color`, `font-family`, or `font-size` in Agent generation (`allowUserStyleOverrides !== true`).
- Never relax `<style>` tag theme checks. User overrides apply only to inline `style` attributes on elements with matching `data-node-id`.

- [x] **Step 1: Add failing tests for `FR-092.b`, `FR-093.c`, and Agent strict rejection**

Append these tests to `packages/presentation/html/tests/html-patch.test.mjs`:

```js
test('FR-092.b: HtmlFormatAdapter permits recorded user style overrides on v3 and v2 while blocking Agent raw colors', () => {
  const adapter = new HtmlFormatAdapter()
  const baseDoc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Quarterly Results',
    titleStyleOverrides: { color: '#dc2626', fontWeight: 'bold', textAlign: 'center' },
    layoutIntent: 'title-body',
    nodes: [
      {
        id: 'n1',
        kind: 'bullets',
        items: ['Revenue grew 18%'],
        styleOverrides: { fontFamily: 'Georgia, serif', fontSizePx: 22, fontStyle: 'italic' },
      },
    ],
    provenance: [],
  }

  assert.equal(adapter.capabilities(v3Design).nodeStyleOverrides, true)

  const userContext = { design: v3Design, layoutId: 'title-body', assets: [], document: baseDoc, allowUserStyleOverrides: true }
  const patchedV3 = adapter.patch('', userContext)
  const builtV3 = adapter.build(patchedV3, userContext)
  assert.ok(builtV3.preview?.includes('color:#dc2626'))
  assert.ok(builtV3.preview?.includes('font-family:Georgia, serif'))

  const agentContext = { design: v3Design, layoutId: 'title-body', assets: [], document: baseDoc }
  assert.throws(() => adapter.build(patchedV3, agentContext), error => error?.code === 'ARTIFACT_THEME_MISMATCH')
})

test('FR-093.c: user style overrides persist when the deck design theme changes', () => {
  const adapter = new HtmlFormatAdapter()
  const doc = {
    schemaVersion: 1,
    slideId: 's1',
    title: 'Theme Switch',
    titleStyleOverrides: { color: '#2563eb' },
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['Keep local color'] }],
    provenance: [],
  }
  const alternateDesign = {
    ...v3Design,
    theme: { ...v3Design.theme, 'color.text': '#f8fafc', 'color.background': '#0f172a' },
  }
  const ctx = { design: alternateDesign, layoutId: 'title-body', assets: [], document: doc, allowUserStyleOverrides: true }
  const built = adapter.build(adapter.patch('', ctx), ctx)
  assert.ok(built.preview?.includes('--color-background:#0f172a'))
  assert.ok(built.preview?.includes('color:#2563eb'))
})
```

- [x] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs`
Expected: FAIL. `nodeStyleOverrides` is `false` and `compileArtifact` throws `ARTIFACT_THEME_MISMATCH`.

- [x] **Step 3: Implement style serialization, policy exemption, and adapter wiring**

1. Create `packages/presentation/html/src/style-overrides.ts`:
   - Map `fontWeight`: `normal -> 400`, `medium -> 500`, `semibold -> 600`, `bold -> 700`.
   - Map properties in fixed order: `color`, `background-color`, `font-family`, `font-size` (`${fontSizePx}px`), `font-weight`, `font-style`, `text-align`.
   - `collectAllowedStyleOverrides(doc)` returns a `Map<nodeId, Map<cssProperty, cssValue>>` for `__title` and each node with `styleOverrides`.
   - `mergeInlineStyleOverrides(existing, overrides)` parses existing inline declarations with `css-tree`, removes managed override keys, appends active override declarations, and returns `undefined` when empty.
2. In `packages/presentation/html/src/policy.ts`, add optional fourth parameter `allowedOverrides?: ReadonlyMap<string, ReadonlyMap<string, string>>` to `compileArtifact`. Pass `allowedOverrides?.get(nodeId)` when validating an element's `style` attribute. Inside `css(...)`, accept a `color`, `background-color`, `font-family`, or `font-size` declaration if and only if `inline === true` and `allowedForNode?.get(property) === value`. Keep `lexer.matchProperty` and all unsafe-CSS checks active.
3. In `packages/presentation/html/src/controlled-template.ts`, add `renderStyleAttr(d.titleStyleOverrides)` to `<h1 data-node-id="__title">` and `renderStyleAttr(n.styleOverrides)` to each node in `node(n)`.
4. In `packages/presentation/html/src/patch.ts`, update `style` attributes on `titleBinding.element` and each node `binding.element` via `mergeInlineStyleOverrides` in `patchHtmlSource`. Remove the `style` attribute when the merged result is `undefined`.
5. In `packages/presentation/html/src/index.ts`, set `nodeStyleOverrides: true` in `HtmlFormatAdapter.capabilities`. In `HtmlFormatAdapter.build`, pass `input.allowUserStyleOverrides ? collectAllowedStyleOverrides(input.document) : undefined` to `compileArtifact`.
6. In `packages/presentation/deck/src/deck-editing.ts`, set `allowUserStyleOverrides: true` on `context` in `prepareRebuiltArtifact`.

- [x] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs`
Expected: PASS. Both suites contain `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
