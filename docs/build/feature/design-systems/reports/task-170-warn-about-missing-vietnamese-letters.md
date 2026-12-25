# Task 170 Report · Warn about missing Vietnamese letters

Read this file to learn the result of Task 170, which adds a review warning for a font file without Vietnamese letters.

## Result

The review warns about each selected font file that has no glyph for some of the 134 Vietnamese letters. The warning gives the file, the role and the count. It does not block the save.

## Files

- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`view` and the new function `missingLetters`).
- Change `apps/host/tests/design-system-creation.test.mjs`: one test.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the test | 1 | `# fail 1` for the warning text |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| The four test files of Step 4 after the code | 0 | 64 tests, 64 pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 237 tests, 237 pass, 0 fail, 0 todo |

## Check with real files

| Font file | Letters without a glyph |
| --- | --- |
| `segoeui.ttf` | 0 |
| `georgia.ttf` | 92 |
| `Metropolis-Bold.otf` | 92 |
| `Metropolis-Regular.otf` | 92 |

The font reader of Windows gives the same counts for the first three files. The owner uses the Metropolis files in Vietnamese decks.

## Deviations from the plan

None. In Step 2, I ran only the new test and not the full file.

## STOP and retries

None.

## Not proven

- The warning needs the uploaded file. A saved design system with an old font file gives no warning when the user opens it again.
- The check reads the character map. It does not check that a glyph has a correct drawing.
