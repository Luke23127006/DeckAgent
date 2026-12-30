# Direct Editing

Read this file to learn the architecture seams, approved product decisions, latency optimization mechanisms, and performance budgets for Direct Editing.

## Architectural principle

DeckAgent separates the **canonical editable model and coordinate interaction** from **format-specific compilation and rendering**. The Browser never edits raw HTML strings and never weakens the empty `sandbox=""` iframe boundary. See [Code](../conventions/code.md) and [Project Structure](../conventions/project-structure.md).

## Four seams

### Seam 1: Canonical editable document and typed operations

- Location: `packages/presentation/document/` and `packages/contracts/`.
- Every direct edit is a typed `SlideEditOperation` or `DeckEditOperation` over `SlideDocument`.
- Operations cover `update-title`, `update-node-text`, `update-bullets`, `update-columns`, `update-metrics`, `update-image-caption`, `replace-image`, `insert-node`, `remove-node`, `reorder-nodes`, `change-layout`, `update-notes`, and deck-level `insert-slide`, `delete-slide`, and `reorder-slides`.
- `ContentOrigin['origin']` adds `'user'` so unchanged nodes keep their original provenance while user-edited text carries `'user'`.
- `SlideNode` reserves optional `styleOverrides` (Phase 1B) and `boxOverride` (Phase 2) in its versioned schema so later phases extend behavior without breaking storage.
- `@deckagent/host-contracts` exports Zod decoders (`decode*`) and wire types for Browser consumption while preserving `browser-node-import`.

### Seam 2: FormatAdapter capabilities and source patching

- Location: `packages/presentation/document/`, `packages/presentation/html/`, `packages/presentation/pptx/`, and future format packages.
- `FormatAdapter` exposes `capabilities(design): FormatEditCapabilities` so the Browser enables only tools that the active format and template support.
- `FormatAdapter` exposes `patch(previousSource, input)` to update native source from a revised `SlideDocument`:
  - Controlled HTML (`html-layout-v3`) regenerates deterministic markup from `controlledStarter`.
  - Custom Agent HTML (`html-document-v2`) parses `previousSource` with `parse5`, updates `[data-node-id]` subtrees in place, and preserves Agent CSS and wrappers.
  - Document-driven formats (`pptx`, Markdown, Beamer, SVG) rebuild or patch from `SlideDocument`.
- `FormatAdapter.read` returns a `SlidePreviewPayload` (`html` or `image` data URL) so non-HTML formats render in the same `SlideFrame` component.

### Seam 3: Normalized scene overlay and pure Browser editor core

- Location: `apps/host/src/modules/deck/rendering/`, `apps/web/src/editor/`, `apps/web/src/components/`, and `apps/web/src/hooks/`.
- Every slide revision records `EditableRegion[]` in the normalized `1280x720` slide viewport:
  - HTML extracts `EditableRegion[]` during the existing offline CDP `ArtifactRenderer` pass.
  - PPTX, SVG, and future adapters emit `EditableRegion[]` directly from layout box coordinates.
- `apps/web/src/editor/` stays free of React, TanStack Query, DOM, and `api/` imports. It owns Local Draft State, immutable command application, Undo/Redo stacks, `1280x720` hit-testing, command coalescing, commit queue state, and marked regions.
- `SlideFrame` keeps `<iframe sandbox="" srcDoc=...>` mounted across mode switches. An Overlay component scaled by `--slide-scale` renders selection bounds, overflow warning badges, marked region markers, and an inline editor positioned over the active `EditableRegion`.

### Seam 4: Shared authoritative revision pipeline

- Location: `packages/presentation/deck/` and `apps/host/src/modules/deck/`.
- Both user HTTP edits and future Agent follow-up edits commit through the shared revision pipeline in `DeckStore`.
- Preconditions enforced in one path:
  - Active chat run check in `DeckService`: rejects manual edits with `409 SESSION_BUSY`.
  - Idempotency key (`editId`) stored in `publications`: retries return the saved receipt without creating duplicate revisions.
  - Optimistic concurrency in SQLite transaction: checks `decks.version === expectedVersion` (`409 DECK_STALE`) and `slides.revision === expectedRevision` (`409 DECK_CONFLICT`). See [Agent core](agent-core.md).
