# Task 111 Report: Remove the deck kind of the interview

Read this file to learn the result of Task 111, which removes the deck kind of the interview, the Brief and the outline.

## Files changed

- Contracts: the topic `deck-kind` of `AnswerTopic`, of the answer topics, of the brief topics, of the request topics and of the labels. `BriefDraft.deckKind` and its Zod key.
- Deck: the topic `deck-kind` and the key `deckKind` of the Brief schema, `BriefDraft.deckKind`, the `deck-kind` question of the interview and its `known` entry.
- Design: `DeckKind` and `deckKinds`.
- Host: `deckKinds` of the Brief prompt catalog and its two instruction lines.
- Browser: the label `'deck-kind'` of the interview topics in `text.ts`.
- `briefContractVersion` stays `brief-v1`.

## Test cases

| File | Test name | Action |
| --- | --- | --- |
| `packages/presentation/deck/tests/interview-policy.test.mjs` | `skip keeps unknown topic and sources blocked, records assumptions, and preserves unavailable format/images` | Remove deck-kind from the expected list: the count of questions is 10, not 11 |

The `git grep` of Step 1 gave no line, because Task 110 removed the two test files of the deck kinds. The `node --test` run of Step 4 found the case of the table.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `git grep` of Step 1 | 1 | no line |
| `git grep` of Step 3 | 1 | no line |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `node --test packages/contracts/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs apps/host/tests/outline-*.test.mjs apps/host/tests/brief-*.test.mjs` | 1, then 0 | first `fail 1` (`10 !== 11`), then `tests 105`, `fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | `tests 28`, `fail 0` |
| `corepack pnpm@11.28.5 test:outline-workflow` | 0 | `tests 6`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 138`, `fail 0` |
| `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000` | 0 | `Tests  177 passed (177)` |

## STOP and retries

none

## What the commands do not prove

- A stored Brief with the key `deckKind` now fails `decodeBriefDraft`. The migration of Task 107 removes this key at the first start. The tests of Task 107 check the migration, but no test opens a stored Brief with `deckKind` after the migration through the full Host.
