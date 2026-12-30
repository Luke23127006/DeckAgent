# Merge Workstream

Read this file to understand the phase order, scope, and completion criteria for merge work.

## Owner-provided context

Read this section before planning or executing work in this workstream.
These definitions record the owner's corrections and apply across chat sessions.

| Term | Meaning in this workstream |
| --- | --- |
| V1 | The historical UI baseline shared by the two feature workstreams. It is not the current codebase. |
| V1-based Direct Editing | The feature branch kept the V1 UI and added editing functionality and controls. |
| V2 | The current codebase and UI at the start of this plan. It includes the teammate's icon, layout, and background changes. |
| V3 | The next UI target. Updating the integrated V2 UI to V3 is part of this plan. |
| Design System | Not yet built. Building it is outside this plan. The teammate's workstream name does not change that boundary. |

The required result is V3 with Direct Editing and checked product behavior.
V2 with Direct Editing is an intermediate result, not the final UI target.
The V3 UI update and Design System implementation are separate work.
Do not remove the V3 update because Design System implementation is outside scope.
Do not restore the V1 UI when importing Direct Editing.

The owner requires this order: integrate Direct Editing, update the UI to V3, fix defects, then run final acceptance checks.
Do not move the defect-fixing phase before the V3 UI update.

This plan records the starting state and intended results.
Use execution reports to establish progress. Plan text alone does not establish that V3 exists in code.
Update the recorded implementation state after checking a completed milestone.

## Goal and approach

Integrate the team's work into a consistent product for the graduation project.
Start by integrating Direct Editing from its V1-based branch into UI V2.
Preserve the V2 icons, layout, and background choices during integration.
Update the integrated UI from V2 to V3 while preserving Direct Editing.
Then fix behavior defects in the integrated V3 product.
Finish with acceptance checks across the integrated product.

Building a Design System is outside this workstream.

This file defines the abstract plan only.
It does not authorize task execution, commits, or pushes.
Write execution tasks when the owner requests a phase plan.
Use investigation results to define code changes before writing implementation tasks.

## Context and evidence

| Item | Evidence and meaning |
| --- | --- |
| Prototype | The owner reports that the prototype is complete. This does not establish that all behavior meets user needs. |
| Common starting point | The owner identifies UI V1 as the starting point for both workstreams. |
| Direct Editing | This workstream retains the V1 UI and adds editing controls. The local repository has `origin/feat/direct-edit` . Branch documents report Phase 1A and Phase 1B complete. Execution still needs to check that claim. |
| UI V2 | The current codebase contains the teammate's icon, layout, and background changes. V2 is the initial Direct Editing integration target. |
| UI V3 | The owner requires a further UI update after V2. The final integrated product must use V3. |
| Design System | The owner reports that the Design System itself is not built. UI V2 exists independently of that implementation. |
| Notion design images | The owner reports that design images exist in Notion. HTML source is not yet available. Identify the V3 design inputs with the owner before implementation. |
| Spec | The owner does not trust the spec as an acceptance baseline. Use it to find differences and propose changes. |

The workstreams have this relationship, according to the owner:

```text
UI V1
  +-- Design System workstream --> UI V2 visual changes
  |                               Design System not yet built
  +-- Direct Editing workstream -> UI V1 + editing functionality

Current codebase: UI V2
  -> integrate Direct Editing from the V1-based branch
  -> update the integrated UI to V3
  -> fix behavior defects in the integrated V3 product
  -> run final acceptance checks

Final target: UI V3 + Direct Editing + checked product behavior
Outside scope: build the Design System
```

The workstream name does not establish that a Design System exists.
UI V1, UI V2, and UI V3 identify application UI versions, not presentation themes.

**Inferred:** Adapting the V1-based editor controls to UI V2 may require limited UI changes.
Much of the editor implementation is new code on the feature branch.
This inference does not establish that integration is conflict-free.

The local branch comparison shows changes on both sides in `chat-screen.tsx` , `text.ts` , and `server.ts` .
The feature branch also moves contracts from `packages/host/contracts/` to `packages/contracts/` .
Check changes to those contracts on the current branch during integration.
These observations identify review points. They do not establish merge conflicts or runtime defects.
Refresh branch information and record commit hashes when execution starts.

