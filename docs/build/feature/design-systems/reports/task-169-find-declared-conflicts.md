# Task 169 Report · Find declared conflicts

Read this file to learn the result of Task 169, which finds two brand files that declare different colours for one role.

## Result

Two files that declare different colours for the same theme slot give a conflict, and the conflict blocks the save. Each value names its file and slot. The user answers with one value. A ban of another colour does not answer the conflict.

## Files

- Create in `apps/host/src/modules/design-systems/`: `color-difference.ts` and `declared-conflicts.ts`.
- Change in the same folder: `design-systems.proposals.ts` (the reading turn after `checkCitations`) and `design-instructions.ts` (`mergeConflicts`).
- Create `apps/host/tests/declared-conflicts.test.mjs`: five tests.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: `setup` and two tests.
- Change `package.json` (`test:design-systems`).

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the two test files | 1 | `ERR_MODULE_NOT_FOUND` for `color-difference.js`, `# fail 2`. The conflict had no file names |
| The four Host test files of Step 4 after the code | 0 | 86 tests, 86 pass |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 236 tests, 236 pass, 0 fail, 0 todo |

I also compared `deltaE00` with 13 pairs of the data of Sharma, Wu and Dalal, in both directions. All values agree to four decimals. Eight of these pairs are near the jump of the hue angle.

## Deviations from the plan

None.

## STOP and retries

One retry of `format:check`, because the new test file had no blank line before two declarations. Then the test file passed again.

## Not proven

- The check starts from a role with a citation of a declared colour. When the model cites no declared colour, the check finds nothing.
- The check compares equal slot names. Two files with the brand colour in different slots, as `accent1` and `accent2`, give no conflict.
- The check does not compare a declared colour with the text of a guideline. The model can report that conflict.
