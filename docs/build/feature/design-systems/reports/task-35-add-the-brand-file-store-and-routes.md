# Task 35 Report: Add the brand file store and routes

Read this file to learn the result of Task 35, which added the in-memory store of brand files and the four Host routes of the files of a setup.

## Files changed

- `apps/host/src/modules/design-systems/brand-files.store.ts` (new): `BrandFileStore`, `BrandFileParser`, `BrandTextFile`.
- `apps/host/src/modules/design-systems/design-systems.errors.ts`: the codes `BRAND_FILE_COUNT_EXCEEDED` (409), `BRAND_FILE_NOT_FOUND` (404), `DESIGN_RULES_EMPTY` (400).
- `apps/host/src/modules/design-systems/design-systems.routes.ts`: the four routes, the interface `BrandFileOperations`, the third argument of `createDesignSystemRoutes`.
- `apps/host/src/modules/design-systems/index.ts`: the exports.
- `apps/host/src/server.ts`: `brandParser` and `brandFiles` in `RuntimeLayer`, the route wiring and the shutdown of the parser.
- `package.json`: the two new test files in `test:design-systems`.
- `apps/host/tests/design-system-files.test.mjs`, `e2e/design-system-files.test.mjs` (new).
- `plan/task-35-*.md`, `plan/task-36-*.md`, `plan/task-37-*.md` to `plan/task-39-*.md` (file name in the text), `plan/README.md`, `reports/README.md`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | — |
| `node --test apps/host/tests/design-system-files.test.mjs e2e/design-system-files.test.mjs` | 0 | `ℹ pass 5`, `ℹ fail 0` |
| `node --test apps/host/tests/design-systems.test.mjs e2e/design-systems-http.test.mjs e2e/design-systems-brief.test.mjs` | 0 | `ℹ pass 17`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | `0 violation(s)` |
| `corepack pnpm@11.28.5 format:check` | 0 | `No fixes applied` |

## STOP and retry

- Step 2 (make sure that the tests fail) was not done. I wrote the store before I ran the new tests, so the tests never ran against missing code.
- `lint` and `check:boundaries` failed after the first build and gave three plan corrections. There was no STOP in the protocol sense.
  1. `check:boundaries`: a class named `...Store` must be in a `*.store.ts` file. The file is now `brand-files.store.ts`, not `design-systems.files.ts`.
  2. `lint`: a module route must not import a store file (even for a type). The routes declare the interface `BrandFileOperations`.
  3. `lint`: a module must not import `tools/sources/attachment.types.ts`. The store declares its own minimal parser types, like `attachments.service.ts` does.
- I made `brandFiles` and `brandParser` fields of `RuntimeLayer` (not variables of `startLocalWeb`), so Task 36 reads `runtime.brandFiles`. I changed the text of Task 36 for this.

## What the commands do not prove

- `test:design-systems` as a whole and `test:web` did not run. The readings of the e2e tests have no `fileSources` yet, so they fail until Task 36.
- The e2e test uses small text files. A real PDF, DOCX, PPTX or ZIP does not run through the real parser worker in any test.
- The test of the 20 MiB limit sends `20 * 1024 * 1024 + 1` zero bytes. It does not test a truncated upload or a client that disconnects.
