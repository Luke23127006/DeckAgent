# Direct Editing

Read this file to follow the phased plan for Direct Editing (`UC-007`) and marked slide regions (`FR-131`), and to find the architecture and performance documents behind it.

## Scope and relationship to other workstreams

This workstream adds manual direct editing on generated slides while keeping the system extensible to all seven deck format groups (`BR-011.V1`) [[1]](#ref-1). It builds on the React Browser layout [[2]](#ref-2) and the Agent Core change-notice contract (`ADR-004`) [[3]](#ref-3).

- Scope: `packages/presentation/{design,document,html,pptx,deck}/`, `packages/contracts/`, `apps/host/src/modules/deck/`, `apps/host/src/contract-sync.ts`, and `apps/web/src/{editor,api,hooks,components,text.ts}`.
- Out of scope: live provider calls, new external npm packages, version-history restore UI (`UC-008`), deck export (`UC-004`), and Agent follow-up prompt execution (`UC-002` beyond passing marked regions `FR-131`).
- Every phase keeps existing generation, preview security (`NFR-004`), and non-live test suites passing.

## Supporting documents

| File | Question it answers |
| --- | --- |
| [architecture.md](architecture.md) | How do the four seams support HTML today and scale to new deck formats without rewriting the editor or persistence layer? |
| [performance-budget.md](performance-budget.md) | How do Local-First Editing, Optimistic UI, and Batched Commit reduce latency, and which performance budgets apply? |

## Approved product decisions

| Topic | Decision |
| --- | --- |
| Concurrency with active Agent runs | Lock manual editing on the whole deck while the chat has an active run (`409 SESSION_BUSY`). Keep `expectedVersion` (`409 DECK_STALE`) and `expectedRevision` (`409 DECK_CONFLICT`) in every write contract for future slide-level concurrency. |
| Overflow handling on user edits | Allow users to save overflowing slide content and return structured `layoutWarnings` for visual indicators on the overflowing regions. Keep all HTML/CSS security policies and data integrity checks mandatory. Keep strict overflow rejection (`FR-092`) unchanged for Agent generation. |
| Phased delivery | Build the extensible multi-format architecture from Phase 1A, and roll out features across Phase 1A, Phase 1B, and Phase 2. |
| Latency strategy | Apply Local-First Editing, Optimistic UI, Batched Commit, command coalescing, single-flight commit queue control, warm CDP validation reuse, and HTTP/SSE preview deduplication. Preserve local draft state on every commit failure. |
| Freeform geometry (Phase 2A) | Support `NodeBoxOverride` (`x, y, width, height`) on both `html-layout-v3` and `html-document-v2` for `__title` and every `SlideNode`. Clamp boxes inside `1280x720` with minimum size `48x24` px (owner-approved agent proposal). Keep overrides on theme change (`FR-093.c`), clear them on `change-layout`, and provide a Reset position button. Gate `position:fixed` in `compileArtifact` on `allowUserBoxOverrides`. |
| Phase 2 split | Split Phase 2 into Phase 2A (freeform geometry on HTML) and Phase 2B (non-HTML adapters, starting with `PptxFormatAdapter`) for clean version control. |
| Non-HTML adapters (Phase 2B) | Implement multi-format direct editing on `PptxFormatAdapter` via a shared `1280x720` layout solver emitting native `.pptx`, pure SVG `SlidePreviewPayload`, and `EditableRegion[]` without external binaries. Keep Interview and Design Catalog HTML-only, keep `PptxFormatAdapter.capabilities()` at `nodeStyleOverrides: false` and `freeformGeometry: false`, and register `PptxFormatAdapter` in Host `createDeckStore`. |

## Planner and executor

The planner writes one revision in `plan/` for each phase, with the skill `write-implementation-plan` [[4]](#ref-4). Do not write a revision for Phase 1B or Phase 2 before the current phase finishes. Each task runs only the tests related to its change. Only the phase exit task runs all non-live test suites.

## Abstract phase plan

Every phase is done only when `build`, `lint`, `format:check`, `check:boundaries`, `check:docs`, and all non-live test suites pass.

| Phase | Name | Starts when | Done when | Status |
| --- | --- | --- | --- | --- |
| 1A | Foundation and core direct editing | Product decisions approved | Multi-format contracts, `FormatAdapter.patch`, CDP `EditableRegion[]`, shared `DeckStore` edits, `SESSION_BUSY` lock, Browser `src/editor/`, Overlay UI, and latency tests pass. | Done ([Revision 1](plan/README.md)) |
| 1B | Local styling and formatting overrides | Phase 1A is done | `NodeStyleOverrides` (local color, font, weight, alignment) work per `FR-092.b` and `FR-093.c`. `HtmlFormatAdapter` permits recorded user overrides while keeping strict theme checks for Agent output. Overlay formatting toolbar is capability-gated. | Done ([Revision 2](plan/README.md)) |
| 2A | Freeform geometry on HTML | Phase 1B is done | `NodeBoxOverride` (`x, y, width, height` clamped to `1280x720`, minimum `48x24`) enables pointer drag, resize, and position reset on `html-layout-v3` and `html-document-v2` when `capabilities.freeformGeometry` is `true`. | Done ([Revision 3](plan/README.md)) |
| 2B | Non-HTML adapters | Phase 2A is done | `PptxFormatAdapter` emits native `.pptx`, pure SVG `SlidePreviewPayload`, and `EditableRegion[]` via a shared `1280x720` layout solver without external binaries, wired end-to-end through `DeckStore`, Host HTTP routes, and Browser viewer with capability gating. | Planned ([Revision 4](plan/README.md)) |

## References

1. <a id="ref-1"></a>[Deck](../../UCs/deck.md)
2. <a id="ref-2"></a>[Browser in React](../refactor/web-react/README.md)
3. <a id="ref-3"></a>[Quyết định kiến trúc](../../architecture/30-decisions.md)
4. <a id="ref-4"></a>[Write Implementation Plan](../../../.agents/skills/write-implementation-plan/SKILL.md)
