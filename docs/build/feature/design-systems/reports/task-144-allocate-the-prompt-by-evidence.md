# Task 144 Report · Allocate the prompt by evidence

Read this file to check the results of [Task 144](../plan/task-144-allocate-the-prompt-by-evidence.md).

## Result

`designSystemReadingInput` divides the 240000 file characters by class: possible declarations first, then the style summary, other text and sample copy. In each class, the files get equal shares in the order of their names, and unused space goes to the other files. The prompt has one block for each contiguous fragment. `supplied` has the same fragments, and the citation check of `start` uses it. Claude executed this task in the foreground.

## Files

- `apps/host/src/modules/design-systems/design-systems.prompts.ts`: `priority`, `share` and `designSystemReadingInput`.
- `apps/host/src/modules/design-systems/design-systems.proposals.ts`: the text citation check uses `input.supplied`.
- `apps/host/tests/design-system-review-rules.test.mjs`: the header, the import and one new test.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `node --test --test-reporter=tap --test-name-pattern='^a late guideline' apps/host/tests/design-system-review-rules.test.mjs` | 1 | `code: 'ERR_ASSERTION'`, `# fail 1`, `# todo 0` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs e2e/design-system-reading.test.mjs` | 0 | `# pass 12`, `# fail 0`, `# todo 11` |
| `corepack pnpm@11.28.5 lint` (first run) | 1 | 3 `unicorn(no-array-sort)` findings. Claude used `toSorted` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | 165 pass, 17 todo, 3 fail. Each failure is `EBUSY` in a `Temp` cleanup in `apps/host/tests/brand-font-renderer.test.mjs`, `apps/host/tests/brand-logo-renderer.test.mjs` and `e2e/deck-design-change.test.mjs` |
| The three files alone | 0 | Each file passed in its first run alone |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## STOP and retries

None.

## Review

Codex reviewed the change read-only. Round 1: NO SIGN-OFF. `supplied` joined the fragments of two input files with the same name. Claude groups the fragments by the file index. A check with two `guide.md` files gives two `supplied` entries. After the fix: the Step 5 tests `# pass 12`, `# fail 0`, `# todo 11`; `typecheck`, `lint` and `format:check` passed. Round 2: SIGN-OFF. No test covers two files with the same name.

## Not proven

The design words and the units find possible declarations only by tokens. A declaration without a hex value, a unit or one of the words has class 2. A fragment can end with a line break, so two blocks can have one more empty line between them.