## Phase order and completion criteria

The phase order below follows the owner's instruction to update the UI before fixing defects.
The completion criteria define the intended results, not results already achieved.

| Phase | Scope | Completion criteria |
| --- | --- | --- |
| 1. Integrate Direct Editing into UI V2 | Record the V2 baseline. Compare the source and target branches. Integrate the V1-based editor functionality into V2. Preserve the V2 visual changes. | Supported edits work in V2. Saved changes survive reload. Failed saves preserve the draft. Existing generation and preview flows still work. V2 visuals remain intact outside the required editor additions. Relevant checks pass. |
| 2. Update UI V2 to V3 | Identify the V3 design inputs. Update the integrated V2 screens and editor controls to V3. Define the interaction states that images do not specify. | Selected screens match the accepted V3 design and interaction states. Direct Editing still works. This phase does not require building a Design System or completing the defect backlog. |
| 3. Stabilize product behavior | Walk through the delivery flows in V3. Reproduce defects, trace their causes, and fix them in separate changes. Resolve behavior choices with the owner. | The selected delivery flows pass their acceptance checks in V3. No unresolved defect prevents those flows or causes data loss. Other defects have an explicit disposition. |
| 4. Check the integrated product | Run the delivery flows across the integrated V3 UI. Check persistence, recovery, and interaction between features. Review remaining limitations. | The final UI is V3 with Direct Editing. The accepted delivery scope passes. Required checks pass. Remaining limitations have evidence and owner acceptance. |

### Phase 1: Direct Editing into UI V2

Keep baseline checks within this phase. Do not require a full system audit before integration.
Record existing failures before changing product code.
Separate existing failures from integration regressions in the reports.

Identify the V2 target revision and the V1-based Direct Editing source revision before integration.
Adapt the editor controls to the V2 layout.
Preserve V2 icons, layout, and backgrounds while adding the controls that editing requires.
Do not replace V2 components with their V1 versions merely to import editing functionality.
Use the existing V2 UI components during integration.

Check saving, reload, failed saves, undo, redo, slide selection, and slide reordering.
Check interactions between manual editing and active AI runs.
Treat the branch's reported feature scope as a claim to check.
Do not add unfinished editor capabilities merely to make the branch appear complete.

### Phase 2: UI V2 to V3

Review V3 design inputs while Phase 1 proceeds.
Identify the images and screens that define V3 before writing implementation tasks.
Do not assume that a Notion image represents the implemented V2 UI or the accepted V3 target.
HTML source may help implementation, but images still need explicit interaction decisions.

Update the integrated V2 UI to the accepted V3 design.
Include the Direct Editing controls in the V3 UI update.
Define loading, error, disabled, and unsaved states for the affected interactions.
Keep presentation themes and user formatting behavior separate from application UI changes.
Preserve the Direct Editing integration from Phase 1.
Do not invent missing interactions and present them as owner decisions.
Continue work on other V3 screens when missing design inputs block a screen update.
Record existing defects for Phase 3 instead of starting a general defect-fixing pass during the UI update.

### Phase 3: Product behavior

Start the defect-fixing phase after the V3 UI update.
Reproduce findings from V2 on the integrated V3 revision before implementing fixes.

**Proposed delivery flow:** Open a workspace, create a deck, preview it, edit it, save it, and reopen it.
The owner accepts the delivery scope against the graduation requirements before final acceptance.

Prioritize data loss, blocked delivery flows, and failures without a recovery path.
Then address inconsistent behavior and usability problems within the selected scope.
Fix a defect at its cause rather than adding a UI workaround.
Refactor code when its structure causes a defect or prevents a reliable fix.

### Phase 4: Acceptance

Check the complete delivery flow on the integrated V3 revision with Direct Editing.
Include fresh data, existing saved data, failed operations, and reopening the application.
Use regression tests for reproduced defects and manual checks for interactions that tests do not cover.
Record skipped checks and the limits of each result.
Screenshot comparisons detect changes against a baseline. They do not establish that the design or behavior meets user needs.

## Behavior decisions and completion evidence

