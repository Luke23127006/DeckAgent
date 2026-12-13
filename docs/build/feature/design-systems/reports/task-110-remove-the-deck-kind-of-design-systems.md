# Task 110 Report: Remove the deck kind of design systems

Read this file to learn the result of Task 110, which removes the deck kind of a design system and 10 built-in design systems.

## Files changed

- Contracts: `DesignSystemDeckKind`, and `deckKind` of a design system view, a proposal start and a proposal view, with their Zod keys.
- Design: `DesignSystem.deckKind`, `deckKindOf`, the key `deckKind` of `validDesignSystem`. `builtInDesignCatalog` has only `deckagent-neutral`. The file `built-in-design-systems.ts` is removed.
- Deck: `withDeckKind` of `brief-store.ts`. The design system question of `interview.ts` lists each design system of the catalog.
- Host: `deckKind` of a held proposal, of a proposal view, of a design system view and of a saved payload. The Brief catalog entry has no `deckKind`.
- Browser: `KindChoice`, `startList`, the state `kind` and its radio group in the setup. `kindIds`, `withKindName` and the kind groups in the library. `deckKindNames`, `withKind`, `kindLabel` and `kinds` in `text.ts`. `15 theme values` became `17 theme values` in two texts.
- Removed test files: `packages/presentation/design/tests/built-in-design-systems.test.mjs`, `apps/host/tests/deck-kinds.test.mjs` and `packages/presentation/deck/tests/interview-deck-kind.test.mjs`, also in `package.json`.

## Test cases

| File | Test name | Action |
| --- | --- | --- |
| `apps/web/tests/design-systems-library.test.tsx` | `groups the built-in design systems by deck kind` | Remove the case, with the constants `pitch` and `lecture` that only it used |
| `apps/web/tests/design-systems-library.test.tsx` | `names the deck kind on a custom card` | Remove the case |
| `apps/host/tests/outline-slide-kinds.test.mjs` | `Each design system entry names the slide kinds that it styles` | Expect the entry of deckagent-neutral |
| `packages/presentation/design/tests/design-catalog.test.mjs` | `The built-in catalog contains DeckAgent Neutral, then the design systems of the deck kinds` | Expect the list with deckagent-neutral only. The new name is `The built-in catalog contains only DeckAgent Neutral` |
| `apps/web/tests/slide-part-number.test.tsx` | the design snapshot data | Use deckagent-neutral, version 1 |
| `apps/web/tests/design-system-setup.test.tsx`, `design-system-deck-start.test.tsx`, `design-system-review.test.tsx`, `packages/contracts/tests/design-system-setup.test.mjs`, `design-system-deck-start.test.mjs` | the data of a proposal | Remove the key `deckKind: null` from the data |
| `apps/host/tests/design-systems.test.mjs` | the test of the migration of Task 108 | Keep |
| `e2e/design-systems-http.test.mjs` | `builtIns.length` | Keep. The test reads the count from the catalog |

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| The two `git grep` commands of Step 3 | 1 | no line |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `0 finding(s)` |
| `node --test packages/contracts/tests/*.test.mjs packages/presentation/design/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs apps/host/tests/design-system*.test.mjs apps/host/tests/outline-*.test.mjs` | 1, then 0 | first `fail 1` (the catalog test of the table), then `tests 166`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 138`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  177 passed (177)` |

## STOP and retries

none. The first `node --test` run found the catalog test, and the table `Test cases` gave its action.

## What the commands do not prove

- `test:ui-visual` did not run. Task 116 runs it, and the library has no kind groups now.
