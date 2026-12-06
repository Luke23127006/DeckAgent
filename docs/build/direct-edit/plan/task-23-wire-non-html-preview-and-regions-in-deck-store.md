# Task 23: Wire non-HTML preview and regions in DeckStore

Read this file to learn the steps of Task 23, which wires `SlidePreviewPayload` readback and adapter-emitted `EditableRegion[]` through `DeckStore` without invoking CDP.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/deck/src/artifact-readback.ts` (the function `content`)
- `packages/presentation/deck/src/deck-reads.ts` (the function `content`)
- `packages/presentation/deck/src/artifact-store.ts` (the function `verifyBuiltArtifact`)
- `packages/presentation/deck/src/deck-editing.ts` (the functions `editSlide`, `prepareRebuiltArtifact`, and `prepareInsertedSlides`)
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Change: `packages/presentation/deck/src/artifact-readback.ts` (`preview`, `content`)
- Change: `packages/presentation/deck/src/deck-reads.ts` (`DeckReads.content`)
- Change: `packages/presentation/deck/src/artifact-store.ts` (`ArtifactStorage.verifyBuiltArtifact`)
- Change: `packages/presentation/deck/src/deck-editing.ts` (`DeckEditing.editSlide`, `prepareRebuiltArtifact`, `prepareInsertedSlides`)
- Create: `packages/presentation/deck/tests/pptx-direct-editing.test.mjs`

**Interfaces:**
- Uses from `@deckagent/presentation-document`: `FormatContext.editMode`, `BuiltArtifact.previewPayload`, `BuiltArtifact.regions`, `BuiltArtifact.layoutWarnings`, `FormatAdapter.readPreview`, `decodeSlidePreviewPayload`.
- Produces on `ArtifactReadback`: `preview(row: Record<string, unknown>): { readonly html: string; readonly preview: SlidePreviewPayload }`.

**STOP when:** Task protocol only.

**Forbidden:**
- Do not import `@deckagent/pptx-format` or `@deckagent/html-format` in `packages/presentation/deck/src/`. Keep `deck-concrete-adapter` clean.

- [ ] **Step 1: Create the failing PPTX `DeckStore` direct editing test**

Create `packages/presentation/deck/tests/pptx-direct-editing.test.mjs`:

```js
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import { decodeSlideDocument } from '@deckagent/presentation-document'
import { PptxFormatAdapter, inspectPptx } from '@deckagent/pptx-format'
import { DeckStore } from '../lib/index.js'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

