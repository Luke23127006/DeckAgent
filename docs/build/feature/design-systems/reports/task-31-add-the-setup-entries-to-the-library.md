# Task 31 Report: Add the setup entries to the library

Read this file to learn the result of Task 31 (the setup entries of the library) and the full check of Revision 4.

## Files changed

- `apps/web/src/pages/design-systems/design-systems-page.tsx`: the state `setup`, the button `New design system`, the menu on each card, and `DesignSystemSetup` as the body of the dialog while `setup` has a value.
- `apps/web/src/text.ts`: `newDesignSystem`, `newFrom` and `edit` in `designSystemsText`.
- `apps/web/tests/design-systems-library.test.tsx`: the line that Step 1 names, and the new test.

## Decisions that the task did not contain

1. **The button `New design system` is not shown when the list has no design system with the ID `deckagent-neutral`.** The Host always returns it.
2. **`CardMenu` takes the optional `onEdit` and `onDelete`.** A built-in card has only `New from this`. A custom card has `Edit`, `New from this` and `Delete`, in this order.
3. **The icons are `Plus`, `Pencil` and `Copy` of `lucide-react`.** The task names no icons.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run --configLoader native tests/design-systems-library.test.tsx` (Step 2) | 1 | `Tests 2 failed \| 1 passed (3)`, and `Unable to find an accessible element with the role "button" and name "Actions: DeckAgent Neutral"` |
| The same command, after Step 3 | 0 | `Tests 3 passed (3)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web`, run 1 | 1 | `Tests 2 failed \| 145 passed (147)`: `AppRoutes renders shell routes and shows missing chat notice` (5341 ms) and `opens the keyboard shortcuts from the Settings menu with each key and what it does`. Both: `Test timed out in 5000ms`. |
| `corepack pnpm@11.28.5 test:web`, run 2 | 0 | `Tests 147 passed (147)` |
| `corepack pnpm@11.28.5 check:ui-style`, `lint`, `check:boundaries`, `format:check` | 0 | — |

## Fail counts after Revision 4

Each command ran in the background with a log file and with `TEMP` and `TMP` set to the long path. Free memory was 4.4 GB of 15.7 GB. Edge was not running.

| Command | Fail count | Count before Revision 4 |
| --- | --- | --- |
| `test:design-systems` | 0 (34 tests) | 0 |
| `test:local-foundation` | 0 (64 tests) | 0 |
| `test:local-web` | 0 (17 tests) | 0 |
| `test:direct-edit` | 0 (31 tests) | 0 |
| `test:deck-review` | 0 (28 tests) | 8 |
| `test:generation-publication` | 0 (72 tests) | 7 |
| `test:layouts` | 0 (10 tests) | 2 |
| `test:web` | exit 0 (147 tests) | exit 0 |

The counts of `test:deck-review`, `test:generation-publication` and `test:layouts` are lower than before Revision 4. Task 26 changed `apps/host/tests/fixtures/fake-opencode.mjs` to end with `process.exitCode = 0`, and the crash `3221226505` of the fake no longer occurs. The commands do not prove that this change is the only cause.

## STOP and retries

- Step 4: run 1 of `test:web` had two time-outs of 5000 ms. The agent did not change a test or a limit. Run 2 passed. For the causes, see the report of Task 29.

## What the commands do not prove

- `test:web` is not stable on this computer when it has little free memory or when other applications use the CPU. Runs of Tasks 29 and 31 failed in 2 of 9 runs, on the tests that start the whole route tree.
- No test opens the setup through the route of the whole application. `test:ui-visual` was not run, so the look of the library and of the setup is not compared with `B-library.png`, `C-start-from.png` to `G-name-and-save.png`.
- No test saves a design system through the Browser and the Host together.
