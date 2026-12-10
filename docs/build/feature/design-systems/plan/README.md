# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 6 added the catalog, the store and the library. They also added the setup from words, the reading of brand files, and the logo and font files. Revision 7 added the start from a deck and the placement of the logo. Revision 8 added the rules in the generation prompt and the logo placement from a sample PPTX. It also added the removal of an asset and the cleanup of unused bytes. In Revision 9 a sample PPTX gives a style summary for the theme. It also gives a slide frame: the filled shapes that repeat on the slides. Each slide shows the frame behind its content.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, BR-017.V9, FR-096 to FR-099, FR-099.i, FR-099.j, FR-106, FR-112, FR-135, FR-144), OQ-035 in `docs/open-questions.md`, `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 8 decisions | See the tasks 1 to 62 and their reports. These rules stay, except the rows of this table that change them |
| Scope of Revision 9 | The user chose this. A sample PPTX gives a style summary for the reading model, and a slide frame. These items are not in scope: the box and the alignment of the title, and page numbers. Also text that repeats on the slides, pictures that fill a slide, cover and section slides, and the theme part of a PPTX. A later revision can add cover and section slides |
| Frame shape | `FrameShape = { kind: 'rect' \| 'roundRect' \| 'ellipse'; x: number; y: number; width: number; height: number; fill: string }`. The box is in fractions of the slide size. It can go out of the slide. `fill` is `#` and 6 uppercase hex digits. A frame has 1 to 12 shapes |
| Frame in the data | `DesignSystem.frame` and `DesignSnapshot.frame` are optional. They have no key when there is no frame. The snapshot copies the frame, so the fingerprint changes with it. The proposal has `frame: readonly FrameShape[]` (empty for no frame), `frameFrom: 'kept' \| 'file' \| null` and `frameFile: BrandSource \| null`. The payload of a `design_systems` row has `frame` only when the frame is not empty |
| Frame on slides | The frame is behind the content of each slide. It adds no element, so no content moves and the layout checks do not change. HTML: the first layer of the `background` of `body`, one SVG data URL of 1280 x 720 px. PPTX: shapes that the build adds before the content. The SVG preview of a PPTX slide and `DesignSample` of the browser also draw it. Paint order: frame, content, logo |
| Frame order in a proposal | The frame of the first `.pptx` file in upload order that gives a frame. When no file gives a frame, the frame of the starting design system or deck, with `frameFrom: 'kept'`. When that has no frame, `frame` is empty and `frameFrom` is `null` |
| Remove the frame | `DELETE /api/design-systems/proposals/:requestId/frame` gives `200` and the `DesignSystemProposalView`. It makes `frame` empty, and `frameFrom` and `frameFile` `null`. It changes only the proposal. A proposal that is not `proposed` gives `DESIGN_PROPOSAL_NOT_FOUND` (404) |
| Style summary | The Host adds one text part with the label `style summary` to each read `.pptx` brand file. The reading model takes theme values from it like from other text, with the file and the location `style summary` as the source |

## Global Constraints

- Shell: Git Bash on Windows. Run each command from the repository root.
- Package manager: `corepack pnpm@11.28.5`. Do not add, remove or update a dependency.
- Tests import the built files in `lib/`. Run `corepack pnpm@11.28.5 build` before each `node --test` command.
- Code, test names, comments and error messages are in English. Documents in `docs/UCs/` are in Vietnamese.
- Validation at a boundary uses Zod. The schema is in a `<topic>-validation.ts` file of `packages/contracts/src/`. The file exports `decode<Thing>(value: unknown)`.
- A test file starts with a comment (`docs/conventions/testware.md`). The comment tells the checked behavior, the environment, the command and the source of the expected values.
- An expected value in a test is a literal from the requirement. Do not take an expected value from a constant or a function of the code under test.
- Production code does not export a function, a constant or a type that only a test uses. A test seeds data through a fixture.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Run `corepack pnpm@11.28.5 format` before `format:check`. It can change the layout of the code in a task file. Do not change the code itself.
- Browser code obeys `docs/build/refactor/web-react/web-rules.md` and `apps/web/DESIGN.md`. Do not add CSS to `apps/web/src/styles/`. Each text that the user reads is in `apps/web/src/text.ts`.
- Failures before Revision 9: the table of the report of Task 63. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- Set `TEMP` and `TMP` to `C:\Users\THIEN DUC\AppData\Local\Temp` before each `node --test` command and each `test:` script: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp'`. When a test fails with `EPERM` on a folder in `Temp`, run only that test file again one time. Record each such retry in the report.
- A sample PPTX of a test comes from `apps/host/tests/fixtures/sample-pptx.mjs`. Do not copy a PPTX file into the repository.
- Error codes: each task names the codes that it uses. `apps/host/src/modules/design-systems/design-systems.errors.ts` has the status of each code.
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

