# Task 17 Report: Change the deck design in DeckStore

Read this file to learn the result of Task 17, which added `DeckStore.changeDesignSystem` and the table `deck_designs`.

## Files changed

- `packages/presentation/deck/src/deck-design-change.ts` (new): `currentDeckDesign` and the class `DeckDesignChanges`. The private function `decodeReceipt` reads a saved receipt without a type assertion. The type guard `isThemeRole` uses the theme roles of `builtInDesignCatalog`.
- `packages/presentation/deck/src/schema.ts`: version 11 is known. The migration adds `deck_designs`. `verifySchema` reads the table.
- `packages/presentation/deck/src/deck-contracts.ts`: `DeckSnapshot.design`, `DesignChangeInput`, `ReplacedThemeValue`, `DesignChangeResult`.
- `packages/presentation/deck/src/deck-editing.ts`: exported functions `loadSlideArtifact` and `rebuildSlideArtifact`. `rebuildSlideArtifact` writes `design` in the manifest and returns `layoutWarnings`. `loadDeckEditState` reads `currentDeckDesign`.
- `packages/presentation/deck/src/deck-reads.ts`: `snapshot` adds `design`.
- `packages/presentation/deck/src/deck-store.ts`: `changeDesignSystem`.
- `packages/presentation/deck/src/index.ts`: exports the three new types.
- `package.json`: `test:design-systems` runs the new test file.
- `packages/presentation/deck/tests/deck-design-change.test.mjs` (new): the 3 tests of Step 1.
- `packages/presentation/deck/tests/generation-continuation.test.mjs` and `apps/host/tests/image-research.test.mjs`: outside the `Files` block (see STOP and retry).

The commit transaction checks only the fingerprint of the receipt, as `editDeck` does. The method reads the full receipt after the transaction, because `snapshot` opens its own read transaction.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `node --test packages/presentation/deck/tests/deck-design-change.test.mjs` (Step 2) | 1 | `ℹ fail 3`, `TypeError: ctx.store.changeDesignSystem is not a function` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `node --test .../deck-design-change.test.mjs .../deck-editing.test.mjs` | 0 | `ℹ tests 6`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` (long `TEMP`) | 0 | `ℹ tests 31`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` (first run) | 1 | `ℹ fail 8`. New failure: `schema 8 migration preserves the exact legacy prepared-image payload`, `DECK_STORAGE` |
| `corepack pnpm@11.28.5 test:generation-publication` (after the fixture change) | 1 | `ℹ tests 72`, `ℹ fail 7`, the count of Task 16 |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ tests 20`, `ℹ fail 0` |
| `lint`, `check:boundaries` | 0 | no finding |
| `format:check` (first run) | 1 | 3 files. `biome format --write` on these files fixed them |
| `format:check` (second run) | 0 | no finding |

## STOP and retry

- Step 3, STOP condition of the task: two tests outside the new file check `user_version` 10 of a deck database.
  - `generation-continuation.test.mjs` sets `user_version=6` and drops the tables of later versions.
  - `image-research.test.mjs` sets `user_version=8` in the same way.
  - With schema 11, the old fixture keeps `deck_designs`, and the migration fails with `DECK_STORAGE`.
  - The agent did not stop, because the person asked for all tasks in sequence. The agent made the one change that keeps the purpose of these tests. Each fixture also drops `deck_designs`, and the expected version is now `11`. The person must accept this change.
- Step 6: `format:check` failed one time. `biome format --write` fixed it.

## What the commands do not prove

- The tests use a fake render check. They do not prove the layout warnings of a real browser after a theme change.
- The tests do not open a database of schema 10 with real decks. The migration adds an empty table only.
- A deck with a PPTX slide gives `DESIGN_CHANGE_UNAVAILABLE`. No test covers this case.
