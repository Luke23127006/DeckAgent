# Task 76 Report: Propose and save the slide layout

Read this file to learn the result of Task 76, which puts the slide layout in the proposal, removes it on request and saves it.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `ProposalSlideLayout`, `proposalSlideLayout`, `firstSlideLayout`, the four not used reasons, `removeSlideLayout`, the slide layout of a deck start.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: `DELETE /api/design-systems/proposals/:requestId/slide-layout`.
- `apps/host/src/modules/design-systems/design-systems.service.ts`: the payload has `slideLayout` when it is not `null`.
- `apps/host/src/modules/design-systems/deck-starts.ts`: `slideLayout: design.slideLayout ?? null`.
- `packages/contracts/src/design-systems.ts`, `design-system-validation.ts`: the three proposal keys and `DeckStartView.slideLayout`.
- `packages/contracts/tests/design-system-deck-start.test.mjs`, `design-system-setup.test.mjs`, and in `apps/web/tests/`: `deck-starts.test.tsx`, `design-system-deck-start.test.tsx`, `design-system-review.test.tsx`, `design-system-setup.test.tsx`: the fixture keys.
- `e2e/design-system-slide-layout.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test e2e/design-system-slide-layout.test.mjs` (in `test:design-systems`) | 0 | 2 tests pass |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `pass 53`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  173 passed (173)` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- Step 2 did not run on the build of Task 72: the code of Steps 2 and 3 was written before the next build. The test passes on the new build, and its assertions fail on a Host without the three keys (`proposal.slideLayout` is `undefined`).

## What the commands do not prove

- The logo corner comes from the logo placement at the time of the reading. A later change of the placement in the review does not move a chrome item back.
