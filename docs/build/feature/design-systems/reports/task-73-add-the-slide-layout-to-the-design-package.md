# Task 73 Report: Add the slide layout to the design package

Read this file to learn the result of Task 73, which adds the slide layout to the design system, the snapshot and the contracts.

## Files changed

- `packages/presentation/design/src/contracts.ts`: the types `SlideKindStyle`, `ChromeRole`, `ChromeItem`, `SlideLayout`. `DesignSystem.slideLayout?` and `DesignSnapshot.slideLayout?`.
- `packages/presentation/design/src/index.ts`: `validSlideLayout` in the catalog and snapshot checks, a deep copy in `resolveDesign`, `designForLayout`, the type exports.
- `packages/contracts/src/design-systems.ts`, `brief.ts`, `index.ts`: `DesignSystemSlideKindStyle`, `DesignSystemChromeRole`, `DesignSystemChromeItem`, `DesignSystemSlideLayout`, `DesignSnapshot.slideLayout?`.
- `packages/contracts/src/design-system-validation.ts`: `export const slideLayoutSchema`. `packages/contracts/src/brief-validation.ts`: `slideLayout: slideLayoutSchema.exactOptional()`.
- `packages/presentation/design/tests/slide-layout-data.test.mjs` (new), `package.json` (`test:design-systems`).

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/design/tests/slide-layout-data.test.mjs` (Step 2, the build of Task 72) | 1 | `SyntaxError: The requested module '@deckagent/design' does not provide an export named 'designForLayout'` |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test packages/presentation/design/tests/slide-layout-data.test.mjs` | 0 | `pass 3`, `fail 0` |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `pass 53`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` (after the fix of the Task 79 test) |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- none. The Step 4 commands ran one time for Tasks 73 to 80, after the code of these tasks was in place.
- One commit holds the code of Tasks 73 to 83. Some files (for example `packages/contracts/src/design-systems.ts` and the script line of `package.json`) have changes of several tasks.

## What the commands do not prove

- No test checks that a slide layout survives a save and a read of the SQLite row. Task 76 checks it over HTTP.
