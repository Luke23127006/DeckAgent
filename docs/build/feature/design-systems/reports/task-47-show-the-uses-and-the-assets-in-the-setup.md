# Task 47 Report: Show the uses and the assets in the setup

Read this file to learn the result of Task 47, which lets the user choose the use of each logo and font file, shows the logo and the fonts in the review, the library and the picker, and runs the Revision 6 checks.

## Files changed

- `apps/web/src/pages/design-systems/brand-files.tsx`: the use `select` on each ready image or font row. The state text of a ready file is `Ready`.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: `Read brand rules` is on also when a ready file has a use (FR-099.d). `ProposalBody` gives `brandAssets` to the sample and lists them under `Logo and fonts`.
- `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/components/deck-design-picker.tsx`: the samples get `brandAssets`.
- `apps/web/src/text.ts`: the new `brandFilesNote`, the texts of the uses and the assets. `fileNotRead` is deleted.
- `apps/web/tests/design-system-setup.test.tsx`, `apps/web/tests/design-system-review.test.tsx`: the new tests and the changed expectations.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/design-system-setup.test.tsx tests/design-system-review.test.tsx` (on the old pages) | 1 | `Tests  3 failed | 12 passed (15)`: the 3 new or changed tests |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web` | 0 | `Tests  162 passed (162)` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `ℹ fail 1`: `A slide with an embedded font measures with that font`, the short `TEMP` path of the Task 45 report |
| `corepack pnpm@11.28.5 test:design-systems` with the long `TEMP` | 0 | `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 format:check`, `check:boundaries`, `check:docs` | 0 | `No fixes applied.`, `0 violation(s)`, `533 file(s) checked, 0 error(s)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `ℹ fail 0` |
| `test:deck-review`, `test:generation-publication`, `test:layouts`, `test:local-foundation`, `test:local-web` | 0 | `ℹ fail 0` each |
| `corepack pnpm@11.28.5 test:direct-edit` | 1 | `ℹ fail 2`, the same 2 tests as the Task 40 table |

## Revision 6 checks

| Check | Result |
| --- | --- |
| The setup checks and keeps logo and font files (test of Task 43) | Pass |
| A save keeps the assets, and the bytes stay after a delete (test of Task 44) | Pass |
| A slide embeds its font, and the renderer measures with it (tests of Task 45) | Pass with the long `TEMP` path. With the short path, the renderer does not start (see Task 45) |
| The user chooses a use, and the review lists the assets (tests of this task) | Pass |

## STOPs and retries

- The test `shows a file that DeckAgent does not read and a rejected file, and removes a file` is now `shows a logo file with its use and a rejected file, and removes a file`. The logo has the use `logo`, so `Read brand rules` is on (FR-099.d), and the test expects `toBeEnabled` in place of `toBeDisabled`. The plan did not name this change.
- The plan review test stubs `FontFace` with `class {}`. The code uses a constructor function, because of `no-extraneous-class` (as in Task 46).
- `lint` gave `react(hooks)` for `text.useNone`: the linter reads each name that starts with `use` as a hook. The text keys are `fileUseLabel`, `noUse`, `logoRole`, `headingFontRole`, `bodyFontRole` in place of `useOf`, `useNone`, `useLogo`, `useHeading`, `useBody`. The shown texts did not change.
- The design hook of the editor reported the font `da-0123456789abcdef` in `apps/web/tests/brand-assets.test.tsx`. It is a test fixture. The suppression was not added, because the tool permission was denied.

## What the commands do not prove

- No one looked at the setup with real logo and font files in a browser. `test:ui-visual` has no state with brand files.
- The text of `DESIGN_RULES_EMPTY` still says `Write brand rules or add a file that DeckAgent can read.`. It does not name a logo or font file with a use.
