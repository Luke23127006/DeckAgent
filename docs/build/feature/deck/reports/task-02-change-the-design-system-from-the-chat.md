# Task 2 Report: Change the design system from the chat

Read this file to learn the result of Task 2, which tests a chat request that changes the design system of a deck.

## Files changed

- `apps/host/src/modules/deck/index.ts`: the export `createDesignFollowUp`.
- `apps/host/src/modules/chats/chat-requests.service.ts`: `followUps` and the contributions of the plain chat run.
- `apps/host/src/server.ts`: `followUps` of `ChatRequestService`.
- `apps/host/tests/fixtures/fake-opencode.mjs`: the loop of `designChanges`.
- `e2e/deck-design-follow-up.test.mjs`: new.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/deck-design-follow-up.test.mjs` (before the connection) | 1 | `actual: 6, expected: 7` (the deck version did not change) |
| `node --test e2e/deck-design-follow-up.test.mjs apps/host/tests/design-follow-up.test.mjs` | 0 | `ℹ pass 7`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |

## STOP and retry

none

## What the commands do not prove

The fake OpenCode calls the tool without a model. The test does not prove that a real model calls the tool for a request in words, or that it writes the replaced values in its answer.
