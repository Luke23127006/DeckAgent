# Task 54 Report: Add the deck start and placement data to the Browser

Read this file to learn the result of Task 54, which adds the deck list, the new error codes and the logo box of the sample to the Browser.

## Files changed

- `apps/web/src/api/client.ts`, `apps/web/src/text.ts`: the 2 new error codes and texts, the new text of `BRAND_ASSET_TOO_LARGE`.
- `apps/web/src/api/design-systems.ts`: `designSystemKeys.decks`, `readDeckStarts`.
- `apps/web/src/hooks/use-design-systems.ts`: `useDeckStarts`.
- `apps/web/src/components/design-sample.tsx`: the sample shows the logo only with a placement, in the box of BR-017.V8.
- `apps/web/tests/deck-starts.test.tsx`: new. `apps/web/tests/brand-assets.test.tsx`: the logo fixture has a placement.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/deck-starts.test.tsx tests/brand-assets.test.tsx` | 0 | `Tests  4 passed (4)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `543 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The counts are for one run. A flaky test can fail in a later run.
