# Task 98 Report: Propose the deck kind and the preferred layouts

Read this file to learn the result of Task 98, which adds the deck kind and the preferred layouts to a proposal.

## Files changed

- `packages/presentation/design/src/brand-reading.ts`, `contracts.ts`, `index.ts`: `LAYOUT_IDS`, `validLayoutIds`, the reading keys `layouts` and `uncovered`, `BrandReading.preferredLayouts` and `.uncoveredContent`, `DesignSystem.preferredLayouts`.
- `packages/contracts/src/design-systems.ts`, `design-system-validation.ts`: `deckKind` and `content` of the start, `deckKind` of the view, and the three keys of the proposal.
- `apps/host/src/modules/design-systems/design-systems.prompts.ts`, `design-systems.proposals.ts`, `design-systems.service.ts`: the content of the input, the sentence and the layout data of the instructions, and the save of `deckKind` and `preferredLayouts`.
- The proposal fixtures of `apps/web/tests/design-system-deck-start.test.tsx`, `design-system-review.test.tsx`, `design-system-setup.test.tsx`, `packages/contracts/tests/design-system-deck-start.test.mjs`, `design-system-setup.test.mjs`.
- Tests `packages/presentation/design/tests/preferred-layouts.test.mjs`, `apps/host/tests/design-system-content.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  181 passed (181)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- No model run shows that the model gives good `layouts` and `uncovered` for real content.