- Validation mode splits strictly by actor:
  - Agent generation uses `'strict'` mode: overflow blocks publication.
  - User direct edit uses `'user-edit'` mode. It enforces HTML/CSS security and asset integrity, while storing layout overflow findings as `layoutWarnings` in the revision manifest.
- Each commit writes a new immutable artifact file (`revision + 1`), increments `decks.version`, and publishes `ChangeNotice { topic: 'deck', key: sessionId, version }` through `ChangeFeed`.

## Approved product decisions

| Topic | Decision |
| --- | --- |
| Concurrency with active Agent runs | Lock manual editing on the whole deck while the chat has an active run (`409 SESSION_BUSY`). Keep `expectedVersion` (`409 DECK_STALE`) and `expectedRevision` (`409 DECK_CONFLICT`) in every write contract for future slide-level concurrency. |
| Overflow handling on user edits | Allow users to save overflowing slide content and return structured `layoutWarnings` for visual indicators on the overflowing regions. Keep all HTML/CSS security policies and data integrity checks mandatory. Keep strict overflow rejection unchanged for Agent generation. |
| Phased delivery | Build the extensible multi-format architecture from Phase 1A, and roll out features across Phase 1A, Phase 1B, and Phase 2. |
| Latency strategy | Apply Local-First Editing, Optimistic UI, Batched Commit, command coalescing, single-flight commit queue control, warm CDP validation reuse, and HTTP/SSE preview deduplication. Preserve local draft state on every commit failure. |
| Freeform geometry (Phase 2A) | Support `NodeBoxOverride` (`x, y, width, height`) on both `html-layout-v3` and `html-document-v2` for `__title` and every `SlideNode`. Clamp boxes inside `1280x720` with minimum size `48x24` px (owner-approved agent proposal). Keep overrides on theme change, clear them on `change-layout`, and provide a Reset position button. Gate `position:fixed` in `compileArtifact` on `allowUserBoxOverrides`. |
| Phase 2 split | Split Phase 2 into Phase 2A (freeform geometry on HTML) and Phase 2B (non-HTML adapters, starting with `PptxFormatAdapter`) for clean version control. |
| Non-HTML adapters (Phase 2B) | Implement multi-format direct editing on `PptxFormatAdapter` via a shared `1280x720` layout solver emitting native `.pptx`, pure SVG `SlidePreviewPayload`, and `EditableRegion[]` without external binaries. Keep Interview and Design Catalog HTML-only, keep `PptxFormatAdapter.capabilities()` at `nodeStyleOverrides: false` and `freeformGeometry: false`, and register `PptxFormatAdapter` in Host `createDeckStore`. |

## Latency optimization mechanisms

Direct Editing applies **Local-First Editing**, **Optimistic UI**, and **Batched Commit** so user interactions stay immediate while Host validation and persistence run asynchronously.

1. **Local Draft State and Overlay (`apps/web/src/editor/`):** Every keystroke, list edit, note change, or layout selection updates the immutable local draft in memory immediately. The active inline editor renders over the selected `EditableRegion` bounds so typing does not reload `<iframe sandbox="">` on each keystroke.
2. **Batched Commit and Command Coalescing:** Rapid edits to the same `(slideId, nodeId, subPath)` coalesce into one latest operation before commit. Structural operations (add/delete/reorder slide, layout switch, image replacement) flush immediately on user confirmation. Text and note edits commit on blur, explicit save shortcut, or after a debounce window.
3. **Single-Flight Commit Queue and Failure Preservation:** At most one HTTP edit request per deck runs in flight at a time. Edits made while a commit is in flight enter `pendingOperations` and flush next with the updated `expectedVersion` and `expectedRevision` from the completed response. If a commit fails (`SESSION_BUSY`, `DECK_STALE`, `DECK_CONFLICT`, network error), the editor never drops the user's local draft. It moves failed operations back ahead of pending operations, marks the draft dirty with the typed error code, and offers retry or reload.
4. **HTTP and SSE Preview Deduplication:** The HTTP edit response returns the committed `{ version, revision, slide }` directly. The editor records `lastCommittedVersion` and `lastCommittedRevision`. When the subsequent `ChangeNotice` arrives on SSE with `notice.version <= lastCommittedVersion`, the hook skips redundant deck/slide refetches and avoids reloading `SlideFrame` a second time.
5. **Host Render and Validation Reuse:** `ArtifactRenderer` reuses one warm managed Chromium process with isolated incognito CDP contexts (`artifact-renderer.ts`). Direct edit combines visibility validation and `EditableRegion[]` extraction into a single `Runtime.evaluate` call per slide commit, avoiding a second CDP round-trip. Metadata-only edits that do not change visible slide pixels (for example `update-notes` or deck `reorder-slides` / `delete-slide`) skip CDP rendering completely and reuse existing artifact bytes and regions.

