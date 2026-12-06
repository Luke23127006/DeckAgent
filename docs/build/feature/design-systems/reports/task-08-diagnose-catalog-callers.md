# Task 8 Report: Diagnose the catalog callers

Read this file to learn the result of Task 8, which recorded each caller in the deck brief path that must get the Host catalog.

## Files changed

- `packages/presentation/design/src/index.ts`: changed in Step 2 and restored in Step 3 (`cmp -s` exit code 0). No change stays.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `git grep -n -E "\b(validateBriefDraft\|interviewState\|skipInterview\|resolveDesign\|listDesignSystems)\(" -- apps/host/src packages/presentation/deck/src packages/presentation/html/src` | 0 | 25 lines |
| `cp packages/presentation/design/src/index.ts /tmp/deckagent-task-08-index.ts` | 0 | |
| `corepack pnpm@11.28.5 exec tsc -b` (without the default catalog) | 2 | 3 lines with `error TS` |
| `cp /tmp/deckagent-task-08-index.ts packages/presentation/design/src/index.ts && cmp -s ...` | 0 | restored |
| `corepack pnpm@11.28.5 build` | 0 | |
| `git grep -n -E "new BriefStorage\(\|new DeckStore\(\|createDeckStore\(\|new DeckService\(" -- apps/host/src packages/presentation/deck/src` | 0 | 5 lines |
| `git grep -n -E "Which Design System\|designSystemNames\|catalog: \{ designSystems" -- apps/host/src apps/web/src packages/presentation/deck/src` | 0 | 4 lines |

## Callers

The table leaves out the three declaration lines (`brief-store.ts:10`, `interview.ts:24`, `interview.ts:97`). They are not calls.

| File | Containing symbol | Called function | Layer |
| --- | --- | --- | --- |
| `apps/host/src/modules/deck/brief/brief-prompts.ts` | `buildDeckWorkflowContext` | `listDesignSystems` | `Host` |
| `apps/host/src/modules/deck/brief/brief-prompts.ts` | `buildDeckWorkflowContext` | `interviewState` | `Host` |
| `apps/host/src/modules/deck/brief/brief-workflow.ts` | `BriefWorkflow.interview` | `interviewState` | `Host` |
| `apps/host/src/modules/deck/brief/brief-workflow.ts` | `BriefWorkflow.save` | `validateBriefDraft` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-plan.ts` | `createDeckRunPlan` | `validateBriefDraft` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-plan.ts` | `createDeckRunPlan` | `interviewState`, `skipInterview` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-plan.ts` | `createDeckRunPlan` (method `finalize` of the returned object) | `interviewState` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-plan.ts` | `commitProposal` | `interviewState` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-tools.ts` | `createDeckImageReview` | `skipInterview` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-tools.ts` | `executeStageBrief` | `validateBriefDraft` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-tools.ts` | `executeStageBrief` | `interviewState` | `Host` |
| `apps/host/src/modules/deck/brief/deck-run-tools.ts` | `executeStageOutline` | `interviewState` | `Host` |
| `packages/presentation/deck/src/brief-store.ts` | `validateBriefDraft` | `resolveDesign` | `Package` |
| `packages/presentation/deck/src/brief-store.ts` | `BriefStorage.save` | `validateBriefDraft` | `Package` |
| `packages/presentation/deck/src/brief-store.ts` | `BriefStorage.save` | `resolveDesign` | `Package` |
| `packages/presentation/deck/src/brief-store.ts` | `BriefStorage.decode` | `validateBriefDraft` | `Package` |
| `packages/presentation/deck/src/deck-generation.ts` | `GenerationWorkflow.confirmGeneration` | `interviewState` | `Package` |
| `packages/presentation/deck/src/image-store.ts` | `PreparedImageStore.reserveImageSearch` | `validateBriefDraft` | `Package` |
| `packages/presentation/deck/src/interview.ts` | `interviewState` | `validateBriefDraft` | `Package` |
| `packages/presentation/deck/src/interview.ts` | `skipInterview` | `validateBriefDraft` | `Package` |
| `packages/presentation/deck/src/interview.ts` | `skipInterview` | `interviewState` | `Package` |
| `packages/presentation/deck/src/interview.ts` | `skipInterview` | `validateBriefDraft` | `Package` |

## Compile errors

| File | Line text | Containing symbol |
| --- | --- | --- |
| `packages/presentation/deck/src/brief-store.ts` | `packages/presentation/deck/src/brief-store.ts(26,7): error TS2554: Expected 2 arguments, but got 1.` | `validateBriefDraft` |
| `packages/presentation/deck/src/brief-store.ts` | `packages/presentation/deck/src/brief-store.ts(104,11): error TS2554: Expected 2 arguments, but got 1.` | `BriefStorage.save` |
| `apps/host/src/modules/deck/brief/brief-prompts.ts` | `apps/host/src/modules/deck/brief/brief-prompts.ts(35,31): error TS2554: Expected 1 arguments, but got 0.` | `buildDeckWorkflowContext` |

`tsc -b` stops at the first project that has errors. The table can miss errors in projects that the build did not reach after `@deckagent/deck`.

## Constructions

| File | Created object | Containing function | When |
| --- | --- | --- | --- |
| `apps/host/src/modules/deck/deck-store.ts` | `DeckStore` | `createDeckStore` (only `openStorageLayer` calls it) | `startup` |
| `apps/host/src/server.ts` | `DeckStore`, through `createDeckStore` | `openStorageLayer` | `startup` |
| `apps/host/src/server.ts` | `DeckService` | `createHostOptions` | `startup` |
| `packages/presentation/deck/src/deck-store.ts` | `BriefStorage` | `DeckStore` constructor | `startup` |

The declaration line `apps/host/src/modules/deck/deck-store.ts:20` (`export function createDeckStore`) is not a construction. The table leaves it out.

## Name displays

| File | Line text | Shows to |
| --- | --- | --- |
| `apps/host/src/modules/deck/brief/brief-prompts.ts` | `catalog: { designSystems: listDesignSystems(), templates: listTemplates('html') },` | `model` |
| `apps/web/src/components/brief-details.tsx` | `text.designSystemNames[design.designSystem.id] ?? design.designSystem.id,` | `user` |
| `apps/web/src/text.ts` | `designSystemNames: { 'deckagent-neutral': 'DeckAgent Neutral' } as Readonly<Record<string, string>>,` | `user` |
| `packages/presentation/deck/src/interview.ts` | `['design-system', 'Which Design System do you want to use?', ['DeckAgent Neutral']],` | `model` |

## Open items

none

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- The search finds direct calls only. A call through a variable or a re-export with another name is not in the tables.
- `BriefStorage` lives for the full process, so a catalog that it reads at startup becomes old when the user deletes a design system. Revision 2 must give the catalog for each operation, or read it from `DesignSystemService` on each call.
- `apps/web/src/text.ts` shows the name of a custom design system as its ID, because `designSystemNames` contains only `deckagent-neutral`.
