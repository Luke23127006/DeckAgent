# Task 28 Report: Add the setup start and brand rules

Read this file to learn the result of Task 28, which added the reading data and the first steps of the setup.

## Files changed

- `apps/web/src/api/design-systems.ts`: `designSystemKeys.proposal`, `startDesignSystemProposal` and `readDesignSystemProposal`.
- `apps/web/src/hooks/use-design-systems.ts`: `useDesignSystemProposal`, `useStartDesignSystemProposal` and `readerSelection`. The start mutation puts the returned view into the cache of the proposal key.
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (new): `SetupStart` and `DesignSystemSetup`.
- `apps/web/src/text.ts`: the block `designSystemSetupText` with the values of the task table.
- `apps/web/tests/design-system-setup.test.tsx` (new): the 2 tests of the task file, with no change.

## Decisions that the task did not contain

1. **The parameter `settings` of `readerSelection` has the type `Pick<WebSettings, 'providers'> | undefined`, not `WebSettings | undefined`.** The value of `useSettings()` comes from `decodeSettings`. With `exactOptionalPropertyTypes`, its optional field `research` does not match `WebSettings`, so the build failed with `TS2345`. `readerSelection` reads only `providers`. A `WebSettings` value is still a valid argument.
2. **The model choice keeps only the choice of the user in state.** The `select` shows the choice of the user, else the value of `readerSelection`. Thus the value changes when the settings or the chats arrive, and no effect is necessary.
3. **The fields use `label` with `htmlFor` and `useId`.** With a `label` around the `select`, the accessible name also contained the note `readWithNote`, and the test did not find the `combobox` `Read with`.
4. **The radio rows use native `input type="radio"` in a `label`.** The check `raw-button` counts only `button` elements.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/design-system-setup.test.tsx` (Step 2) | 1 | `Failed to resolve import "../src/pages/design-systems/design-system-setup.tsx"` |
| The same command, after Step 4 | 0 | `Tests 2 passed (2)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files 25 passed (25)`, `Tests 140 passed (140)` |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | `40 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 lint` | 0 | — |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | — |
| `corepack pnpm@11.28.5 format:check` | 0 | — |

## STOP and retries

- Step 5: the test did not find the `combobox` `Read with`. Cause: decision 3. Fixed.
- Step 5: the first `build` failed with `TS2345`. Cause: decision 1. Fixed.

## What the commands do not prove

- No screen shows `DesignSystemSetup` yet, so `test:ui-visual` does not check it. The look of the steps is not compared with `C-start-from.png`, `D-brand-rules.png` and `E-reading.png`.
- jsdom does not draw the page. The tests do not prove the focus ring, the layout at narrow widths or the contrast.
