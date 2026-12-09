# Task 39 Report: Show the file sources in the review

Read this file to learn the result of Task 39, which shows the file and the location of each value, rule and not used rule in the review, and to read the checks of revision 5.

## Files changed

- `apps/web/src/pages/design-systems/design-system-setup.tsx`: `ProposalBody` shows `file, location` in the column From, after a rule and in a not used rule.
- `apps/web/src/text.ts`: `notUsedOther(text, reason, from)` and `fromFile(file, location)`.
- `apps/web/tests/design-system-review.test.tsx`: the helper `fileProposal` and one new test.
- `plan/task-39-*.md`, `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `vitest run tests/design-system-review.test.tsx` (after the code) | 0 | `Tests 4 passed (4)` |
| `corepack pnpm@11.28.5 build` (first run) | 2 | `TS7053` in `ProposalBody`: `fileSources[role]` with a `string` key |
| `corepack pnpm@11.28.5 build` (after the fix) | 0 | — |
| `corepack pnpm@11.28.5 test:web` | 0 | `Test Files 27 passed`, `Tests 157 passed (157)` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 49`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` (includes `check:ui-style`) | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 check:docs` | 0 | `0 error(s)` |
| `corepack pnpm@11.28.5 test:ui-visual` | 1 | `ℹ pass 7`, `ℹ fail 9` |

## Revision 5 checks

| Check | Result |
| --- | --- |
| The user adds brand files | Pass. Test of Task 38: `adds a brand file and reads with the file and no words` |
| The reading quotes the files as data | Pass. Tests of Task 36 in `e2e/design-system-reading.test.mjs` |
| The review shows the file of each value | Pass. Test of this task: `shows the file of each value and the note that rules can be missed` |
| The Host does not save logo and font files | Pass. Test of Task 36: the logo and font files go to Not used and the proposal holds no file |

## STOP and retry

- Step 2 of the plan (run the new test before the code) was not done. I wrote the code and the test together. The test checks the text `brand.pdf, p. 3`, which the old code cannot show.
- `test:ui-visual` failed. The diff image of `home-light-1280` shows red only in the sidebar: the item `Design systems`, the workspace rows and `No chats yet.` The approved screenshots are from 2026-12-03. The sidebar changed in the earlier revisions of this feature. The failing screens are the home screen and the settings screen at 1280. No screenshot shows the setup page. I did not run the test on the commit before revision 5, and I did not change the approved screenshots.
- The type error of the first build was fixed by a `Map` lookup. No other retry.

## What the commands do not prove

- `test:ui-visual` does not pass. The new look of the sidebar needs a decision of the user. To approve it, run `UPDATE_UI_BASELINE=1 corepack pnpm@11.28.5 test:ui-visual`, look at each PNG and commit the files.
- No test reads a real PDF, DOCX or PPTX with a real model. The reading tests use the fake OpenCode.
- The look of the review with file sources was not compared with `F-review.png` in a browser.
