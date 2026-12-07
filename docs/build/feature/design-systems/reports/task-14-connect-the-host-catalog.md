# Task 14 Report: Connect the Host catalog

Read this file to learn the result of Task 14, which gave the live design system catalog to the deck brief path of the Host.

## Files changed

- `apps/host/src/server.ts`: `StorageLayer.designSystems: DesignSystemService` replaces `designSystemStore`. `openStorageLayer` declares `let designSystems: DesignSystemService | undefined` before `createDeckStore` and gives the provider `designCatalog`, which throws `StorageError('STORAGE_CORRUPT')` before the service exists. The service is created where the store was created, and a guard after the `try` block makes sure that it exists. `createRuntimeLayer` uses `storage.designSystems`, so `createHostOptions` reads the same service through `runtime.designSystems`. The open order of the databases did not change.
- `apps/host/src/modules/deck/deck-store.ts`: required `DeckStoreDependencies.designCatalog`, given to `new DeckStore`.
- `apps/host/src/modules/deck/brief/brief-prompts.ts`: `buildDeckWorkflowContext(..., catalog)`. The context catalog has only `id`, `version` and `name` of each design system. Prompt version `b04-interview-v5` in the context and in the first instruction line. New instruction about `designSystemMatch` and `selectedAnswers`.
- `apps/host/src/modules/deck/brief/brief-workflow.ts`: `interview` gives `this.catalog()` to `interviewState`.
- `apps/host/src/modules/deck/brief/deck-run-plan.ts`: `createDeckRunPlan` reads the catalog once. New private function `withoutStaleDesignSystem`. It runs when the Brief is not locked and the action is not `restore`. Each `interviewState`, `skipInterview` and `buildDeckWorkflowContext` call gets the catalog. `commitProposal` uses `deps.briefs.catalog()`.
- `apps/host/src/modules/deck/brief/deck-run-tools.ts`: `createDeckImageReview` gives `decks.designCatalog()` to `skipInterview`. `executeStageBrief` gives `briefs.catalog()` to `interviewState`. `executeStageOutline` has a new last parameter `catalog: DesignCatalog`.
- `apps/host/tests/fixtures/fake-opencode.mjs`: option `forbiddenPromptText`.
- `package.json`: `e2e/design-systems-brief.test.mjs` added to `test:design-systems`.
- `e2e/design-systems-brief.test.mjs`: new test `A deleted design system keeps the Brief readable and the interview asks again`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test e2e/design-systems-brief.test.mjs` (Step 2) | 1 | `ℹ fail 1`: `PUT /brief` gave `400`, expected `200` |
| `git grep -n -A3 -E "interviewState\(\|skipInterview\(" -- apps/host/src` | 0 | each call has `catalog`, `this.catalog()`, `briefs.catalog()`, `deps.briefs.catalog()` or `decks.designCatalog()` |
| `corepack pnpm@11.28.5 build && node --test e2e/design-systems-brief.test.mjs` | 0 | `ℹ pass 1`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 17`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | `ℹ pass 28`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:local-foundation` | 1 | `ℹ pass 60`, `ℹ fail 4`. The same four names as the report of Task 4 |
| `corepack pnpm@11.28.5 test:local-web` | 1 | `ℹ pass 16`, `ℹ fail 1`: `SettingsService persists preferences, maps stale writes to 409, and filters lastSelection by selectability`, the same failure as the report of Task 7 |
| `corepack pnpm@11.28.5 test:deck-review` | 1 | `ℹ pass 19`, `ℹ fail 9` (expected) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` (after `biome format --write` on `deck-run-plan.ts`) | 0 | `format-layout: 0 finding(s)`, `No fixes applied` |

## Items from decision tables

none

## STOP and retry

- Step 3, first `build`: `TS2304: Cannot find name 'catalog'` in `commitProposal`, which is a separate function. The call uses `deps.briefs.catalog()`. The second `build` passed.
- Step 3, `executeStageOutline` has no `BriefWorkflow`. The plan asks for a catalog in each call, so the function got the parameter `catalog`. The caller gives `options.briefs.catalog()`.
- Step 3, `createDeckImageReview` has no `BriefWorkflow`. It uses `decks.designCatalog()`, which gives the same catalog.
- Step 4, `format:check`: Biome wrapped long lines in `deck-run-plan.ts`. `biome format --write` ran on that file only. The e2e test passed again after the change.

## What the commands do not prove

- `createDeckRunPlan` already rejects a locked Brief with `BRIEF_LOCKED`, so the condition `snapshot.locked` never removes a design system in practice. It stays as a guard.
- No test covers a restore of an Outline whose Brief uses a deleted design system. The plan expects `DESIGN_SYSTEM_NOT_FOUND` when that Brief is saved.
- No test runs a real model with the new instruction. The fake model only proves that the context does not contain the deleted ID.
