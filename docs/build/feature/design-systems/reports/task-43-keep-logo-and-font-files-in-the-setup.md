# Task 43 Report: Keep logo and font files in the setup

Read this file to learn the result of Task 43, which keeps the logo and font files of a setup, checks their first bytes and sets their use.

## Files changed

- `apps/host/src/modules/design-systems/brand-files.store.ts`: `BrandKeptFile`, the kind and media type of each extension, the 2 MiB limit, the first-byte check, the use at the upload, `setUse`, `keptFiles`. The store keeps the bytes of a ready logo or font file.
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: `PUT /api/design-systems/setups/:setupId/files/:fileId/use`, `setUse` in `BrandFileOperations`.
- `apps/host/src/modules/design-systems/design-systems.errors.ts`: `BRAND_FILE_USE_INVALID` (400).
- `e2e/design-system-files.test.mjs`: the new test `A setup keeps logo and font files, checks their first bytes and sets a use`.
- `apps/host/tests/design-system-files.test.mjs`: the upload of a `.png` sends the PNG first bytes. No expected value changed.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test e2e/design-system-files.test.mjs` (on the old store) | 1 | `actual: [ 'ready', undefined, undefined ]`, `expected: [ 'ready', 'font', 'font.heading' ]` |
| `npx tsc -b apps/host` | 1 | Only `design-systems.proposals.ts(165,9): error TS2741: Property 'brandAssets' is missing`. Task 44 changes that file. The emit runs |
| `node --test e2e/design-system-files.test.mjs apps/host/tests/design-system-files.test.mjs` | 0 | `ℹ tests 6`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `check-ui-style: 44 component(s) checked, 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `check-boundaries: 0 violation(s)` |
| `corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied.` |

## STOPs and retries

- The full `build` was not run. It fails in `apps/host` (Task 44) and in `apps/web` (Task 46), as the plan says. The RED run used `git stash` to build the old store.

## What the commands do not prove

- No save uses `keptFiles` yet. Task 44 adds that.
- The SVG check looks for `<script`. It does not remove other active SVG content. The SVG is shown only by `img` (Task 46), where a browser does not run scripts.
