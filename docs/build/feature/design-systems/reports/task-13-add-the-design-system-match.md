# Task 13 Report: Add the design system match

Read this file to learn the result of Task 13, which added the Brief field `designSystemMatch` and the recommended answer of the design system question.

## Files changed

- `packages/presentation/deck/src/brief.ts`: constant `quote` (1 to 200 characters, well-formed). Field `designSystemMatch` in `shape`, with the model description of the plan. `normalizeBriefDraft` copies the field.
- `packages/presentation/deck/src/brief-contracts.ts`: `BriefDraft.designSystemMatch` and `recommended` on each question of `InterviewState`.
- `packages/presentation/deck/src/brief-store.ts`: `validateBriefDraft` checks `designSystemMatch.designSystem` against the catalog with the path `designSystemMatch.designSystem`.
- `packages/presentation/deck/src/interview.ts`: new private function `liveMatch`. `interviewState` puts the live matched name first and adds `recommended`. Without a live match, the question has no key `recommended`. `skipInterview` uses the live match when `designSystem` is missing, else DeckAgent Neutral, and removes `designSystemMatch` from the result.
- `packages/host/contracts/src/brief.ts`: the same two interface fields.
- `packages/host/contracts/src/brief-validation.ts`: field `designSystemMatch` with a quote of 1 to 200 well-formed characters.
- `packages/host/contracts/src/deck-validation.ts`: `decodeInterview` accepts `recommended` only when `value` and `quote` are well-formed and `value` is one of the suggestions. The decoded question has the key only when the input has it.
- `packages/presentation/deck/tests/deck-brief.test.mjs`: two new tests and the source `FR-021.h, FR-021.j`.
- `packages/host/contracts/tests/validation.test.mjs`: two new tests and the source `docs/UCs/deck.md (FR-021.h)`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test packages/presentation/deck/tests/deck-brief.test.mjs packages/host/contracts/tests/validation.test.mjs` (Step 2) | 1 | `ℹ pass 10`, `ℹ fail 3` (expected) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-brief.test.mjs packages/host/contracts/tests/validation.test.mjs` | 0 | `ℹ pass 43`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | `ℹ pass 28`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:web` (first run) | 1 | `Tests 1 failed \| 100 passed (101)`: `AppRoutes renders shell routes and shows missing chat notice`, `TestTimeoutError: Test timed out in 5000ms` |
| `corepack pnpm@11.28.5 test:web` (second run) | 0 | `Tests 101 passed (101)` |
| `corepack pnpm@11.28.5 test:deck-review` | 1 | `ℹ pass 19`, `ℹ fail 9` (expected) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` (after `biome format --write` on three files) | 0 | `format-layout: 0 finding(s)`, `No fixes applied` |

## Items from decision tables

none

## STOP and retry

- Step 1, contract test: the plan used `isWireBriefDraft`, but `packages/host/contracts/src/index.ts` does not export it. The test `A Brief may hold a design system match with a quote of 1 to 200 characters` goes through the public decoder `decodeBriefView` instead, with the same three drafts. No public export was added.
- Step 4, `test:web`: the first run had one timeout in `app-shell-routes.test.tsx`, a test that Task 13 does not change. The second run passed.
- Step 4, `format:check`: Biome wrapped long lines in `deck-validation.ts`, `validation.test.mjs` and `deck-brief.test.mjs`. `biome format --write` ran on those three files only. Values and logic did not change.

## What the commands do not prove

- No test runs a real model. The model receives the field description through `briefJsonSchema`, and Task 14 adds the prompt instruction.
- The Host does not give a live catalog yet. Task 14 connects it.
