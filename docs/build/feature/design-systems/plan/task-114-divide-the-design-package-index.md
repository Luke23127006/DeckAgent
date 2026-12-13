# Task 114: Divide the design package index

Read this file to learn the steps of Task 114, which moves the code of `packages/presentation/design/src/index.ts` into files with one responsibility each.

**Type:** Move or rename

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/index.ts`
- `docs/conventions/project-structure.md` (the rule about `shared`, `common` and `utils`)
- `.agents/skills/codebase-design/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/index.ts`
- Create: `packages/presentation/design/src/json-values.ts`, `theme.ts`, `catalog.ts`, `templates.ts`, `design-system-parts.ts`, `snapshot.ts`, `content-plan.ts` (all in `packages/presentation/design/src/`)

**Interfaces:**
- Produces: the same public exports of `@deckagent/design` as before the task. `index.ts` contains only `export ... from` statements.

**STOP when:** The list of exports of Step 1 and Step 4 is different. A module needs an import that makes a cycle of values (a cycle of types only is not a STOP).

**Forbidden:** Change a function body, a name, a value or a test. Add a re-export that is not in the list of Step 1.

Move each symbol of `index.ts` to the file of this table. A symbol that the table does not name goes into the file of the first symbol that uses it.

| File | Responsibility | Symbols |
| --- | --- | --- |
| `json-values.ts` | Checks of decoded JSON values, and the deep freeze | `immutable`, `isRecord`, `only`, `text`, `texts` |
| `templates.ts` | The template HTML Basic v4 and its selection | `templateV4`, `selectedTemplate`, `listTemplates` |
| `design-system-parts.ts` | Decoding and copying the logo, fonts, frame and slide layout of a design system | `MEDIA_TYPES`, `validBrandAssets`, `CORNERS`, `ROLES`, `hexColor`, `validKindStyle`, `validChrome`, `validSlideLayout`, `copyStyle`, `copySlideLayout`, `isFrameKind`, `copyShape`, `validStroke`, `validFrame` |
| `theme.ts` | The theme values of a design system | `LATER_ROLES`, `validateTheme` |
| `catalog.ts` | The built-in and custom design systems | `system`, `builtInDesignCatalog`, `createDesignCatalog`, `validDesignSystem`, `listDesignSystems`, `selectedDesignSystem` |
| `snapshot.ts` | The design snapshot of a deck | `resolveDesign`, `decodeDesignSnapshot`, `slideKindStyle`, `designForLayout` |
| `content-plan.ts` | The content plan of a slide and the layouts that fit it | `validateContentPlan`, `findCompatibleLayouts`, `resolveLayout`, `reviewLayouts` and the helpers after `validateContentPlan` |

A moved symbol that another new file uses gets `export` in its new file. It is not exported from `index.ts` unless Step 1 lists it.

- [x] **Step 1: Record the public exports**

Run: `corepack pnpm@11.28.5 build && node -e "import('./packages/presentation/design/lib/index.js').then(m => console.log(Object.keys(m).toSorted().join(',')))"`

Expected: exit code 0 and one line. Write the line in the report as `Exports before`.

- [x] **Step 2: Move the symbols**

Move each symbol with the table. Keep the order of the symbols in each file. Keep each JSDoc comment with its symbol.

- [x] **Step 3: Check the index**

Run: `git grep -n -E "^(function|const|let|class)|^export (function|const|class)" -- packages/presentation/design/src/index.ts`
Expected: no line.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && node -e "import('./packages/presentation/design/lib/index.js').then(m => console.log(Object.keys(m).toSorted().join(',')))"`
Expected: exit code 0. The line is the same as `Exports before`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `node --test packages/presentation/design/tests/*.test.mjs packages/presentation/html/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:layouts`
Expected: `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has `Exports before` and the line count of each new file.