Keep observed behavior, expected behavior, and proposals separate.
The current implementation can contain defects. A difference from the spec is not sufficient evidence of a defect.

For each finding, record:

* The revision, setup, reproduction steps, and observed result.
* The expected result and its source.
* The affected delivery flow and user impact.
* The proposed change, alternatives, and their consequences when a product decision remains unresolved.
* The owner's decision when the finding requires a product decision.
* The check result after a fix and the remaining limitations.

Use independently written user scenarios to find gaps that the spec, code, and existing tests may share [[1]](#ref-1).
Use the Phase 3 plan to examine behavior, state, recovery, data integrity, and the other aspects [[2]](#ref-2).
Do not add Design System implementation to this scope.

An execution report must distinguish `Passed` , `Failed` , `Not run` , and `Blocked` checks.
A passing build, a clean merge, or a task marked complete is insufficient evidence of product completion.
The phase report must show the completion criteria and evidence for each criterion.
Record existing defects found during Phases 1 and 2 for Phase 3.
Fix regressions introduced by integration or the UI update within the phase that introduced them.
If an existing defect blocks a task, report the blocker. Do not silently change the phase order.
Continue independent work when a product decision blocks only part of a phase.

## Folder structure

```text
docs/active/merge/
  README.md
  phase-NN-topic/
    plan/
      README.md
      task-NN-topic.md
    report/
      README.md
      task-NN-topic.md
```

The tree shows the naming pattern for future phase folders and execution tasks.

| Path | Content |
| --- | --- |
| `README.md` | The abstract plan and completion criteria |
| `phase-NN-topic/` | One phase, with its number and topic |
| `phase-NN-topic/plan/README.md` | The phase goal, scope, task order, and completion criteria |
| `phase-NN-topic/plan/task-NN-topic.md` | One execution task |
| `phase-NN-topic/report/README.md` | An index of execution reports |
| `phase-NN-topic/report/task-NN-topic.md` | The result of the task with the same file name |

## Execution planning boundary

Create phase folders when the owner requests execution planning.
Each phase plan defines its inputs, exact changes, task order, checks, and report paths.
Write implementation tasks after evidence resolves the choices that those tasks require.
Create execution reports after task execution.
Do not create reports that imply execution before the work occurs.

## Execution records

The working tree contains V3 with Direct Editing and the three editor recovery fixes [[3]](#ref-3).
Phase 2 implements all three batches: navigation and composition, conversation cards, and deck and editor presentation.
The implementation keeps the horizontal filmstrip and existing editing operations.
It adds no Design System management or backend contract.

The required build, lint, format, documentation, web, deck-review, Direct Editing, browser smoke, and visual checks pass.
Chrome inspection covers light and dark layouts at 1440, 1280, 900, and 390px, plus reduced transparency and reduced motion.
The implementation addresses the independent review findings.

The baseline and migration runs had intermittent notes-only performance failures.
Isolated retries and later full Direct Editing runs passed with unchanged thresholds.
Phase 3 still needs to investigate this baseline instability.
The baseline workspace-selection smoke failure passed on retry and in later full suites.
The Phase 1 report records its initial failures and later smoke and visual test fixes.

| Record | File |
| --- | --- |
| Phase 1 migration task | [Task 1](phase-1/plan/task-01-integrate-direct-edit.md) |
| Phase 1 migration result | [Task 1 report](phase-1/report/task-01-integrate-direct-edit.md) |
| Phase 2 UI migration research and three batches | [Phase 2 UI Migration Research](phase-2/phase-2-ui-research.md) |
| Phase 2 instructions for the next session | [Phase 2 UI Migration Execution Guide](phase-2/phase-2-ui-execution.md) |
| Phase 3 plan: two tracks, oracles, feature areas, and completion criteria | [Phase 3 Plan](phase-3-stabilize/plan/README.md) |

## References

1. <a id="ref-1"></a>[Lessons Learned](../../../LESSONS.md)
2. <a id="ref-2"></a>[Phase 3 Plan: Stabilize Product Behavior](phase-3-stabilize/plan/README.md)
3. <a id="ref-3"></a>[Task 1 Report: Direct Editing Migration into V2](phase-1/report/task-01-integrate-direct-edit.md)
