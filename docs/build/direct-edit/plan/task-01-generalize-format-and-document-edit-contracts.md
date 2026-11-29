# Task 1: Generalize format and document edit contracts

Read this file to learn the steps of Task 1, which generalizes `DeckFormat` and adds direct edit types and pure reducers to `@deckagent/presentation-document`.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `packages/presentation/design/src/contracts.ts`
- `packages/presentation/document/src/contracts.ts`
- `packages/presentation/document/src/index.ts`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/contracts.ts` (types `Template`, `DesignSnapshot`, export `DeckFormat`)
- Change: `packages/presentation/design/src/index.ts` (re-export `DeckFormat`)
- Change: `packages/presentation/document/src/contracts.ts` (types `ContentOrigin`, `SlideNode`, `FormatAdapter`, new edit/region/preview types)
- Create: `packages/presentation/document/src/edit.ts` (`applySlideEditOperations`)
- Change: `packages/presentation/document/src/index.ts` (export new types, decoders, and `applySlideEditOperations`)
- Test: `packages/presentation/document/tests/slide-edit.test.mjs`

**Interfaces:**
- Uses: `DesignSnapshot`, `Layout` from `@deckagent/design`.
- Produces:
  - `@deckagent/design`: `export type DeckFormat = 'html' | 'pptx'`.
  - `@deckagent/presentation-document`: `FormatEditCapabilities`, `EditableRegion`, `LayoutWarning`, `SlidePreviewPayload`, `SlideEditOperation`, `DeckEditOperation`, `MarkedSlideRegion`, `decodeEditableRegions(value: unknown): readonly EditableRegion[]`, `decodeLayoutWarnings(value: unknown): readonly LayoutWarning[]`, `applySlideEditOperations(doc: SlideDocument, ops: readonly SlideEditOperation[]): SlideDocument`.

**STOP when:** Any existing test in `packages/presentation/document/tests/` or `packages/presentation/design/tests/` fails after the type update.

**Forbidden:** Do not add Node I/O imports in `packages/presentation/design/` or `packages/presentation/document/`. Do not use `enum` or `any`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/document/tests/slide-edit.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { applySlideEditOperations, decodeSlideDocument } from '@deckagent/presentation-document'

test('applies slide edits and preserves unchanged provenance', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Original Title',
    layoutIntent: 'title-body',
    nodes: [
      { id: 'n1', kind: 'text', text: 'Keep fact 42%' },
      { id: 'n2', kind: 'bullets', items: ['First', 'Second'] },
    ],
    provenance: [
      { text: 'Original Title', kind: 'wording', origin: 'general-knowledge' },
      {
        text: 'Keep fact 42%',
        kind: 'fact',
        origin: 'material',
        source: { sourceId: 'src-1', version: 1, kind: 'attachment' },
        label: 'report.pdf',
        location: 'p.1',
        quote: 'Keep fact 42%',
      },
      { text: 'First', kind: 'wording', origin: 'general-knowledge' },
      { text: 'Second', kind: 'wording', origin: 'general-knowledge' },
    ],
  })

  const updated = applySlideEditOperations(base, [
    { kind: 'update-title', title: 'Edited Title' },
    { kind: 'update-bullets', nodeId: 'n2', items: ['First edited', 'Second'] },
    { kind: 'update-notes', notes: 'Speak slowly.' },
  ])

  assert.equal(updated.title, 'Edited Title')
  assert.deepEqual(updated.nodes[1], { id: 'n2', kind: 'bullets', items: ['First edited', 'Second'] })
  assert.equal(updated.notes, 'Speak slowly.')
  assert.equal(updated.provenance.find(p => p.text === 'Keep fact 42%')?.origin, 'material')
  assert.equal(updated.provenance.find(p => p.text === 'Edited Title')?.origin, 'user')
  assert.equal(updated.provenance.find(p => p.text === 'First edited')?.origin, 'user')
})

test('rejects edit operation for unknown nodeId with FormatError', () => {
  const base = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'Title',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'text', text: 'Body' }],
    provenance: [],
  })

  assert.throws(
    () => applySlideEditOperations(base, [{ kind: 'update-node-text', nodeId: 'missing', text: 'New' }]),
    error => error?.code === 'SLIDE_DOCUMENT_INVALID',
  )
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs`
Expected: FAIL. The output reports that `applySlideEditOperations` is not exported.

- [x] **Step 3: Implement the generalized format and document edit contracts**

1. In `packages/presentation/design/src/contracts.ts`, export `export type DeckFormat = 'html' | 'pptx'` and update `Template['format']` and `DesignSnapshot['format']` to `DeckFormat`. Re-export `DeckFormat` from `packages/presentation/design/src/index.ts`.
2. In `packages/presentation/document/src/contracts.ts`:
   - Extend `ContentOrigin['origin']` with `'user'`.
   - Add optional reserved fields `readonly styleOverrides?: Readonly<Record<string, string | number>>` and `readonly boxOverride?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }` on `SlideNode` for Phase 1B and Phase 2 compatibility.
   - Define `FormatEditCapabilities`, `EditableRegion`, `LayoutWarning`, `SlidePreviewPayload`, `MarkedSlideRegion`, `SlideEditOperation` (`update-title`, `update-node-text`, `update-bullets`, `update-columns`, `update-metrics`, `update-image-caption`, `replace-image`, `insert-node`, `remove-node`, `reorder-nodes`, `change-layout`, `update-notes`), and `DeckEditOperation` (`insert-slide`, `delete-slide`, `reorder-slides`).
   - Add optional `capabilities?(design: DesignSnapshot): FormatEditCapabilities` and `patch?(previousSource: string, input: FormatContext): string | Promise<string>` on `FormatAdapter`.
3. In `packages/presentation/document/src/edit.ts`, implement pure `applySlideEditOperations(doc, ops)`. Apply each operation in order and preserve unchanged provenance entries. Add `{ text, kind: 'wording', origin: 'user' }` for new text strings, and check the result with `decodeSlideDocument`.
4. Update `decodeContentOrigins` in `packages/presentation/document/src/index.ts` to accept `'user'` without requiring `source`, add `decodeEditableRegions` and `decodeLayoutWarnings`, and export all new types and functions.

- [x] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/document/tests/slide-edit.test.mjs packages/presentation/document/tests/slide-document.test.mjs packages/presentation/design/tests/design-catalog.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
