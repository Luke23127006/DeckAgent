# Task 57 Report: Quote the rules in the generation prompt

Read this file to learn the result of Task 57, which puts the rules in words into the generation prompt (FR-093.h).

## Files changed

- `apps/host/src/modules/deck/generation/generation-prompts.ts`: `b05-generation-v3`, and the two rule lines before `Host generation data`.
- `apps/host/tests/generation-rules-prompt.test.mjs`: new.
- `package.json`: the script `test:design-systems`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test apps/host/tests/generation-rules-prompt.test.mjs` (Revision 7 build) | 1 | `✖ The generation prompt quotes the rules in words as data, before the Host data` |
| `node --test apps/host/tests/generation-rules-prompt.test.mjs` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `ℹ pass 72`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `557 file(s) checked, 0 error(s)` |

## STOP and retry

none

## What the commands do not prove

The fake runtime does not show that a real model follows the rules.
