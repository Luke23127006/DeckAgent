# Task 114 Report: Divide the design package index

Read this file to learn the result of Task 114, which moves the code of `packages/presentation/design/src/index.ts` into files with one responsibility each.

## Files changed

`index.ts` now contains only `export ... from` statements. The task moves each symbol with the table of the task, with one change (see `STOP and retries`): `system` is in `theme.ts`, not in `catalog.ts`.

| File | Lines | Symbols |
| --- | --- | --- |
| `json-values.ts` | 19 | `immutable`, `isRecord`, `only`, `text`, `texts` |
| `theme.ts` | 60 | `system`, `LATER_ROLES`, `validateTheme` |
| `templates.ts` | 28 | `templateV4`, `selectedTemplate`, `listTemplates` |
| `design-system-parts.ts` | 191 | `MEDIA_TYPES`, `validBrandAssets`, `CORNERS`, `ROLES`, `hexColor`, `validKindStyle`, `validChrome`, `validSlideLayout`, `copyStyle`, `copySlideLayout`, `isFrameKind`, `copyShape`, `validStroke`, `validFrame` |
| `catalog.ts` | 76 | `builtInDesignCatalog`, `createDesignCatalog`, `validDesignSystem`, `listDesignSystems`, `selectedDesignSystem` |
| `snapshot.ts` | 140 | `resolveDesign`, `decodeDesignSnapshot`, `slideKindStyle`, `designForLayout` |
| `content-plan.ts` | 294 | `validateContentPlan`, `findCompatibleLayouts`, `resolveLayout`, `reviewLayouts` |
| `index.ts` | 60 | the `export ... from` statements |

A symbol has `export` in its new file only when another new file uses it, or when `index.ts` exports it.

## Exports before

`DesignError,applyBrandReading,brandFontFamily,brandFontValue,builtInDesignCatalog,createDesignCatalog,decodeDesignSnapshot,designForLayout,findCompatibleLayouts,frameSvg,isLayoutId,layoutDefinitions,layoutIds,listDesignSystems,listTemplates,logoPlacementFromPictures,normalizeDesignSystemName,readLogoPlacement,removeBrandAsset,resolveDesign,resolveLayout,reviewLayouts,sameDesignSystemName,slideFrameFromShapes,slideKindStyle,slideLayoutFromSlides,validateContentPlan,validateTheme,withBrandAssets`

The line of Step 4 is the same.

## Test cases

No test changes.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| The `node -e` export list of Step 1 | 0 | the line of `Exports before` |
| `corepack pnpm@11.28.5 build` | 2, then 0 | first `TS2724`: `json-values.ts` did not export `text`. Then no error |
| `git grep` of Step 3 | 1 | no line |
| The `node -e` export list of Step 4 | 0 | the same line |
| Count of the moved code lines, with `export ` removed, before the format | 0 | no line is missing, and no line is new |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` | 0 | `Fixed 7 files`: the 7 new files |
| `corepack pnpm@11.28.5 format:check` | 1, then 0 | first `layout-between-declarations` in `json-values.ts`, then `No fixes applied` |
| `node --test` of the design, html and deck tests | 0 | `tests 128`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 1 | `tests 138`, `fail 2`: `EPERM` when `t.after` removes the temporary folder, as in the report of Task 112 |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 45`, `fail 0` |

## STOP and retries

- STOP condition: with the table of the task, `catalog.ts` and `theme.ts` import values from each other. `validateTheme` reads `system.theme`, and `validDesignSystem` calls `validateTheme`. The user chose to put `system` in `theme.ts`. `catalog.ts` and `snapshot.ts` import `system` from `theme.ts`. Now no cycle of values exists.
- `test:design-systems` has the same 2 failures as in Task 112: `A generated deck changes to a custom design system over HTTP` and `A slide with a logo reads back and renders in a real browser`. Both are `EPERM, Permission denied` from `rmSync` in `t.after`. Each assertion of the two tests passed.

## What the commands do not prove

- The formatter changed the line breaks of some moved lines. The count of the moved lines ran before the format.
