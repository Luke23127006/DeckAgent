# Task 44 Report: Save the assets of a proposal

Read this file to learn the result of Task 44, which keeps the bytes of the logo and font files in `web.sqlite` and saves the assets of a proposal.

## Files changed

- `apps/host/src/db/settings.migrations.ts`: the table `brand_assets`, created on demand and checked.
- `apps/host/src/modules/design-systems/brand-assets.store.ts`: new, `SqliteBrandAssetStore` with `put` (INSERT OR IGNORE, ID from SHA-256) and `read`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: the options `assets` and `keptFiles`, `DESIGN_RULES_EMPTY` also needs no kept file (FR-099.d), `put` for each kept file, `withBrandAssets` on a valid reading, `brandAssets` in the proposal, the new `UNREAD_REASON` for a file with no use.
- `apps/host/src/modules/design-systems/design-systems.service.ts`: the saved payload has `proposal.brandAssets`.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: `GET /api/design-systems/assets/:assetId` with the headers of the plan. The route takes a `BrandAssetReader` interface (see Retries).
- `apps/host/src/modules/design-systems/design-systems.errors.ts`: `BRAND_ASSET_NOT_FOUND` (404).
- `apps/host/src/modules/design-systems/index.ts`, `apps/host/src/server.ts`: `StorageLayer.brandAssets` and the wiring.
- `e2e/design-system-save.test.mjs`: `setup` gives `f`, the new test `A saved design system keeps its fonts and logo, and the bytes stay after a delete`.
- `e2e/design-system-reading.test.mjs`: the helper `addUnusedLogo` sets `use: null` on `logo.svg`, and the new reason.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test --test-name-pattern="keeps its fonts" e2e/design-system-save.test.mjs` (on the old Host source) | 1 | `TypeError: Cannot read properties of undefined (reading 'map')` at `proposed.proposal.brandAssets` |
| `node --test e2e/design-system-save.test.mjs e2e/design-system-reading.test.mjs` | 0 | `ℹ tests 10`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | no `error TS` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ tests 57`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |

## STOPs and retries

- The implementation was written before the test run. The RED run put the Host source changes aside with `git stash` and ran the new test on the old build.
- `lint` gave `no-restricted-imports`: a module route must not import a store. The plan typed the fourth argument as `Pick<SqliteBrandAssetStore, 'read'>`. The route now declares `BrandAssetReader` with the same `read` method, and `server.ts` passes the store.

## What the commands do not prove

- No slide uses the fonts yet (Task 45), and the Browser does not show them (Tasks 46 and 47).
- `put` runs at the start of each reading, so a reading that the user does not save leaves its rows in `brand_assets`. The plan accepts this until a later revision.