## Performance budget

Each numeric budget below is **`Approved`** by the product owner.

| Metric | Budget | Source and rationale | Measurement method |
| --- | --- | --- | --- |
| Local keystroke / command apply in `src/editor/` | `<= 16 ms` (p95) | Approved (agent-proposed): fits inside one 60 Hz frame so typing and selection feel instant. | On-demand manual profiling or benchmarking of editor commands; the automated timing test was removed from the regression suite. |
| Hit-test lookup on `EditableRegion[]` (up to 50 regions) | `<= 2 ms` (p95) | Approved (agent-proposed): pointer hover runs on every `pointermove` event. | On-demand manual profiling or benchmarking of hit testing; the automated timing test was removed from the regression suite. |
| Text edit debounce window before auto-commit | `500 ms` | Approved (agent-proposed): matches existing draft save debounce expectations and coalesces rapid typing into one Host commit. | Unit test with fake timers in `apps/web/tests/ui/deck-editor-hook.test.tsx`. |
| Metadata-only Host commit (`update-notes`, `reorder-slides`) | `<= 50 ms` (p95) | Approved (agent-proposed): SQLite transaction plus manifest copy without CDP render. | On-demand manual profiling or benchmarking of `DeckStore.editSlide` / `editDeck`; the automated timing test was removed from the regression suite. |
| Visual slide Host commit (warm CDP renderer) | `<= 600 ms` (p95) | Approved (agent-proposed): single warm CDP incognito context, `parse5`/`css-tree` build, and SQLite commit on local machine. | On-demand manual profiling or benchmarking of warm `DeckStore.editSlide` with `ArtifactRenderer`; the automated timing test was removed from the regression suite. |
| Duplicate fetches after HTTP commit + SSE notice | `0` extra `GET /deck` or `GET /revisions/:n` calls | Approved (agent-proposed): prevents `SlideFrame` flicker and redundant network/decode work. | MSW request-counter assertion in `apps/web/tests/ui/deck-editor-hook.test.tsx`. |

## Performance and resilience test criteria

1. **Coalescing test:** 20 rapid `update-node-text` commands within `500 ms` produce exactly 1 HTTP `PATCH` containing 1 coalesced operation.
2. **Single-flight queue test:** Editing while a first `PATCH` runs queues a second batch. It sends the second batch after the first response resolves with updated `version` and `revision`.
3. **Zero-data-loss test:** Returning `409 SESSION_BUSY`, `409 DECK_STALE`, or `500` keeps the user's edited text intact in Local Draft State and allows a clean retry.
4. **SSE deduplication test:** A `deck` `ChangeNotice` with `version === lastCommittedVersion` triggers `0` extra `readDeck` or `readSlide` requests. A `version > lastCommittedVersion` triggers normal invalidation.
5. **Security and integrity parity:** Overflowing user text still passes `compileArtifact` HTML/CSS sanitization, preserves `sandbox=""` on `SlideFrame`, and returns `layoutWarnings` without weakening Agent `'strict'` mode.

## Scaling to new formats

Adding Markdown (Marp, Slidev), SVG, Beamer, or full PPTX direct editing requires only a new `FormatAdapter` package registered in `apps/host/src/modules/deck/deck-store.ts` and adding its format ID to `DeckFormat`. `apps/web/src/editor/`, Overlay UI, `@deckagent/host-contracts`, and `DeckStore` require no architectural changes.
