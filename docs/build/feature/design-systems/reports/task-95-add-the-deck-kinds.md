# Task 95 Report: Add the deck kinds

Read this file to learn the result of Task 95, which adds the deck kinds to the design systems and the Brief.

## Files changed

- `packages/presentation/design/src/contracts.ts`, `index.ts`: `DeckKind`, `deckKinds` with the outline parts, `DesignSystem.deckKind`.
- `packages/presentation/deck/src/brief.ts`, `brief-contracts.ts`, `packages/contracts/src/brief.ts`, `brief-validation.ts`: `deckKind` of the Brief.
- `apps/host/src/modules/deck/brief/brief-prompts.ts`: `catalog.deckKinds`, `deckKind` of each entry, and the two sentences.
- Test `apps/host/tests/deck-kinds.test.mjs`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `format-layout: 0 finding(s)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 155`, `fail 3` (EPERM, see STOP and retries) |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |

## STOP and retries

- In the last full run of `test:design-systems`, 3 tests failed with `EPERM` when they removed their temporary folder after a Chrome render: `brand-font-renderer.test.mjs`, `brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs`. Each one passes alone (`node --test <file>`: `fail 0`). Chrome kept a lock on its profile folder. The baseline run had no such failure.
- The steps ran as one batch with Tasks 86 to 102. The code came before the new test, so the run that fails before the code (Step 2) did not occur. The commands of the table ran on the code of all the tasks of the batch.

## What the commands do not prove

- No model run shows that the model sets `deckKind` from the answer, or plans the outline parts.