test('edits, inserts, and reads back PPTX slides in DeckStore without calling renderCheck', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'da-pptx-deck-'))
  const dbPath = join(dir, 'decks.sqlite')
  const artifactRoot = join(dir, 'artifacts')
  mkdirSync(artifactRoot, { recursive: true })
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
  const design = resolveDesign()
  const initialDoc = decodeSlideDocument({
    schemaVersion: 1,
    slideId: 's1',
    title: 'PPTX Opening',
    layoutIntent: 'title-body',
    nodes: [{ id: 'n1', kind: 'bullets', items: ['Original point'] }],
    provenance: [
      { text: 'PPTX Opening', kind: 'wording', origin: 'user' },
      { text: 'Original point', kind: 'wording', origin: 'user' },
    ],
  })
  const initialSource = adapter.context({ design, layoutId: 'title-body', assets: [], document: initialDoc }).starter
  const initialBuilt = await adapter.build(initialSource, {
    design,
    layoutId: 'title-body',
    assets: [],
    document: initialDoc,
  })

  let renderCalls = 0
  const openStore = () =>
    new DeckStore(dbPath, {
      formats: [adapter],
      artifactRoot,
      renderCheck: async () => {
        renderCalls++
        throw new Error('CDP renderCheck must not run for PPTX slides')
      },
    })

  let store = openStore()
  store.confirm('chat-pptx', { outlineId: 'out-1', slides: [{ slideId: 's1', title: 'PPTX Opening' }] })
  store.close()

  writeFileSync(join(artifactRoot, 'artifact-init.pptx'), initialBuilt.bytes)
  const manifest = JSON.stringify({
    policyVersion: initialBuilt.descriptor.policyVersion,
    artifact: initialBuilt.descriptor,
    document: initialDoc,
    nativeSource: initialSource,
    sourceDigest: sha256(Buffer.from(initialSource)),
    assets: [],
    design,
    layoutId: 'title-body',
    sourceRefs: [],
    provenance: initialDoc.provenance,
    imageOmissions: [],
    regions: initialBuilt.regions,
    layoutWarnings: initialBuilt.layoutWarnings,
  })
  const db = new DatabaseSync(dbPath)
  db.prepare('UPDATE slides SET revision=1 WHERE session_id=? AND slide_id=?').run('chat-pptx', 's1')
  db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run('chat-pptx', 's1', 1, '')
  db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
    'chat-pptx',
    's1',
    1,
    'artifact-init',
    sha256(initialBuilt.bytes),
    manifest,
  )
  db.close()

  store = openStore()
  t.after(() => store.close())

  const first = store.content('chat-pptx', 's1', 1)
  assert.equal(first.html, '')
  assert.equal(first.preview?.kind, 'image')
  assert.equal(first.preview?.mediaType, 'image/svg+xml')
  assert.ok((first.regions?.length ?? 0) >= 3)
  assert.deepEqual(first.capabilities, {
    text: true,
    notes: true,
    layoutSwitch: true,
    nodeStyleOverrides: false,
    freeformGeometry: false,
  })

  const edited = await store.editSlide('chat-pptx', 's1', {
    editId: 'edit-pptx-1',
    expectedVersion: 1,
    expectedRevision: 1,
    operations: [
      { kind: 'update-title', title: 'PPTX Revised' },
      { kind: 'update-bullets', nodeId: 'n1', items: ['Revised point'] },
    ],
  })
  assert.equal(edited.version, 2)
  assert.equal(edited.slide.revision, 2)
  assert.equal(edited.slide.preview?.kind, 'image')
  assert.notEqual(edited.slide.preview?.dataUrl, first.preview?.dataUrl)

  const notesEdit = await store.editSlide('chat-pptx', 's1', {
    editId: 'edit-pptx-notes',
    expectedVersion: 2,
    expectedRevision: 2,
    operations: [{ kind: 'update-notes', notes: 'Native PPTX presenter note.' }],
  })
  const native = store.nativeArtifact('chat-pptx', 's1', notesEdit.slide.revision)
  const inspected = await inspectPptx(native.bytes)
  assert.match(inspected.slideXml[0], /<a:t>PPTX Revised<\/a:t>/)
  assert.match(inspected.notesXml[0], /Native PPTX presenter note/)

  const inserted = await store.editDeck('chat-pptx', {
    editId: 'edit-pptx-insert',
    expectedVersion: 3,
    operations: [{ kind: 'insert-slide', slideId: 's2', title: 'Second PPTX Slide', layoutIntent: 'cover' }],
  })
  assert.equal(inserted.deck.slides.length, 2)
  const secondSlide = store.content('chat-pptx', 's2', 1)
  assert.equal(secondSlide.preview?.kind, 'image')
  assert.equal(renderCalls, 0)
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/pptx-direct-editing.test.mjs`
Expected: FAIL. `DeckStore.content` throws `ARTIFACT_PREVIEW_UNAVAILABLE` because `ArtifactReadback` does not call `format.readPreview`.

- [ ] **Step 3: Implement non-HTML readback and region persistence in `@deckagent/deck`**

1. In `packages/presentation/deck/src/artifact-readback.ts`:
   - Import `decodeSlidePreviewPayload` and `type SlidePreviewPayload` from `@deckagent/presentation-document`.
   - Add `preview(row: Record<string, unknown>): { readonly html: string; readonly preview: SlidePreviewPayload }`. Load assets, descriptor, bytes, and format. When `format.readPreview` exists, check `manifest.design`, call `format.readPreview({ bytes, assets, design, ...(document ? { document } : {}) })`, decode with `decodeSlidePreviewPayload`, and return `{ html: payload.kind === 'html' ? payload.html : '', preview: payload }`. Otherwise call `format.read(bytes, assets)`, reject non-string values with `ARTIFACT_PREVIEW_UNAVAILABLE`, and return `{ html: raw, preview: { kind: 'html', html: raw } }`.
   - Keep `content(row)` returning `this.preview(row).html`.
2. In `packages/presentation/deck/src/deck-reads.ts`, replace `host.readback.content(artifact)` in `DeckReads.content` with `const { html, preview } = host.readback.preview(artifact)` and return `preview` on `SlideContent`.
3. In `packages/presentation/deck/src/artifact-store.ts`, update `verifyBuiltArtifact` to seed `regions` from `artifact.regions` and `layoutWarnings` from `artifact.layoutWarnings` before the `if (artifact.preview !== undefined)` CDP block.
4. In `packages/presentation/deck/src/deck-editing.ts`:
   - Limit `notesOnly` in `editSlide` to `loaded.descriptor.format === 'html' && input.operations.every(op => op.kind === 'update-notes')` so non-HTML formats rebuild embedded notes.
   - In `prepareRebuiltArtifact` and `prepareInsertedSlides`, pass `editMode: 'user-edit'` in `FormatContext`, seed `regions` from `built.regions` and `layoutWarnings` from `built.layoutWarnings`, and call `renderCheck` only when `built.preview !== undefined`.

- [ ] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/pptx-direct-editing.test.mjs packages/presentation/deck/tests/deck-editing.test.mjs`
Expected: PASS. Both suites contain `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
