# Task 33 Report: Add the brand file contracts

Read this file to learn the result of Task 33, which added the brand file types, the file sources of a proposal and their decoders to `@deckagent/host-contracts`.

## Files changed

- `packages/contracts/src/design-systems.ts`: the types `BrandFileState`, `BrandFileView`, `BrandFileList`, `BrandSource`. The item `other` of `DesignSystemNotUsed` has `from`. `DesignSystemProposal.sources` allows `'file'` and the proposal has `fileSources` and `ruleSources`.
- `packages/contracts/src/design-system-validation.ts`: `decodeBrandFileView`, `decodeBrandFileList`, the new proposal schema fields. `words` of a reading start may be empty or white space (at most 16,000 characters).
- `packages/contracts/src/index.ts`: the new exports.
- `packages/contracts/tests/design-system-setup.test.mjs`: three new tests, and the fixtures and the refused values changed for the new rules (`words: '   '` is valid, `sources` value `'file'` is valid).
- `docs/build/feature/design-systems/plan/task-33-*.md`, `plan/task-34-*.md`, `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `tsc -b packages/contracts && node scripts/build-workspace.mjs && node --test packages/contracts/tests/design-system-setup.test.mjs` (before the code) | 1 | `does not provide an export named 'decodeBrandFileList'`, `ℹ fail 1` |
| `corepack pnpm@11.28.5 exec tsc -b packages/contracts` (after the code) | 0 | — |
| `node scripts/build-workspace.mjs` | 0 | `built in 1.12s` |
| `node --test packages/contracts/tests/design-system-setup.test.mjs` | 0 | `ℹ pass 7`, `ℹ fail 0` |

## STOP and retry

- Plan correction, not a STOP: the command in Steps 2 and 4 was `tsc -b packages/contracts && node --test ...`. The tests import `lib/index.js`, which the bundler `scripts/build-workspace.mjs` writes. `tsc -b` alone did not update it (the first test run still failed on the old `lib/`). I added `node scripts/build-workspace.mjs` to the command in the Task 33 file and in Task 34 (same pattern).

## What the commands do not prove

- `apps/host` does not compile until Task 34, and the tests of `apps/web` fail until Task 37. I did not run `build`, `lint` or other test commands in this task.
- The bundle step can use a stale `lib/types` of the other packages. Only the contracts package is type-checked here.
