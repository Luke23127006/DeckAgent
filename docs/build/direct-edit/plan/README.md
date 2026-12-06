# Direct Editing Implementation Plan

Read this file to learn the goal, decisions, global constraints, and task order for Direct Editing Revisions 1, 2, 3, and 4.

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** Revision 4 (Phase 2B) enables non-HTML direct editing on `PptxFormatAdapter` with a shared `1280x720` layout solver, pure SVG `SlidePreviewPayload`, and `EditableRegion[]` without external binaries.

**Approach:** Keep the four seams intact without changing the Browser editor core or Overlay architecture [[1]](#ref-1) [[2]](#ref-2). Tasks 20 to 24 add non-HTML contracts, the PPTX layout solver and SVG renderer, `DeckStore` multi-format support, and Browser image preview rendering. Task 25 registers `PptxFormatAdapter` in Host and runs the full Phase 2B exit gate [[3]](#ref-3).

**Tech stack:** Node.js 22.19.0, pnpm 11.28.5 (`corepack pnpm@11.28.5`), TypeScript 6.0.3, Zod 4.6.7, `node:sqlite`, Express 5.2.1, React 19.3.1, and Vite 8.4.0. Also uses TanStack Query 5.108.4, Tailwind CSS 4.3.5, Vitest 5.1.2, MSW 3.0.8, `node:test`, oxlint 1.94.0, and Biome 2.5.15.

**Spec:** [Direct Editing](../README.md), [Direct Editing Architecture](../architecture.md), [Direct Editing Performance Budget](../performance-budget.md), [Project Structure](../../../conventions/project-structure.md), [Coding Guidelines](../../../conventions/code.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Phase 2B scope | Implement multi-format direct editing on `PptxFormatAdapter` with a shared `1280x720` layout solver (`96 px/in`, `0.75 pt/px`), pure SVG `SlidePreviewPayload` (`image/svg+xml`), and `EditableRegion[]` without external binaries. Keep native PPTX export (`UC-004`) out of scope. |
| Design Catalog and Interview scope (Phase 2B) | Keep `packages/presentation/design/` and `packages/presentation/deck/src/interview.ts` HTML-only so existing `FORMAT_UNAVAILABLE` and `DESIGN_FORMAT_UNAVAILABLE` tests remain intact. Register `PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })` in Host `createDeckStore` and check PPTX direct editing through unit, store, HTTP, and Browser tests. |
| PPTX capabilities (Phase 2B) | Keep `PptxFormatAdapter.capabilities()` at `{ text: true, notes: true, layoutSwitch: true, nodeStyleOverrides: false, freeformGeometry: false }`. Check that `SlideFormatBar` and freeform drag and resize grips stay hidden on PPTX slides. |
| Non-HTML preview and region pipeline | Add `editMode?: 'strict' | 'user-edit'` on `FormatContext`, optional `previewPayload`, `regions`, and `layoutWarnings` on `BuiltArtifact`, and optional `readPreview(input)` on `FormatAdapter`. Persist `regions` and `layoutWarnings` from `BuiltArtifact` without calling Chromium CDP when `BuiltArtifact.preview` is absent. Compute PPTX SVG previews on readback via `format.readPreview` so SQLite manifests never duplicate base64 image payloads. |
| Strict and user-edit capacity split on PPTX | Reject PPTX text overflow in `'strict'` mode with `FORMAT_CAPACITY_EXCEEDED`. Allow saving overflowing text in `'user-edit'` mode and return structured `ARTIFACT_OVERFLOW` `LayoutWarning` entries. Rebuild native PPTX artifacts on `update-notes` so embedded `notesSlide1.xml` stays in sync, while keeping the metadata-only fast path for `html`. |

## Global Constraints

- Shell: Git Bash on Windows. Run every command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not call `pnpm` directly. Do not add new npm packages.
- Node.js version: `^22.19.0 || >=24.0.0`. Invoke Vite and Vitest with `--configLoader native`.
- Keep package imports strictly through `package.json` `exports`. Relative imports inside `apps/web/src/` must include `.ts` or `.tsx` extensions.
- Obey all `.oxlintrc.json` and `check:boundaries` rules. `apps/web/src/` imports only `@deckagent/host-contracts`. `apps/web/src/editor/` imports no React, TanStack Query, DOM, or `api/`. UI components do not import `api/`. `@deckagent/deck` imports no concrete format adapter.
- Production code, comments, error messages, and `apps/web/src/text.ts` use English (`check-source-language`).
- Do not use `any`, `enum`, `const enum`, `dangerouslySetInnerHTML`, lint-disable directives, or `@ts-expect-error`.
- Keep `<iframe sandbox="">` empty with `slideCsp` in `SlideFrame` and keep it mounted across mode switches.
- Any change to `apps/web/src/` UI must pass `corepack pnpm@11.28.5 check:ui-style`. Reuse the `Button` primitive and semantic theme tokens.
- Do not run live suites (`test:research-live`, `test:opencode-live`). Run only task-related tests in Tasks 20 to 24. Run all non-live exit suites in Task 25.

### Task protocol

Each task obeys this protocol. A task file adds only its special conditions and actions.

**STOP when:**

- The output of a command does not match `Expected`.
- A file is different from the description in the task.
- The task needs a decision that the task does not contain.
- The same step failed two times.

**Forbidden:**

- Change a file that is not in the `Files` block of the task.
- Delete, skip or weaken a test or a check.
- Add a comment, a lint-disable directive or `@ts-expect-error`.
- Commit or push.

**Files of each task:** in addition to the `Files` block, each task changes `plan/README.md`, its own task file and `../reports/README.md`, and it creates `../reports/task-NN-<slug>.md`.

**Step `Write the report file and stop`:**

1. Mark the other steps as `- [x]` in the task file. Change the row of the task in this file to `Done` and link `../reports/task-NN-<slug>.md`.
2. Create `../reports/task-NN-<slug>.md` with:
   - One-sentence purpose line after H1 (`Read this file to ...`)
   - Files changed
   - Commands run, with the exit code of each command. For a failed command, copy only the failure lines. For a passed command, copy only the summary line. Do not copy a full log.
   - The tables that the task asks for
   - Items that a decision table sent to the report
   - Each STOP and each retry, with the step and the cause. Write `none` when no STOP or retry occurred.
   - What the commands do not prove
3. Add a row for the task in `../reports/README.md` and run `corepack pnpm@11.28.5 check:docs`.
4. Mark this step as `- [x]`, stop, and send the report summary.

## Review Focus

- `decodeSlidePreviewPayload` accepts external HTTP URLs or mismatched `mediaType` and `dataUrl` prefixes. Test: `decodes valid html and image SlidePreviewPayload values and rejects unsafe data URLs` in [Task 20](task-20-add-non-html-preview-and-adapter-region-contracts.md).
- PPTX layout solver emits out-of-bounds `EditableRegion[]`, misses `items.N` or `caption` sub-regions, or leaves XML characters unescaped in SVG output. Test: `solves all seven layouts inside 1280x720 with EditableRegion metadata and SVG preview` in [Task 21](task-21-build-pptx-shared-layout-solver-and-svg-preview.md).
- `PptxFormatAdapter.build` rejects user-edit overflow instead of returning `layoutWarnings`, or sets `BuiltArtifact.preview` and triggers CDP. Test: `rejects overflow in strict mode and records layoutWarnings in user-edit mode` in [Task 22](task-22-wire-pptx-adapter-build-patch-and-read-preview.md).
- `DeckStore` invokes Chromium CDP for PPTX slides, fails readback with `ARTIFACT_PREVIEW_UNAVAILABLE`, or leaves `notesSlide1.xml` stale after `update-notes`. Test: `edits, inserts, and reads back PPTX slides in DeckStore without calling renderCheck` in [Task 23](task-23-wire-non-html-preview-and-regions-in-deck-store.md).
- Browser viewer hides non-HTML slides behind the loading placeholder when `html` is empty, or shows format bar or resize grips when capabilities are `false`. Test: `renders SVG image preview in stage and thumbnail and gates format bar and freeform grips` in [Task 24](task-24-render-non-html-slide-preview-in-browser-viewer.md).
- Host `createDeckStore` misses `PptxFormatAdapter` registration and rejects PPTX direct edit HTTP requests with `FORMAT_UNAVAILABLE`. Test: `edits and inserts PPTX slides over Host HTTP routes without CDP` in [Task 25](task-25-register-pptx-adapter-in-host-and-phase-2b-exit-gate.md).

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 | Done | [Generalize format and document edit contracts](task-01-generalize-format-and-document-edit-contracts.md) ([report](../reports/task-01-generalize-format-and-document-edit-contracts.md)) |
| 2 | Done | [Add host contracts direct edit decoders](task-02-add-host-contracts-direct-edit-decoders.md) ([report](../reports/task-02-add-host-contracts-direct-edit-decoders.md)) |
| 3 | Done | [Implement HTML adapter patch and capabilities](task-03-implement-html-adapter-patch-and-capabilities.md) ([report](../reports/task-03-implement-html-adapter-patch-and-capabilities.md)) |
| 4 | Done | [Extract editable regions and user overflow warnings](task-04-extract-editable-regions-and-user-overflow-warnings.md) ([report](../reports/task-04-extract-editable-regions-and-user-overflow-warnings.md)) |
| 5 | Done | [Implement shared revision pipeline in DeckStore](task-05-implement-shared-revision-pipeline-in-deck-store.md) ([report](../reports/task-05-implement-shared-revision-pipeline-in-deck-store.md)) |
| 6 | Done | [Expose direct edit Host routes and session lock](task-06-expose-direct-edit-host-routes-and-session-lock.md) ([report](../reports/task-06-expose-direct-edit-host-routes-and-session-lock.md)) |
| 7 | Done | [Build Browser editor core and commit queue](task-07-build-browser-editor-core-and-commit-queue.md) ([report](../reports/task-07-build-browser-editor-core-and-commit-queue.md)) |
| 8 | Done | [Wire Browser API, hooks, and Overlay UI](task-08-wire-browser-api-hooks-and-overlay-ui.md) ([report](../reports/task-08-wire-browser-api-hooks-and-overlay-ui.md)) |
| 9 | Done | [Phase 1A exit check and performance verification](task-09-phase-1a-exit-check-and-performance-verification.md) ([report](../reports/task-09-phase-1a-exit-check-and-performance-verification.md)) |
| 10 | Done | [Add typed node style override contracts](task-10-add-typed-node-style-override-contracts.md) ([report](../reports/task-10-add-typed-node-style-override-contracts.md)) |
| 11 | Done | [Enable HTML user style overrides and policy exemption](task-11-enable-html-user-style-overrides-and-policy-exemption.md) ([report](../reports/task-11-enable-html-user-style-overrides-and-policy-exemption.md)) |
| 12 | Done | [Support style overrides in Browser editor core](task-12-support-style-overrides-in-browser-editor-core.md) ([report](../reports/task-12-support-style-overrides-in-browser-editor-core.md)) |
| 13 | Done | [Build capability-gated format bar and live style preview](task-13-build-capability-gated-format-bar-and-live-style-preview.md) ([report](../reports/task-13-build-capability-gated-format-bar-and-live-style-preview.md)) |
| 14 | Done | [Phase 1B exit check and theme switch verification](task-14-phase-1b-exit-check-and-theme-switch-verification.md) ([report](../reports/task-14-phase-1b-exit-check-and-theme-switch-verification.md)) |
| 15 | Done | [Add freeform box override contracts](task-15-add-freeform-box-override-contracts.md) ([report](../reports/task-15-add-freeform-box-override-contracts.md)) |
| 16 | Done | [Enable HTML box overrides and policy guard](task-16-enable-html-box-overrides-and-policy-guard.md) ([report](../reports/task-16-enable-html-box-overrides-and-policy-guard.md)) |
| 17 | Done | [Build Browser editor box geometry and commands](task-17-build-browser-editor-box-geometry-and-commands.md) ([report](../reports/task-17-build-browser-editor-box-geometry-and-commands.md)) |
| 18 | Done | [Add capability-gated drag, resize, and reset to Overlay](task-18-add-capability-gated-drag-resize-and-reset-to-overlay.md) ([report](../reports/task-18-add-capability-gated-drag-resize-and-reset-to-overlay.md)) |
| 19 | Done | [Phase 2A exit check and Host persistence verification](task-19-phase-2a-exit-check-and-host-persistence-verification.md) ([report](../reports/task-19-phase-2a-exit-check-and-host-persistence-verification.md)) |
| 20 | Done | [Add non-HTML preview and adapter region contracts](task-20-add-non-html-preview-and-adapter-region-contracts.md) ([report](../reports/task-20-add-non-html-preview-and-adapter-region-contracts.md)) |
| 21 | Done | [Build PPTX shared layout solver and SVG preview](task-21-build-pptx-shared-layout-solver-and-svg-preview.md) ([report](../reports/task-21-build-pptx-shared-layout-solver-and-svg-preview.md)) |
| 22 | Done | [Wire PptxFormatAdapter build, patch, and readPreview](task-22-wire-pptx-adapter-build-patch-and-read-preview.md) ([report](../reports/task-22-wire-pptx-adapter-build-patch-and-read-preview.md)) |
| 23 | Done | [Wire non-HTML preview and regions in DeckStore](task-23-wire-non-html-preview-and-regions-in-deck-store.md) ([report](../reports/task-23-wire-non-html-preview-and-regions-in-deck-store.md)) |
| 24 | Done | [Render non-HTML SlidePreviewPayload in Browser viewer](task-24-render-non-html-slide-preview-in-browser-viewer.md) ([report](../reports/task-24-render-non-html-slide-preview-in-browser-viewer.md)) |
| 25 | Done | [Register PptxFormatAdapter in Host and run Phase 2B exit gate](task-25-register-pptx-adapter-in-host-and-phase-2b-exit-gate.md) ([report](../reports/task-25-register-pptx-adapter-in-host-and-phase-2b-exit-gate.md)) |

## Next revision

- Future workstream (out of Direct Editing scope): enable PPTX template selection in Design Catalog and Interview (`BR-018`) and native PPTX deck export (`UC-004`) when approved.

## References

1. <a id="ref-1"></a>[Direct Editing](../README.md)
2. <a id="ref-2"></a>[Direct Editing Architecture](../architecture.md)
3. <a id="ref-3"></a>[Direct Editing Performance Budget](../performance-budget.md)
