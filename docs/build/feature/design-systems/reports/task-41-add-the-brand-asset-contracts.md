# Task 41 Report: Add the brand asset contracts

Read this file to learn the result of Task 41, which adds the contracts of the brand assets and of the use of a brand file.

## Files changed

- `packages/contracts/src/design-systems.ts`: `BrandFileUse`, `BrandFileKind`, `BrandAssetView`, `BrandFileUseBody`. `BrandFileView` has `kind` and `use`. `DesignSystemView.brandAssets` is `readonly BrandAssetView[]`. `DesignSystemProposal` has `brandAssets`.
- `packages/contracts/src/design-system-validation.ts`: the asset schema, `brandAssetsSchema` (at most one logo and one font for each role), the rules of `kind` and `use` of a brand file, `decodeBrandFileUseBody`.
- `packages/contracts/src/brief.ts`, `brief-validation.ts`: the design snapshot uses `BrandAssetView[]` and `brandAssetsSchema`.
- `packages/contracts/src/index.ts`: the new exports.
- `packages/contracts/tests/design-system-setup.test.mjs`: the fixtures have the new fields, and 3 new tests.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/contracts/tests/design-system-setup.test.mjs` (before the build) | 1 | `SyntaxError: The requested module '../lib/index.js' does not provide an export named 'decodeBrandFileUseBody'` |
| `corepack pnpm@11.28.5 build` | 1 | Fails only in `apps/host/src/`: `brief-workflow.ts`, `deck.service.ts`, `brand-files.store.ts`, `design-systems.proposals.ts`, `design-systems.service.ts`, `server.ts` |
| `npx tsc -b packages/contracts && node scripts/build-workspace.mjs && node --test "packages/contracts/tests/*.test.mjs"` | 0 | `ℹ tests 48`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |

## STOPs and retries

- The source changes were written while the Task 40 baseline ran, before the failing test. The first test run used the build of the old source, so it still shows the failure.
- `format:check` gave `layout-between-declarations` at line 214 of the test. One blank line fixed it.

## What the commands do not prove

- The Host and the Browser do not build until Tasks 42 to 46 add the new fields.
- The deck package keeps its own design snapshot type with `brandAssets: string[]`. Task 42 changes the design package, and the build shows the rest.
