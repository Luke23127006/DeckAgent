# Task 96 Report: Add the ten built-in design systems

Read this file to learn the result of Task 96, which adds the ten built-in design systems of the deck kinds.

## Files changed

- Create `packages/presentation/design/src/built-in-design-systems.ts`: `kindDesignSystems` from the data of the task. The font and size roles are the values of DeckAgent Neutral in the constant `sharedRoles`, because an import of `system` from `index.ts` makes an import cycle.
- `packages/presentation/design/src/index.ts`: `builtInDesignCatalog` is DeckAgent Neutral, then `kindDesignSystems`.
- The tests of the table `One built-in`: `apps/host/tests/design-systems.test.mjs`, `outline-slide-kinds.test.mjs`, `e2e/design-systems-http.test.mjs`, and also `e2e/design-systems-brief.test.mjs`. `packages/presentation/design/tests/slide-frame-data.test.mjs` and `slide-layout-data.test.mjs` find a design system by its id, not by its index.
- Test `packages/presentation/design/tests/built-in-design-systems.test.mjs`.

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

- The commands do not show the ten design systems on a real deck.
- The fonts stay `system-ui, sans-serif` until Task 103 and a later revision.
