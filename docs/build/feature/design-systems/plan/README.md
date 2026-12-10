# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 6 added the catalog, the store and the library. They also added the setup from words, the reading of brand files, and the logo and font files. Revision 7 added the start from a deck and the placement of the logo. In Revision 8 the generation prompt quotes the rules in words. The setup reads the logo placement from a sample PPTX. The review can remove a logo or a font. The Host deletes the asset bytes that nothing uses.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), OQ-035 in `docs/open-questions.md`, `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 7 decisions | See the tasks 1 to 55 and their reports. These rules stay, except the rows of this table that change them |
| Scope of Revision 8 | The user chose this scope. It has four parts. The generation prompt gets the rules in words. The setup reads the logo placement from a sample PPTX. The review removes a logo or a font. The Host deletes unused asset bytes at the start. Not in scope: a chat request that changes the design system of a deck (UC-002.A21) and FR-107.d. A later plan in `docs/build/feature/deck/` adds them |
| Logo on slides that exist | No task. A change of the design system of a deck, or of its version (FR-093.c, FR-093.e), builds each slide again, and each slide gets the logo. Revision 7 already does this |
| Brand asset | `{ id, kind, name, mediaType, role }` and, for a logo only, the optional field `placement`. `id` is `ba-` and the SHA-256 hex of the bytes. The table `brand_assets` of `web.sqlite` keeps the bytes. `SqliteBrandAssetStore.read(id)` gives `{ mediaType, bytes }` or `undefined` |
| Logo placement | `LogoPlacement = { corner: 'top-left' \| 'top-right' \| 'bottom-left' \| 'bottom-right'; size: 'small' \| 'medium' \| 'large' }`. Size height: small 24 px, medium 32 px, large 40 px. A logo without `placement` is not on a slide. The proposal has `logoPlacementFrom: 'kept' \| 'words' \| 'file' \| null` and `logoPlacementFile: BrandSource \| null` |
| Rules in the prompt | `promptVersion` of the generation becomes `b05-generation-v3`. When `design.rules` is not empty, the instructions get the two lines of the task of the prompt, before the line `Host generation data: ...`. The rules are data. A Host rule wins over a rule in words |
| Logo in a sample PPTX | The user chose this. A picture of a `.pptx` brand file is the logo when its SHA-256 hex is the hex of the logo ID. The Host reads the top-level `p:pic` elements of each slide master, slide layout and slide, with `a:off` and `a:ext`, as fractions of `p:sldSz` |
| Corner of a picture | The center of the picture box gives the corner. An x of 0.25 or less is left, and 0.75 or more is right. A y of 0.25 or less is top, and 0.75 or more is bottom. Other centers are in no corner. The size is the nearest of 24, 32 and 40 to `height × 720`. On a tie, the smaller size |
| Placement from a PPTX | Order of the pictures: the files in upload order, then masters, layouts and slides, each by the number in the part name. When each matching picture has the same corner, the placement is that corner. The size, the file and the location come from the first picture. The locations are `slide master N`, `slide layout N` and `slide N`. When the corners are different, or a picture is in no corner, the user chooses (the user chose this), and `notUsed` gets `{ kind: 'other', text: 'Logo position', reason: 'The logo is not in the same corner on each slide of this file.', from }` |
| Placement order | The placement of the reading (words or text of a file) comes first. Then the placement from a PPTX. Then the kept placement. An unclear PPTX placement takes away the kept placement |
| Remove an asset | The user chose this. `DELETE /api/design-systems/proposals/:requestId/assets/:assetId` gives `200` and the `DesignSystemProposalView`. It changes only the proposal. A removed font gives its theme role the value of the starting design system. When that value is a brand font (`"da-` start), the role gets `system-ui, sans-serif`. The source of the role becomes `kept`. A removed logo makes `logoPlacementFrom` and `logoPlacementFile` `null` |
| Unused asset bytes | The user chose this. At each start, after the storage opens, the Host deletes each unused row of `brand_assets`. A row is unused when its ID is not in a design system of the catalog and not in a text column of `decks.sqlite`. A deck keeps the bytes of its snapshots (FR-106) |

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
- Failures before Revision 8: the table of the report of Task 56. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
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

- A deck keeps the bytes of its logo and fonts after its design system is deleted and the Host starts again. Test `The Host deletes unused asset bytes at the start and keeps the bytes of a deck` in [Task 61](task-61-delete-unused-brand-assets-at-start.md).
- A logo that is in two corners of a sample PPTX gets no placement, also when the starting design system has one. Tests in [Task 58](task-58-add-the-pptx-placement-and-the-asset-removal-to-the-design-package.md) and [Task 59](task-59-read-the-logo-placement-from-a-sample-pptx.md).
- A removed font does not leave a `da-` family in the theme. Test `A removed font gives its role the starting value or the system font` in [Task 58](task-58-add-the-pptx-placement-and-the-asset-removal-to-the-design-package.md).
- A save after a removal keeps only the assets that stay. Test `The review takes away a font, and the save keeps the other assets` in [Task 60](task-60-remove-a-logo-or-font-from-a-proposal.md).
- The rules in words do not enter the prompt when they are empty. Test in [Task 57](task-57-quote-the-rules-in-the-generation-prompt.md).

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

## Next revision

- A plan in `docs/build/feature/deck/` adds the follow-up chat request of UC-002 for a design change: UC-002.A21, FR-107.d and the values of FR-107.d in `deck_designs`. Then FR-093.d also names those values.
