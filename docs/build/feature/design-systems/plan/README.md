# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revision 1 records the decisions of the product owner in the use cases. It adds a design catalog with built-in and custom design systems. It keeps the custom design systems in `web.sqlite` and adds the Host routes that list and delete them. Two diagnosis tasks record facts for the next revisions. Task 8 records the callers of the catalog in the deck brief path. Task 9 records the parts of `runs/` that expect a chat owner.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135), `docs/UCs/deck.md` (BR-003, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

**References:** Claude Design: the support article "Set up your design system in Claude Design". Claude Design: the blog post "Claude Design now stays on brand for daily work" (2026-06-17). Open Design: `nexu-io/open-design`, the files `docs/design-systems.md` and `design-systems/README.md`.

## Decisions

| Topic | Decision |
| --- | --- |
| Scope of Revision 1 | Catalog, store, list and delete routes, and two diagnoses. The interview does not list custom design systems in Revision 1, because the brief path needs the caller diagnosis first (Task 8). No route creates or changes a design system in Revision 1 |
| Owner of the catalog | `@deckagent/design` owns the type `DesignCatalog` and the rules of a valid design system. The Host module `design-systems` owns the storage. The Host reads the catalog again for each operation, because the user can change it at any time |
| Built-in design systems | `deckagent-neutral` version 1 is the only built-in design system. Its values and the snapshot that `resolveDesign` makes from it do not change. The domain type `DesignSystem` does not change. The wire view adds the field `origin` |
| Scope of storage | One set of custom design systems for all workspaces, in `web.sqlite` (GAP-05: no default for each workspace) |
| Versions | A custom design system has an `id` and a `version`. A change keeps the `id` and the name and adds 1 to the version. The store keeps only the latest version. A deck keeps the snapshot of the version that it used (FR-106). A later request that selects the same design system with a newer version applies the newer version (UC-002.A21) |
| ID of a custom design system | `custom-` followed by `randomUUID()` of `node:crypto`. The ID matches `^[a-z0-9-]{1,100}$`, which `decodeDesignSnapshot` requires |
| Order in the catalog | The built-in design system is first. Then the custom design systems in the order of the store: `ORDER BY name COLLATE NOCASE, id` |
| Model that reads brand rules (OQ-030) | A picker in the setup shows the selectable models (BR-005.V3). The first selection is the selected model of the open chat. When no chat is open, the first selection is the first model of the list. Revision 3 implements it |
| User words and brand files | A rule in the words of the user replaces a rule of a brand file. The proposal names each replaced rule and its file. UC-010.A7 applies only to two brand files, or to two rules in the words of the user |
| Not in Revision 1 | Name comparison (OQ-031) and name length (OQ-033). Revision 3 adds them with the source, the reason and the change of behavior of each value (LESSONS.md LL-002) |
| Prompt injection from brand files | Revision 3 shows each rule to the user before the save (FR-096). The generation prompt quotes the rules as data of the design system, not as instructions. `23-security.md` does not exist, so Revision 3 adds the risk to `docs/open-questions.md` |

## Global Constraints

- Shell: Git Bash on Windows. Run each command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not add, delete or update a dependency.
- Tests import the built files in `lib/`. Run `corepack pnpm@11.28.5 build` before each `node --test` command.
- Code, test names, comments and error messages are in English. Documents in `docs/UCs/` are in Vietnamese.
- Validation at a boundary uses Zod. The schema is in a `<topic>-validation.ts` file of `packages/host/contracts/src/`. The file exports `decode<Thing>(value: unknown)`.
- A test file starts with a comment (`docs/conventions/testware.md`). The comment tells the checked behavior, the environment, the command and the source of the expected values.
- An expected value in a test is a literal from the requirement. Do not take an expected value from a constant or a function of the code under test.
- Production code does not export a function, a constant or a type that only a test uses. A test seeds data through a fixture in `apps/host/tests/fixtures/`.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Error codes of the module `design-systems`: `DESIGN_SYSTEM_NOT_FOUND` (404), `DESIGN_SYSTEM_BUILT_IN` (409), `DESIGN_SYSTEMS_STALE` (409), `DESIGN_SYSTEMS_UNREADABLE` (409). `DESIGN_SYSTEMS_UNREADABLE` tells that a stored row breaks a rule of the catalog, as `CHAT_UNREADABLE` does for a chat.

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
   - Items that a decision table sent to the report
   - Each STOP and each retry, with the step and the cause. Write `none` when no STOP or retry occurred.
   - What the commands do not prove
3. Add a row for the task in `../reports/README.md` and run `corepack pnpm@11.28.5 check:docs`.
4. Mark this step as `- [x]`, stop, and send the report summary.

## Review Focus

- A deck snapshot of a custom design system stays valid after the design system leaves the catalog (FR-106): test `A snapshot of a custom design system decodes after the design system leaves the catalog` in [Task 2](task-02-add-design-catalog.md).
- The snapshot of DeckAgent Neutral does not change, so the fingerprints of saved decks stay valid: the command `test:generation-publication` in [Task 2](task-02-add-design-catalog.md).
- An upgrade from schema version 3 keeps the providers and the preferences: test `An upgrade from schema version 3 keeps the saved rows` in [Task 4](task-04-add-settings-schema-4.md).
- A delete of the built-in design system fails with its own code (FR-112.c): test `The built-in design system is never deleted` in [Task 6](task-06-add-design-system-service.md).
- A delete with an old list version changes nothing: test `A delete with an old version changes nothing` in [Task 7](task-07-add-design-systems-routes.md).

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 | Done ([report](../reports/task-01-record-decisions-in-use-cases.md)) | [Record the decisions in the use cases](task-01-record-decisions-in-use-cases.md) |
| 2 | Done ([report](../reports/task-02-add-design-catalog.md)) | [Add the design catalog](task-02-add-design-catalog.md) |
| 3 | Done ([report](../reports/task-03-add-design-system-contracts.md)) | [Add the design system contracts](task-03-add-design-system-contracts.md) |
| 4 | Done ([report](../reports/task-04-add-settings-schema-4.md)) | [Add schema version 4 of the settings database](task-04-add-settings-schema-4.md) |
| 5 | Done ([report](../reports/task-05-add-design-systems-store.md)) | [Add the design systems store](task-05-add-design-systems-store.md) |
| 6 | Done ([report](../reports/task-06-add-design-system-service.md)) | [Add the design system service](task-06-add-design-system-service.md) |
| 7 | Done ([report](../reports/task-07-add-design-systems-routes.md)) | [Add the design systems routes](task-07-add-design-systems-routes.md) |
| 8 | Done ([report](../reports/task-08-diagnose-catalog-callers.md)) | [Diagnose the catalog callers](task-08-diagnose-catalog-callers.md) |
| 9 | Done ([report](../reports/task-09-diagnose-run-owner.md)) | [Diagnose the run owner](task-09-diagnose-run-owner.md) |

## Next revision

- Revision 2 waits for Task 8. It makes the argument `catalog` required in the brief path and gives the Host catalog to each brief operation. The interview lists the custom design systems. A newer version of the same design system applies to a deck (FR-093.e). The Browser lists and deletes design systems.
- Revision 3 waits for Task 9. It adds the owner kind `design-system` to `runs/` and the run that reads the words of the user and proposes a design system. It adds the model picker and the review with a sample slide (FR-096). It adds the save with name rules (OQ-031, OQ-033) and the change of a custom design system (UC-010.A2).
- Revision 4 adds brand files (logo and font files, BR-017.V2) and fonts that are not `system-ui` in the HTML renderer (OQ-035). It adds a start from the theme of a deck (UC-010.A11).
