# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 11 added the catalog, the library, the setup and brand files. They also added the logo, the style summary, the slide frame, the slide layout and template v4. Revision 12 removes the deck kinds, the content description and the preferred layouts. It also removes the 10 built-in design systems of the deck kinds and templates v1 to v3. Then it makes one layout definition for HTML and PPTX and divides the two largest files. Pass 1 (Tasks 104 to 106) records the decisions and finds the facts. The planner writes pass 2 from the reports of Tasks 105 and 106.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3, `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, BR-017.V13, FR-096 to FR-099.m, FR-106 to FR-106.c, FR-112, FR-135, FR-144). OQ-035 in `docs/open-questions.md`. `docs/UCs/deck.md` (BR-003, BR-018, BR-018.V4, FR-008, FR-021, FR-022, FR-093, FR-145, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 11 decisions | They stay, except where this table changes them. The plans of Revisions 10 and 11 are in the Git history of this file |
| Direction | The user changed the direction of UC-010 on 2026-12-13. Before a new feature, Revision 12 removes the old parts and refactors the code |
| Deck kinds | Revision 12 removes `DeckKind`, `deckKinds`, the outline parts of each kind and the interview topic `deck-kind`. It also removes `deckKind` of the Brief and of a design system, the kind choice of the setup and the kind groups of the library |
| Content and preferred layouts | Revision 12 removes the content field of the setup and `preferredLayouts` of a design system. It also removes `layouts`, `uncovered` and `uncoveredContent` of a proposal, and the lines of the reading prompt for them |
| Built-in design systems | Only DeckAgent Neutral (`deckagent-neutral`, version 1) stays. Revision 12 removes the 10 built-in design systems of the deck kinds. Revision 12 does not bundle the font files of Task 103 |
| Templates | Only `html-basic` version 4 stays. Revision 12 removes versions 1 to 3 and each branch for them, for example `template?.version === 1` and the v3/v4 split of the CSS |
| Old data | At the first start after the update, a migration removes each deck on template version 1, 2 or 3. It also removes the outline and the Brief of the chat of that deck. The chat and its messages stay. The migration also removes `deckKind` and `preferredLayouts` from each saved design system and the `deck-kind` questions and answers from the stored data. After the migration, no code reads the old forms. Pass 2 gives the exact steps from the report of Task 105 |
| Format | One design system is for one format (HTML or PPTX). Revision 12 does not add a format field. A later revision adds it with the step where the user selects the format first |
| Layout definition | Each layout of template v4 gets one data definition that the HTML renderer and the PPTX solver both read. Pass 2 gives its shape from the report of Task 106 |
| File division | The last tasks of Revision 12 divide `packages/presentation/design/src/index.ts` and `apps/web/src/pages/design-systems/design-system-setup.tsx` without a change of behavior |

## Global Constraints

- Shell: Git Bash on Windows. Run each command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not add, remove or update a dependency.
- Tests import the built files in `lib/`. Run `corepack pnpm@11.28.5 build` before each `node --test` command.
- Code, tests and messages are in English. `docs/UCs/` is in Vietnamese.
- Validation at a boundary uses Zod. The schema is in a `<topic>-validation.ts` file of `packages/contracts/src/`. The file exports `decode<Thing>(value: unknown)`.
- A test file starts with a comment (`docs/conventions/testware.md`). The comment tells the checked behavior, the environment, the command and the source of the expected values.
- An expected value in a test is a literal from the requirement. Do not take an expected value from a constant or a function of the code under test.
- Production code does not export a function, a constant or a type that only a test uses.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Run `corepack pnpm@11.28.5 format` before `format:check`. Do not change the code itself.
- Browser code obeys `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`. Do not add CSS to `apps/web/src/styles/`. Each text that the user reads is in `apps/web/src/text.ts`.
- Failures before Revision 12: the table `Baseline` of the report of Task 104. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- Set `TEMP` and `TMP` to `C:\Users\THIEN DUC\AppData\Local\Temp` before each `node --test` command and each `test:` script: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp'`. When a test fails with `EPERM` on a folder in `Temp`, run only that test file again one time. Record each such retry in the report.
- `test:web` runs with `--maxWorkers=2 --testTimeout=15000`. Without these flags it gives timeouts on this computer.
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
- Remove, skip or weaken a test or a check.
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

