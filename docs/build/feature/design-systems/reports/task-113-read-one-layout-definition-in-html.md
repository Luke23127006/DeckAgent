# Task 113 Report: Read one layout definition in HTML

Read this file to learn the result of Task 113, which gives the HTML renderer one definition of each layout.

## Files changed

- Design: new file `layouts.ts` with `layoutIds`, `LayoutId`, `LayoutComposition`, `LayoutDefinition`, `layoutDefinitions` and `isLayoutId`. `index.ts` exports them and makes `templateV4.layouts` from `layoutIds` and `layoutDefinitions`. `Layout['id']` in `contracts.ts` is `LayoutId`.
- HTML: `controlledStarter` reads the image count from `layoutDefinitions` and checks the id with `isLayoutId`. The `switch` uses the composition of the visual layout. The HTML of each case is the same. The task moves the line `const visualLayout = ...` after the layout check, because the type of `visualLayout` is `LayoutId` only after the check.
- PPTX: `SUPPORTED_PPTX_LAYOUTS` is `layoutIds`.
- `package.json`: `test:layouts` runs `layout-definitions.test.mjs`.

## Test cases

| File | Test name | Action |
| --- | --- | --- |
| `packages/presentation/design/tests/layout-definitions.test.mjs` | `Template v4 has the 14 layouts in the order of the definition` | New |
| `packages/presentation/design/tests/layout-definitions.test.mjs` | `Each layout has the composition and the image count of the HTML renderer` | New |
| `packages/presentation/design/tests/layout-definitions.test.mjs` | `The template layouts have no composition and no image count` | New |

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `node --test packages/presentation/design/tests/layout-definitions.test.mjs` before the build | 1 | `does not provide an export named 'layoutDefinitions'` |
| `corepack pnpm@11.28.5 build` | 0 |  |
| `node --test` of the design, html and pptx tests | 0 | `tests 108`, `fail 0` |
| `git grep` of Step 4 | 1 | no line |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied` |
| `corepack pnpm@11.28.5 test:layouts` | 0 | `tests 45`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 30`, `fail 0` |
| JSON of `listTemplates('html')[0]` compared with the JSON before Task 112 | 0 | the same |

## STOP and retries

- The red run of Step 2 used the `lib/` of Task 112, before the build. A `git stash` of the source paths was also tried. It removed the changes of Tasks 109 to 112 in `packages/presentation/design/src` for a short time. `git stash pop` put them back, and `git rm --cached` put back the staged removal of `built-in-design-systems.ts`. The build and the tests after this ran on the full change.

## What the commands do not prove

- No test compares the HTML of `controlledStarter` before and after the task byte for byte. The HTML tests and `layout-quality.test.mjs` check the structure and the geometry of each layout.
