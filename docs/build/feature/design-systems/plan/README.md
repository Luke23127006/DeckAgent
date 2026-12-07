# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revision 1 adds the design catalog, the store of custom design systems in `web.sqlite` and the Host routes that list and delete them. Revision 2 gives the Host catalog to the deck brief path, and the interview recommends the design system that the words of the user name. Revision 3 lets the user change the design system of a generated deck. It adds the library with a sample slide, the sample slide in the interview and the delete with a confirmation.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

**References:** Claude Design: the support article "Set up your design system in Claude Design". Open Design: `nexu-io/open-design`, `docs/design-systems.md`. Prototypes: `docs/design/prototypes/design-systems/` (screens A, B, I and K).

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 and 2 decisions | See the tasks 1 to 15 and their reports. These rules stay. A read of a stored Brief never checks the live catalog (FR-106). `DeckStore` reads the catalog from the option `designCatalog`. The custom design systems are one set for all workspaces (GAP-05) |
| Base of Revision 3 | PR #117 is in `main`. Before Task 16, a person rebases `feat/design-systems` onto `main`. PR #117 moves `packages/host/contracts/` to `packages/contracts/`. The package name `@deckagent/host-contracts` does not change |
| Change of the design system of a deck | A control in the deck panel. The Browser sends `PUT /api/sessions/:sessionId/deck/design-system` with `{ changeId, expectedVersion, designSystem: { id, version } }`. No model runs. It is not a `DeckEditOperation`, because the editor commands and the undo queue of PR #117 hold only slide edits and structure edits |
| When a change is possible | Only when the generation state is `generated` and each slide has a published revision (FR-093.f). Else `DESIGN_CHANGE_UNAVAILABLE` (409). The same ID and version as the deck gives `DESIGN_SYSTEM_UNCHANGED` (409). An active run gives `SESSION_BUSY`. Only slides of the format `html` change |
| What a change does | The new snapshot is `resolveDesign({ designSystem, template }, catalog)` with the template of the deck and the live catalog, without theme overrides. Each slide gets a new revision that the HTML adapter builds again from the same `SlideDocument`. Thus content, layout, node style overrides and box overrides stay (FR-093.c). All slides and the deck version commit in one transaction, or nothing commits |
| Place of the deck design | Schema 11 of `decks.sqlite` adds the table `deck_designs(session_id, design)`. The generation snapshot and its receipt do not change. `DeckSnapshot.design` is the row of `deck_designs`, else the design of the generation. A slide that `editDeck` inserts uses `DeckSnapshot.design` |
| Replaced theme values (FR-093.d) | The user-set theme values of a deck are the `themeOverrides` of the Brief version of the generation receipt. The first change names each role whose override value is different from the new theme value. A later change names no role, because the deck then has no user-set value. FR-107.d (a color that the user puts into the deck theme) is not built yet |
| Check of each slide (FR-093.g) | The result has `checked: { slides, warnings: [{ slideId, codes }] }` from the render check in the mode `user-edit`. A slide with a layout warning commits, as after a direct edit. The Browser names it |
| Place of the library | A dialog at the route `/design-systems` over the screen that opened it, the same model as `/settings`. The open chat and its draft stay (prototype A). The sidebar is a part of `ChatScreen`, so a full page as in prototype B would open the chat again |
| Sample slide | The Browser component `DesignSample` draws a 16:9 slide in CSS from the theme values. It does not use the HTML renderer. Swatches show `color.accent`, `color.text`, `color.muted`, `color.surface` and `color.border` |
| Names in the Browser | The Browser names a design system from the list of `GET /api/design-systems`, else from `designSystemNames` of `text.ts`, else by its ID. An interview row finds its design system by the exact name. When zero or two design systems have that name, the row has no sample |
| Menu of a card | A custom design system has the item Delete only. Edit and New from this come in Revision 4. A built-in design system has no menu (FR-112) |
| Owner of the catalog | `@deckagent/design` owns the type `DesignCatalog` and the rules of a valid design system. The Host module `design-systems` owns the storage. The Host reads the catalog again for each operation |
| Versions | A change of a custom design system keeps the `id` and the name and adds 1 to the version. The store keeps only the latest version. A deck keeps the snapshot of the version that it used (FR-106). A newer version of the design system of the deck applies as a change (FR-093.e) |
| Model that reads brand rules (OQ-030) | A picker in the setup shows the selectable models (BR-005.V3). Revision 4 implements it |
| User words and brand files | A rule in the words of the user replaces a rule of a brand file. UC-010.A7 applies only to two brand files, or to two rules in the words of the user |
| Not in Revisions 1 to 3 | Name comparison (OQ-031) and name length (OQ-033). Revision 4 adds them with the source, the reason and the change of behavior of each value (LESSONS.md LL-002) |
| Prompt injection from brand files | Revision 4 shows each rule to the user before the save (FR-096). The generation prompt quotes the rules as data, not as instructions |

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
- Browser code obeys `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`. Do not add CSS to `apps/web/src/styles/`. Each text that the user reads is in `apps/web/src/text.ts`.
- Failures before Revision 3: the table of the report of Task 16. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- A command that uses the CDP renderer runs with `TEMP` and `TMP` set to `C:\Users\THIEN DUC\AppData\Local\Temp`. The short path `THIEND~1` makes the renderer refuse its root (report of Task 16).
- Error codes of Revision 3: `DESIGN_CHANGE_UNAVAILABLE` (409), `DESIGN_SYSTEM_UNCHANGED` (409), and `DESIGN_SYSTEM_NOT_FOUND` (404) from Revision 1.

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

- All slides change or none, and the content and the slide styles stay: test `A deck changes to another design system, keeps content and slide styles, names the replaced theme values and checks each slide again` in [Task 17](task-17-change-the-deck-design-in-deck-store.md).
- No change before the generation ends, and no change for a stale version: test `A design change is refused before the deck is generated, for a stale version, for the same version and outside the catalog` in [Task 17](task-17-change-the-deck-design-in-deck-store.md).
- A newer version of the same design system applies, and a new slide uses the deck design: test `A newer version of the same design system applies, a second change names no replaced value, and a new slide uses the deck design` in [Task 17](task-17-change-the-deck-design-in-deck-store.md).
- The delete asks first and tells that each deck keeps its theme: test `deletes a custom design system only after the confirmation` in [Task 20](task-20-add-the-design-systems-library.md).
- The deck panel sends the version of the catalog and shows the replaced values: test `changes the design system of the deck and names the replaced theme values` in [Task 22](task-22-change-the-design-system-from-the-deck-panel.md).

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

## Next revision

- Revision 4 adds the owner kind `design-system` to `runs/` (Task 9). It adds the run that reads the words of the user and proposes a design system. It adds the model picker and the review with a sample slide (FR-096). It adds the save with name rules (OQ-031, OQ-033) and the change of a custom design system (UC-010.A2). It adds the menu items Edit and New from this.
- Revision 5 adds brand files (logo and font files, BR-017.V2) and fonts that are not `system-ui` in the HTML renderer (OQ-035). It adds a start from the theme of a deck (UC-010.A11).
- A later revision of UC-002 adds FR-107.d (a color in the deck theme) and its values in `deck_designs`. Then FR-093.d also names those values, and a chat request can change the design system (UC-002.A21).
