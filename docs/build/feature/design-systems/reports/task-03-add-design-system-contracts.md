# Task 3 Report: Add the design system contracts

Read this file to learn the result of Task 3, which added the wire contracts and the change topic of the design systems.

## Files changed

- `packages/host/contracts/src/design-systems.ts` (new): `DesignSystemOrigin`, `DesignSystemView`, `DesignSystemList`, `DesignSystemDeleteBody`.
- `packages/host/contracts/src/design-system-validation.ts` (new): `decodeDesignSystemDeleteBody`, `decodeDesignSystemList`.
- `packages/host/contracts/src/changes.ts`: the topic `design-systems` in `ChangeTopic` and `changeTopicSchema`.
- `packages/host/contracts/src/index.ts`: the new exports.
- `apps/web/src/api/changes.ts`: `queryKeyPrefixesForNotice` maps `design-systems` to `[['design-systems']]`.
- `packages/host/contracts/tests/validation.test.mjs`: three new tests and a new source in the comment at the top.
- `apps/web/tests/api-client.test.ts`: one new assertion.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test packages/host/contracts/tests/validation.test.mjs` (before the change) | 1 | the new exports are missing |
| `corepack pnpm@11.28.5 build && node --test packages/host/contracts/tests/validation.test.mjs` | 0 | `ℹ pass 28`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests 101 passed (101)` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-source-language: 256 file(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | pass |

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- No Host route returns a `DesignSystemList` yet. Task 7 adds the route.
- The Browser has no query with the key `design-systems` yet. Revision 2 adds it.
