# Direct Editing Implementation Plan

Read this file to learn the goal, decisions, global constraints, and task order for Direct Editing Revisions 1, 2, and 3.

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** Revision 3 (Phase 2A) adds freeform box geometry (`NodeBoxOverride`), pointer drag and resize grips, and position reset on HTML slides.

**Approach:** Extend the four seams from Phases 1A and 1B without weakening Agent layout checks [[1]](#ref-1) [[2]](#ref-2). Tasks 15 to 18 add box override contracts, HTML rendering with a `position:fixed` policy guard, pure Browser geometry helpers, and capability-gated overlay drag and resize controls. Task 19 runs the full Phase 2A exit gate [[3]](#ref-3).

**Tech stack:** Node.js 22.19.0, pnpm 11.28.5 (`corepack pnpm@11.28.5`), TypeScript 6.0.3, Zod 4.6.7, `node:sqlite`, Express 5.2.1, React 19.3.1, and Vite 8.4.0. Also uses TanStack Query 5.108.4, Tailwind CSS 4.3.5, Vitest 5.1.2, MSW 3.0.8, `node:test`, oxlint 1.94.0, and Biome 2.5.15.

**Spec:** [Direct Editing](../README.md), [Direct Editing Architecture](../architecture.md), [Direct Editing Performance Budget](../performance-budget.md), [Project Structure](../../../conventions/project-structure.md), [Coding Guidelines](../../../conventions/code.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Box override model (Phase 2A) | `NodeBoxOverride` holds integer coordinates `x`, `y`, `width`, and `height` inside the `1280x720` slide stage. Minimum size is `48` px width and `24` px height (owner-approved agent proposal). Enforce `0 <= x`, `0 <= y`, `x + width <= 1280`, and `y + height <= 720`. Apply uniformly to `__title` (`SlideDocument.titleBoxOverride`) and every `SlideNode` (`SlideNode.boxOverride`) via `update-node-box`. |
| HTML scope and policy guard (Phase 2A) | Enable `capabilities.freeformGeometry = true` in `HtmlFormatAdapter` for both `html-layout-v3` and `html-document-v2`. Serialize recorded box overrides as inline `position:fixed;left:<x>px;top:<y>px;width:<w>px;height:<h>px;margin:0;box-sizing:border-box` on matching `[data-node-id]` elements only when `FormatContext.allowUserBoxOverrides === true`. Reject `position:fixed` in `compileArtifact` unless it matches an allowed user override. Keep `PptxFormatAdapter.capabilities().freeformGeometry` as `false`. |
| Lifecycle on theme and layout changes (Phase 2A) | Preserve `titleBoxOverride` and every `node.boxOverride` when the deck design theme changes (theme change rule `FR-093.c`). Clear `titleBoxOverride` and every `node.boxOverride` on `change-layout` while keeping `titleStyleOverrides` and `styleOverrides`. |
| Overlay interaction and reset (Phase 2A) | Render pointer drag, 8 corner and edge resize grips, and a Reset position button on `SlideOverlay` only when `capabilities.freeformGeometry` is `true`. Show those controls only when the user selects a top-level node region (`subPath === undefined`). Commit one `update-node-box` operation on pointer release only when coordinates changed. |
| Agent and user validation split | Agent generation leaves `allowUserBoxOverrides` unset and keeps strict `verifyControlledLayout` and overflow rejection (`FR-092`). User direct edit sets `allowUserBoxOverrides: true` and uses `'user-edit'` mode to return structured `layoutWarnings`. |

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
- Do not run live suites (`test:research-live`, `test:opencode-live`). Run only task-related tests in Tasks 15 to 18. Run all non-live exit suites in Task 19.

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

- `update-node-box` accepts boxes smaller than `48x24` or outside `1280x720`, or `change-layout` forgets to clear `boxOverride`. Test: `applies, clears, and validates update-node-box while clearing boxes on change-layout` in [Task 15](task-15-add-freeform-box-override-contracts.md).
- `HtmlFormatAdapter` permits unrecorded `position:fixed` in Agent generation, strips custom v2 inline styles on reset, or drops `boxOverride` on theme switch. Test: `applies user box overrides on v3 and v2, blocks Agent position fixed, and preserves overrides across theme switch` in [Task 16](task-16-enable-html-box-overrides-and-policy-guard.md).
- Pure geometry helpers let a resize grip flip negative dimensions or leave the `1280x720` stage, or undo drops the prior box. Test: `clamps, moves, resizes, undoes, redoes, and coalesces update-node-box edits` in [Task 17](task-17-build-browser-editor-box-geometry-and-commands.md).
- Drag or resize controls appear when `capabilities.freeformGeometry` is `false`, or a plain click emits a spurious `update-node-box`. Test: `gates drag, resize grips, and reset position by freeformGeometry capability` in [Task 18](task-18-add-capability-gated-drag-resize-and-reset-to-overlay.md).
- Host route accepts out-of-bounds box coordinates or loses `titleBoxOverride` on revision reread. Test: `persists update-node-box overrides and rejects out-of-bounds boxes` in [Task 19](task-19-phase-2a-exit-check-and-host-persistence-verification.md).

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

## Next revision

- Revision 4 (Phase 2B): Non-HTML adapter preview and `EditableRegion[]` extraction in `PptxFormatAdapter` via a shared layout solver without external binaries, or native PPTX export reuse. Starts after Task 19 passes and the team approves Phase 2B scope.

## References

1. <a id="ref-1"></a>[Direct Editing](../README.md)
2. <a id="ref-2"></a>[Direct Editing Architecture](../architecture.md)
3. <a id="ref-3"></a>[Direct Editing Performance Budget](../performance-budget.md)
