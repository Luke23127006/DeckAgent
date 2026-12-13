# Task 115 Report: Divide the setup component

Read this file to learn the result of Task 115, which moves the parts of `design-system-setup.tsx` into page components with one responsibility each.

## Files changed

The task moves each symbol with the table of the task. `design-system-setup.tsx` keeps `SetupStart`, `Step`, `Stage`, `Ended` and `DesignSystemSetup`, and exports `SetupStart` and `DesignSystemSetup` as before.

| File | Lines | Symbols |
| --- | --- | --- |
| `design-system-setup.tsx` | 412 | `SetupStart`, `Step`, `Stage`, `Ended`, `DesignSystemSetup` |
| `components/setup-classes.ts` | 4 | `field`, `panel` |
| `components/deck-choices.tsx` | 64 | `changedDate`, `DeckChoices` |
| `components/logo-placement-fields.tsx` | 104 | `PlacementChoice`, `chosenPlacement`, `withPlacement`, `corners`, `sizes`, `LogoPlacementFields` |
| `components/setup-footer.tsx` | 35 | `FooterSlot`, `SetupFooter` |
| `components/proposal-body.tsx` | 237 | `pixelRoles`, `ProposalBody` |
| `components/review-step.tsx` | 97 | `ReviewStep` |
| `components/save-step.tsx` | 100 | `SaveStep` |

A symbol has `export` in its new file only when another file imports it. No file of `components/` imports from `design-system-setup.tsx`.

## Test cases

No test changes.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `git grep` 1 of Step 2 | 1 | no line |
| `git grep` 2 of Step 2 | 1 | no line |
| Count of the moved code lines, with `export ` removed, without the import lines | 0 | no line is missing, and no line is new |
| `corepack pnpm@11.28.5 build` | 2, then 0 | first `TS6133`: an unused import of `text` in `setup-classes.ts` and `setup-footer.tsx`. Then no error |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `Fixed 3 files` (the import lines), then `No fixes applied` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `50 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  177 passed (177)`, the same N as in the report of Task 112 |

## STOP and retries

none

## What the commands do not prove

- No test compares the screen before and after the task. Task 116 runs `test:ui-visual`.
