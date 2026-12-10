# Task 49 Report: Add the logo placement and deck start contracts

Read this file to learn the result of Task 49, which adds the logo placement and the deck start to the Host contracts.

## Files changed

- `packages/contracts/src/design-systems.ts`: `LogoCorner`, `LogoSize`, `LogoPlacement`, `BrandAssetView.placement`, `DesignSystemProposalStart.deck`, the three proposal fields, `DesignSystemSaveBody.logoPlacement`, `DeckStartView`, `DeckStartList`.
- `packages/contracts/src/design-system-validation.ts`: `logoPlacementSchema`, the changed schemas, `deckStartListSchema`, `decodeDeckStartList`.
- `packages/contracts/src/index.ts`: the new exports.
- `packages/contracts/tests/design-system-deck-start.test.mjs`: new.
- `packages/contracts/tests/design-system-setup.test.mjs`, `apps/web/tests/design-system-review.test.tsx`, `apps/web/tests/design-system-setup.test.tsx`: the proposal fixtures get `deck`, `logoPlacementFrom` and `logoPlacementFile`.
- `package.json`: `test:design-systems` runs the 6 new Revision 7 test files.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `ℹ pass 53`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

Step 3 (retry 1): `tsc` refused the optional fields with `exactOptionalPropertyTypes`. The fix uses `.exactOptional()` for `placement`, `deck` and `logoPlacement`.

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
