# Task 128 Report — Map delivery checks for the resource workflow

Read this file to check the result of [Task 128](../plan/task-128-resource-delivery-checks.md).

## Files

- The task checklist, this report and the two indexes

## Current entries

Task 128 Step 1 returned 74 lines from `git grep -nE` with exit code 0. Each row lists all matching lines for the symbol in that file. The stage names refer to Step 2 in the [delivery map](../plan/task-128-resource-delivery-checks.md).

| Symbol | File | Current behavior | Delivery stage | Missing behavior |
| --- | --- | --- | --- | --- |
| `reviewLayouts` | `apps/host/src/modules/deck/brief/deck-run-tools.ts` 11, 293 | Checks outline fit | C generation | Try scoped search on a miss |
| `changeDesignSystem` | `apps/host/src/modules/deck/deck.routes.ts` 88 | Handles deck changes | D library | Keep slide overrides and reset data |
| `changeDesignSystem` | `apps/host/src/modules/deck/deck.service.ts` 208, 216 | Handles deck changes | D library | Keep slide overrides and reset data |
| `changeDesignSystem` | `apps/host/src/modules/deck/follow-up/design-follow-up.ts` 7, 17, 88, 95, 119 | Handles deck changes | D library | Keep slide overrides and reset data |
| `findCompatibleLayouts` | `apps/host/src/modules/deck/generation/generation-prompts.ts` 1, 91 | Lists template candidates | C generation | Intersect required outputs |
| `append_slide` | `apps/host/src/modules/deck/generation/generation-prompts.ts` 52 | Stages source text | C publication | Use checked renderer output |
| `publish_slide` | `apps/host/src/modules/deck/generation/generation-prompts.ts` 56, 108 | Publishes a slide | C publication | Bind the preview and receipt |
| `HTML Basic v3` | `apps/host/src/modules/deck/generation/generation-prompts.ts` 103 | Names the old template | C generation | Use the selected revision |
| `append_slide` | `apps/host/src/modules/deck/generation/generation-tools.ts` 273 | Stages source text | C publication | Use checked renderer output |
| `publish_slide` | `apps/host/src/modules/deck/generation/generation-tools.ts` 300 | Publishes a slide | C publication | Bind the preview and receipt |
| `propose_design_system` | `apps/host/src/modules/design-systems/design-systems.prompts.ts` 40, 56 | Proposes brand settings | C generation | Review reusable patterns and limits |
| `DesignSample` | `apps/web/src/components/deck-design-picker.tsx` 11, 86 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/components/deck-workflow.tsx` 10, 257 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/components/design-sample.tsx` 116 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/pages/design-systems/components/deck-choices.tsx` 2, 52 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/pages/design-systems/components/proposal-body.tsx` 4, 37 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/pages/design-systems/design-system-setup.tsx` 4, 200 | Displays a theme sample | D library | Render the actual variant |
| `DesignSample` | `apps/web/src/pages/design-systems/design-systems-page.tsx` 4, 172 | Displays a theme sample | D library | Render the actual variant |
| `append_slide` | `apps/web/src/text.ts` 635 | Labels the tool | C publication | Use checked renderer output |
| `publish_slide` | `apps/web/src/text.ts` 637 | Labels the tool | C publication | Bind the preview and receipt |
| `resolveLayout` | `packages/presentation/deck/src/artifact-stage.ts` 2, 150 | Resolves a fixed layout | C generation | Check an exact resource version |
| `reviewLayouts` | `packages/presentation/deck/src/deck-authoring.ts` 3, 81 | Checks outline fit | C generation | Try scoped search on a miss |
| `changeDesignSystem` | `packages/presentation/deck/src/deck-design-change.ts` 81 | Handles deck changes | D library | Keep slide overrides and reset data |
| `reviewLayouts` | `packages/presentation/deck/src/deck-generation.ts` 2, 99 | Checks outline fit | C generation | Try scoped search on a miss |
| `changeDesignSystem` | `packages/presentation/deck/src/deck-store.ts` 354, 355 | Handles deck changes | D library | Keep slide overrides and reset data |
| `changeDesignSystem` | `packages/presentation/deck/tests/deck-design-change.test.mjs` 2, 157, 172, 188, 195, 214, 227 | Tests the existing entry | D library | Keep slide overrides and reset data |
| `findCompatibleLayouts` | `packages/presentation/design/src/content-plan.ts` 109, 211, 223, 238 | Lists template candidates | C generation | Intersect required outputs |
| `resolveLayout` | `packages/presentation/design/src/content-plan.ts` 210 | Resolves a fixed layout | C generation | Check an exact resource version |
| `reviewLayouts` | `packages/presentation/design/src/content-plan.ts` 218 | Checks outline fit | C generation | Try scoped search on a miss |
| `findCompatibleLayouts` | `packages/presentation/design/src/index.ts` 60 | Lists template candidates | C generation | Intersect required outputs |
| `resolveLayout` | `packages/presentation/design/src/index.ts` 60 | Resolves a fixed layout | C generation | Check an exact resource version |
| `reviewLayouts` | `packages/presentation/design/src/index.ts` 60 | Checks outline fit | C generation | Try scoped search on a miss |
| `findCompatibleLayouts` | `packages/presentation/design/tests/design-catalog.test.mjs` 15, 66, 76, 124, 131 | Tests the existing entry | C generation | Intersect required outputs |
| `resolveLayout` | `packages/presentation/design/tests/design-catalog.test.mjs` 127, 129, 130 | Tests the existing entry | C generation | Check an exact resource version |
| `findCompatibleLayouts` | `packages/presentation/design/tests/template-v4.test.mjs` 10, 13 | Tests the existing entry | C generation | Intersect required outputs |
| `findCompatibleLayouts` | `packages/presentation/html/src/controlled-template.ts` 4, 127 | Lists template candidates | C generation | Intersect required outputs |
| `HTML Basic v3` | `packages/presentation/html/src/index.ts` 251 | Names the old template | C generation | Use the selected revision |
| `findCompatibleLayouts` | `packages/presentation/html/tests/html-template-v3.test.mjs` 9, 57, 71 | Tests the existing entry | C generation | Intersect required outputs |

## Delivery prerequisites

| Stage | Required input | Existing entry | Missing contract | Acceptance case | Evidence |
| --- | --- | --- | --- | --- | --- |
| A. Private history | Authorized database | ResourceMembers | Account lifecycle and migration | Reopen a copy with matching IDs and hashes | partial |
| A. Shared reads | Workspace rights and pins | searchResources with injected lookup | Read API, scoped cache, indexing and revocation | Deny a revoked ref and keep the other workspace isolated | partial |
| B. Data | Typed price and metric slots | bindSlots | Document integration and sources | Preserve zero, sign and unit | present for the fixture |
| B. Preview | Single HTML or IR source | Existing HTML adapter | Compiler, resolved geometry and theme overrides | Match three prices and four metrics in two themes | partial |
| C. Generation | Approved outline and current tokens | reviewLayouts and prepareResource | Agent tools and bounded retries | Draft on a complete miss and reuse after save | partial |
| C. Publication | Checked preview and committed revision | applySavedChange | Atomic pending record and replay worker | Recover after an interrupted commit | partial |
| D. Library | Effective slide system | DesignSample and changeDesignSystem | Private versions, impact preview and reset | Reset after a price edit without changing other slides | partial |
| E. HTML and PPTX | Same resolved revision | Format adapters | Per-output report and application check | Edit and reopen text and chart data | partial |
| E. PDF | Checked static state | No resource adapter | Text and page count checks | Keep successful files if PDF fails | absent |
| F. Contributions | Explicit request and authorized target | classifyContribution | Server quotas, review, immutable receipt and publication | Concurrent submissions create one approved release | partial |

The order is A through F. The canvas team supplies committed changes. The library team supplies actual packages. Keep intake disabled until there is a publisher and measured capacity.

## Verification

`corepack pnpm@11.28.5 check:boundaries` returned 1 with `spawnSync git EPERM`. The direct call to `checkBoundaries` with the Git file list returned 0 with zero violations. These checks do not establish a production workflow.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
