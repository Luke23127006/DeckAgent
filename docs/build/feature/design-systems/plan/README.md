# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints in this file and your task file only. Do every step in order. When you complete a step, change its `- [ ]` to `- [x]` in the task file. After all checks of a task pass, mark the task `Done` in this file and write the task report file in `../reports/`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** The user sets up custom design systems once and selects them for each deck (UC-010).

**Approach:** Revisions 1 to 6 added the catalog, the store and the library. They also added the setup from words, the reading of brand files, and the logo and font files. In Revision 7 a setup can start from the theme of a deck. A logo has a placement in the design system, and each new slide of a deck shows the logo at that placement.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3 (`tsc -b`), `node:sqlite`, Zod 4.6.7, Express 5.2.1, `node:test`, React 19.3.1, TanStack Query 5.108.4, Vitest 5.1.2, MSW 3.0.8.

**Spec:** `docs/UCs/design-systems.md` (UC-010, BR-017, FR-096 to FR-099, FR-106, FR-112, FR-135, FR-144), OQ-035 in `docs/open-questions.md`, `docs/UCs/deck.md` (BR-003, FR-021, FR-093, UC-002.A21), ADR-001 and ADR-004 in `docs/architecture/30-decisions.md`.

**Reports:** [Reports](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Revision 1 to 6 decisions | See the tasks 1 to 47 and their reports. These rules stay, except the rows of this table that change them |
| Scope of Revision 7 | The user chose this scope. A setup can start from the theme of a deck (UC-010.A11). A logo has a placement. Each slide that a generation or an edit builds after Revision 7 shows the logo (HTML and PPTX). Not in scope: read the placement from the positions of shapes in a sample PPTX, and add the logo to a slide that exists |
| Brand asset | `{ id, kind, name, mediaType, role }` and, for a logo only, the optional field `placement`. `id` is `ba-` and the SHA-256 hex of the bytes. The table `brand_assets` of `web.sqlite` keeps the bytes. `SqliteBrandAssetStore.read(id)` gives `{ mediaType, bytes }` or `undefined` |
| Logo limit | The user chose this. A logo file has at most 262,144 bytes (256 KiB). A font file stays at 2,097,152 bytes. The Host rejects a larger logo file with `BRAND_ASSET_TOO_LARGE` |
| Logo placement | `LogoPlacement = { corner: 'top-left' \| 'top-right' \| 'bottom-left' \| 'bottom-right'; size: 'small' \| 'medium' \| 'large' }`. A logo without `placement` is not on a slide and not on a sample slide. Revision 6 data has no placement, and no task changes it |
| Logo box | The logo is in the margin of the slide, so no content moves and the capacity of each layout stays. Size height: small 24 px, medium 32 px, large 40 px. A design without a logo with a placement gives the same slide bytes as before Revision 7 |
| Placement source | The reading can give `logo: { corner, size, from }`, where `from` is a `BrandSource` or `null`. The proposal has `logoPlacementFrom: 'kept' \| 'words' \| 'file' \| null` and `logoPlacementFile: BrandSource \| null`. See the table in the task of the design package |
| Save | `DesignSystemSaveBody` gets the optional field `logoPlacement: LogoPlacement \| null`. A value sets the placement of the logo of the proposal. A logo without a placement after this gives `DESIGN_LOGO_PLACEMENT_MISSING` (400). A value without a logo has no effect |
| Deck list | `GET /api/design-systems/decks` gives `{ decks: DeckStartView[] }`. `DeckStartView = { sessionId, title, workspaceId, updatedAt, designSystem, theme, rules, brandAssets }`. `title` is a string or `null`. A chat is in the list when `hasSlides` is `true` and its deck snapshot has `design`. Order: `updatedAt` descending, then `sessionId` ascending |
| Start from a deck | `DesignSystemProposalStart` gets the optional field `deck` (a session ID). With `deck`, `change` must be `false`, and the words can be empty. The Host starts from the `designSystem`, `theme`, `rules` and `brandAssets` of the deck, and does not read `from`. The proposal `from` has the name of the deck title, or `Untitled chat`. The proposal gets `deck: string \| null`. A session that is not in the deck list gives `DESIGN_START_DECK_NOT_FOUND` (404). The Host copies no text, image or slide of the deck, and changes no deck |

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
- Failures before Revision 7: the table of the report of Task 48. For these commands, Expected is the same fail count. Each other command gives `ℹ fail 0` or exit code 0.
- Error codes of the design systems: `DESIGN_SYSTEM_NOT_FOUND` (404), `DESIGN_SYSTEM_BUILT_IN` (409), `DESIGN_SYSTEMS_STALE` (409), `MODEL_NOT_SELECTABLE` (409), `DESIGN_PROPOSAL_NOT_FOUND` (404), `DESIGN_PROPOSAL_CONFLICT` (409), `DESIGN_SYSTEM_NAME_TAKEN` (409) and `DESIGN_SYSTEM_NAME_INVALID` (400). Revision 5 added `BRAND_FILE_COUNT_EXCEEDED` (409), `BRAND_FILE_NOT_FOUND` (404) and `DESIGN_RULES_EMPTY` (400). Revision 6 added `BRAND_FILE_USE_INVALID` (400) and `BRAND_ASSET_NOT_FOUND` (404). Revision 7 adds `DESIGN_LOGO_PLACEMENT_MISSING` (400) and `DESIGN_START_DECK_NOT_FOUND` (404). A file over 20 MiB gives `ATTACHMENT_TOO_LARGE` (413) from `receiveAttachment`.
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

- A design system and a deck snapshot of Revision 6 with a logo and no placement still decode. Test `A logo can have a placement, and a font cannot` in [Task 49](task-49-add-the-logo-placement-and-deck-start-contracts.md).
- A slide without a logo placement has the same bytes as before. Tests in [Task 51](task-51-put-the-logo-on-html-slides.md) and [Task 52](task-52-put-the-logo-on-pptx-slides.md).
- A slide with a logo reads back and renders. Test `A slide with a logo reads back and renders in a real browser` in [Task 51](task-51-put-the-logo-on-html-slides.md).
- A start from a deck keeps the colors that the user set in the theme of the deck. Test `A setup starts from the theme of a deck` in [Task 53](task-53-start-from-a-deck-and-save-the-placement.md).
- A save with a logo and no placement fails. Test `A save needs a placement for the logo` in [Task 53](task-53-start-from-a-deck-and-save-the-placement.md).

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
| 48 | Done | [Task 48](task-48-record-revision-7-decisions.md) ([report](../reports/task-48-record-revision-7-decisions.md)) |
| 49 | Done | [Task 49](task-49-add-the-logo-placement-and-deck-start-contracts.md) ([report](../reports/task-49-add-the-logo-placement-and-deck-start-contracts.md)) |
| 50 | Done | [Task 50](task-50-add-the-logo-placement-to-the-design-package.md) ([report](../reports/task-50-add-the-logo-placement-to-the-design-package.md)) |
| 51 | Done | [Task 51](task-51-put-the-logo-on-html-slides.md) ([report](../reports/task-51-put-the-logo-on-html-slides.md)) |
| 52 | Done | [Task 52](task-52-put-the-logo-on-pptx-slides.md) ([report](../reports/task-52-put-the-logo-on-pptx-slides.md)) |
| 53 | Done | [Task 53](task-53-start-from-a-deck-and-save-the-placement.md) ([report](../reports/task-53-start-from-a-deck-and-save-the-placement.md)) |
| 54 | Done | [Task 54](task-54-add-the-deck-start-and-placement-data-to-the-browser.md) ([report](../reports/task-54-add-the-deck-start-and-placement-data-to-the-browser.md)) |
| 55 | Done | [Task 55](task-55-show-the-deck-start-and-the-logo-placement.md) ([report](../reports/task-55-show-the-deck-start-and-the-logo-placement.md)) |

## Next revision

- A later revision reads the placement of a logo from the positions of shapes in a sample PPTX. It adds the logo to slides that exist. It lets a change take away a logo or font of a design system. It deletes the rows of `brand_assets` that no design system and no deck uses.
- The rules in words of a design system are in the deck design snapshot, but no generation prompt uses them yet. A later revision quotes them as data in the generation prompt.
- A later revision of UC-002 adds FR-107.d (a color in the deck theme) and its values in `deck_designs`. Then FR-093.d also names those values, and a chat request can change the design system (UC-002.A21).
