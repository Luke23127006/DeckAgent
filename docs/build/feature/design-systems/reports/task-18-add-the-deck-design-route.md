# Task 18 Report: Add the Host route of the deck design

Read this file to learn the result of Task 18, which added the contract and the route `PUT /api/sessions/:sessionId/deck/design-system`.

## Files changed

- `packages/contracts/src/deck-design-validation.ts` (new): `decodeDesignChangeRequest` and `decodeDesignChangeResult`, with Zod strict objects.
- `packages/contracts/src/deck.ts`: `DeckSnapshot.design`, `DesignChangeRequest`, `ReplacedThemeValue`, `DesignChangeResult`.
- `packages/contracts/src/deck-validation.ts`: `decodeDeckSnapshot` decodes `design` with `isDesignSnapshot`, the check of `generation.design`. A snapshot without `design` stays valid.
- `packages/contracts/src/index.ts`: exports the two decoders and the two types.
- `apps/host/src/modules/deck/deck.errors.ts`: `DESIGN_CHANGE_UNAVAILABLE` and `DESIGN_SYSTEM_UNCHANGED` give 409. `DESIGN_SYSTEM_NOT_FOUND` from `DeckError` gives 404.
- `apps/host/src/modules/deck/deck.service.ts`: `changeDesignSystem`.
- `apps/host/src/modules/deck/deck.routes.ts`: the `PUT` route after `PATCH /api/sessions/:sessionId/deck`.
- `package.json`: `test:design-systems` runs `e2e/deck-design-change.test.mjs`.
- `packages/contracts/tests/validation.test.mjs`: the new test and the source FR-093.d and FR-093.g.
- `e2e/deck-design-change.test.mjs` (new): the HTTP test.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/contracts/tests/validation.test.mjs e2e/deck-design-change.test.mjs` (Step 3) | 1 | `does not provide an export named 'decodeDesignChangeRequest'`, and the Host test `404 !== 200` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `node --test packages/contracts/tests/validation.test.mjs e2e/deck-design-change.test.mjs` (Step 6) | 0 | `ℹ tests 33`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` (long `TEMP`) | 0 | `ℹ tests 21`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` (long `TEMP`) | 0 | `ℹ tests 31`, `ℹ fail 0` |
| `lint`, `check:boundaries` | 0 | no finding |
| `format:check` (first run) | 1 | `deck-validation.ts` and `validation.test.mjs`. `biome format --write` fixed them |
| `format:check` (second run) | 0 | no finding |

The agent also ran the other suites of the table of Task 16 after this task. `test:layouts` gave `ℹ fail 2`, `test:deck-review` `ℹ fail 9`, `test:generation-publication` `ℹ fail 7`, `test:local-web` and `test:local-foundation` `ℹ fail 0`. These counts are the counts of Task 16.

## STOP and retry

- Step 1: the test of the plan uses `deck = { outlineId: null, version: 5, slides: [] }`. `decodeDeckSnapshot` refuses a deck of version 1 or more without an Outline and without slides, so the first `deepEqual` cannot pass. The agent changed only this fixture: `outlineId: 'outline-1'` and one published slide `s1`. The assertions of the plan did not change. The agent did not stop.
- Step 6: `format:check` failed one time. `biome format --write` fixed it.

## What the commands do not prove

- The Host test does not send a change while a run is active. The service refuses it with `SESSION_BUSY` in the same way as `editDeck`, but no test covers this route.
- The Host test does not cover `DESIGN_CHANGE_UNAVAILABLE` over HTTP. The store test of Task 17 covers it.
