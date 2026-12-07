# Task 22 Report: Change the design system from the deck panel

Read this file to learn the result of Task 22, which added the design system menu and notice of the deck panel.

## Files changed

- `apps/web/src/components/deck-design-picker.tsx` (new): `DesignOutcome`, `DeckDesignPicker`, `DeckDesignNotice`, and the private part `ChangedNotice`.
  - The type of `design` is `DeckSnapshot['design']`, and the type of `code` is the return type of `designSystemsError`. These types replace `DesignSnapshot` and `ClientErrorCode`, because the component does not import from `src/api/`.
  - The menu items use the `Button` primitive with `variant="menu"` and `role="menuitemradio"`. The menu has no backdrop blur.
- `apps/web/src/api/deck.ts`: `changeDeckDesignSystem`.
- `apps/web/src/hooks/use-design-systems.ts`: new hook `useDeckDesignChange`. It calls `changeDeckDesignSystem` and gives `running`. It does not use a `QueryClient`, so the test harness needs no provider. This file is outside the `Files` block (see STOP and retry).
- `apps/web/src/components/published-deck.tsx`:
  - `PublishedDeck` reads the list and keeps `designOutcome`.
  - It renders `DeckDesignPicker` before the edit toggle, and `DeckDesignNotice` after `header`.
  - The title of `deck-progress` uses `snapshot.design ?? generation.design` and the name of the design system.
- `apps/web/src/text.ts`: the block `deckDesignText`.
- `apps/web/tests/deck-design-picker.test.tsx` (new): the 2 tests of Step 1.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `vitest run tests/deck-design-picker.test.tsx` (Step 2) | 1 | `Failed to resolve import "../src/components/deck-design-picker.tsx"` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests 138 passed (138)` |
| `check:ui-style`, `lint`, `check:boundaries`, `format:check` | 0 | `39 component(s) checked, 0 finding(s)`, no other finding |
| `corepack pnpm@11.28.5 test:design-systems` (long `TEMP`) | 0 | `ℹ tests 21`, `ℹ fail 0` |

## Final check of Revision 3

After this task, the agent ran `build`, `lint`, `check:boundaries`, `format:check`, `check:docs`, `check:ui-style` and the suites of the table of Task 16, with the long `TEMP`.

| Command | Fail count | Count of Task 16 |
| --- | --- | --- |
| `test:design-systems` | 0 (21 tests) | 0 (17 tests) |
| `test:web` | exit 0, `Tests 138 passed (138)` | exit 0, 130 tests |
| `test:local-web` | 0 | 0 |
| `test:local-foundation` | 0 | 0 |
| `test:layouts` | 2 | 2 |
| `test:deck-review` | 9 | 9 |
| `test:generation-publication` | 8 | 7 |
| `test:direct-edit` | 1 | 2, or 0 with the long `TEMP` |

The build and the 6 checks gave exit code 0. Two failures are not in the counts of Task 16:

- `test:generation-publication`: `confirmed production runtime publishes a full deck through the request MCP bridge` failed with `EBUSY: resource busy or locked, unlink '...\render-weFen1\lockfile'`. The file `e2e/generation-bridge.test.mjs` passed when it ran alone.
- `test:direct-edit`: `meets metadata-only (<= 50 ms) ... p95 budgets` failed with `Expected notes-only p95 <= 50 ms, got 167.70 ms`, and with `120.84 ms` when it ran alone. The agent ran the same test on a worktree at `HEAD`, without the changes of Revision 3. It failed in 2 of 2 runs. The machine was slower than at Task 16. Revision 3 does not cause this failure.

## STOP and retry

The agent did not stop. It made these changes to the plan:

- Step 1: the fixture `result.deck` of the plan has `outlineId: null` and version 6 with slides. `decodeDesignChangeResult` refuses it, as in Task 18. The agent changed only `outlineId` to `'outline-1'`.
- Step 4: the plan has the component call `changeDeckDesignSystem` of `src/api/deck.ts`. The lint rule `no-restricted-imports` refuses an import of `src/api/` in a component. The agent added the hook `useDeckDesignChange` to `use-design-systems.ts`. The component calls this hook.
- Step 4: the plan asks for raw `button` elements in the menu. Task 20 showed that `check:ui-style` refuses them. The agent used the `Button` primitive.

## What the commands do not prove

- No test renders `PublishedDeck` with a deck design. The commands do not prove the position of the menu in `deck-actions`, the notice under the header, or the title of `deck-progress`.
- No test covers a failed change in the notice, for example `DESIGN_CHANGE_UNAVAILABLE` or `DECK_STALE`.
- No person used the menu in a browser with a real deck and the real Host.
