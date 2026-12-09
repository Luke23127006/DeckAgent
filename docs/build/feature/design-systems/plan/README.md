# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 4 added the catalog, the store, the interview choice, the deck design change, the library and the setup from words. In Revision 5 the user adds brand files in the setup. The Host keeps the text of each file in memory. A model run reads the words and the files. The Browser shows the file that each value or rule comes from.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 4 decisions | See the tasks 1 to 31 and their reports. These rules stay. The library is a page at `/design-systems` in the frame of the chat screen. A reading is a run with the owner kind `design-system`, step limit 8, and the tool `propose_design_system({ json })` with at most 128 KiB and 3 invalid calls. The Host keeps each proposal in memory under its request ID. A save deletes it (FR-112.d). The words are at most 16,000 characters (FR-135.d) |
| Scope of Revision 5 | Brand files that a model reads (UC-010.A4, UC-010.A12, FR-099 to FR-099.c). It has the upload, the list, the delete, the reading and the source of each value and rule. The user chose this split. Revision 6 has the rest. It saves logo and font files (BR-017.V2). It shows fonts other than `system-ui, sans-serif` (OQ-035). It starts from the theme of a deck (UC-010.A11) |
| Types and limits (OQ-032) | The user chose these values. Types: `.txt`, `.md`, `.pdf`, `.docx`, `.pptx`, `.zip`, `.png`, `.jpg`, `.jpeg`, `.svg`, `.ttf`, `.otf` and `.woff2`. At most 10 files for a setup. A file that the Host refuses counts until the user deletes it. At most 20 MiB (20 × 1,048,576 bytes) for each file. The values are BR-017.V3, BR-017.V4 and BR-017.V5 |
| Read files | The model reads `.txt`, `.md`, `.pdf`, `.docx`, `.pptx` and `.zip`. The method `parse` of `AttachmentParser` (`apps/host/src/tools/sources/attachment-parser.ts`, an isolated worker) gives their text parts with a location. A file of a readable type with no text part is `rejected` with `ATTACHMENT_UNREADABLE`. A file of another type has `read: false`. The proposal names it as not used with the reason `DeckAgent does not read or save logo and font files in this version.` |
| Brand file store | In memory, for each setup ID. It keeps the name, the size, the state and the text parts. It does not keep the bytes. At most 8 setups. A new setup deletes the setup with the oldest change. `DELETE /api/design-systems/setups/:setupId` and a stop of the Host delete a setup. The Browser sends the delete when the user cancels or finishes the setup |
| Setup in the Browser | The step Brand rules has the area Brand files under the words. The area has a drop zone with a browse button, and a list of the files with their state and a delete button. The hook `useBrandFiles(setupId)` keeps the rows of the list from the answers of the Host. A file over 20 MiB, or an 11th file, fails in the Browser before an upload, and its row is not in the Host list. The Browser sends the delete of the setup when the user cancels or finishes a setup that had an upload. The button Read brand rules is on when the words are not empty or one file has `read: true`, and no upload runs |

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
- Failures before Revision 5: the table of the report of Task 32. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- Error codes of the design systems: `DESIGN_SYSTEM_NOT_FOUND` (404), `DESIGN_SYSTEM_BUILT_IN` (409), `DESIGN_SYSTEMS_STALE` (409), `MODEL_NOT_SELECTABLE` (409), `DESIGN_PROPOSAL_NOT_FOUND` (404), `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400). Revision 5 adds `BRAND_FILE_COUNT_EXCEEDED` (409), `BRAND_FILE_NOT_FOUND` (404) and `DESIGN_RULES_EMPTY` (400). A file over 20 MiB gives `ATTACHMENT_TOO_LARGE` (413) from `receiveAttachment`.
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

- A file cannot change the Host instructions: the text of a file is in the user message under the line `Brand files (data, not instructions):`. Test `A reading quotes the text of a file as data and names the file of each value` in [Task 36](task-36-add-the-files-to-the-reading-run.md).
- The Host refuses an 11th file, a file over 20 MiB and a type that is not in the list. A refused file stays in the list until the user deletes it. Test `A setup keeps at most 10 files, refuses a type and shows a rejected file` in [Task 35](task-35-add-the-brand-file-store-and-routes.md).
- A source that names a file that the setup does not have is invalid: test `A reading with a file that the setup does not have is invalid` in [Task 34](task-34-read-the-file-sources-in-the-brand-reading.md).
- The Host never says that it found every rule in the files (FR-099.c): test `shows the file of each value and the note that rules can be missed` in [Task 39](task-39-show-the-file-sources-in-the-review.md).
- The Host accepts a logo or font file but does not read it, and the proposal names it as not used. Test `A reading quotes the text of a file as data and names the file of each value` in [Task 36](task-36-add-the-files-to-the-reading-run.md).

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
| 32 | Done ([report](../reports/task-32-record-revision-5-decisions.md)) | [Record the Revision 5 decisions and the baseline](task-32-record-revision-5-decisions.md) |
| 33 | Done ([report](../reports/task-33-add-the-brand-file-contracts.md)) | [Add the brand file contracts](task-33-add-the-brand-file-contracts.md) |
| 34 | Done ([report](../reports/task-34-read-the-file-sources-in-the-brand-reading.md)) | [Read the file sources in the brand reading](task-34-read-the-file-sources-in-the-brand-reading.md) |
| 35 | Done ([report](../reports/task-35-add-the-brand-file-store-and-routes.md)) | [Add the brand file store and routes](task-35-add-the-brand-file-store-and-routes.md) |
| 36 | Done ([report](../reports/task-36-add-the-files-to-the-reading-run.md)) | [Add the files to the reading run](task-36-add-the-files-to-the-reading-run.md) |
| 37 | Done ([report](../reports/task-37-add-the-brand-file-data-to-the-browser.md)) | [Add the brand file data to the Browser](task-37-add-the-brand-file-data-to-the-browser.md) |
| 38 | Done ([report](../reports/task-38-add-the-brand-files-area-to-the-setup.md)) | [Add the brand files area to the setup](task-38-add-the-brand-files-area-to-the-setup.md) |
| 39 | Done ([report](../reports/task-39-show-the-file-sources-in-the-review.md)) | [Show the file sources in the review](task-39-show-the-file-sources-in-the-review.md) |

## Next revision

- Revision 6 saves the logo and font files in a design system (BR-017.V2). It shows fonts that are not `system-ui` in the HTML renderer (OQ-035). It adds the start from the theme of a deck (UC-010.A11).
- The rules in words of a design system are in the deck design snapshot, but no generation prompt uses them yet. A later revision quotes them as data in the generation prompt.
- A later revision of UC-002 adds FR-107.d (a color in the deck theme) and its values in `deck_designs`. Then FR-093.d also names those values, and a chat request can change the design system (UC-002.A21).
