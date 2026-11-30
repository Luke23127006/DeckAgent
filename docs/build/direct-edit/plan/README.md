# Direct Editing Implementation Plan

Read this file to learn the goal, decisions, global constraints, and task order for Direct Editing Revisions 1 and 2.

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** Revision 2 (Phase 1B) adds typed local style overrides (`NodeStyleOverrides`), `FR-092.b` and `FR-093.c` HTML policy support, and a capability-gated formatting bar with live preview.

**Approach:** Extend the four seams from Phase 1A without breaking Agent strict theme checks [[1]](#ref-1) [[2]](#ref-2). Tasks 10 to 13 add typed style contracts, HTML policy exemptions, editor core undo/coalescing, and the capability-gated `SlideFormatBar`. Task 14 runs the full Phase 1B exit gate [[3]](#ref-3).

**Tech stack:** Node.js 22.19.0, pnpm 11.28.5 (`corepack pnpm@11.28.5`), TypeScript 6.0.3, Zod 4.6.7, `node:sqlite`, Express 5.2.1, React 19.3.1, and Vite 8.4.0. Also uses TanStack Query 5.108.4, Tailwind CSS 4.3.5, Vitest 5.1.2, MSW 3.0.8, `node:test`, oxlint 1.94.0, and Biome 2.5.15.

**Spec:** [Direct Editing](../README.md), [Direct Editing Architecture](../architecture.md), [Direct Editing Performance Budget](../performance-budget.md), [Project Structure](../../../conventions/project-structure.md), [Coding Guidelines](../../../conventions/code.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Concurrency lock | Reject manual deck writes with `409 SESSION_BUSY` when the chat has an active or waiting_approval run. Keep `expectedVersion` (`409 DECK_STALE`) and `expectedRevision` (`409 DECK_CONFLICT`) in every write path for future slide-level concurrency. |
| Overflow validation | Split `ArtifactRenderer.render` into `mode: 'strict' | 'user-edit'`. Agent generation uses `'strict'` and rejects overflow (`FR-092`). User direct edit uses `'user-edit'`, preserves all HTML/CSS security checks, allows save, and returns `layoutWarnings: readonly LayoutWarning[]`. |
| Format generalization | Replace literal `'html'` with `DeckFormat = 'html' | 'pptx'` in `@deckagent/design`, `@deckagent/deck`, and `@deckagent/host-contracts`. Keep `SlideContent.html` backward compatible while adding `preview`, `regions`, `layoutWarnings`, and `capabilities`. |
| HTML patching | Controlled `html-layout-v3` rebuilds via `controlledStarter`. Custom `html-document-v2` patches `[data-node-id]` subtrees via `parse5` while preserving custom CSS and wrappers. |
| Provenance on user edits | Add `'user'` to `ContentOrigin['origin']`. Unchanged nodes keep their existing provenance (`FR-138`). User-modified text records `origin: 'user'`. |
| Metadata-only fast path | `update-notes`, `reorder-slides`, and `delete-slide` skip CDP rendering and reuse existing artifact bytes and regions. |
| Local-First and Batched Commit | `apps/web/src/editor/` updates Local Draft State immediately, coalesces rapid edits per `(slideId, nodeId, subPath)`, and runs one commit in flight. Text edits debounce at `500 ms`, keep draft on error, and skip stale SSE notices. |
| Marked regions (`FR-131`) | Selecting regions in the Overlay stores `MarkedSlideRegion[]` in the editor state and passes them to the chat composer on request send. |
| Phased scope | Phase 1A ships content, notes, images, add/delete/reorder slides, `FR-131` marked regions, and Undo/Redo. Phase 1B adds local color, font, size, weight, style, and alignment overrides. Phase 2 adds freeform drag/resize and non-HTML previews. |
| Style override model (Phase 1B) | `NodeStyleOverrides` supports `color` (`#RRGGBB`), `backgroundColor` (`#RRGGBB` or `transparent`), `fontFamily` (5 curated `STYLE_FONT_FAMILIES`), `fontSizePx` (`12..144`), `fontWeight` (`normal` / `medium` / `semibold` / `bold`), `fontStyle` (`normal` / `italic`), and `textAlign` (`left` / `center` / `right`). Apply uniformly to `__title` (`SlideDocument.titleStyleOverrides`) and any node (`SlideNode.styleOverrides`) via `update-node-style`. |
| Theme policy exemption (`FR-092.b`, `FR-093.c`) | `compileArtifact` allows recorded `NodeStyleOverrides` only on inline `style` of matching `[data-node-id]` elements when `FormatContext.allowUserStyleOverrides === true`. Agent generation leaves `allowUserStyleOverrides` false and keeps strict `ARTIFACT_THEME_MISMATCH` checks. Recorded overrides survive design theme changes. |
| Format bar placement (Phase 1B) | Render `SlideFormatBar` as a compact capability-gated row in the top editor toolbar (at 1x UI scale, never clipped on the slide stage). Preview local style changes immediately in `SlideOverlay` before Save (`Ctrl+S`). |

## Global Constraints

- Shell: Git Bash on Windows. Run every command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not call `pnpm` directly. Do not add new npm packages.
- Node.js version: `^22.19.0 || >=24.0.0`. Invoke Vite and Vitest with `--configLoader native`.
- Keep package imports strictly through `package.json` `exports`. Relative imports inside `apps/web/src/` must include `.ts` or `.tsx` extensions.
- Obey all `.oxlintrc.json` and `check:boundaries` rules. `apps/web/src/` imports only `@deckagent/host-contracts`. `apps/web/src/editor/` imports no React, TanStack Query, DOM, or `api/`. UI components do not import `api/`. `@deckagent/deck` imports no concrete format adapter.
- Production code, comments, error messages, and `apps/web/src/text.ts` use English (`check-source-language`).
- Do not use `any`, `enum`, `const enum`, `dangerouslySetInnerHTML`, lint-disable directives, or `@ts-expect-error`.
- Keep `<iframe sandbox="">` empty with `slideCsp` in `SlideFrame` and keep it mounted across mode switches.
- Do not run live suites (`test:research-live`, `test:opencode-live`). Run only task-related tests in Tasks 10 to 13. Run all non-live suites in Task 14.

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

- `applySlideEditOperations` drops provenance of unchanged nodes or allows invalid `SlideDocument` output. Test: `applies slide edits and preserves unchanged provenance` in [Task 1](task-01-generalize-format-and-document-edit-contracts.md).
- `HtmlFormatAdapter.patch` breaks custom Agent CSS in `html-document-v2` or fails `verifyControlledLayout` in `html-layout-v3`. Test: `patches v3 controlled and v2 custom HTML without losing styles` in [Task 3](task-03-implement-html-adapter-patch-and-capabilities.md).
- `'user-edit'` mode accidentally weakens Agent `'strict'` overflow rejection or skips HTML/CSS sanitization. Test: `user-edit returns overflow warnings while strict mode rejects overflow` in [Task 4](task-04-extract-editable-regions-and-user-overflow-warnings.md).
- Manual edit commits while an Agent run is active, or duplicate `editId` creates a second revision. Test: `rejects edits during active run and enforces idempotency and optimistic locks` in [Task 6](task-06-expose-direct-edit-host-routes-and-session-lock.md).
- Rapid typing fires multiple overlapping HTTP requests, loses draft text on `409 SESSION_BUSY`, or reloads `SlideFrame` twice on HTTP + SSE. Test: `coalesces edits, preserves draft on failure, and deduplicates SSE notices` in [Task 7](task-07-build-browser-editor-core-and-commit-queue.md) and [Task 8](task-08-wire-browser-api-hooks-and-overlay-ui.md).
- Style override injection bypasses HTML/CSS sanitization or allows raw Agent colors without `allowUserStyleOverrides`. Test: `FR-092.b: HtmlFormatAdapter permits recorded user style overrides on v3 and v2 while blocking Agent raw colors` in [Task 11](task-11-enable-html-user-style-overrides-and-policy-exemption.md).
- Theme switch drops local user color or font overrides. Test: `FR-093.c: user style overrides persist when the deck design theme changes` in [Task 11](task-11-enable-html-user-style-overrides-and-policy-exemption.md).
- Formatting controls appear on formats where `capabilities.nodeStyleOverrides` is `false`. Test: `renders nothing when nodeStyleOverrides capability is false` in [Task 13](task-13-build-capability-gated-format-bar-and-live-style-preview.md).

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

## Next revision

- Revision 3 (Phase 2): Freeform drag and resize (`NodeBoxOverride`, pointer handles, `capabilities.freeformGeometry`) and non-HTML preview/region extraction in `PptxFormatAdapter`. Starts after Task 14 passes.

## References

1. <a id="ref-1"></a>[Direct Editing](../README.md)
2. <a id="ref-2"></a>[Direct Editing Architecture](../architecture.md)
3. <a id="ref-3"></a>[Direct Editing Performance Budget](../performance-budget.md)
