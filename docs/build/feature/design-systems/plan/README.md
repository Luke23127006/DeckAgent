# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 5 added the catalog, the store, the library, the setup from words and the reading of brand files. In Revision 6 the setup keeps logo and font files. A save keeps their bytes in `web.sqlite`. Each slide embeds the fonts of its design system, and each sample slide shows the logo.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), OQ-035 in `docs/open-questions.md`, `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 5 decisions | See the tasks 1 to 39 and their reports. These rules stay. The Host keeps each proposal in memory under its request ID. `BrandFileStore` keeps at most 10 files for each setup, in memory, for at most 8 setups |
| Scope of Revision 6 | The user chose this scope. The setup keeps logo and font files, and a save keeps them in the design system (BR-017.V2). Each slide embeds the fonts of its design system (OQ-035). The sample slide shows the logo. UC-010.A11 is in Revision 7. The logo is not on the slides of a deck. PPTX does not embed a font |
| Kept files | A kept file has one of the types `.png`, `.jpg`, `.jpeg`, `.svg` (kind `image`), `.ttf`, `.otf` or `.woff2` (kind `font`). The user chose the limit 2 MiB (2,097,152 bytes) for a font. A logo has the same limit. The Host rejects a larger kept file with `BRAND_ASSET_TOO_LARGE`, and a kept file with the wrong first bytes with `ATTACHMENT_UNREADABLE`. The setup keeps the bytes of each kept file that is `ready`, in memory. (at most 160 MiB) |
| First bytes | PNG: `89 50 4E 47 0D 0A 1A 0A`. JPG: `FF D8 FF`. TTF: `00 01 00 00` or the text `true`. OTF: the text `OTTO`. WOFF2: the text `wOF2`. SVG: valid UTF-8, the text `<svg` in the first 1,024 bytes, and no text `<script` (any case) |
| Use of a file | The user chose this. Each file has `use`: `logo`, `font.heading`, `font.body` or `null`. An `image` file can have `logo` or `null`. A `font` file can have `font.heading`, `font.body` or `null`. A text file and a rejected file always have `null`. At most one file of a setup has each use. At the upload, an image gets `logo` and a font gets `font.heading`, else `font.body`, when no other file has that use. `PUT /api/design-systems/setups/:setupId/files/:fileId/use` with `{ use }` sets the use. The other file with that use gets `null`. A use that the kind does not allow gives `BRAND_FILE_USE_INVALID` (400) |
| Brand asset | `{ id, kind, name, mediaType, role }`. `id` is `ba-` and the 64 hex characters of the SHA-256 of the bytes. `kind` is `logo` or `font`. `role` is `null` for a logo, and `font.heading` or `font.body` for a font. Media types: `image/png`, `image/jpeg`, `image/svg+xml`, `font/ttf`, `font/otf`, `font/woff2`. A design system has at most one logo and one font for each role |
| Asset bytes | The table `brand_assets (id TEXT PRIMARY KEY, media_type TEXT NOT NULL, bytes BLOB NOT NULL) STRICT` in `web.sqlite`. An insert ignores an ID that exists. No task deletes a row. `GET /api/design-systems/assets/:assetId` sends the bytes, or `BRAND_ASSET_NOT_FOUND` (404) |
| Font value | A font in the theme is `system-ui, sans-serif`, or `"da-<16 hex>", system-ui, sans-serif` for an embedded font. The 16 hex characters are the first 16 hex characters of the SHA-256 of the asset. The value is valid only when the design system has a font asset with that role and that hash |
| Proposal with files | At the start, the Host keeps each `ready` file with a use in `brand_assets`. The proposal has `brandAssets`: the assets of the design system that it starts from, with each use of the setup in place of the same use. Each font asset sets its role in the theme, with the source `file` and the file source `{ file: <name>, location: 'font file' }`. A kept file with `use: null` is not used, with the reason `You did not choose a use for this file.` |
| Slides | A saved slide file does not contain font bytes, because a slide file has at most 1 MiB. The meta CSP of each slide adds `font-src data:`. The font rule is `@font-face{font-family:"da-<16 hex>";src:url(data:<media type>;base64,<bytes>);font-display:block}`. `HtmlFormatAdapter` gets a reader of asset bytes and adds the rules to the `preview` of `build`, which the render check measures. A missing asset gives `ARTIFACT_ASSET_INVALID`. The Browser adds the same rules to the `srcdoc` of each slide frame of a deck |
| Browser fonts | The Browser reads the bytes with `apiFetch`. A sample slide adds `new FontFace(family, bytes)` to `document.fonts` and shows a logo from a `blob:` URL. The CSP of the app and the constant `slideCsp` add `font-src data:`, because a `srcdoc` frame keeps the CSP of the app |

