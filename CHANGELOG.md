# Changelog

Notable changes to this repository. The newest changes are at the top.

## [Unreleased]

### Added

- **Design systems:** `@deckagent/design` resolves a deck theme from a catalog of built-in and custom design systems, `web.sqlite` schema 4 adds the `design_systems` table with the saved time, and the Host serves `GET` and `DELETE /api/design-systems` with the `design-systems` change notice. The deck interview lists every design system, recommends and preselects the one that the words of the user name, and asks again when a Brief uses a deleted one, with a sample slide on each choice. `PUT /api/sessions/:sessionId/deck/design-system` gives a generated deck another design system (`decks.sqlite` schema 11, table `deck_designs`), checks each slide again and names the replaced theme values; the deck panel has the menu, and the `/design-systems` dialog lists and deletes custom design systems (UC-010, R1 to R3 of `docs/build/feature/design-systems/`). No route creates a custom design system yet.
- **Host PPTX registration and Phase 2B exit gate:** register `PptxFormatAdapter` in Host `createDeckStore`, wire PPTX tests into `test:direct-edit`, and verify Host HTTP direct editing without CDP.
- **Browser non-HTML preview:** render `SlidePreviewPayload` image previews in `SlideFrame`, `DeckModel`, `useSlidePreviews`, and `PublishedDeck` with capability gating for non-HTML slides.
- **DeckStore non-HTML preview and regions:** read `SlidePreviewPayload` via `format.readPreview` without invoking CDP, persist adapter-emitted `regions`/`layoutWarnings`, and rebuild non-HTML artifacts on `update-notes`.
- **PPTX adapter build, patch, and readPreview:** wire `PptxFormatAdapter` to the shared layout solver, emit SVG `previewPayload` and `EditableRegion[]` without `BuiltArtifact.preview`, and enforce strict vs `user-edit` capacity.
- **PPTX layout solver and SVG preview:** add deterministic `1280x720` layout solver (`solvePptxSlide`, `pxToInches`, `pxToPoints`) and pure SVG preview renderer (`renderSolvedSlideToSvgDataUrl`) without external binaries.
- **Non-HTML preview and adapter region contracts:** add `editMode` on `FormatContext`, optional `previewPayload`/`regions`/`layoutWarnings` on `BuiltArtifact`, `FormatAdapter.readPreview`, and `decodeSlidePreviewPayload`.
- **Direct Editing Phase 2B plan:** add Revision 4 tasks for `PptxFormatAdapter` shared layout solver, pure SVG preview, and multi-format `DeckStore` and Browser wiring.
- **Overlay drag, resize, and reset:** add capability-gated pointer drag, 8 resize grips, and position reset to `SlideOverlay`.
- **Browser editor box geometry:** add pure `1280x720` box clamping, move, resize, Undo/Redo, and coalescing helpers for `update-node-box`.
- **HTML freeform box overrides:** render recorded `NodeBoxOverride` geometry in `HtmlFormatAdapter`, guard `position:fixed` in `compileArtifact`, and enable `freeformGeometry`.
- **Freeform box override contracts:** add `update-node-box`, `titleBoxOverride`, `allowUserBoxOverrides`, and 1280x720 / 48x24 bounds validation to document and host contracts.

### Changed

- **Browser UI V3:** align navigation, composer, attachments, conversation cards, deck and editor controls with the shared prototype. Preserve Direct Editing and the horizontal filmstrip.

- **Source language rule:** require English in development mocks, design prototypes, `config/` JSON and layout display examples. Test fixtures use English names.
- **Phase 3 plan:** replace the debugging guide with a Phase 3 plan that separates defects from change requests and names an oracle for each aspect.

### Fixed

- **Direct edit overlay & View mode reset:** mask original saved bounds while dragging or moving boxes, keep moved box backgrounds transparent so empty hitbox areas do not cover other text, and reset `PublishedDeck` to View mode when reopening or switching chats.
- **Non-HTML preview & long titles:** override Tailwind Preflight `max-width: 100%` on `.deck-stage img` and `.thumbnail img` so 1280x720 SVG previews align with overlay hitboxes, and align `decodeDeckSnapshot` slide title limit to 1000 chars.
- **Freeform overlay editing:** prevent spurious `update-node-box` on fractional-bound clicks, round box sizes up to avoid text wrapping, align inline textarea with moved boxes, and remove textarea scrollbar padding.
- **Deck previews:** keep thumbnails at their intended width and prevent the mobile slide stage from covering editor controls.
- **Editor feedback:** show the Notes pressed state across button sizes. Keep save failures and retry actions visible.
