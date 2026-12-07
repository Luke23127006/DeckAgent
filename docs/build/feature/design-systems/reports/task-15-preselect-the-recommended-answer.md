# Task 15 Report: Preselect the recommended answer

Read this file to learn the result of Task 15, which made the Browser select the recommended answer and keep Skip available.

## Files changed

- `apps/web/src/hooks/use-deck-screens.ts`: private map `preselected`. `refreshWorkflow` selects `recommended.value` for each question without an answer when the Brief version changes. `answer` removes the topic from `preselected`. `openWorkflow` and `clearAnswers` clear it. New method `hasChosenAnswers()`. New private function `isAnswerTopic`, the same check as in `deck-workflow.tsx`, because a hook does not import from a component.
- `apps/web/src/hooks/use-conversation.ts`: `ConversationDeck.hasChosenAnswers()`. `skipQuestions` uses it. The other uses of `hasAnswers` did not change.
- `apps/web/src/components/deck-workflow.tsx`: `Choice.match`. `choicesOf` sets it on the recommended choice. The radio row shows the quote with the classes `ml-auto text-xs/4 text-(--mut)`.
- `apps/web/src/text.ts`: `matches: (quote) => 'Matches “' + quote + '”'`.
- `apps/web/tests/deck-screens.test.tsx`: new test and the source `docs/UCs/deck.md (FR-021.h, FR-021.i)`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 test:web` (Step 2) | 1 | `Tests 1 failed \| 101 passed (102)` (expected) |
| `corepack pnpm@11.28.5 test:web` (after the code, first run) | 1 | the new test failed: `Unable to find an accessible element with the role "button" and name "Conversation mode: Chat"` |
| `corepack pnpm@11.28.5 test:web` (after the test fix) | 0 | `Tests 102 passed (102)` |
| `corepack pnpm@11.28.5 build` | 0 | no error |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | no finding |
| `corepack pnpm@11.28.5 lint` | 0 | no finding |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` (after `biome format --write` on `deck-workflow.tsx`) | 0 | `format-layout: 0 finding(s)`, `No fixes applied` |

## Items from decision tables

none

## STOP and retry

- Step 4, the new test: the plan used the helper `deckMode`, which presses the mode chip `Conversation mode: Chat`. A Brief at version 1 opens the deck mode by itself, so that chip did not exist. The test now calls `deck.openWorkflow(chatId)` in `act` and checks that the chip `Conversation mode: Deck` is visible. The assertions of the plan did not change.
- Step 4, `format:check`: Biome wrapped the new line in `deck-workflow.tsx`. `biome format --write` ran on that file only.

## What the commands do not prove

- No test presses Skip in the chat screen with a preselected answer. The test checks `hasChosenAnswers()`, which `skipQuestions` uses.
- The look of the quote beside the choice was not checked in a real browser.
- The Brief details still show a custom design system by its ID. Revision 3 shows the name.