## Global Constraints

- Shell: Git Bash on Windows. Run each command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not add, delete or update a dependency.
- Tests import the built files in `lib/`. Run `corepack pnpm@11.28.5 build` before each `node --test` command.
- Code, test names, comments and error messages are in English. Documents in `docs/UCs/` are in Vietnamese.
- Validation at a boundary uses Zod. The schema is in a `<topic>-validation.ts` file of `packages/contracts/src/`. The file exports `decode<Thing>(value: unknown)`.
- A test file starts with a comment (`docs/conventions/testware.md`). The comment tells the checked behavior, the environment, the command and the source of the expected values.
- An expected value in a test is a literal from the requirement. Do not take an expected value from a constant or a function of the code under test.
- Production code does not export a function, a constant or a type that only a test uses. A test seeds data through a fixture.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Run `corepack pnpm@11.28.5 format` before `format:check`. It can change the layout of the code in a task file. Do not change the code itself.
- Browser code obeys `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`. Do not add CSS to `apps/web/src/styles/`. Each text that the user reads is in `apps/web/src/text.ts`.
- Failures before Revision 6: the table of the report of Task 40. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- Error codes of the design systems: `DESIGN_SYSTEM_NOT_FOUND` (404), `DESIGN_SYSTEM_BUILT_IN` (409), `DESIGN_SYSTEMS_STALE` (409), `MODEL_NOT_SELECTABLE` (409), `DESIGN_PROPOSAL_NOT_FOUND` (404), `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400). Revision 5 added `BRAND_FILE_COUNT_EXCEEDED` (409), `BRAND_FILE_NOT_FOUND` (404) and `DESIGN_RULES_EMPTY` (400). Revision 6 adds `BRAND_FILE_USE_INVALID` (400) and `BRAND_ASSET_NOT_FOUND` (404). A file over 20 MiB gives `ATTACHMENT_TOO_LARGE` (413) from `receiveAttachment`.
- An e2e test with a model uses `startApp` of `apps/host/tests/fixtures/b02-helpers.mjs`, the fake OpenCode of `apps/host/tests/fixtures/fake-opencode.mjs` and the provider `test` with the model `model-a`.

### Task protocol

Each task obeys this protocol. A task file adds only its special conditions and actions.

**STOP when:**

- The output of a command does not match `Expected`.
- A file is different from the description in the task.
- The task needs a decision that the task does not contain.
- The same step failed two times.

**Forbidden:**

- Change a file that is not in the `Files` block of the task.
- Delete, skip or weaken a test or a check.
- Add a comment, a lint-disable directive or `@ts-expect-error`.
- Commit or push.

**Files of each task:** in addition to the `Files` block, each task changes `plan/README.md`, its own task file and `../reports/README.md`, and it creates `../reports/task-NN-<slug>.md`.

**Step `Write the report file and stop`:**

1. Mark the other steps as `- [x]` in the task file. Change the row of the task in this file to `Done` and link `../reports/task-NN-<slug>.md`.
2. Create `../reports/task-NN-<slug>.md` with:
   - One-sentence purpose line after H1 (`Read this file to ...`)
   - Files changed
   - Commands run, with the exit code of each command. For a failed command, copy only the failure lines. For a passed command, copy only the summary line. Do not copy a full log.
   - The tables that the task asks for
   - Each STOP and each retry, with the step and the cause. Write `none` when no STOP or retry occurred.
   - What the commands do not prove
3. Add a row for the task in `../reports/README.md` and run `corepack pnpm@11.28.5 check:docs`.
4. Mark this step as `- [x]`, stop, and send the report summary.

## Review Focus

- The Host rejects a font or logo with the wrong first bytes, and an SVG with a script. Test `A setup keeps logo and font files, checks their first bytes and sets a use` in [Task 43](task-43-keep-logo-and-font-files-in-the-setup.md).
- A font value that names no asset of the design system is invalid. Test `A font value needs a font asset with the same role and hash` in [Task 42](task-42-add-brand-assets-to-the-design-package.md).
- A change of a design system keeps its assets, and the bytes stay after a delete. Test `A saved design system keeps its fonts and logo, and the bytes stay after a delete` in [Task 44](task-44-save-the-assets-of-a-proposal.md).
- A slide loads the embedded font in a real browser. Test `A slide with an embedded font measures with that font` in [Task 45](task-45-embed-fonts-in-the-slides.md).
- The PPTX format does not fail on an embedded font. Test `An embedded font uses the face of system-ui in PPTX` in [Task 45](task-45-embed-fonts-in-the-slides.md).

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 | Done | [Task 1](task-01-record-decisions-in-use-cases.md) |
| 2 | Done | [Task 2](task-02-add-design-catalog.md) |
| 3 | Done | [Task 3](task-03-add-design-system-contracts.md) |
| 4 | Done | [Task 4](task-04-add-settings-schema-4.md) |
| 5 | Done | [Task 5](task-05-add-design-systems-store.md) |
| 6 | Done | [Task 6](task-06-add-design-system-service.md) |
| 7 | Done | [Task 7](task-07-add-design-systems-routes.md) |
| 8 | Done | [Task 8](task-08-diagnose-catalog-callers.md) |
| 9 | Done | [Task 9](task-09-diagnose-run-owner.md) |
| 10 | Done | [Task 10](task-10-record-revision-2-decisions.md) |
| 11 | Done | [Task 11](task-11-add-the-saved-time.md) |
| 12 | Done | [Task 12](task-12-add-the-catalog-to-the-brief-path.md) |
| 13 | Done | [Task 13](task-13-add-the-design-system-match.md) |
| 14 | Done | [Task 14](task-14-connect-the-host-catalog.md) |
| 15 | Done | [Task 15](task-15-preselect-the-recommended-answer.md) |
| 16 | Done | [Task 16](task-16-record-revision-3-decisions.md) |
| 17 | Done | [Task 17](task-17-change-the-deck-design-in-deck-store.md) |
| 18 | Done | [Task 18](task-18-add-the-deck-design-route.md) |
| 19 | Done | [Task 19](task-19-add-the-design-system-data-to-the-browser.md) |
| 20 | Done | [Task 20](task-20-add-the-design-systems-library.md) |
| 21 | Done | [Task 21](task-21-show-the-sample-slide-in-the-interview.md) |
| 22 | Done | [Task 22](task-22-change-the-design-system-from-the-deck-panel.md) |
| 23 | Done | [Task 23](task-23-record-revision-4-decisions.md) |
| 24 | Done | [Task 24](task-24-add-the-brand-reading-and-name-rules.md) |
| 25 | Done | [Task 25](task-25-add-the-setup-contracts.md) |
| 26 | Done | [Task 26](task-26-add-the-reading-run.md) |
| 27 | Done | [Task 27](task-27-save-a-design-system.md) |
| 28 | Done | [Task 28](task-28-add-the-setup-start-and-brand-rules.md) |
| 29 | Done | [Task 29](task-29-stop-and-fail-the-reading.md) |
| 30 | Done | [Task 30](task-30-add-the-review-and-the-save.md) |
| 31 | Done | [Task 31](task-31-add-the-setup-entries-to-the-library.md) |
| 32 | Done | [Task 32](task-32-record-revision-5-decisions.md) |
| 33 | Done | [Task 33](task-33-add-the-brand-file-contracts.md) |
| 34 | Done | [Task 34](task-34-read-the-file-sources-in-the-brand-reading.md) |
| 35 | Done | [Task 35](task-35-add-the-brand-file-store-and-routes.md) |
| 36 | Done | [Task 36](task-36-add-the-files-to-the-reading-run.md) |
| 37 | Done | [Task 37](task-37-add-the-brand-file-data-to-the-browser.md) |
| 38 | Done | [Task 38](task-38-add-the-brand-files-area-to-the-setup.md) |
| 39 | Done | [Task 39](task-39-show-the-file-sources-in-the-review.md) |
| 40 | Done | [Task 40](task-40-record-revision-6-decisions.md) |
| 41 | Done | [Task 41](task-41-add-the-brand-asset-contracts.md) |
| 42 | Done | [Task 42](task-42-add-brand-assets-to-the-design-package.md) |
| 43 | Done | [Task 43](task-43-keep-logo-and-font-files-in-the-setup.md) |
| 44 | Done | [Task 44](task-44-save-the-assets-of-a-proposal.md) |
| 45 | Done | [Task 45](task-45-embed-fonts-in-the-slides.md) |
| 46 | Done | [Task 46](task-46-add-the-asset-data-to-the-browser.md) |
| 47 | Done | [Task 47](task-47-show-the-uses-and-the-assets-in-the-setup.md) |

## Next revision

- Revision 7 adds the start from the theme of a deck (UC-010.A11).
- A later revision puts the logo on the slides of a deck. It lets a change take away a logo or font of a design system. It deletes the rows of `brand_assets` that no design system and no deck uses.
- The rules in words of a design system are in the deck design snapshot, but no generation prompt uses them yet. A later revision quotes them as data in the generation prompt.
- A later revision of UC-002 adds FR-107.d (a color in the deck theme) and its values in `deck_designs`. Then FR-093.d also names those values, and a chat request can change the design system (UC-002.A21).
