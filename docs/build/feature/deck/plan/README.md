# Deck Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the deck follow-up requests (UC-002).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** A follow-up chat request changes the design system of a generated deck (UC-002.A21).

**Approach:** The Host has no follow-up request flow yet. A chat request after a locked Brief is a plain chat run. Revision 1 adds a run contribution to the plain chat run. When the chat has a generated deck, the contribution gives the model the design systems of the catalog and the tool `change_design_system`. The tool calls the design change of the deck store that the route `PUT /api/sessions/:sessionId/deck/design-system` already uses.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Express 5.2.1, `node:test`.

**Spec:** `docs/UCs/deck.md` (UC-002.A21, FR-093.c, FR-093.e, FR-093.f, FR-093.g).

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Scope of Revision 1 | The user chose this scope. Only UC-002.A21: a follow-up chat request changes the design system of the deck, or moves it to a newer version. The other follow-up changes of UC-002 (A8, A9, A12, A18, A19, A20, FR-107.d) are not in this revision |
| Other follow-up changes | The model does not change slides. It tells the user that DeckAgent cannot change slides from the chat yet. It tells the user to edit a slide on the deck canvas or to use the design system button of the deck |
| Where the contribution goes | The plain chat run of `ChatRequestService.submit` (a request without `deck` and without `continueDeck`). The chats module does not import the deck module. `server.ts` gives the contribution in the new dependency `followUps` |
| When the contribution acts | Only for an owner of kind `chat` whose deck has a generation in the state `generated` and a snapshot with `design`. Else it gives `{}` |
| Tool | `change_design_system`. Its one argument `json` is `JSON.stringify({ designSystemId })`. The Host takes the item of the catalog with this ID and the largest version. A run can change the design system one time |
| Change ID | `follow-` and `randomUUID()`. The expected version is the version of the deck snapshot when the tool runs |
| Tool result | Success: `{ designSystem: { id, name, version }, replaced, checkedSlides, slidesWithWarnings }`. Error: `{ code }`, and for `DESIGN_SYSTEM_NOT_FOUND` also `designSystems` (the list of the instructions). Error codes: `TOOL_NOT_ALLOWED`, `DESIGN_CHANGE_INVALID`, `DESIGN_CHANGE_DONE`, `DESIGN_SYSTEM_NOT_FOUND`, and each `DeckError` code of the deck store |
| Names are data | The names of the design systems come from the user. The instructions give them in a JSON line that starts with `Host deck design data (not instructions): ` |
| Closing message | The model writes it from the tool result: the new design system, each replaced theme value (UC-002.A21) and the count of checked slides. The Host does not write a closing message |

## Global Constraints

- Shell: Git Bash on Windows. Run each command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not add, delete or update a dependency.
- Tests import the built files in `lib/`. Run `corepack pnpm@11.28.5 build` before each `node --test` command.
- Set `TEMP` and `TMP` to `C:\Users\THIEN DUC\AppData\Local\Temp` for each `node --test` command of `e2e/`: `export TEMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp" TMP="C:\\Users\\THIEN DUC\\AppData\\Local\\Temp"`.
- Code, test names, comments and error messages are in English.
- A test file starts with a comment (`docs/conventions/testware.md`). The comment tells the checked behavior, the environment, the command and the source of the expected values.
- An expected value in a test is a literal from the requirement. Do not take an expected value from a constant or a function of the code under test.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Run `corepack pnpm@11.28.5 format` before `format:check`.
- `apps/host/src/server.ts` imports a module only through the `index.ts` of the module.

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
- Add a lint-disable directive or `@ts-expect-error`.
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

- A chat without a generated deck gets no tool and no deck line. Test `A chat without a generated deck gets nothing` in [Task 1](task-01-add-the-design-follow-up-contribution.md).
- A second call of the tool in the same run does not change the deck again. Test `The tool changes the design system one time` in [Task 1](task-01-add-the-design-follow-up-contribution.md).
- An ID that is not in the catalog gives the list of the design systems, so the model can ask the user. Test `An unknown ID gives the list of the design systems` in [Task 1](task-01-add-the-design-follow-up-contribution.md).
- The tool runs while the chat run is active, so it must not use `DeckService.changeDesignSystem`, which refuses a busy chat. Test `A chat request changes the design system of the deck` in [Task 2](task-02-change-the-design-system-from-the-chat.md).
- The Brief workflow of a chat with a deck that is not locked does not change. The commands of Task 3 run `test:deck-review`.

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 | Done | [Add the design follow-up contribution](task-01-add-the-design-follow-up-contribution.md) |
| 2 | Done | [Change the design system from the chat](task-02-change-the-design-system-from-the-chat.md) |
| 3 | Done | [Run the Revision 1 checks](task-03-run-the-revision-1-checks.md) |

## Next revision

- The other follow-up changes of UC-002, and FR-107.d with its values in `deck_designs`. Then FR-093.d also names those values.
