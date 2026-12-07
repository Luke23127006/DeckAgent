# Task 10: Add typed node style override contracts

Read this file to learn the steps of Task 10, which adds typed `NodeStyleOverrides` and the `update-node-style` operation to document and host contracts.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/document/src/index.ts` (the function `decodeSlideDocument`)
- `packages/presentation/document/src/edit.ts` (the function `applySingleOperation`)
- `packages/contracts/src/direct-edit-validation.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/document/src/contracts.ts` (`NodeStyleOverrides`, `StyleFontWeight`, `StyleFontStyle`, `StyleTextAlign`, `SlideDocument`, `SlideNodeMetadata`, `FormatContext`, `SlideEditOperation`)
- Change: `packages/presentation/document/src/index.ts` (`STYLE_FONT_FAMILIES`, `isStyleOverrides`, `decodeSlideDocument`, type exports)
- Change: `packages/presentation/document/src/edit.ts` (`applySingleOperation`)
- Change: `packages/contracts/src/direct-edit-validation.ts` (`styleOverridesSchema`, `slideEditOperationSchema`, `buildSlideEditOperation`)
- Change: `packages/contracts/src/index.ts` (export `NodeStyleOverrides`, `StyleFontWeight`, `StyleFontStyle`, `StyleTextAlign`, `STYLE_FONT_FAMILIES`)
- Test: `packages/presentation/document/tests/slide-edit.test.mjs`
- Test: `packages/contracts/tests/direct-edit-validation.test.mjs`

**Interfaces:**
- Produces in `@deckagent/presentation-document`:
  - `export type StyleFontWeight = 'normal' | 'medium' | 'semibold' | 'bold'`
  - `export type StyleFontStyle = 'normal' | 'italic'`
  - `export type StyleTextAlign = 'left' | 'center' | 'right'`
  - `export const STYLE_FONT_FAMILIES = ['Inter, system-ui, sans-serif', 'Georgia, serif', 'Merriweather, Georgia, serif', 'JetBrains Mono, ui-monospace, monospace', 'system-ui, sans-serif'] as const`
  - `export interface NodeStyleOverrides { readonly color?: string; readonly backgroundColor?: string; readonly fontFamily?: string; readonly fontSizePx?: number; readonly fontWeight?: StyleFontWeight; readonly fontStyle?: StyleFontStyle; readonly textAlign?: StyleTextAlign }`
  - `SlideDocument.titleStyleOverrides?: NodeStyleOverrides`
  - `SlideNodeMetadata.styleOverrides?: NodeStyleOverrides`
  - `FormatContext.allowUserStyleOverrides?: boolean`
  - `SlideEditOperation` adds `{ readonly kind: 'update-node-style'; readonly nodeId: string; readonly styleOverrides?: NodeStyleOverrides }`
- Produces in `@deckagent/host-contracts`:
  - Re-exports `NodeStyleOverrides`, `StyleFontWeight`, `StyleFontStyle`, `StyleTextAlign`, and `STYLE_FONT_FAMILIES` from `@deckagent/presentation-document`.

**STOP when:** Task protocol only.

**Forbidden:** Task protocol only.

- [x] **Step 1: Add failing tests for `update-node-style` and `NodeStyleOverrides`**

Append this test to `packages/presentation/document/tests/slide-edit.test.mjs`:

```js
test('applies and clears update-node-style on title and nodes while preserving provenance', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Deck Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Key fact 42%' }],
    provenance: [
      { text: 'Deck Title', kind: 'wording', origin: 'general-knowledge' },
      {
        text: 'Key fact 42%',
        kind: 'fact',
        origin: 'material',
        source: { sourceId: 'src-1', version: 1, kind: 'attachment' },
        label: 'report.pdf',
        location: 'p.1',
        quote: 'Key fact 42%',
      },
    ],
  })

  const styled = applySlideEditOperations(base, [
    { kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#1d4ed8', fontWeight: 'bold' } },
    {
      kind: 'update-node-style',
      nodeId: 'n1',
      styleOverrides: { fontFamily: 'Georgia, serif', fontSizePx: 24, fontStyle: 'italic', textAlign: 'center' },
    },
  ])

  assert.deepEqual(styled.titleStyleOverrides, { color: '#1d4ed8', fontWeight: 'bold' })
  assert.deepEqual(styled.nodes[0]?.styleOverrides, {
    fontFamily: 'Georgia, serif',
    fontSizePx: 24,
    fontStyle: 'italic',
    textAlign: 'center',
  })
  assert.equal(styled.provenance.find(p => p.text === 'Key fact 42%')?.origin, 'material')

  const cleared = applySlideEditOperations(styled, [
    { kind: 'update-node-style', nodeId: '__title' },
    { kind: 'update-node-style', nodeId: 'n1', styleOverrides: {} },
  ])
  assert.equal(cleared.titleStyleOverrides, undefined)
  assert.equal(cleared.nodes[0]?.styleOverrides, undefined)

  assert.throws(
    () =>
      applySlideEditOperations(base, [
        { kind: 'update-node-style', nodeId: 'n1', styleOverrides: { color: 'red;position:fixed' } },
      ]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
})
```

Append a test to `packages/contracts/tests/direct-edit-validation.test.mjs` that decodes a `SlideEditRequest` containing `{ kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#dc2626', fontSizePx: 40, textAlign: 'right' } }` and rejects `{ kind: 'update-node-style', nodeId: 'n1', styleOverrides: { fontFamily: 'Comic Sans; url(x)' } }`.

- [x] **Step 2: Run the tests and check that they fail**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs`
Expected: FAIL. The new assertions fail because `update-node-style` and `titleStyleOverrides` do not exist yet.

- [x] **Step 3: Implement typed `NodeStyleOverrides` and `update-node-style`**

1. In `packages/presentation/document/src/contracts.ts`, add `StyleFontWeight`, `StyleFontStyle`, `StyleTextAlign`, and `NodeStyleOverrides`. Add `readonly titleStyleOverrides?: NodeStyleOverrides` to `SlideDocument`. Change `SlideNodeMetadata.styleOverrides` to `readonly styleOverrides?: NodeStyleOverrides`. Add `readonly allowUserStyleOverrides?: boolean` to `FormatContext`. Add the `update-node-style` member to `SlideEditOperation`.
2. In `packages/presentation/document/src/index.ts`, export `STYLE_FONT_FAMILIES` and the new types. Replace `isStyleOverrides` with strict validation:
   - Allowed keys: `color`, `backgroundColor`, `fontFamily`, `fontSizePx`, `fontWeight`, `fontStyle`, `textAlign`.
   - `color`: matches `/^#[0-9a-fA-F]{6}$/`.
   - `backgroundColor`: matches `/^#[0-9a-fA-F]{6}$/` or equals `'transparent'`.
   - `fontFamily`: belongs to `STYLE_FONT_FAMILIES`.
   - `fontSizePx`: safe integer between `12` and `144` inclusive.
   - `fontWeight`: `'normal' | 'medium' | 'semibold' | 'bold'`.
   - `fontStyle`: `'normal' | 'italic'`.
   - `textAlign`: `'left' | 'center' | 'right'`.
   Allow optional `titleStyleOverrides` in `decodeSlideDocument`.
3. In `packages/presentation/document/src/edit.ts`, implement `op.kind === 'update-node-style'` in `applySingleOperation`. Strip `undefined` keys from `op.styleOverrides`. If `op.nodeId === '__title'`, set or delete `doc.titleStyleOverrides`. Otherwise find the target node by `op.nodeId` and set or delete `target.styleOverrides`.
4. In `packages/contracts/src/direct-edit-validation.ts`, update `styleOverridesSchema` to enforce the exact same strict `NodeStyleOverrides` fields and add `update-node-style` to `slideEditOperationSchema` and `buildSlideEditOperation`.
5. In `packages/contracts/src/index.ts`, re-export `NodeStyleOverrides`, `StyleFontWeight`, `StyleFontStyle`, `StyleTextAlign`, and `STYLE_FONT_FAMILIES`.

- [x] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs`
Expected: PASS. Both suites contain `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
