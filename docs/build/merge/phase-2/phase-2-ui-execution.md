# Phase 2 UI Migration Execution Guide

Read this file to implement the complete Phase 2 UI migration without access to the preceding chat session.

## Instruction for the next session

When the owner tags this file as the task instruction, implement all three batches below.
Read the linked inputs, inspect the current checkout, then continue through implementation, verification, and review.
Do not stop after a plan, an icon replacement, or one completed batch.
The owner approved the Phase 2 scope in the research record [[1]](#ref-1).
The owner requested one execution file and relaxed the planning skill's size and task-file rules.
Do not create separate task files merely to satisfy those rules.
Do not add an approval gate between batches.

This instruction authorizes the UI implementation and its necessary tests and documentation updates.
It does not authorize commits, pushes, remote PR merges, new dependencies, or Design System feature development.
Follow later owner instructions when they change that authority.
Report a concrete unresolved product decision without presenting an invented choice as an owner decision.
Continue work that does not depend on that decision.

## Goal and completion boundary

Update the integrated V2 Browser to the prototype's shared UI language while retaining Direct Editing.
Phase 2 includes icons, navigation, composition, conversation cards, deck presentation, and editor presentation.
The prototype directory name does not restrict migration to Design System screens.
The merge workstream separates application UI migration from Design System feature development [[2]](#ref-2).

Complete Phase 2 only after every batch and the final acceptance matrix pass.
Existing failures require reproduction, evidence, and a disposition.
A clean build alone does not establish completion.
Do not label unresolved checks as passed.

## Read first and establish the baseline

1. Read the repository [AGENTS.md](../../../../AGENTS.md) and the applicable lessons in [Lessons Learned](../../../../LESSONS.md).
2. Read the migration findings and adaptations in [Phase 2 UI Migration Research](phase-2-ui-research.md).
3. Read the owner context and Phase 2 criteria in [Merge Workstream](../README.md).
4. Read the Browser sections of [Code](../../../conventions/code.md) and [Project Structure](../../../conventions/project-structure.md).
5. Read [Testware](../../../conventions/testware.md) and [Documentation Conventions](../../../conventions/docs.md).
6. Read the application [Design System](../../../../apps/web/DESIGN.md) and [Product](../../../../apps/web/PRODUCT.md).
7. Inspect the prototype [shell](../../../design/prototypes/design-systems/src/shell.mjs), [stylesheet](../../../design/prototypes/design-systems/src/shell.css), and [icons](../../../design/prototypes/design-systems/src/icons.mjs).
8. Inspect the generated HTML and PNGs described by [Design](../../../design/README.md).
9. Read `.agents/skills/test-design/SKILL.md` before selecting regression cases.
10. Read `.agents/skills/review-change/SKILL.md` before the final review.
11. Apply `.agents/skills/asd-ste100/SKILL.md` to text for agents, errors, logs, and status messages.

The initial observed checkout was branch `merge` at `0b1ea02`, with a clean working tree and four commits ahead of its upstream.
That commit integrates the branches behind PRs 115 and 116.
Do not merge those branches again when their commits already belong to the current history.
Refresh Git status and history rather than assuming that this recorded state still applies.
Preserve unrelated local changes. Do not reset or abort another session's work.
Do not pull automatically when local edits or an unfinished merge make that operation unsafe.

Run these commands from the repository root:

```text
git status --short --branch
git log -5 --oneline
corepack pnpm@11.28.5 build
corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native --maxWorkers=1
corepack pnpm@11.28.5 test:ui-visual
corepack pnpm@11.28.5 test:direct-edit
corepack pnpm@11.28.5 test:browser-smoke
```

Record each baseline failure before editing application code.
Run Browser and renderer suites sequentially to avoid contention in performance measurements.
The integration history includes a warm-CDP threshold failure and a Windows `EBUSY` profile-cleanup failure [[1]](#ref-1).
Retry a failed case separately without changing its threshold or hiding the first result.
Diagnose a repeated failure before attributing it to the environment.

## Migration decisions and invariants

These implementation directions apply the approved migration scope [[1]](#ref-1).
They do not add Design System behavior or replace the current interaction model.

| Area | Required direction |
| --- | --- |
| UI icons | Use `lucide-react`. Match the prototype geometry. Use stroke 1.75 for migrated application icons and update `DESIGN.md` in the same change. |
| Icon size | Use the matching prototype control's icon size. For controls absent from the prototype, retain their current icon size. |
| App logo | Retain the DeckAgent identity and blue tile. Align its internal line mark and placement with the shared shell. |
| Existing dimensions | Retain current resize limits and responsive breakpoints. Use prototype defaults through responsive layout, never fixed document dimensions. |
| Filmstrip | Keep horizontal scrolling and drag reordering. Do not introduce the prototype's three-column thumbnail grid. |
| UI primitives | Use and extend existing primitives in `components/ui/`. Keep component-specific layout outside the shared primitive. |
| Theme | Use application tokens for light, dark, and solid fallback surfaces. Do not use slide-theme colors for application controls. |
| Motion | Preserve reduced-motion behavior and existing animation ownership. Do not add continuous decorative motion. |
| Layout semantics | Use real controls and retain keyboard focus. Do not import static span controls from the mockup. |
| Server data | Keep existing hooks, contracts, request states, and persistence. A visual change must not create a second data owner. |
| Attachments | Display only metadata already available in the attachment contract. Keep upload, preview, remove, and retry behavior. |
| Editing | Keep selection, text editing, formatting, marked regions, save, retry, undo/redo, notes, and slide reordering. |
| Save safety | Keep dirty drafts and history through selection changes. Apply late responses to their original draft. Preserve retry batch identity. |
| Preview | Preserve the mounted iframe, sandbox, CSP, lazy thumbnail loading, and revision-aware preview cache. |
| New capability | Do not add freeform geometry, non-HTML editing, new file processing, or a new backend endpoint. |

Keep existing Design System choices wherever the application already supports them.
Do not add a Design systems sidebar entry, library, wizard, or management route.
Do not add brand parsing, model progress, conflict detection, or Design System persistence.
Do not change generated slide artwork to imitate the Acme or Garden examples.

### States absent from the static prototype

| State | Required behavior |
| --- | --- |
| Loading | Keep the current pending state and its label. Do not display fixture progress or a success state before data arrives. |
| Disabled | Keep the current disabling condition and accessible disabled state. Preserve readable labels and visible control boundaries. |
| Error | Keep the actual message and available recovery action. Add the prototype's icon-and-text treatment without relying on color alone. |
| Unsaved | Keep the draft, dirty indication, Save, Discard, and retry behavior. A failed save must not display Saved. |
| Empty | Keep current empty-workspace, no-provider, no-slide, and pending-thumbnail behavior. Do not seed sample content into the user's data. |
| Narrow layout | Preserve navigation and panel access at existing breakpoints. Wrap controls and prevent inaccessible clipped actions. |
| Dark or reduced transparency | Use the current theme and solid fallback tokens. Preserve focus indicators and selected-state marks. |

## Batch 1: navigation and composition

**Inputs:** the common shell across A through K, screen D attachment rows, and the current Browser components.

**Primary files:**

- `apps/web/src/components/chat-screen.tsx`: application header, navigation toggle, Settings trigger, composer, and Send/Stop.
- `apps/web/src/components/workspace-rows.tsx`, `workspace-strip.tsx`, `workspace-page.tsx`, `workspace-controls.tsx`, `workspace-actions-menu.tsx`, and `chat-list.tsx`.
- `apps/web/src/components/composer-menu.tsx`, `chip.tsx`, `model-picker.tsx`, and the `ModeChip` in `deck-workflow.tsx`.
- `apps/web/src/components/attachment-draft.tsx` and the existing UI primitives.
- `apps/web/src/styles/app.css`, `legacy.css`, `apps/web/src/text.ts`, and `apps/web/DESIGN.md`.

The shortened names in each bullet belong to the directory of that bullet's first path.

1. Replace CSS-drawn action icons with matching Lucide components: panel toggle, sliders, plus, send arrow, and chevrons.
2. Align existing Lucide icons in the migrated surfaces with the stroke decision.
3. Remove superseded pseudo-elements so each control displays one icon.
4. Keep accessible names, tooltips, focus behavior, click targets, and button states.
5. Align sidebar row padding, icon placement, hierarchy, hover, and selection with the prototype.
6. Keep workspace expand/collapse, row actions, folder warnings, active-chat visibility, resizing, and the collapsed rail.
7. Align composer padding, toolbar gaps, mode chip, model picker, Send, and Stop with the shared shell.
8. Preserve multiline input, Enter submission, model selection, source controls, attachment actions, and draft restoration.
9. Apply the screen D file-row pattern to current chat attachments.
10. Map existing file metadata to icons and state labels. Keep preview and removal controls functional.
11. Update the Browser design guide for the migrated control appearance and stroke rule.

**Verification:** run the affected workspace, composer, attachment, and routing tests from `apps/web/tests/`.
Use the full web command above after this batch to catch consumers of shared primitives.
Check workspace selection, collapse, resize, model menus, attachment preview/removal, and keyboard submission in Chrome.
Check the light and dark themes at 1280px and 390px widths.
These widths come from the existing visual test matrix [[3]](#ref-3).

**Exit:** no duplicate icons, no lost controls, and no changed request or workspace semantics.

## Batch 2: conversation cards

**Inputs:** screen H, screen J, the shared conversation shell, and screen F's warning pattern.

**Primary files:**

- `apps/web/src/components/deck-workflow.tsx`: `DeckWorkflow`, answered pills, question rows, and navigation.
- `apps/web/src/components/outline-card.tsx`: proposal presentation, status, versions, detail disclosures, and actions.
- `apps/web/src/components/brief-details.tsx`: `BriefRows`, `BriefDetails`, and source-reference presentation.
- `apps/web/src/components/conversation-messages.tsx`, `message-content.tsx`, and `request-row.tsx`.
- The existing UI primitives, application styles, text map, and Browser design guide.

1. Align the interview card's surface, padding, headings, count, answer pills, and radio/checkbox rows with H.
2. Keep the current selection, automatic question advance, Back/Next, Skip, and structured answer submission behavior.
3. Preserve required-question markers, blockers, and the difference between single and multiple choices.
4. Present Outline status, version, slide count, and Brief version in a clear card header.
5. Display a compact slide-title overview after Outline confirmation, following J.
6. Retain the richer proposal details through disclosures. Do not remove image review, content, sources, or revision information.
7. Present Brief fields as label/value rows. Preserve requirements, assumptions, answers, image needs, and source references.
8. Keep existing design metadata available. Do not add a Design System picker or hardcode sample swatches.
9. Align message bubbles, request-row spacing, state marks, and badges with the common shell.
10. Apply warning icons and text to existing error surfaces and blockers.
11. Preserve approval, retry, reconnect, interrupted-request, and stale-state behavior.

**Verification:** run affected interview, deck-screen, request-row, Outline, and Brief tests.
Run `corepack pnpm@11.28.5 test:deck-review` after changes to proposal and confirmation presentation.
Expected: exit code 0, with existing confirmation and revision behavior intact.
Inspect a current proposal and a proposal after confirmation in Chrome.
Inspect a long Brief, a waiting request, and a recoverable error.
Keep complete content accessible when the compact summary wraps or collapses.

**Exit:** the new cards preserve all current data and actions across review states.

## Batch 3: deck and Direct Editing

**Inputs:** J and K for the deck shell, shared control styling, and the existing editor behavior.
The prototype does not define editor controls. Preserve their current operations while applying the shared appearance.

**Primary files:**

- `apps/web/src/components/published-deck.tsx`: panel header, deck actions, viewer frame, controls, filmstrip, and editor presentation.
- `apps/web/src/components/slide-format-bar.tsx`, `slide-overlay.tsx`, and `slide-frame.tsx` for presentation changes only.
- `apps/web/src/components/sample-deck.tsx` for shared panel presentation.
- The existing UI primitives, application styles, text map, and Browser design guide.

1. Align header hierarchy, saved-slide feedback, panel padding, viewer border, and stage spacing with J.
2. Keep Edit/View, Present, and Close available without hiding them to imitate the static screenshot.
3. Keep the horizontal filmstrip, selected-slide indication, scroll behavior, lazy previews, and drag reordering.
4. Align Previous, Next, position, restart, and fullscreen controls with the shared icon and button language.
5. Align editor and format-bar controls with existing UI primitives and application tokens.
6. Replace control-specific forced styling when the shared primitive can express the same role.
7. Keep formatting controls gated by the existing capabilities and selection state.
8. Keep Save, saving, saved, unsaved, failure, retry, discard, notes, and overflow feedback visible in their existing states.
9. Preserve mounted preview identity and overlay alignment through panel resizing and Edit/View changes.
10. Keep editing state ownership and persistence unchanged. Do not refactor `src/editor/` or Host contracts for styling.

**Verification:** run the web editor suites, `test:direct-edit`, and `test:browser-smoke` sequentially.
Expected: exit code 0. Investigate failures using the baseline and retry protocol above.
Check a saved deck in both View and Edit modes, narrow and wide panels, and fullscreen presentation.
Check keyboard navigation, marked regions, text edits, formatting, save failure, retry, reload, and slide reordering.

**Exit:** the deck and editor share the migrated UI language without loss of editing or presentation behavior.

## Test and screenshot changes

Update existing tests when appearance or accessible structure changes their interaction surface.
Add regression coverage for behavior risks introduced by migration.
Do not add tests that merely copy class strings or implementation structure.
Use MSW at the HTTP boundary for Browser tests.
Use the real Browser for rendering, native dialogs, fullscreen, and editor geometry.
Record a real defect or a temporary mutation that makes each new or changed behavior test fail.
Restore every mutation before the final build and checks.

Keep the pinned browser setup and its full version record unchanged unless a separate environment defect requires a reviewed fix.
Preserve font normalization, reduced-transparency emulation, and screenshot tolerances.
Do not adopt PR 115's major-version-only environment record.
The current downloader requires a complete Chrome version [[4]](#ref-4).

Update approved PNGs only for intended visual changes.
Review every changed PNG before accepting it as a baseline.
Keep actual and diff images for unexpected differences until their cause is clear.
Capture additional evidence for interview, Outline/Brief, attachments, and editor states because the current baseline does not cover them.
Use temporary fixtures and local data. Do not require a live provider to prove layout.
Do not claim that fixture content establishes generation quality.

## Final checks and acceptance

Run checks after the final code change. Run renderer and Browser suites sequentially.

```text
corepack pnpm@11.28.5 build
corepack pnpm@11.28.5 lint
corepack pnpm@11.28.5 format:check
corepack pnpm@11.28.5 check:docs
corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native --maxWorkers=1
corepack pnpm@11.28.5 test:deck-review
corepack pnpm@11.28.5 test:direct-edit
corepack pnpm@11.28.5 test:browser-smoke
corepack pnpm@11.28.5 test:ui-visual
```

Expected: every command exits with code 0.
Run additional boundary tests only when the change affects a boundary.
Do not run the aggregate `pnpm check` without an explicit owner request.

| Acceptance area | Required evidence |
| --- | --- |
| Complete scope | All three batches have implementation evidence. No batch remains a proposal or a partial icon pass. |
| Appearance | Compare the shared shell, attachments, H, J, and K with the implemented surfaces. Explain necessary responsive and editor adaptations. |
| Themes and layouts | Inspect light and dark at 1440, 1280, 900, and 390px widths. Cover reduced transparency and reduced motion. |
| Navigation and composition | Workspace trees, menus, sidebar resize, input, model choice, attachments, and Send/Stop retain their behavior. |
| Cards and status | Interview, Outline, Brief, request states, blockers, and recovery actions retain complete data and semantics. |
| Editing | Text and style edits, notes, marks, undo/redo, reordering, save, reload, and failed-save recovery still work. |
| Accessibility | Icon controls retain names and focus indicators. Keyboard access and readable state labels remain available. |
| Scope control | No new Design System management, brand processing, backend contract, or generated-slide artwork. |
| Regression | Required automated checks pass. Separate known baseline failures from migration regressions. |
| Review | Run the independent review required by `review-change`. Fix findings or explain the disposition with evidence. |

The 1440px reference comes from the prototype. The other widths come from the existing visual matrix [[3]](#ref-3).
Fix regressions introduced by migration within Phase 2.
Keep unrelated existing defects for Phase 3 unless they block an affected delivery flow.
Report a blocked flow without silently expanding the phase.

Update the implementation state in `docs/build/merge/README.md` after the acceptance criteria pass.
Keep this guide as the task input, not a fabricated execution report.
Report changed areas, checks, retries, screenshot evidence, review results, and remaining limitations to the owner.
Use `Passed`, `Failed`, `Not run`, and `Blocked` accurately.
State the Git status and whether any commit or push occurred.

## References

1. <a id="ref-1"></a>[Phase 2 UI Migration Research](phase-2-ui-research.md)
2. <a id="ref-2"></a>[Merge Workstream](../README.md)
3. <a id="ref-3"></a>UI visual test matrix (removed in the test-suite reorganization)
4. <a id="ref-4"></a>Pinned visual browser downloader (removed in the test-suite reorganization)
