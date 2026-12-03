# Task 1: Integrate Direct Editing into V2

Read this file to review the completed task for Direct Editing migration and editor recovery.

**Type:** Code and migration.

**Record:** The owner requested direct execution, followed by one task record and one execution report.
This file records that task after implementation. Do not execute this task again.

## Read first

- `docs/build/merge/README.md`, the owner context and Phase 1 criteria.
- `docs/build/direct-edit/architecture.md`, the editor contracts and revision pipeline.
- `docs/conventions/code.md`, the Browser style and state rules.
- `docs/conventions/testware.md`, the boundary and recovery test rules.
- `apps/web/src/hooks/use-deck-editor.ts`, `useDeckEditor` and `useSlideContent`.
- `apps/web/src/editor/commit-queue.ts`, the commit transitions.

## Inputs and scope

| Input | Revision |
| --- | --- |
| V2 target | `c0c2cd54e5b742742344f8f53fa8098e6d42ad00` |
| Direct Editing source | `944e2ccff0da3a4e0fedb58162bf78f9aa5fb2b6` |
| Common ancestor | `4aeabde658167d9c9a9a09cc997450d487249d86` |

The task integrates Direct Editing into V2 under the merge criteria [[1]](#ref-1).
The owner also authorized fixes for the three source defects found during diagnosis.
V3 implementation and a new Design System remain outside this task.

| Files | Responsibility |
| --- | --- |
| `packages/contracts/`, workspace manifests, TypeScript references, boundary checks | Move contracts and keep both interview answers and editing contracts |
| `packages/presentation/{design,document,html,pptx,deck}/` | Import typed edits, capabilities, HTML patching, and revision storage |
| `apps/host/src/modules/deck/`, `apps/host/src/server.ts`, `apps/host/src/contract-sync.ts` | Import edit routes, run checks, rendering, and contract checks |
| `apps/web/src/{api,editor,hooks}/` | Import client calls and keep drafts, response ownership, and retry identity |
| `apps/web/src/components/{chat-screen,published-deck,slide-overlay,slide-format-bar,slide-frame}.tsx` | Add editor controls to V2 with existing UI primitives |
| `apps/web/src/text.ts`, `apps/web/src/styles/app.css` | Import editor text and define slide preview fallback variables |
| `apps/web/tests/editor-recovery.test.tsx`, `e2e/direct-edit-browser.test.mjs` | Check the diagnosed failures and the Browser delivery flow |
| `apps/web/tests/deck-screens.test.tsx`, `apps/web/tests/editor-core.test.ts` | Keep retry expectations and the component test environment current |
| `package.json`, `scripts/check-ui-style.baseline.json` | Add `test:direct-edit` and record the lower raw-button count |

The source branch also supplies its existing tests and historical Direct Editing documents.

## Implementation decisions

- Keep V2 navigation, workspaces, interview answers, layout, icons, and backgrounds.
- Combine both sides of the request contracts after the folder move.
- Keep drafts by chat and slide identity in the mounted deck owner.
- Apply each save response to the draft entry that sent the request.
- Keep the failed batch, including its operations, versions, and `editId`, for retry.
- Keep later edits separate until the failed batch succeeds.
- Serialize saves for the same deck, including saves after slide selection changes.
- Use the existing `Button` primitive and theme variables for application controls.
- Keep slide formatting data separate from the application theme.
- Keep screenshot baselines and test thresholds unchanged.

## Completed steps

- [x] Record the target, source, ancestor, and existing check failures.
- [x] Integrate the source without replacing V2 components with V1 versions.
- [x] Combine request contracts and keep the V2 chat-screen behavior.
- [x] Add regression scenarios and run them against the original editor implementation.
- [x] Fix draft retention, response ownership, retry identity, and save serialization.
- [x] Adapt editor controls to V2 primitives and theme variables.
- [x] Check Browser editing, undo, redo, selection, save, reload, reordering, and process restart.
- [x] Record check results and limitations in the execution report.

## Check commands

Run commands from the repository root. A successful check exits with code `0`.
Use the report to distinguish passed checks from existing failures and blocked checks.

```sh
corepack pnpm@11.28.5 build
corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native --pool=threads --maxWorkers=1
corepack pnpm@11.28.5 test:direct-edit
corepack pnpm@11.28.5 test:generation-publication
corepack pnpm@11.28.5 test:local-foundation
corepack pnpm@11.28.5 test:tools-browser
corepack pnpm@11.28.5 lint
corepack pnpm@11.28.5 format:check
corepack pnpm@11.28.5 check:boundaries
corepack pnpm@11.28.5 check:docs
corepack pnpm@11.28.5 test:browser-smoke
corepack pnpm@11.28.5 test:ui-visual
```

**Report:** [Task 1 execution report](../report/task-01-integrate-direct-edit.md).

## References

1. <a id="ref-1"></a>[Merge Workstream](../../README.md)
