# Task 143 Report · Show the current file uses

Read this file to check the results of [Task 143](../plan/task-143-show-the-current-file-uses.md).

## Result

The setup reads the file list again after a second ready image or font, and after each selection and removal. It shows `Automatic` next to a use that the Host suggested. It offers `Style reference` for each ready image, including SVG, and `Logo` only for an image of 262144 bytes or less. An error of a refresh, a selection or a removal stays on its row.

Claude executed this task in the foreground. Two Codex runs of Task 142 and Task 143 stopped in the background because the machine had low free memory.

## Files

- `apps/web/src/api/design-systems.ts`: `readBrandFiles(setupId: string)`.
- `apps/web/src/hooks/use-design-systems.ts`: `useSource` and `actionError` on `BrandFileRow`. Uploads, selections and removals run in one queue. `uploading` stays true until each change takes effect.
- `apps/web/src/pages/design-systems/brand-files.tsx`: image roles by size, the `Automatic` label and the row error.
- `apps/web/src/text.ts`: `automaticUse` and the new `brandFilesNote`.
- `apps/web/DESIGN.md`: one sentence in Design system review.
- `apps/web/tests/design-system-setup.test.tsx`: the requirements in the header, the new note and one new test.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `test:web ... -t 'updates automatic roles\|explains optional reference files'` | 1 | 2 failed, as expected. The note and the role list were the old ones |
| `node scripts/format-layout.mjs --write`, `biome format --write` on the changed files | 0 | 1 file fixed |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: `test:web --pool=threads --maxWorkers=2 design-system-setup.test.tsx` | 0 | 11 passed |
| `corepack pnpm@11.28.5 check:ui-style` | 0 | 57 components, 0 findings |
| `corepack pnpm@11.28.5 test:ui-visual` | 0 | `# pass 16`, `# fail 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2` | 0 | 32 files, 187 tests passed |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## STOP and retries

None.

## Review

Codex reviewed the changes read-only. Round 1: NO SIGN-OFF with two races in `useBrandFiles`. A queued change used a file ID from before the queue, so it could act on a removed file and lose its error. `discard` ran outside the queue, so a later upload could create the cleared setup again. Claude changed `useBrandFiles`: each change reads its row when it starts, and `discard` stops the changes that wait. The two existing tests for removal and discard failed on a first fix and passed on the second. After the fix: `test:web` 187 passed, `test:ui-visual` `# pass 16`, `typecheck`, `lint`, `format:check` and `check:ui-style` passed. Round 2: SIGN-OFF.

## Not proven

The tests use MSW in place of the Host. The order of queued changes against a slow Host is not measured. The visual baseline does not include the `Automatic` label or a row error.
