# Task 68 Report: Propose and save the frame

Read this file to learn the result of Task 68, which puts the slide frame in the proposal, removes it on request and saves it.

## Files changed

- `packages/contracts/src/design-systems.ts`: `frame`, `frameFrom` and `frameFile` of `DesignSystemProposal`. `frame` of `DeckStartView`.
- `packages/contracts/src/design-system-validation.ts`: `frameListSchema` (0 to 12 shapes) in the proposal schema and the deck start schema.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: the frame of a reading (`proposalFrame`), the not used items of the frame after the other items, `removeFrame`, and the frame of a deck start.
- `apps/host/src/modules/design-systems/design-systems.service.ts`: the save payload has `frame` only when the frame is not empty.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: `DELETE /api/design-systems/proposals/:requestId/frame`.
- `apps/host/src/modules/design-systems/deck-starts.ts`: `frame: design.frame ?? []`.
- `packages/contracts/tests/design-system-deck-start.test.mjs`, `packages/contracts/tests/design-system-setup.test.mjs`: the fixtures get the new keys.
- `e2e/design-system-frame.test.mjs`: new. The imports, `neutral`, `empty`, `setup` and `uploadFile` come from `e2e/design-system-save.test.mjs` without change.
- `package.json`: the test added to `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| Step 2: `build && node --test e2e/design-system-frame.test.mjs` | 1 | `ℹ fail 3` (as expected) |
| `node --test e2e/design-system-frame.test.mjs` | 0 | `ℹ pass 3`, `ℹ fail 0`, after the retry below |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 103`, `ℹ fail 0` (the baseline is 0) |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format`, then `format:check` | 0 | `No fixes applied` |

## STOP and retries

- Step 5, the test `The review removes the frame, and the save stores no frame`: `missing.data.code` was `undefined`. The Host gives the error as `{ error: { code } }`, as the other e2e tests read it (`response.data.error.code`). The test now reads `missing.data.error.code`, and the task file has the same change. The expected code `DESIGN_PROPOSAL_NOT_FOUND` and the status 404 did not change.

## What the commands do not prove

- `test:web` did not run. The browser fixtures of proposals and deck starts do not have the new keys yet, so the browser decoders refuse them until Task 71 changes the fixtures.
- No real model ran. The fake reading leaves the theme of DeckAgent Neutral, so the contrast check used its text colour.
