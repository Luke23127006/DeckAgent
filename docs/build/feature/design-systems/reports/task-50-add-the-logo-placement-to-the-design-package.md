# Task 50 Report: Add the logo placement to the design package

Read this file to learn the result of Task 50, which adds the logo placement to the brand reading and the design catalog.

## Files changed

- `packages/presentation/design/src/contracts.ts`: `LogoPlacement`, `BrandAsset.placement`, `BrandReading.logoPlacementFrom` and `logoPlacementFile`.
- `packages/presentation/design/src/brand-reading.ts`: `validPlacement`, the `logo` key of a reading, `readLogoPlacement`, the `logo` parameter of `withBrandAssets`.
- `packages/presentation/design/src/index.ts`: the exports, and `validBrandAssets` keeps a valid placement of a logo.
- `packages/presentation/design/tests/logo-placement.test.mjs`: new.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test "packages/presentation/design/tests/*.test.mjs"` | 0 | `ℹ pass 24`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