- A repeated dark shape behind dark text does not go into the frame. Test `A dark shape behind the text and a repeated text box stay out of the frame` in [Task 65](task-65-find-the-slide-frame.md).
- The HTML layout check accepts a slide with a frame. Test `A slide with a frame passes the layout check and has the same elements` in [Task 69](task-69-draw-the-frame-on-html-slides.md).
- A change of the frame changes the snapshot fingerprint, so the deck builds the slides again. Test in [Task 64](task-64-add-the-frame-to-the-design-package.md).
- A deck that changes to a design system with a frame keeps the frame in its snapshot and builds each slide. Test `A generated deck changes to a custom design system over HTTP` in [Task 69](task-69-draw-the-frame-on-html-slides.md).
- A save after the removal of the frame stores no `frame` key. Test `The review removes the frame, and the save stores no frame` in [Task 68](task-68-propose-and-save-the-frame.md).
- The style summary does not count the text colour of a slide that a picture fills. Test in [Task 66](task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md).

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
| 48 | Done | [Task 48](task-48-record-revision-7-decisions.md) |
| 49 | Done | [Task 49](task-49-add-the-logo-placement-and-deck-start-contracts.md) |
| 50 | Done | [Task 50](task-50-add-the-logo-placement-to-the-design-package.md) |
| 51 | Done | [Task 51](task-51-put-the-logo-on-html-slides.md) |
| 52 | Done | [Task 52](task-52-put-the-logo-on-pptx-slides.md) |
| 53 | Done | [Task 53](task-53-start-from-a-deck-and-save-the-placement.md) |
| 54 | Done | [Task 54](task-54-add-the-deck-start-and-placement-data-to-the-browser.md) |
| 55 | Done | [Task 55](task-55-show-the-deck-start-and-the-logo-placement.md) |
| 56 | Done | [Task 56](task-56-record-revision-8-decisions.md) |
| 57 | Done | [Task 57](task-57-quote-the-rules-in-the-generation-prompt.md) |
| 58 | Done | [Task 58](task-58-add-the-pptx-placement-and-the-asset-removal-to-the-design-package.md) |
| 59 | Done | [Task 59](task-59-read-the-logo-placement-from-a-sample-pptx.md) |
| 60 | Done | [Task 60](task-60-remove-a-logo-or-font-from-a-proposal.md) |
| 61 | Done | [Task 61](task-61-delete-unused-brand-assets-at-start.md) |
| 62 | Done | [Task 62](task-62-remove-assets-in-the-review.md) |
| 63 | Done | [Task 63](task-63-record-revision-9-decisions.md), [report](../reports/task-63-record-revision-9-decisions.md) |
| 64 | Done | [Task 64](task-64-add-the-frame-to-the-design-package.md), [report](../reports/task-64-add-the-frame-to-the-design-package.md) |
| 65 | Done | [Task 65](task-65-find-the-slide-frame.md), [report](../reports/task-65-find-the-slide-frame.md) |
| 66 | Done | [Task 66](task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md), [report](../reports/task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md) |
| 67 | Done | [Task 67](task-67-check-the-real-sample-files.md), [report](../reports/task-67-check-the-real-sample-files.md) |
| 68 | Done | [Task 68](task-68-propose-and-save-the-frame.md), [report](../reports/task-68-propose-and-save-the-frame.md) |
| 69 | Done | [Task 69](task-69-draw-the-frame-on-html-slides.md), [report](../reports/task-69-draw-the-frame-on-html-slides.md) |
| 70 | Done | [Task 70](task-70-draw-the-frame-on-pptx-slides.md), [report](../reports/task-70-draw-the-frame-on-pptx-slides.md) |
| 71 | Done | [Task 71](task-71-show-and-remove-the-frame-in-the-review.md), [report](../reports/task-71-show-and-remove-the-frame-in-the-review.md) |
