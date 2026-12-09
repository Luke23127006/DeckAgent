# Task 38 Report: Add the brand files area to the setup

Read this file to learn the result of Task 38, which added the Brand files area to the Brand rules step of the setup and connected it to the Read button.

## Files changed

- `apps/web/src/pages/design-systems/brand-files.tsx` (new): `BrandFilesArea`, a drop zone, a file input and the list of files with their state.
- `apps/web/src/pages/design-systems/design-system-setup.tsx`: uses `useBrandFiles`; the Read button is enabled with words or a readable file and not while a file uploads; `done()` calls `files.discard()`.
- `apps/web/src/text.ts`: the texts of the area and the new line in "DeckAgent reads".
- `apps/web/tests/design-system-setup.test.tsx`: four new tests.
- `plan/task-38-*.md`, `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/design-system-setup.test.tsx` (before the code) | 1 | `Tests 4 failed \| 5 passed (9)` |
| `vitest run tests/design-system-setup.test.tsx` (after the code) | 0 | `Tests 9 passed (9)` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files 27 passed`, `Tests 156 passed (156)` |
| `corepack pnpm@11.28.5 lint` (includes `check:ui-style`) | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 test:ui-visual` | 1 | `ℹ fail 9`: home-light and home-dark at 1280, 900 and 390, and settings-light and settings-dark at 1280 differ from the approved screenshots |

## STOP and retry

- The `test:ui-visual` command failed. See the next section. I did not change the screenshots.

## What the commands do not prove

- The failing screenshots show the home and settings screens. Task 38 changes only the setup page, and no screenshot shows it. The approved screenshots are from 2026-12-03, before the design systems revisions that changed the sidebar and the UI. I did not run `test:ui-visual` on the commit before this revision, so I did not prove that the failure is older than Task 38.
- No test uses the drag and drop of files. The tests use the file input.
- The look of the area has no screenshot test. I compared it only with the prototype `D-brand-rules.png` by reading the code, not in a browser.
