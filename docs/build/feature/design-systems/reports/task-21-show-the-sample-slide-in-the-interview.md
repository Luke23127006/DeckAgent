# Task 21 Report: Show the sample slide in the interview

Read this file to learn the result of Task 21, which shows a sample slide and swatches on each design system choice (FR-021.l).

## Files changed

- `apps/web/src/components/deck-workflow.tsx`:
  - `Choice.sample` has the type `DesignSystemView['theme']`, because `@deckagent/host-contracts` does not export `ThemeValues`.
  - `choicesOf` and `answerOf` have the parameter `designSystems`. A suggestion gets `sample` only when exactly one item of the list has its name.
  - `DeckWorkflow` reads the list with `useDesignSystemList` and has the prop `onManageDesignSystems`.
  - The radio row shows `DesignSample` before the label and `Swatches` after the `match` span.
  - The link `Manage design systems` shows under the question `design-system`.
- `apps/web/src/components/chat-screen.tsx`: `DeckWorkflow` gets `onManageDesignSystems`, with the same `navigate` as the sidebar entry of Task 20.
- `apps/web/src/text.ts`: `manageDesignSystems` in the block that has `matches`.
- `apps/web/tests/deck-screens.test.tsx`: `mountWorkflow` has the props `designSystems` and `onManageDesignSystems`. The `Harness` uses `DesignSystemsContext`. Also new: the constants `theme`, `garden` and `twin`, the new test, and the sources FR-021.l and FR-144.b.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `vitest run tests/deck-screens.test.tsx` (Step 2) | 1 | `Tests 1 failed \| 26 passed (27)`. The new test failed at `toHaveStyle()` of the sample |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests 136 passed (136)` |
| `check:ui-style`, `lint`, `check:boundaries`, `format:check` | 0 | `38 component(s) checked, 0 finding(s)`, no other finding |

## STOP and retry

- Step 3: the plan asks for a raw `button` for `Manage design systems`. Task 20 showed that `check:ui-style` refuses a new raw `button`. The agent used the `Button` primitive with `variant="link"` and the classes of the plan. The agent did not stop.

## What the commands do not prove

- jsdom does not draw the radio row. The commands do not prove that the sample, the label, the quote and the swatches fit in one row.
- The test does not prove that the accessible name of a choice did not change for a choice with a quote and a sample. The sample and the swatches have `aria-hidden`.