- No task of pass 1 changes code. Pass 2 adds the lines of Revision 12.

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 to 20 | Done | [1](task-01-record-decisions-in-use-cases.md) [2](task-02-add-design-catalog.md) [3](task-03-add-design-system-contracts.md) [4](task-04-add-settings-schema-4.md) [5](task-05-add-design-systems-store.md) [6](task-06-add-design-system-service.md) [7](task-07-add-design-systems-routes.md) [8](task-08-diagnose-catalog-callers.md) [9](task-09-diagnose-run-owner.md) [10](task-10-record-revision-2-decisions.md) [11](task-11-add-the-saved-time.md) [12](task-12-add-the-catalog-to-the-brief-path.md) [13](task-13-add-the-design-system-match.md) [14](task-14-connect-the-host-catalog.md) [15](task-15-preselect-the-recommended-answer.md) [16](task-16-record-revision-3-decisions.md) [17](task-17-change-the-deck-design-in-deck-store.md) [18](task-18-add-the-deck-design-route.md) [19](task-19-add-the-design-system-data-to-the-browser.md) [20](task-20-add-the-design-systems-library.md) |
| 21 to 40 | Done | [21](task-21-show-the-sample-slide-in-the-interview.md) [22](task-22-change-the-design-system-from-the-deck-panel.md) [23](task-23-record-revision-4-decisions.md) [24](task-24-add-the-brand-reading-and-name-rules.md) [25](task-25-add-the-setup-contracts.md) [26](task-26-add-the-reading-run.md) [27](task-27-save-a-design-system.md) [28](task-28-add-the-setup-start-and-brand-rules.md) [29](task-29-stop-and-fail-the-reading.md) [30](task-30-add-the-review-and-the-save.md) [31](task-31-add-the-setup-entries-to-the-library.md) [32](task-32-record-revision-5-decisions.md) [33](task-33-add-the-brand-file-contracts.md) [34](task-34-read-the-file-sources-in-the-brand-reading.md) [35](task-35-add-the-brand-file-store-and-routes.md) [36](task-36-add-the-files-to-the-reading-run.md) [37](task-37-add-the-brand-file-data-to-the-browser.md) [38](task-38-add-the-brand-files-area-to-the-setup.md) [39](task-39-show-the-file-sources-in-the-review.md) [40](task-40-record-revision-6-decisions.md) |
| 41 to 60 | Done | [41](task-41-add-the-brand-asset-contracts.md) [42](task-42-add-brand-assets-to-the-design-package.md) [43](task-43-keep-logo-and-font-files-in-the-setup.md) [44](task-44-save-the-assets-of-a-proposal.md) [45](task-45-embed-fonts-in-the-slides.md) [46](task-46-add-the-asset-data-to-the-browser.md) [47](task-47-show-the-uses-and-the-assets-in-the-setup.md) [48](task-48-record-revision-7-decisions.md) [49](task-49-add-the-logo-placement-and-deck-start-contracts.md) [50](task-50-add-the-logo-placement-to-the-design-package.md) [51](task-51-put-the-logo-on-html-slides.md) [52](task-52-put-the-logo-on-pptx-slides.md) [53](task-53-start-from-a-deck-and-save-the-placement.md) [54](task-54-add-the-deck-start-and-placement-data-to-the-browser.md) [55](task-55-show-the-deck-start-and-the-logo-placement.md) [56](task-56-record-revision-8-decisions.md) [57](task-57-quote-the-rules-in-the-generation-prompt.md) [58](task-58-add-the-pptx-placement-and-the-asset-removal-to-the-design-package.md) [59](task-59-read-the-logo-placement-from-a-sample-pptx.md) [60](task-60-remove-a-logo-or-font-from-a-proposal.md) |
| 61 to 80 | Done | [61](task-61-delete-unused-brand-assets-at-start.md) [62](task-62-remove-assets-in-the-review.md) [63](task-63-record-revision-9-decisions.md) [64](task-64-add-the-frame-to-the-design-package.md) [65](task-65-find-the-slide-frame.md) [66](task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md) [67](task-67-check-the-real-sample-files.md) [68](task-68-propose-and-save-the-frame.md) [69](task-69-draw-the-frame-on-html-slides.md) [70](task-70-draw-the-frame-on-pptx-slides.md) [71](task-71-show-and-remove-the-frame-in-the-review.md) [72](task-72-record-revision-10-decisions.md) [73](task-73-add-the-slide-layout-to-the-design-package.md) [74](task-74-find-the-slide-layout.md) [75](task-75-read-the-slides-of-a-sample-pptx.md) [76](task-76-propose-and-save-the-slide-layout.md) [77](task-77-draw-the-slide-layout-on-html-slides.md) [78](task-78-draw-the-slide-layout-on-pptx-slides.md) [79](task-79-ask-for-cover-and-section-slides.md) [80](task-80-give-the-layout-of-each-slide.md) |
| 81 to 84 | Done | [81](task-81-show-the-chrome-on-slides.md) [82](task-82-show-and-remove-the-slide-layout-in-the-review.md) [83](task-83-show-the-frame-on-library-cards.md) [84](task-84-check-the-real-sample-files.md) |
| 85 to 103 | Done | [85](task-85-record-revision-11-decisions.md) [86](task-86-add-the-accent-roles.md) [87](task-87-extend-the-frame-and-the-slide-kind-style.md) [88](task-88-draw-the-new-frame-on-html-slides.md) [89](task-89-draw-the-new-frame-on-pptx-slides.md) [90](task-90-add-template-v4-to-the-design-package.md) [91](task-91-draw-agenda-cards-big-number-and-closing-in-html.md) [92](task-92-draw-timeline-quote-and-table-in-html.md) [93](task-93-draw-the-v4-layouts-in-pptx.md) [94](task-94-use-the-new-layouts-in-generation-and-editing.md) [95](task-95-add-the-deck-kinds.md) [96](task-96-add-the-ten-built-in-design-systems.md) [97](task-97-ask-the-deck-kind-in-the-interview.md) [98](task-98-propose-the-deck-kind-and-the-preferred-layouts.md) [99](task-99-show-the-deck-kind-and-the-content-in-the-setup.md) [100](task-100-use-the-preferred-layouts-in-the-outline.md) [101](task-101-group-the-library-by-deck-kind.md) [102](task-102-show-the-part-number.md) [103](task-103-investigate-the-font-files.md) |
| 104 | Done | [Task 104](task-104-record-revision-12-decisions.md), [report](../reports/task-104-record-revision-12-decisions.md) |
| 105 | Done | [Task 105](task-105-diagnose-the-stored-old-data.md), [report](../reports/task-105-diagnose-the-stored-old-data.md) |
| 106 | Done | [Task 106](task-106-investigate-the-layout-definitions.md), [report](../reports/task-106-investigate-the-layout-definitions.md) |

## Next revision

Pass 2 of Revision 12 waits for the reports of Tasks 105 and 106:

- The migration of the old data, then the removals in `packages/contracts`, `packages/presentation/design`, `packages/presentation/deck`, `apps/host` and `apps/web`, with the tests of the removed behavior.
- One data definition for each layout of template v4, read by `packages/presentation/html/src/controlled-template.ts` and `packages/presentation/pptx/src/layout-solver.ts`.
- The division of the two largest files.
