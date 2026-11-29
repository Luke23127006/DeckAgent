# Task 5: Implement shared revision pipeline in DeckStore

Read this file to learn the steps of Task 5, which adds `editSlide` and `editDeck` to `@deckagent/deck` using immutable revisions, idempotency receipts, optimistic locking, and metadata-only fast paths.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `packages/presentation/deck/src/deck-store.ts`
- `packages/presentation/deck/src/deck-publication.ts`
- `packages/presentation/deck/src/artifact-store.ts`
- `packages/presentation/deck/src/artifact-readback.ts`
- `packages/presentation/deck/src/deck-contracts.ts`
- `packages/presentation/deck/src/errors.ts`
- `.agents/skills/tdd/SKILL.md`
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Create: `packages/presentation/deck/src/deck-editing.ts` (`DeckEditing`)
- Change: `packages/presentation/deck/src/deck-contracts.ts` (extend `SlideContent`, add `EditSlideInput`, `EditDeckInput`, `EditedSlideResult`, `EditedDeckResult`)
- Change: `packages/presentation/deck/src/generation-contracts.ts` (update `DeckOptions.renderCheck` to accept `mode` and return `{ regions, warnings } | void`)
- Change: `packages/presentation/deck/src/artifact-readback.ts` (read `regions`, `layoutWarnings`, `capabilities`, `preview` from manifest)
- Change: `packages/presentation/deck/src/deck-reads.ts` (include `regions`, `layoutWarnings`, `capabilities`, `preview` in `content()`)
- Change: `packages/presentation/deck/src/deck-store.ts` (wire `DeckEditing` and expose `editSlide`, `editDeck`)
- Change: `packages/presentation/deck/src/errors.ts` (add `DECK_STALE`, `EDIT_INVALID`)
- Change: `packages/presentation/deck/src/index.ts` (export new edit types)
- Test: `packages/presentation/deck/tests/deck-editing.test.mjs`

**Interfaces:**
- Uses: `applySlideEditOperations`, `EditableRegion`, `LayoutWarning`, `SlideEditOperation`, `DeckEditOperation` from `@deckagent/presentation-document`.
- Produces:
  - `DeckStore.editSlide(sessionId: string, slideId: string, input: EditSlideInput, signal?: AbortSignal): Promise<EditedSlideResult>`
  - `DeckStore.editDeck(sessionId: string, input: EditDeckInput, signal?: AbortSignal): Promise<EditedDeckResult>`

**STOP when:** `check:boundaries` reports `deck-concrete-adapter`, or `editSlide` mutates an existing revision row in place instead of inserting `revision + 1`.

**Forbidden:** Do not import `@deckagent/html-format` or `@deckagent/pptx-format` in `packages/presentation/deck/`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/deck/tests/deck-editing.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DeckStore } from '@deckagent/deck'
import { HtmlFormatAdapter } from '@deckagent/html-format'

test('editSlide commits immutable revision, skips CDP on notes-only edit, and enforces idempotency and locks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-deck-edit-'))
  let renderCalls = 0
  const notices = []
  const store = new DeckStore(join(dir, 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    artifactRoot: join(dir, 'artifacts'),
    onDeckChanged: (id, version) => notices.push({ id, version }),
    renderCheck: async (_html, _text, _signal, mode) => {
      renderCalls++
      return {
        regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
        warnings: mode === 'user-edit' ? [{ code: 'ARTIFACT_OVERFLOW', path: 'document.__title', message: 'Long' }] : [],
      }
    },
  })
  try {
    assert.equal(typeof store.editSlide, 'function')
    assert.equal(typeof store.editDeck, 'function')
    await assert.rejects(
      () =>
        store.editSlide('chat-1', 's1', {
          editId: 'edit-1',
          expectedVersion: 1,
          expectedRevision: 1,
          operations: [{ kind: 'update-title', title: 'Updated' }],
        }),
      error => error?.code === 'DECK_NOT_CONFIRMED',
    )
    assert.equal(renderCalls, 0)
    assert.equal(notices.length, 0)
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-editing.test.mjs`
Expected: FAIL. The output reports that `store.editSlide` is not a function.

- [x] **Step 3: Implement `DeckEditing` and manifest readback**

1. Create `packages/presentation/deck/src/deck-editing.ts`:
   - In `editSlide(sessionId, slideId, input, signal)`:
     - Check existing receipt in `publications` by `(sessionId, input.editId)`: return saved receipt on matching fingerprint, throw `DECK_PUBLICATION_CONFLICT` on mismatch.
     - Read current `decks.version`, `slides.revision`, `artifact_revisions` row, `SlideDocument`, native source bytes, and assets. Reject if `decks.version !== input.expectedVersion` (`DECK_STALE`) or `slides.revision !== input.expectedRevision` (`DECK_CONFLICT`).
     - Apply `applySlideEditOperations(currentDoc, input.operations)`.
     - If all operations are `update-notes`, copy artifact bytes/regions/warnings without calling `renderCheck` (metadata-only fast path).
     - Otherwise call `adapter.patch` (or `adapter.context` starter fallback) + `adapter.build`, then `options.renderCheck(preview, documentText(nextDoc), signal, 'user-edit')` to obtain `{ regions, warnings }`.
     - Commit in one SQLite transaction: re-check `expectedVersion` and `expectedRevision`, insert `revisions` and `artifact_revisions` (`revision + 1`, storing `regions` and `layoutWarnings` in `manifest`), update `slides.revision` and `slides.title`, increment `decks.version`, insert `publications` receipt. Notify `onDeckChanged` after commit.
   - In `editDeck(sessionId, input, signal)`:
     - Support `reorder-slides`, `delete-slide` (metadata-only fast path without CDP), and `insert-slide` (creates a new slide from a compatible template layout using `adapter.context` + `adapter.build` + `renderCheck`). Enforce `expectedVersion` (`DECK_STALE`) and `editId` idempotency.
2. Update `artifact-readback.ts` and `deck-reads.ts` to read `regions`, `layoutWarnings`, `capabilities` (from `format.capabilities(design)`), and `preview` (`{ kind: 'html', html }` for HTML) into `SlideContent`.
3. Wire `DeckEditing` into `DeckStore` in `deck-store.ts` and add full integration cases to `deck-editing.test.mjs` covering notes-only skip, overflow warnings, `DECK_STALE`, `DECK_CONFLICT`, idempotent retry, and `reorder-slides`/`delete-slide`/`insert-slide`.

- [x] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-editing.test.mjs packages/presentation/deck/tests/artifact-publication.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
