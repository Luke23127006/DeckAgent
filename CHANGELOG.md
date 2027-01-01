# Changelog

Notable changes to this repository. The newest changes are at the top.

## [Unreleased]

### Added

- **Design systems:** create, review, edit, and delete custom design systems from words, a saved deck, PPTX, DOCX, PDF, reference images, logos, and fonts in the `/design-systems` library (UC-010). Each value shows its source. A draft with an open question, an open conflict, or a blocker cannot be saved. The deck interview and the deck panel offer every saved design system.
- **Pricing slides demo:** edit pricing slides and their layouts inside a custom design system.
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

- **Design systems in decks:** write the Outline with the rules in words of the design system, use the heading size for content titles, give a logo its full height of 24, 32 or 40 px in its own margin with 16 px of free space above and below it, and keep text and images away from the logo. The samples of a design system have the geometry of the slides. A slide keeps its old look until its next change.
- **Source language rule:** require English in development mocks, design prototypes, `config/` JSON and layout display examples. Test fixtures use English names.
- **Phase 3 plan:** replace the debugging guide with a Phase 3 plan that separates defects from change requests and names an oracle for each aspect.

### Fixed

- **Design system setup:** keep the draft and its edits when the user goes back to the request or when a reading fails, show the reason in the toolbar, let the user answer a conflict with one of its values, keep the characters that the user types in a number field, and tell how many parts of the request and the files are not used.
- **Design system readings:** tell the model about the logo and font files, take a logo position from words in each language, ask for the place when a source does not give it, read words that a PDF breaks into pieces, and name the files of a ZIP file that the design does not use.
- **Design system rules:** remove a rule when the user asks for it in words, in each language, and name the file and the place of the removed rule. Close a conflict between two rules when the user removes one of them. The list of unused parts does not name a rule or a color that the design uses.
- **Design system of a chat:** apply the design system that the user names after the first Outline, tell why the chat asks for it again, and give an earlier Outline its own design system back. Do not call the logo or the uploaded fonts missing in the last message, and do not name DeckAgent Neutral in the format answer.
- **Design system drafts:** keep each color and size that a guideline states, keep a main accent that the user asks for in words, take the accents and the text color that the model leaves out from the theme, the guideline and then the sample slides, accept form errors of the model that change no content, keep an answered question closed when the model repeats it, read brand files in each language by their meaning with a check of each quote, let the user change the kind of a rule or remove it in the review, take no color from the pages of a PDF report, and count the page, text and shape colors of a PDF separately, so a dark sample deck stays dark with readable muted text.
- **Deck generation:** save a slide when the model records a remark that is not on the slide. Do not call that remark a placeholder of the slide in the last message.
- **Direct edit overlay & View mode reset:** mask original saved bounds while dragging or moving boxes, keep moved box backgrounds transparent so empty hitbox areas do not cover other text, and reset `PublishedDeck` to View mode when reopening or switching chats.
- **Non-HTML preview & long titles:** override Tailwind Preflight `max-width: 100%` on `.deck-stage img` and `.thumbnail img` so 1280x720 SVG previews align with overlay hitboxes, and align `decodeDeckSnapshot` slide title limit to 1000 chars.
- **Freeform overlay editing:** prevent spurious `update-node-box` on fractional-bound clicks, round box sizes up to avoid text wrapping, align inline textarea with moved boxes, and remove textarea scrollbar padding.
- **Deck previews:** keep thumbnails at their intended width and prevent the mobile slide stage from covering editor controls.
- **Editor feedback:** show the Notes pressed state across button sizes. Keep save failures and retry actions visible.
