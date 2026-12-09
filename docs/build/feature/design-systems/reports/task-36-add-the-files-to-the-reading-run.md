# Task 36 Report: Add the files to the reading run

Read this file to learn the result of Task 36, which gave the text of the brand files to the reading run, changed the Host instructions and named the files that the model does not read.

## Files changed

- `apps/host/src/modules/design-systems/design-systems.prompts.ts`: `designSystemReadingInput(words, files)`; the instructions have the new keys, the file data rule and the `Replaced by your rules.` rule.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: the option `files`; `DESIGN_RULES_EMPTY`; the input and the names of the files go to the run and to `applyBrandReading`; the proposal `notUsed` has the cut files and the files that the model does not read.
- `apps/host/src/server.ts`: passes `files: runtime.brandFiles`.
- `e2e/design-system-reading.test.mjs`: the old readings have the new keys; the refused `words: '   '` now gives `DESIGN_RULES_EMPTY`; four new tests.
- `e2e/design-system-save.test.mjs`: the readings have `fileSources` and `ruleSources`.
- `plan/task-36-*.md`, `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/design-system-reading.test.mjs` (before the code) | 1 | `ℹ pass 3`, `ℹ fail 4` |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `ℹ pass 49`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |

## STOP and retry

none. Three plan corrections:

- The fake OpenCode gets the prompt on stdin and logs it as the field `prompt`. The plan said `args`. The tests read `prompt`.
- Four invalid readings end with `DESIGN_PROPOSAL_MISSING` (the run completes with no proposal), not `DESIGN_READING_REPAIR_LIMIT`. This is the behavior that the existing test of Task 26 shows.
- The word `Task 35 created` in the plan: `runtime.brandFiles` (changed in the report of Task 35).

## What the commands do not prove

- The test `A reading with a file that the setup does not have is invalid` also passes without the code of this task: with no file list every file source is invalid. The unit test of Task 34 proves the file check itself.
- The STE linter finds long sentences in `design-systems.prompts.ts`. Two of them were there before this task (the lines `Call the tool` and `rules:`). The first one is now longer. I did not change them.
- No test uses a real PDF, DOCX or PPTX. The tests of the Browser fail until Task 37.
