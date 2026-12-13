# Task 106 Report: Investigate the layout definitions

Read this file to learn the result of Task 106, which measures the layout definitions of the HTML renderer and the PPTX solver for template v4.

## Files changed

None. This task changes no source file.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `git grep -n -E "layoutId\|layoutIntent\|da3-" -- packages/presentation/html/src packages/presentation/pptx/src` | 0 | lines in `controlled-template.ts`, `policy.ts`, `layout-solver.ts`, `index.ts` |
| `git grep -n -E "solvePptxSlide\|SUPPORTED_PPTX_LAYOUTS" -- apps packages ":!*.test.*"` | 0 | `packages/presentation/pptx/src/index.ts` and `layout-solver.ts` only |
| `git grep -n -E "findCompatibleLayouts\|resolveLayout\|reviewLayouts\|listTemplates\|\.layouts\b" -- apps packages ":!*.test.*"` | 0 | 18 lines outside `design/src/index.ts` |

## Layouts

Capacity: `t` title, `b` bullets (min to max, chars), `c` columns, `m` metrics, `i` images. HTML selectors are in `controlled-template.ts` (`style` for v1 to v3 layouts, `styleV4` for the v4 layouts). The PPTX solver has one placement for each node kind, the same for each layout, except the rows below.

| Layout | Content kinds and capacity | HTML: CSS selectors | HTML: special cases | PPTX: placement | PPTX: special cases |
| --- | --- | --- | --- | --- | --- |
| `cover` | subtitle. t 80, subtitle 160 | `.da3-cover` (flex, centered column) | wrapper `da3-words` only | hero: title box y 180 h 120 `type.display`; nodes stacked in y 320 h 336 | `isCenteredHero`: title centered |
| `section` | lead, text. t 80, lead 180, text 300 | `.da3-section`, `.da3-section .da3-lead` | wrapper `da3-words` only | hero, as `cover` | `isCenteredHero` |
| `title-body` | bullets. t 80, b 1–5, 140 | `.da3-title-body .da3-words` | wrapper `da3-composition > da3-words`; fallback target when a layout misses its images | title y 48 h 76 `type.heading`; nodes stacked in y 148 h 508 | none |
| `two-column` | columns. t 80, c 2, b 1–3, 120 | `.da3-column-grid` (2 columns, gap 48) | wrapper `da3-composition` | columns side by side, gap 32, surface fill and border | none |
| `key-figures` | metrics, source-note. t 80, m 1–3, value 24, label 80, note 160 | `.da3-metric-grid`, `.da3-metric`, `.da3-count-N`, `.da3-note` | wrapper `da3-composition da3-words` | metric cards side by side, gap 24, value 55 % of height | none |
| `image-text` | image, bullets. t 80, i 1, b 1–3, 100, caption 120 | `.da3-image-text .da3-composition` (2fr words, 3fr image, gap 40), `.da3-media` | `expectedImages` 1. Words, then image | text left x 64 w 556, image right x 660 w 556, y 148 h 508 | branch `image-text` |
| `image-pair` | image, bullets. t 80, i 2, b 1–2, 90, caption 100 | `.da3-image-pair`, `.da3-pair` (2 columns, gap 12 32) | `expectedImages` 2. With 1 image it draws `image-text`, with 0 `title-body` | text top h 96, two images w 556 gap 40 below | branch `image-pair` |
| `agenda` | bullets. t 80, b 2–6, 60 | `.da3-agenda ul`, `.da3-agenda li` (accent left border, heading size) | as `title-body` | as `title-body` (bullets at `type.body`) | none |
| `cards` | columns. t 80, c 2–3, b 1–3, 90 | `.da3-cards .da3-column-grid` (auto-fit, gap 32), first item heading accent | as `two-column` | as `two-column` | none |
| `big-number` | metrics, source-note. t 80, m 1, value 12, label 120, note 160 | `.da3-big-number .da3-metric` (no card, value `type.display`) | as `key-figures` | as `key-figures` | value at `type.display` |
| `timeline` | metrics. t 80, m 3–5, value 16, label 70 | `.da3-timeline .da3-metric-grid`, `.da3-timeline .da3-metric` (top accent border, gap 16) | as `key-figures` | as `key-figures` (cards with fill, gap 24) | none |
| `quote` | lead, source-note. t 80, lead 220, note 80 | `.da3-quote`, `.da3-quote .da3-lead`, `.da3-quote .da3-note` | wrapper `da3-words` only | as `title-body` | none |
| `table` | columns. t 80, c 2–4, b 3–6, 40 | `.da3-table .da3-column-grid`, `.da3-rows-N`, `.da3-table li` (header row accent) | class `da3-rows-N` from the bullet count of column 1 | as `two-column` (columns with fill, no rows) | none |
| `closing` | subtitle. t 80, subtitle 160 | `.da3-closing` (centered) | wrapper `da3-words` only | hero, as `cover` | `isCenteredHero` |

## Repeated values

