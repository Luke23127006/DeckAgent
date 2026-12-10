# Task 55 Report: Show the deck start and the logo placement

Read this file to learn the result of Task 55, which shows the decks in the start step and the logo corner and size in the review, and runs the Revision 7 checks.

## Files changed

- `apps/web/src/pages/design-systems/design-system-setup.tsx`: `DeckChoices`, `LogoPlacementFields`, `chosenPlacement`, `withPlacement`. The start, the review and the save use the deck and the placement.
- `apps/web/src/text.ts`: the texts of the deck start and the placement.
- `apps/web/tests/design-system-deck-start.test.tsx`: new.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/design-system-deck-start.test.tsx` | 0 | `Tests  2 passed (2)` |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests  166 passed (166)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `ℹ pass 16`, `ℹ fail 0` |
| `test:deck-review`, `test:generation-publication`, `test:local-foundation` | 0 | `ℹ pass 28`, `ℹ pass 72`, `ℹ pass 64`, `ℹ fail 0` each |
| `node --test` of the contracts, HTML, PPTX and `e2e/http-edge.test.mjs` | 0 | `ℹ pass 89`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

Step 3 (retry 1): `tsc` refused `{ corner: undefined }` for `PlacementChoice` with `exactOptionalPropertyTypes`. The fix adds `| undefined` to the two fields.

## What the commands do not prove

The tests do not check the look of the deck list and the placement fields. `test:ui-visual` has no baseline of these screens.
