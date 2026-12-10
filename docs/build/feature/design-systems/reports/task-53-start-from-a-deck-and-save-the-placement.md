# Task 53 Report: Start from a deck and save the placement

Read this file to learn the result of Task 53, which lets a setup start from a deck, keeps the logo limit at 256 KiB and saves the logo placement.

## Files changed

- `apps/host/src/modules/design-systems/brand-files.store.ts`: `LOGO_MAX_BYTES`, the limit by kind.
- `apps/host/src/modules/design-systems/design-systems.errors.ts`: `DESIGN_LOGO_PLACEMENT_MISSING`, `DESIGN_START_DECK_NOT_FOUND`.
- `apps/host/src/modules/design-systems/design-systems.prompts.ts`: the instruction about the `logo` key.
- `apps/host/src/modules/design-systems/deck-starts.ts`: new, `deckStarts`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`, `design-systems.service.ts`, `design-systems.routes.ts`, `index.ts`, `apps/host/src/server.ts`: the deck start, `GET /api/design-systems/decks`, the placement in the save.
- `e2e/design-system-deck-start.test.mjs`: new. `e2e/design-system-save.test.mjs`: the save of a logo gives `logoPlacement`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/design-system-deck-start.test.mjs e2e/design-system-save.test.mjs` with the long `TEMP` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` with the long `TEMP` | 0 | `ℹ pass 78`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:local-web` | 0 | `ℹ pass 17`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

Step 4 (retry 1): the test expected the title `null` for the deck chat. The Host gives a chat the title of its first user message, here `Generate the explicitly confirmed Outline.`. The test now expects that title. The theme value `#123456` of the deck was correct.
Step 5 (retry 1): `lint` found the unused variable `f` in the new e2e test. The fix removes it.

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