| Value | Meaning | HTML place | PPTX place | Same number |
| --- | --- | --- | --- | --- |
| 1280 × 720 | slide size | `policy.ts` (`html,body` size) | `STAGE_WIDTH`, `STAGE_HEIGHT` | yes |
| slide margin | left and right margin | `policy.ts`: `slideLayout.margin` or `space.unit × 4` | `MARGIN_X = 64` (does not read `slideLayout.margin`) | no, when the design system has a margin or `space.unit` ≠ 16 |
| title to content gap | space under the title | `.da3-slide` gap 32 | title y 48 h 76, content y 148 (gap 24) | no |
| title size of a non-hero slide | | `policy.ts`: `h1` at `type.display` | `type.heading` | no |
| column gap of `two-column` | | `.da3-column-grid` gap 48 | 32 | no |
| column gap of `cards` | | 32 | 32 | yes |
| metric gap of `key-figures` | | `.da3-metric-grid` gap 24 | 24 | yes |
| metric gap of `timeline` | | 16 | 24 | no |
| image and words gap of `image-text` | | 40 | 40 | yes |
| words to image width of `image-text` | | 2fr to 3fr | 556 to 556 | no |
| image gap of `image-pair` | | 32 | 40 | no |
| caption gap | image to caption | `.da3-media` gap 12 | 12 | yes |
| image count of `image-text` and `image-pair` | | `expectedImages` 1 and 2 | branches `image-text` and `image-pair`, max 2 images | yes |
| list of the 14 layout ids | | `layouts` array in `controlledStarter` | `SUPPORTED_PPTX_LAYOUTS` | yes (also `templateV4` in `design/src/index.ts`: three copies) |

## PPTX export path

| Step | File | Function | Input |
| --- | --- | --- | --- |
| 1 | `apps/host/src/modules/deck/deck-store.ts` | `createDeckStore` registers `HtmlFormatAdapter` and `PptxFormatAdapter` | — |
| 2 | `packages/presentation/deck/src/generation-store.ts` | the read of a generation intent sets `format: 'html'` for each deck | — |
| 3 | `packages/presentation/deck/src/artifact-store.ts`, `deck-editing.ts`, `artifact-readback.ts` | `formats.get(generation.format)` or `formats.get(descriptor.format)`, then `build` or `readPreview` | slide document, layout id, design snapshot |
| 4 | `packages/presentation/pptx/src/index.ts` | `PptxFormatAdapter.build`, `readPreview` | slide document, design snapshot (no HTML) |
| 5 | `packages/presentation/pptx/src/layout-solver.ts` | `solvePptxSlide` | slide document, design snapshot |

No route of `apps/host/src/modules/` and no entry of `apps/web/src/` exports a PPTX file. The Host gives each deck the format `html`, so the PPTX adapter runs only for an artifact with a `pptx` descriptor. Today only tests make one.

## Layout readers

| File | Function | Reads |
| --- | --- | --- |
| `apps/host/src/modules/deck/brief/brief-prompts.ts` | the catalog of the Brief prompt | `listTemplates('html')`: layout ids, content kinds, capacity |
| `apps/host/src/modules/deck/brief/deck-run-tools.ts` | outline check | `reviewLayouts`: capacity |
| `apps/host/src/modules/deck/generation/generation-prompts.ts` | generation prompt | `listTemplates`, `findCompatibleLayouts`: capacity, content kinds |
| `apps/host/src/modules/design-systems/design-systems.prompts.ts` | reading prompt | `listTemplates('html')[0].layouts`: ids and content kinds (for preferred layouts) |
| `apps/web/src/pages/design-systems/design-system-setup.tsx` | review | `proposal.preferredLayouts`: layout ids |
| `packages/presentation/deck/src/artifact-stage.ts` | staging | `resolveLayout`: capacity |
| `packages/presentation/deck/src/deck-authoring.ts` | outline confirm | `reviewLayouts` |
| `packages/presentation/deck/src/deck-generation.ts` | generation start | `reviewLayouts` |
| `packages/presentation/deck/src/interview.ts` | default template | `listTemplates('html')[0]` |
| `packages/presentation/design/src/brand-reading.ts` | proposal decode | `validLayoutIds` (preferred layouts) |
| `packages/presentation/html/src/controlled-template.ts` | `controlledStarter` | `findCompatibleLayouts`: capacity |

## Criteria

| Criterion | Result |
| --- | --- |
| `Layouts` has 14 rows, one for each layout id | pass |
| Each row of `Repeated values` names a place in both files | pass |
| `PPTX export path` starts at a route of `apps/host/src/modules/` or an entry of `apps/web/src/`, and ends at `solvePptxSlide` | fail: no route or entry exports PPTX. The path starts at `createDeckStore` |
| `Layout readers` has a row for each line of the command of Step 4 outside `design/src/index.ts` | pass |

## Open items

- No product path makes or exports a PPTX deck today. A shared layout definition for HTML and PPTX has only tests as a PPTX reader, until a revision adds the PPTX format of a design system.
- The PPTX solver ignores `slideLayout.margin`, and it draws `agenda`, `cards`, `timeline`, `quote` and `table` as generic block placements. The HTML and the PPTX of the same slide differ in 7 values of `Repeated values`.
- The title size of a non-hero HTML slide comes from `policy.ts`, not from `controlled-template.ts`. A shared definition must cover both files.

## STOP and retry

STOP after the report, as the task gives. The third criterion failed: see `PPTX export path`.

## What the commands do not prove

- The values come from reading the code. No test rendered both formats of one slide to compare the boxes.
- The table does not cover the frame, the logo and the slide layout chrome, which `policy.ts` and `pptx/src/index.ts` draw outside the layout.
