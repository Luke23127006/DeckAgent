# Phase 2 UI Migration Research

Read this file to understand which prototype elements can migrate into the current Browser without building the Design System feature.

## Scope and evidence

The owner approved the Phase 2 scope described in this research.
The work has three batches: navigation and composition, conversation cards, then the deck and editor.
Building the Design System feature remains outside the merge workstream [[1]](#ref-1).

The investigation compared prototype source, selected PNGs, and the running Browser at 1440 by 900 pixels.
The prototype directory contains eleven static screens, A through K [[2]](#ref-2).
The common shell in every screen is relevant, including screens whose Design System behavior remains outside scope [[3]](#ref-3).
Restricting migration inputs to screens H, J, and K would omit useful shared UI.

The inspected application revision was `0b1ea02` on branch `merge`.
It contains Direct Editing and the integration of PRs 115 and 116.
The research did not change application code.
The running comparison used a temporary HTML deck and no live provider.
Its content was fixture data, not a judgment about generated slide quality.

## Migration findings

The table separates observed differences from the implementation recommendations.
Source files describe static appearance. They do not establish working interaction behavior.

| Area | Observation | Migration recommendation | Batch |
| --- | --- | --- | --- |
| Icons | The prototype uses Lucide geometry with stroke 1.75. Existing UI mixes Lucide at 1.5 with CSS drawings. | Use existing `lucide-react` components. Align stroke, size, and placement with the prototype. Replace remaining CSS action icons. | 1 |
| Sidebar | Both versions start at 236px. The current version already supports workspace trees, resizing, collapse, and row menus. | Migrate row spacing, icon alignment, selection surfaces, logo presentation, and the sidebar header. Preserve current workspace behavior. | 1 |
| Composer | Both versions have a plus action, a Chat/Deck chip, a model picker, and Send. | Align spacing, chip borders, icon treatment, and Send/Stop presentation. Preserve the current input and submission behavior. | 1 |
| Attachments | Screen D presents file icons, metadata, state marks, and a compact remove action. Current attachments have working preview and removal. | Reuse the file-row presentation for chat attachments. Show only metadata available through current contracts. | 1 |
| Interview | Screen H resembles the current question card, answer pills, choices, Skip, and Back/Next controls. | Align card surface, typography, padding, pills, and choice rows. Keep answer selection and submission unchanged. | 2 |
| Outline and Brief | Screen J groups summary, status, versions, slide titles, and Brief fields inside a card. Current UI exposes richer detail through disclosures. | Add the visual hierarchy of J. Preserve detailed slide content, image review, source references, warnings, and revision actions. | 2 |
| Messages and status | Both versions have user bubbles and compact request rows. Existing request states already have distinct marks. | Align bubble shape, spacing, badges, and request-row presentation. Keep real status labels and recovery actions. | 2 |
| Warning surfaces | Screen F combines a warning icon, an explanation, and an action. | Apply that presentation to existing errors and blockers. Do not introduce brand-rule conflict detection. | 2 |
| Deck panel | Both versions use a 400px initial panel with preview, navigation, Present, and slide thumbnails. | Align the header, viewer frame, padding, and controls. Retain editing, close, resize, and presentation behavior. | 3 |
| Direct Editing | The prototype does not show the imported editor toolbar or format bar. | Adapt their icons, buttons, spacing, surfaces, and feedback to the same application UI. Preserve all editing operations. | 3 |

The shared shell and stylesheet support the layout observations [[3]](#ref-3) [[4]](#ref-4).
The icon module defines the prototype stroke and geometry [[5]](#ref-5).
The attachment, interview, warning, and combined deck screens supply the component examples [[6]](#ref-6) [[7]](#ref-7) [[8]](#ref-8) [[9]](#ref-9).

## Existing work to retain

The migration starts from an integrated UI, not an empty application.
The application already has glass surfaces, theme tokens, backgrounds, responsive layouts, and motion behavior [[10]](#ref-10).
PR 115 aligned Button primitives, spacing, typography, and reduced transparency.
PR 116 added the Keyboard shortcuts dialog.
Phase 2 must reuse that work rather than replace it with static prototype markup.

Live measurements recorded a 236px sidebar, a 52px conversation header, and a 400px deck sidebar.
The composer was 760px wide in the inspected desktop scene.
These values already match the corresponding prototype defaults [[4]](#ref-4).
The main migration work concerns presentation within those regions, rather than a new outer layout.

## Adaptations and limits

| Topic | Evidence or constraint | Direction for Phase 2 |
| --- | --- | --- |
| Icon stroke | Prototype icons use 1.75. The existing application guide specifies 1.5. | Use 1.75 for migrated application icons. Update the application guide in the same change. This does not change slide artwork. |
| Thumbnails | The prototype shows three columns for six sample slides. Production uses a horizontal filmstrip with drag reordering. | Keep the horizontal filmstrip during Phase 2. Align its appearance without adding a grid layout mode. |
| Responsive layout | The prototype fixes the document to 1440 by 900 pixels. | Adapt the appearance to existing responsive behavior. Do not copy fixed page dimensions or hidden scrolling. |
| Themes | The prototype stylesheet defines the light appearance. | Retain existing dark tokens and solid fallbacks. Extend the migrated components through those tokens. |
| Editor design | The prototype has no editor controls. | Use its shared control language for the existing toolbar. Do not remove controls to match the screenshot. |
| Prototype semantics | Many controls are static spans or divs. | Retain real buttons, inputs, labels, focus behavior, and accessible names. Copy appearance, not static semantics. |
| Data | Screens contain sample brands, model names, file sizes, and progress. | Render actual application data. Do not copy sample content into production state. |

These adaptations follow the prototype constraints and the existing Browser design [[4]](#ref-4) [[10]](#ref-10).
The execution guide gives the concrete task order and acceptance checks [[11]](#ref-11).

## Three implementation batches

1. **Navigation and composition:** icons, sidebar, composer, model and mode controls, and attachment rows.
2. **Conversation cards:** interview, Outline, Brief, messages, request rows, errors, and blockers.
3. **Deck and editor:** deck panel, preview framing, horizontal filmstrip, presentation controls, and Direct Editing presentation.

Each batch includes dark mode, narrow layouts, keyboard use, and its affected loading and failure states.
The final batch includes regression checks across the combined UI.
The batch order does not require separate approval after every batch.

## Outside Phase 2

- Design System navigation, library, creation wizard, editing, deletion, and persistence.
- Brand-rule parsing, brand-file preparation, conflict resolution, and model-driven Design System proposals.
- New selection or switching behavior for a deck's Design System.
- The sample Acme and Garden slide artwork, or changes to generated slide themes.
- A general defect backlog pass, new editor capabilities, and backend contract redesign.

Screens A through G and I remain valid visual references for shared components.
Their presence does not authorize their feature behavior.
Keep existing supported design choices available wherever the application already exposes them.

## Verification history and remaining evidence

The last integration session reported these results at `0b1ea02`:

| Check | Reported result | Limit |
| --- | --- | --- |
| Build, lint, format, and documentation checks | Passed | These results precede Phase 2 implementation. |
| Web suite | 119 tests passed | jsdom does not establish rendered appearance. |
| Visual suite | 16 tests passed | The existing baseline covers home and Model settings, not every proposed migration surface. |
| Host suite | 17 tests passed | It does not establish Browser layout. |
| Direct Editing suite | Two complete runs each passed 19 of 20 tests | One run exceeded the performance threshold during concurrent checks. Another failed during Chrome profile cleanup with `EBUSY`. |
| Isolated retries | The performance test and HTTP file passed | That integration session did not establish a stable complete 20-of-20 run. |

The earlier Phase 1 report separately records passing migration checks and later smoke fixes [[12]](#ref-12).
Do not confuse those earlier results with the later integration retries.
Refresh the baseline when Phase 2 execution starts.
This research did not run a new regression suite or a complete accessibility audit.

## References

1. <a id="ref-1"></a>[Merge Workstream](../README.md)
2. <a id="ref-2"></a>[Design](../../../design/README.md)
3. <a id="ref-3"></a>[Prototype shared shell](../../../design/prototypes/design-systems/src/shell.mjs)
4. <a id="ref-4"></a>[Prototype shared stylesheet](../../../design/prototypes/design-systems/src/shell.css)
5. <a id="ref-5"></a>[Prototype icons](../../../design/prototypes/design-systems/src/icons.mjs)
6. <a id="ref-6"></a>[Screen D: brand rules](../../../design/prototypes/design-systems/src/screens/d-brand-rules.mjs)
7. <a id="ref-7"></a>[Screen H: interview](../../../design/prototypes/design-systems/src/screens/h-interview.mjs)
8. <a id="ref-8"></a>[Screen F: review](../../../design/prototypes/design-systems/src/screens/f-review.mjs)
9. <a id="ref-9"></a>[Screen J: Outline, Brief, and slides](../../../design/prototypes/design-systems/src/screens/j-outline-brief-slides.mjs)
10. <a id="ref-10"></a>[Design System: DeckAgent Local Web](../../../../apps/web/DESIGN.md)
11. <a id="ref-11"></a>[Phase 2 UI Migration Execution Guide](phase-2-ui-execution.md)
12. <a id="ref-12"></a>[Task 1 Report: Direct Editing Migration into V2](../phase-1/report/task-01-integrate-direct-edit.md)
