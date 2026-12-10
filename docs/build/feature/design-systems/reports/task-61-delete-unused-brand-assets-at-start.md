# Task 61 Report: Delete unused brand assets at start

Read this file to learn the result of Task 61, which deletes the unused asset bytes at each start of the Host (FR-098.d).

## Files changed

- `apps/host/src/modules/design-systems/brand-assets.store.ts`: `deleteUnused`.
- `packages/presentation/deck/src/deck-store.ts`: `brandAssetIds`.
- `apps/host/src/server.ts`: the deletion after `reconcileGenerations`.
- `e2e/design-system-asset-cleanup.test.mjs`: new.
- `package.json`: the script `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/design-system-asset-cleanup.test.mjs` with the long `TEMP` | 0 | `ℹ pass 1`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:local-foundation` | 0 | `ℹ pass 64`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The test does not measure the time of the scan of a large `decks.sqlite`.
