# Design Systems Implementation Plan

Read this file to learn the goal, the decisions, the global constraints and the task order of the design system feature (UC-010).

> **For executors:** Do one task at a time, in the order of the [Tasks](#tasks) table. Read Global Constraints, your task and its listed inputs. Do every step in order. Mark each done step `- [x]`. After all checks of a task pass, do the step `Write the report file and stop`. When a STOP condition occurs, stop and send the report. Do not start the next task until a person approves the report.

**Goal:** Make the generation of a design system from the input of the user correct and measurable (UC-010).

**Approach:** Tasks 133 to 155 are `Done`. Revision 16 (Pass 2b, 156 to 170) reads more of the brand files (FR-162 to FR-169) and prepares the benchmark.

**Tech stack:** Node.js 22.19.0, TypeScript 6.0.3, Zod 4.6.7, `@zip.js/zip.js` 2.24.0, `fast-xml-parser` 5.12.0, `pdfjs-dist` 6.5.438, `sharp` 0.35.5.

**Spec:** `docs/UCs/design-systems.md` (UC-010). Owner decisions of 18 December 2026.

**Reports:** [Completed tasks](../reports/README.md)

## Decisions

| Topic | Decision |
| --- | --- |
| Scope | Generation only, from input to save. The review preview uses the snapshot path. Deck use, pricing and Revision 13 code are not in scope |
| Source order | 1. User words (U). 2. Guideline values (E) and declared PPTX values (D), one level. 3. Observed use (O). 4. Screenshot, colour only. 5. Logo. 6. Base (B). Model values are `inferred` |
| Conflicts | Only two full E or D values for the same role and scope, above tolerance and not resolved by U, block the save (UC-010.A7). The Host compares the declared colours of two files, above CIEDE2000 2.0. The model reports free-text conflicts (owner OK) |
| Capability gate | Inheritance resolves only the Task 136 `oracle` capabilities: box, font, size, colour, slide order, picture, slide size. Other capabilities wait for Revision 17 |
| Images | Slide images: the SVG of `design-references.ts` with escaped `<text>`, rendered by `sharp`. PDF pages: `pdfjs-dist` with the `canvasFactory` of the document. Do not import `@napi-rs/canvas` or start Chromium |
| Corpus | The 21 `corpus` brands of Task 137 with a PPTX or PDF deck. Brand files stay outside the repository |
| Ground truth | COM for computed values. For brand roles, the owner and one other checker label blind. An executor never writes a label |

## Global Constraints

- Use Git Bash on Windows from the repository root. Use Node.js 22.19.0 and `corepack pnpm@11.28.5`.
- Do not add, remove or update a dependency.
- Use English for code, reports and tests. Use Vietnamese for use cases.
- Run `corepack pnpm@11.28.5 build` before each `node --test` command. Tests import the built files in `lib/`.
- Before each `node --test` command and each `test:` script, run `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp'`.
- A test file starts with a comment (`docs/conventions/testware.md`): the checked behavior, the environment, the command and the source of the expected values. An expected value is a literal from the requirement.
- Do not use `any`, a type assertion or a non-null assertion to stop a type error.
- Use disposable SQLite databases and temporary folders. Do not read user data or copy the sample decks of the owner.
- Suite baseline of `test:design-systems`: each failure is an `EPERM` or `EBUSY` error in a `Temp` cleanup by a test file older than Revision 15. That file passes in one retry alone. Record each retry.
- Do not call a model provider or read web pages. Only a task that gives the permission can do this.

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
- Add a lint-disable directive or `@ts-expect-error`.
- Commit or push.

**Files of each task:** in addition to the `Files` block, each task changes `plan/README.md`, its own task file and `../reports/README.md`, and it creates `../reports/task-NN-<slug>.md`.

**Step `Write the report file and stop`:**

1. Mark the other steps as `- [x]` in the task file. Change the row of the task in this file to `Done`.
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

- A placeholder without a box takes the master box and colour. [Task 156](task-156-resolve-placeholder-inheritance.md).
- Office values in a renamed scheme count as declared. [Task 157](task-157-read-the-declared-theme.md).
- The Host rejects a font file without a table directory. [Task 159](task-159-check-font-file-structure.md).
- Two files with different declared accents block the save. [Task 169](task-169-find-declared-conflicts.md).
- A near tie of observed accents does not block the save. [Task 163](task-163-weigh-observed-use-by-role.md).

## Tasks

| Task | Status | File |
| --- | --- | --- |
| 1 to 20 | Done | [1](task-01-record-decisions-in-use-cases.md) [2](task-02-add-design-catalog.md) [3](task-03-add-design-system-contracts.md) [4](task-04-add-settings-schema-4.md) [5](task-05-add-design-systems-store.md) [6](task-06-add-design-system-service.md) [7](task-07-add-design-systems-routes.md) [8](task-08-diagnose-catalog-callers.md) [9](task-09-diagnose-run-owner.md) [10](task-10-record-revision-2-decisions.md) [11](task-11-add-the-saved-time.md) [12](task-12-add-the-catalog-to-the-brief-path.md) [13](task-13-add-the-design-system-match.md) [14](task-14-connect-the-host-catalog.md) [15](task-15-preselect-the-recommended-answer.md) [16](task-16-record-revision-3-decisions.md) [17](task-17-change-the-deck-design-in-deck-store.md) [18](task-18-add-the-deck-design-route.md) [19](task-19-add-the-design-system-data-to-the-browser.md) [20](task-20-add-the-design-systems-library.md) |
| 21 to 40 | Done | [21](task-21-show-the-sample-slide-in-the-interview.md) [22](task-22-change-the-design-system-from-the-deck-panel.md) [23](task-23-record-revision-4-decisions.md) [24](task-24-add-the-brand-reading-and-name-rules.md) [25](task-25-add-the-setup-contracts.md) [26](task-26-add-the-reading-run.md) [27](task-27-save-a-design-system.md) [28](task-28-add-the-setup-start-and-brand-rules.md) [29](task-29-stop-and-fail-the-reading.md) [30](task-30-add-the-review-and-the-save.md) [31](task-31-add-the-setup-entries-to-the-library.md) [32](task-32-record-revision-5-decisions.md) [33](task-33-add-the-brand-file-contracts.md) [34](task-34-read-the-file-sources-in-the-brand-reading.md) [35](task-35-add-the-brand-file-store-and-routes.md) [36](task-36-add-the-files-to-the-reading-run.md) [37](task-37-add-the-brand-file-data-to-the-browser.md) [38](task-38-add-the-brand-files-area-to-the-setup.md) [39](task-39-show-the-file-sources-in-the-review.md) [40](task-40-record-revision-6-decisions.md) |
| 41 to 60 | Done | [41](task-41-add-the-brand-asset-contracts.md) [42](task-42-add-brand-assets-to-the-design-package.md) [43](task-43-keep-logo-and-font-files-in-the-setup.md) [44](task-44-save-the-assets-of-a-proposal.md) [45](task-45-embed-fonts-in-the-slides.md) [46](task-46-add-the-asset-data-to-the-browser.md) [47](task-47-show-the-uses-and-the-assets-in-the-setup.md) [48](task-48-record-revision-7-decisions.md) [49](task-49-add-the-logo-placement-and-deck-start-contracts.md) [50](task-50-add-the-logo-placement-to-the-design-package.md) [51](task-51-put-the-logo-on-html-slides.md) [52](task-52-put-the-logo-on-pptx-slides.md) [53](task-53-start-from-a-deck-and-save-the-placement.md) [54](task-54-add-the-deck-start-and-placement-data-to-the-browser.md) [55](task-55-show-the-deck-start-and-the-logo-placement.md) [56](task-56-record-revision-8-decisions.md) [57](task-57-quote-the-rules-in-the-generation-prompt.md) [58](task-58-add-the-pptx-placement-and-the-asset-removal-to-the-design-package.md) [59](task-59-read-the-logo-placement-from-a-sample-pptx.md) [60](task-60-remove-a-logo-or-font-from-a-proposal.md) |
| 61 to 80 | Done | [61](task-61-delete-unused-brand-assets-at-start.md) [62](task-62-remove-assets-in-the-review.md) [63](task-63-record-revision-9-decisions.md) [64](task-64-add-the-frame-to-the-design-package.md) [65](task-65-find-the-slide-frame.md) [66](task-66-read-the-shapes-and-the-style-of-a-sample-pptx.md) [67](task-67-check-the-real-sample-files.md) [68](task-68-propose-and-save-the-frame.md) [69](task-69-draw-the-frame-on-html-slides.md) [70](task-70-draw-the-frame-on-pptx-slides.md) [71](task-71-show-and-remove-the-frame-in-the-review.md) [72](task-72-record-revision-10-decisions.md) [73](task-73-add-the-slide-layout-to-the-design-package.md) [74](task-74-find-the-slide-layout.md) [75](task-75-read-the-slides-of-a-sample-pptx.md) [76](task-76-propose-and-save-the-slide-layout.md) [77](task-77-draw-the-slide-layout-on-html-slides.md) [78](task-78-draw-the-slide-layout-on-pptx-slides.md) [79](task-79-ask-for-cover-and-section-slides.md) [80](task-80-give-the-layout-of-each-slide.md) |
| 81 to 84 | Done | [81](task-81-show-the-chrome-on-slides.md) [82](task-82-show-and-remove-the-slide-layout-in-the-review.md) [83](task-83-show-the-frame-on-library-cards.md) [84](task-84-check-the-real-sample-files.md) |
| 85 to 103 | Done | [85](task-85-record-revision-11-decisions.md) [86](task-86-add-the-accent-roles.md) [87](task-87-extend-the-frame-and-the-slide-kind-style.md) [88](task-88-draw-the-new-frame-on-html-slides.md) [89](task-89-draw-the-new-frame-on-pptx-slides.md) [90](task-90-add-template-v4-to-the-design-package.md) [91](task-91-draw-agenda-cards-big-number-and-closing-in-html.md) [92](task-92-draw-timeline-quote-and-table-in-html.md) [93](task-93-draw-the-v4-layouts-in-pptx.md) [94](task-94-use-the-new-layouts-in-generation-and-editing.md) [95](task-95-add-the-deck-kinds.md) [96](task-96-add-the-ten-built-in-design-systems.md) [97](task-97-ask-the-deck-kind-in-the-interview.md) [98](task-98-propose-the-deck-kind-and-the-preferred-layouts.md) [99](task-99-show-the-deck-kind-and-the-content-in-the-setup.md) [100](task-100-use-the-preferred-layouts-in-the-outline.md) [101](task-101-group-the-library-by-deck-kind.md) [102](task-102-show-the-part-number.md) [103](task-103-investigate-the-font-files.md) |
| 104 to 106 | Done | [104](task-104-record-revision-12-decisions.md) [105](task-105-diagnose-the-stored-old-data.md) [106](task-106-investigate-the-layout-definitions.md) |
| 107 to 116 | Done | [107](task-107-remove-the-old-decks-at-start.md) [108](task-108-strip-the-old-keys-of-saved-design-systems.md) [109](task-109-remove-the-content-and-the-preferred-layouts.md) [110](task-110-remove-the-deck-kind-of-design-systems.md) [111](task-111-remove-the-deck-kind-of-the-interview.md) [112](task-112-remove-templates-v1-to-v3.md) [113](task-113-read-one-layout-definition-in-html.md) [114](task-114-divide-the-design-package-index.md) [115](task-115-divide-the-setup-component.md) [116](task-116-check-revision-12.md) |
| 117 to 129 | Done, 129 Blocked | [117](task-117-record-resource-rules.md) [118](task-118-resource-index.md) [119](task-119-resource-selection.md) [120](task-120-resource-search.md) [121](task-121-resource-graph.md) [122](task-122-resource-members.md) [123](task-123-resource-apply.md) [124](task-124-resource-binding.md) [125](task-125-resource-workflow.md) [126](task-126-resource-contribution.md) [127](task-127-measure-resource-storage.md) [128](task-128-resource-delivery-checks.md) [129](task-129-check-resource-foundation.md) |
| 130 to 132 | Done, 131 and 132 Checks blocked | [130](task-130-verify-brand-reading.md) [131](task-131-inspect-references.md) [132](task-132-review-design.md) |
| 133 to 138 | Done | [133](task-133-record-the-generation-decisions.md) [134](task-134-reproduce-the-review-defects.md) [135](task-135-reproduce-the-pptx-reading-defects.md) [136](task-136-measure-the-powerpoint-oracle.md) [137](task-137-survey-the-brand-corpus.md) [138](task-138-add-design-characteristics.md) |
| 139 to 155 | Done | [139](task-139-read-presentation-order-and-size.md) [140](task-140-send-each-slide-diagram.md) [141](task-141-apply-image-limits-by-use.md) [142](task-142-record-who-set-each-file-use.md) [143](task-143-show-the-current-file-uses.md) [144](task-144-allocate-the-prompt-by-evidence.md) [145](task-145-combine-layouts-from-all-presentations.md) [146](task-146-read-instructions-by-clause.md) [147](task-147-resolve-instructions-across-turns.md) [148](task-148-attribute-theme-values-in-the-host.md) [149](task-149-check-values-and-logo-citations.md) [150](task-150-exclude-sample-content.md) [151](task-151-retain-sources-across-versions.md) [152](task-152-block-save-on-open-questions.md) [153](task-153-check-the-final-draft.md) [154](task-154-check-the-reopened-design.md) [155](task-155-project-the-review-from-the-snapshot.md) |
| 156 | Done | [156](task-156-resolve-placeholder-inheritance.md) |
| 157 | Done | [157](task-157-read-the-declared-theme.md) |
| 158 | Done | [158](task-158-accept-image-only-presentations.md) |
| 159 | Done | [159](task-159-check-font-file-structure.md) |
| 160 | Done | [160](task-160-read-docx-styles.md) |
| 161 | Done | [161](task-161-read-pdf-fonts-fills-and-pages.md) |
| 162 | Done | [162](task-162-send-slide-images-with-real-text.md) |
| 163 | Done | [163](task-163-weigh-observed-use-by-role.md) |
| 164 | Done | [164](task-164-report-layout-coverage.md) |
| 169 | Done | [169](task-169-find-declared-conflicts.md) |
| 170 | Done | [170](task-170-warn-about-missing-vietnamese-letters.md) |
| 165 | Done | [165](task-165-measure-the-unverified-capabilities.md) |
| 166 | Pending | [166](task-166-write-the-labelling-guide.md) |
| 167 | Pending | [167](task-167-add-the-metric-runner.md) |
| 168 | Pending | [168](task-168-add-the-generation-runner.md) |

## Next revision

Revision 17 writes these tasks:

- Resolve the capabilities that Task 165 marks `oracle`. Slide backgrounds and surfaces to roles.
- After the labels exist: the development pilot, the locked thresholds, the baseline and three holdout runs (Task 167 and 168 scripts).
