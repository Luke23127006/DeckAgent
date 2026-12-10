# Task 62 Report: Remove assets in the review

Read this file to learn the result of Task 62, which adds the remove buttons to the review and runs the Revision 8 checks (FR-096.f).

## Files changed

- `apps/web/src/api/design-systems.ts`: `removeProposalAsset`.
- `apps/web/src/hooks/use-design-systems.ts`: `useRemoveProposalAsset`.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: the remove button of each item of `Logo and fonts` in the review, and the error line.
- `apps/web/src/text.ts`: `removeAsset`.
- `apps/web/tests/design-system-review.test.tsx`: 1 new test.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/design-system-review.test.tsx` | 0 | `Tests  6 passed (6)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## Revision 8 checks

All commands ran with the long `TEMP` and `TMP`.

| Command | Fail count before | Fail count after |
| --- | --- | --- |
| `test:deck-review` | 0 | 0 (`ℹ pass 28`) |
| `test:generation-publication` | 0 | 0 (`ℹ pass 72`) |
| `test:layouts` | 0 | 0 (`ℹ pass 10`) |
| `test:local-foundation` | 0 | 0 (`ℹ pass 64`) |
| `test:local-web` | 0 | 0 (`ℹ pass 17`) |
| `test:direct-edit` | 0 | 0 (`ℹ pass 31`) |
| `test:design-systems` | 7 (new tests only) | 0 (`ℹ pass 90`) |
| `test:web` | 1 (timeout) | 0 (`Tests  167 passed (167)`) |
| `test:ui-visual` | 0 | 0 (`ℹ pass 16`) |
| `node --test` of the packages and `e2e/http-edge.test.mjs` | 1 (new test only) | 0 (`ℹ pass 117`) |

## STOP and retry

Step 2 (retry 1): the test of the plan gave a logo with a placement and `logoPlacementFrom: null`. The contract refuses this pair, so the page stayed at `Reading your brand rules`. The test now gives `logoPlacementFrom: 'words'` in the two proposals. The expectations did not change.

## What the commands do not prove

The visual look of the remove button has no baseline in `test:ui-visual`.
