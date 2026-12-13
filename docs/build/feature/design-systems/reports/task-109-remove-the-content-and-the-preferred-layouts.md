# Task 109 Report: Remove the content and the preferred layouts

Read this file to learn the result of Task 109, which removes the content of the setup, the preferred layouts and the uncovered content.

## Files changed

- Contracts: `DesignSystemProposalStart.content`, `DesignSystemProposalView.preferredLayouts` and `uncoveredContent`, and their Zod keys.
- Design: `BrandReading.preferredLayouts` and `uncoveredContent`, `DesignSystem.preferredLayouts`, `LAYOUT_KEYS`, `LAYOUT_IDS` (only `validLayoutIds` used it) and `validLayoutIds`.
- Host: `CONTENT_HEADING`, the parameter `content` of `designSystemReadingInput`, the two prompt lines of the layouts, the empty check of `content`, the `preferredLayouts` of a proposal and of a saved payload, and the `preferredLayouts` of the Brief catalog with its instruction line.
- Browser: the content text area of the setup, its state, the two review lines, `deckText` in the import, and four texts of `text.ts`.
- Removed test files: `apps/host/tests/design-system-content.test.mjs`, `apps/host/tests/outline-preferred-layouts.test.mjs` and `packages/presentation/design/tests/preferred-layouts.test.mjs`, also in `package.json`.

## Test cases

| File | Test name | Action |
| --- | --- | --- |
| `apps/web/tests/design-system-setup.test.tsx` | `lists the design systems of the deck kind and sends the kind and the content` | Remove the case. The helper `mountList` and the constant `pitch` had no other use, so they were also removed |
| `apps/web/tests/design-system-setup.test.tsx` | `shows the layouts for the content and the content that no layout fits` | Remove the case |
| `apps/web/tests/design-system-setup.test.tsx`, `design-system-deck-start.test.tsx`, `design-system-review.test.tsx` | the data `proposal` | Remove the key from the data |
| `packages/contracts/tests/design-system-setup.test.mjs`, `design-system-deck-start.test.mjs` | the data of a proposal | Remove the key from the data |
| `apps/host/tests/design-systems.test.mjs` | the test of the migration of Task 108 | Keep |
| `e2e/design-system-deck-start.test.mjs` | `content:` of an outline slide | Keep |

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `git grep` of Step 3 for the removed names | 0 | 3 lines: the migration of `settings.migrations.ts` and its test. They are correct, because the migration removes the old key |
| `git grep` of Step 3 for the removed test files in `package.json` | 1 | no line |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `node --test packages/contracts/tests/*.test.mjs packages/presentation/design/tests/*.test.mjs apps/host/tests/design-system*.test.mjs apps/host/tests/outline-*.test.mjs` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 150`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  179 passed (179)` |

## STOP and retries

none

## What the commands do not prove

- No test runs the reading with a real model. The prompt lost two lines, and the effect on a real model is not measured.
