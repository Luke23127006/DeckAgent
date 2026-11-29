# Direct Editing Architecture

Read this file to learn the four architectural seams for Direct Editing (`UC-007`) across HTML and future deck formats.

## Architectural principle

DeckAgent separates the **canonical editable model and coordinate interaction** from **format-specific compilation and rendering**. The Browser never edits raw HTML strings and never weakens the empty `sandbox=""` iframe boundary (`NFR-004`) [[1]](#ref-1) [[2]](#ref-2).

## Four seams

### Seam 1: Canonical editable document and typed operations

- Location: `packages/presentation/document/` and `packages/host/contracts/`.
- Every direct edit is a typed `SlideEditOperation` or `DeckEditOperation` over `SlideDocument`.
- Phase 1A operations cover `update-title`, `update-node-text`, `update-bullets`, `update-columns`, `update-metrics`, `update-image-caption`, `replace-image`, `insert-node`, `remove-node`, `reorder-nodes`, `change-layout`, `update-notes`, and deck-level `insert-slide`, `delete-slide`, and `reorder-slides`.
- `ContentOrigin['origin']` adds `'user'` so unchanged nodes keep their original provenance (`FR-138`) while user-edited text carries `'user'`.
- `SlideNode` reserves optional `styleOverrides` (Phase 1B) and `boxOverride` (Phase 2) in its versioned schema so later phases extend behavior without breaking storage.
- `@deckagent/host-contracts` exports Zod decoders (`decode*`) and wire types for Browser consumption while preserving `browser-node-import` [[3]](#ref-3).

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
- `apps/web/src/editor/` stays free of React, TanStack Query, DOM, and `api/` imports [[3]](#ref-3). It owns Local Draft State, immutable command application, Undo/Redo stacks, `1280x720` hit-testing, command coalescing, commit queue state, and `FR-131` marked regions.
- `SlideFrame` keeps `<iframe sandbox="" srcDoc=...>` mounted across mode switches [[2]](#ref-2). An Overlay component scaled by `--slide-scale` renders selection bounds, overflow warning badges, `FR-131` region markers, and an inline editor positioned over the active `EditableRegion`.

### Seam 4: Shared authoritative revision pipeline

- Location: `packages/presentation/deck/` and `apps/host/src/modules/deck/`.
- Both user HTTP edits (`UC-007`) and future Agent follow-up edits (`UC-002`) commit through the shared revision pipeline in `DeckStore` [[3]](#ref-3).
- Preconditions enforced in one path:
  - Active chat run check in `DeckService`: rejects manual edits with `409 SESSION_BUSY`.
  - Idempotency key (`editId`) stored in `publications`: retries return the saved receipt without creating duplicate revisions.
  - Optimistic concurrency in SQLite transaction: checks `decks.version === expectedVersion` (`409 DECK_STALE`) and `slides.revision === expectedRevision` (`409 DECK_CONFLICT`) [[4]](#ref-4).
- Validation mode splits strictly by actor:
  - Agent generation uses `'strict'` mode: overflow blocks publication (`FR-092`).
  - User direct edit uses `'user-edit'` mode. It enforces HTML/CSS security and asset integrity, while storing layout overflow findings as `layoutWarnings` in the revision manifest.
- Each commit writes a new immutable artifact file (`revision + 1`), increments `decks.version`, and publishes `ChangeNotice { topic: 'deck', key: sessionId, version }` through `ChangeFeed`.

## Scaling to new formats

Adding Markdown (Marp, Slidev), SVG, Beamer, or full PPTX direct editing requires only a new `FormatAdapter` package registered in `apps/host/src/modules/deck/deck-store.ts` and adding its format ID to `DeckFormat`. `apps/web/src/editor/`, Overlay UI, `@deckagent/host-contracts`, and `DeckStore` require no architectural changes.

## References

1. <a id="ref-1"></a>[Quality attributes](../../UCs/quality-attributes.md)
2. <a id="ref-2"></a>[Coding Guidelines](../../conventions/code.md)
3. <a id="ref-3"></a>[Project Structure](../../conventions/project-structure.md)
4. <a id="ref-4"></a>[Agent core](../../architecture/10-agent-core.md)
