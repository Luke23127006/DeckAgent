# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 3 added the catalog, the store, the interview choice, the deck design change and the library. Revision 4 lets the user make and change a custom design system from rules in words. A model run reads the words. The Browser shows the proposal with a sample slide. The Host saves it with the name rules.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

**References:** Claude Design: the support article "Set up your design system in Claude Design". Open Design: `nexu-io/open-design`, `docs/design-systems.md`. Prototypes: `docs/design/prototypes/design-systems/` (screens A to G, I and K).

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 3 decisions | See the tasks 1 to 22 and their reports. These rules stay. A read of a stored Brief never checks the live catalog (FR-106). The custom design systems are one set for all workspaces (GAP-05). The library is a page at `/design-systems` in the frame of the chat screen, which stays mounted but hidden, so the chat and its draft stay (changed after the review of the prototypes). `DesignSample` draws a slide in CSS from the theme. The Browser gets the name of a design system from the list. Else it uses `designSystemNames` of `text.ts`, else the ID |
| Scope of Revision 4 | The start from a design system, the rules in words, the model picker (FR-135.c) and the reading run. The review with a sample slide (FR-096). The save of a new design system, and the change of a custom design system (UC-010.A2). Not in Revision 4: brand files (UC-010.A4, UC-010.A12, FR-099), the start from a deck theme (UC-010.A11) and fonts other than `system-ui, sans-serif` (OQ-035) |
| Owner of a reading run | `RunOwnerKind` is `'chat' \| 'design-system'`. The owner ID is a setup ID that the Browser makes with `crypto.randomUUID()`. A `design-system` run writes no chat message and links no attachment. The request routes `/api/requests/:requestId/*` give `REQUEST_NOT_FOUND` (404) for it |
| Reading run | Owner `design-system`, the selected model, no source kinds, no public research, step limit 8 (the limit of the brief run). The words of the user are the run input, at most 16,000 characters (the draft limit of `draft.store.ts`). The instructions quote the starting design system as data. The only tool is `propose_design_system({ json })`, with at most 128 KiB, as `brief-tool-protocol.ts`. After 3 invalid calls, the tool gives `DESIGN_READING_REPAIR_LIMIT` (the repair limit of `brief-tool-protocol.ts`) |
| Proposal | The Host keeps each proposal in memory under its request ID. A save or a stop of the Host deletes it (FR-112.d, UC-010.A5). Status: `reading`, `proposed`, `failed` or `stopped`. A run that ends without a valid tool call is `failed` with `DESIGN_PROPOSAL_MISSING` (UC-010.A9) |
| Theme of a proposal | Each role starts from the starting design system (FR-097). A role that the reading sets has the source `words`, else `kept`. The Host keeps a color in upper case. A font other than `system-ui, sans-serif` stays `kept`, and the proposal names it as not used with the kind `font` (FR-096.b) |
| Save | `POST /api/design-systems` with `{ requestId, name, expectedVersion }`. A new design system gets the ID `ds-<uuid>`, version 1 and the name. A change (UC-010.A2) has `name: null`, keeps the ID and the name and adds 1 to the version (FR-097.d). The Host refuses a proposal with a conflict (UC-010.A7). Each save updates the saved time (FR-097.e) |
| Name rules | Two names are the same name after trim, one space for each run of white space, Unicode NFC and lower case. The user chose this rule for OQ-031 (FR-097.f). The Host saves the name after trim, with one space for each run of white space. A name has 1 to 200 characters (FR-097.g, the user chose the limit of the list contract for OQ-033). The names of built-in design systems take part |
| Setup in the Browser | A view inside the library page with the steps Start from, Brand rules, Review and Save (prototypes C to G). The Browser asks for the proposal each 750 ms while it is `reading` (the poll time of `use-conversation.ts`). The first model is the model of the chat of the dialog background, else the first model of the first provider (FR-135.c) |
| Menu of a card | A built-in design system has the item New from this (FR-112.b). A custom design system has Edit, New from this and Delete. The button New design system starts at the step Start from with the default design system |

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
- Failures before Revision 4: the table of the report of Task 23. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- A command that uses the CDP renderer runs with `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp`. The short path `THIEND~1` makes the renderer refuse its root (report of Task 16).
- Error codes of the design systems: `DESIGN_SYSTEM_NOT_FOUND` (404), `DESIGN_SYSTEM_BUILT_IN` (409) and `DESIGN_SYSTEMS_STALE` (409) from Revision 1. Revision 4 adds `MODEL_NOT_SELECTABLE` (409), `DESIGN_PROPOSAL_NOT_FOUND` (404), `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400).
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

- The words of the user cannot change the Host instructions, and a font other than the system font is not used: test `A reading proposes a design system from the words, keeps the other values and changes no chat` in [Task 26](task-26-add-the-reading-run.md).
- A run of a setup is not a chat run: the same test in [Task 26](task-26-add-the-reading-run.md) checks `GET /api/requests/:requestId` and the chat list.
- The Host does not save a proposal with a conflict or a name of another design system: test `A save refuses a conflict, a taken name and a stale list, and saves a new design system once` in [Task 27](task-27-save-a-design-system.md).
- A change keeps the ID and the name and adds 1 to the version: test `A change of a custom design system keeps its ID and name and adds 1 to the version` in [Task 27](task-27-save-a-design-system.md).
- A failed reading keeps the words: test `keeps the words and names the reason when the reading fails` in [Task 29](task-29-stop-and-fail-the-reading.md).

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 | Done | [Record the decisions in the use cases](task-01-record-decisions-in-use-cases.md) |
| 2 | Done | [Add the design catalog](task-02-add-design-catalog.md) |
| 3 | Done | [Add the design system contracts](task-03-add-design-system-contracts.md) |
| 4 | Done | [Add schema version 4 of the settings database](task-04-add-settings-schema-4.md) |
| 5 | Done | [Add the design systems store](task-05-add-design-systems-store.md) |
| 6 | Done | [Add the design system service](task-06-add-design-system-service.md) |
| 7 | Done | [Add the design systems routes](task-07-add-design-systems-routes.md) |
| 8 | Done | [Diagnose the catalog callers](task-08-diagnose-catalog-callers.md) |
| 9 | Done | [Diagnose the run owner](task-09-diagnose-run-owner.md) |
| 10 | Done | [Record the Revision 2 decisions in the use cases](task-10-record-revision-2-decisions.md) |
| 11 | Done | [Add the saved time](task-11-add-the-saved-time.md) |
| 12 | Done | [Add the catalog to the brief path](task-12-add-the-catalog-to-the-brief-path.md) |
| 13 | Done | [Add the design system match](task-13-add-the-design-system-match.md) |
| 14 | Done | [Connect the Host catalog](task-14-connect-the-host-catalog.md) |
| 15 | Done | [Preselect the recommended answer](task-15-preselect-the-recommended-answer.md) |
| 16 | Done ([report](../reports/task-16-record-revision-3-decisions.md)) | [Record the Revision 3 decisions and the baseline](task-16-record-revision-3-decisions.md) |
| 17 | Done ([report](../reports/task-17-change-the-deck-design-in-deck-store.md)) | [Change the deck design in DeckStore](task-17-change-the-deck-design-in-deck-store.md) |
| 18 | Done ([report](../reports/task-18-add-the-deck-design-route.md)) | [Add the Host route of the deck design](task-18-add-the-deck-design-route.md) |
| 19 | Done ([report](../reports/task-19-add-the-design-system-data-to-the-browser.md)) | [Add the design system data to the Browser](task-19-add-the-design-system-data-to-the-browser.md) |
| 20 | Done ([report](../reports/task-20-add-the-design-systems-library.md)) | [Add the design systems library](task-20-add-the-design-systems-library.md) |
| 21 | Done ([report](../reports/task-21-show-the-sample-slide-in-the-interview.md)) | [Show the sample slide in the interview](task-21-show-the-sample-slide-in-the-interview.md) |
| 22 | Done ([report](../reports/task-22-change-the-design-system-from-the-deck-panel.md)) | [Change the design system from the deck panel](task-22-change-the-design-system-from-the-deck-panel.md) |
| 23 | Done ([report](../reports/task-23-record-revision-4-decisions.md)) | [Record the Revision 4 decisions and the baseline](task-23-record-revision-4-decisions.md) |
| 24 | Done ([report](../reports/task-24-add-the-brand-reading-and-name-rules.md)) | [Add the brand reading and the name rules](task-24-add-the-brand-reading-and-name-rules.md) |
| 25 | Done ([report](../reports/task-25-add-the-setup-contracts.md)) | [Add the setup contracts](task-25-add-the-setup-contracts.md) |
| 26 | Done ([report](../reports/task-26-add-the-reading-run.md)) | [Add the reading run](task-26-add-the-reading-run.md) |
| 27 | Done ([report](../reports/task-27-save-a-design-system.md)) | [Save a design system](task-27-save-a-design-system.md) |
| 28 | Done ([report](../reports/task-28-add-the-setup-start-and-brand-rules.md)) | [Add the setup start and brand rules](task-28-add-the-setup-start-and-brand-rules.md) |
| 29 | Done ([report](../reports/task-29-stop-and-fail-the-reading.md)) | [Stop and fail the reading](task-29-stop-and-fail-the-reading.md) |
| 30 | Done ([report](../reports/task-30-add-the-review-and-the-save.md)) | [Add the review and the save](task-30-add-the-review-and-the-save.md) |
| 31 | Done ([report](../reports/task-31-add-the-setup-entries-to-the-library.md)) | [Add the setup entries to the library](task-31-add-the-setup-entries-to-the-library.md) |

## Next revision

- Revision 5 adds brand files (logo and font files, BR-017.V2, UC-010.A4, UC-010.A12) and fonts that are not `system-ui` in the HTML renderer (OQ-035). It adds a start from the theme of a deck (UC-010.A11).
- The rules in words of a design system are in the deck design snapshot, but no generation prompt uses them yet. A later revision quotes them as data in the generation prompt.
- A later revision of UC-002 adds FR-107.d (a color in the deck theme) and its values in `deck_designs`. Then FR-093.d also names those values, and a chat request can change the design system (UC-002.A21).

