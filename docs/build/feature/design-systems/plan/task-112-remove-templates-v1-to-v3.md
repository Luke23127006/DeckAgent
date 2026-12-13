# Task 112: Remove templates v1 to v3

Read this file to learn the steps of Task 112, which removes templates v1 to v3 and their branches.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/deck.md` (the rows `BR-018.V3` and `BR-018.V4`)
- `docs/build/feature/design-systems/reports/task-105-diagnose-the-stored-old-data.md` (the heading `Template version`)
- `packages/presentation/design/src/index.ts` (the constants `template` to `templateV4`, the functions `selectedTemplate`, `listTemplates`, `findCompatibleLayouts`, `resolveLayout`, `reviewLayouts`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/design/src/index.ts`, `packages/presentation/html/src/controlled-template.ts`, `packages/presentation/html/src/policy.ts`
- Change: `packages/presentation/deck/src/artifact-stage.ts`, `packages/presentation/deck/src/artifact-store.ts`, `packages/presentation/deck/src/deck-generation.ts`, `packages/presentation/deck/src/image-store.ts`
- Change: `apps/host/src/modules/deck/brief/brief-rules.ts`, `apps/host/src/modules/deck/brief/deck-run-plan.ts`, `apps/host/src/modules/deck/brief/deck-run-tools.ts`, `apps/host/src/modules/deck/generation/generation-prompts.ts`, `apps/host/src/modules/deck/generation/generation-run-plan.ts`
- Change: `package.json` (only when the task removes a test file of a `test:` script)
- Change or remove: each test file and test fixture that the commands of Step 1 list

**Interfaces:**
- Produces: `listTemplates('html')` returns one template, `html-basic` version 4. `selectedTemplate` accepts `undefined` or `{ id: 'html-basic', version: 4 }` and throws `DESIGN_TEMPLATE_NOT_FOUND` for each other value.
- Changes: `findCompatibleLayouts(input: unknown, templateRef?: CatalogRef): { readonly candidates: readonly Template['layouts'][number][] }` (no `fallbackAllowed`). `resolveLayout` returns only `{ kind: 'built-in', layout }`.

**STOP when:** A test case needs a change that the decision table of Step 1 does not give.

**Forbidden:** Change a capacity or a content kind of a v4 layout. Change `legacy-policy.ts` or `legacyDescriptor` of `artifact-readback.ts`.

- [x] **Step 1: Sort the test cases**

Run: `git grep -n -E "html-basic.{0,20}version: ?[123]\b|template\??\.version|fallbackAllowed|kind: 'custom'|layoutId: 'custom'|html-layout-v3" -- "*.test.mjs" "*.test.ts" "*.test.tsx" "*/tests/fixtures/*" "e2e/*"`

Expected: exit code 0. Read each line and the test case around it. Write the table `Test cases` with the columns `File | Test name | Action`. Use this table:

| Signal | Action |
| --- | --- |
| The test name or an assertion checks a behavior of version 1, 2 or 3 only. Examples: "keeps v3", `fallbackAllowed`, a `custom` layout, no images on v1 | `Remove the case` |
| The case gives a template ref with version 1, 2 or 3 as data, and its assertions also hold on version 4 | `Change the version to 4` |
| The line is in `apps/web/tests/`, and the Browser only shows or sends the ref | `Keep` |
| The line is a design system ref (`designSystem`), not a template ref | `Keep` |
| No row matches | Add the line to `Open items` in the report. Do not change it. |

- [x] **Step 2: Remove the templates in the design package**

In `index.ts`, replace `template`, `templateV2` and `templateV3` with one constant `templateV4`. It has the 14 layouts with the values that `templateV4` has today. Do the changes of `Interfaces`. `reviewLayouts` has no version check.

- [x] **Step 3: Remove the version branches**

Run: `git grep -n -E "template\??\.version|templateV[123]|styleV4|fallbackAllowed|'custom'" -- packages/presentation/design/src packages/presentation/html/src packages/presentation/deck/src apps/host/src`

Expected: exit code 0. Change each line with this table:

| Signal | Action |
| --- | --- |
| The version check is one operand of `&&` or `\|\|` | Replace only that operand with its value for version 4 (`true` or `false`), then simplify the expression. Example: `if (mode !== 'public-research' \|\| draft.template?.version === 1) return draft` becomes `if (mode !== 'public-research') return draft` |
| `(... design?.template.version ?? 1) < 2` | Replace the check with `!outline.brief?.design` and keep the body |
| The condition is only a version check, and it is true for version 4 (for example `>= 2`, `>= 3`, `!== 1`) | Remove the condition and keep its body |
| The condition is only a version check, and it is true only for versions 1 to 3 (for example `=== 1`, `< 3`) | Remove the condition and its body |
| `styleV4` in `controlled-template.ts` | Append its text to `style` and remove the constant |
| `layoutPolicy` in `policy.ts` | Always add the `deckagent-layout-policy` meta |
| The line compares a template ref with a template of the catalog by id and version | Keep |
| `'custom'` is the origin of a design system or a value that is not a layout id | Keep |
| A prompt text in `generation-prompts.ts` names `custom` or `fallbackAllowed` | Remove the clause that names them. `begin_slide` becomes `'Open a planned slide stage. JSON {slideId,layoutId}.'` |
| No row matches | Add the line to `Open items` in the report. Do not change it. |

Then do the actions of the table `Test cases`.

- [x] **Step 4: Check that no branch stays**

Run: `git grep -n -E "template\??\.version ?(===|!==|<|<=|>|>=) ?[0-9]|\?\? 1\) < 2|templateV[123]|styleV4|fallbackAllowed|kind: 'custom'" -- packages/presentation/design/src packages/presentation/html/src packages/presentation/deck/src apps/host/src/modules/deck`
Expected: no line.

- [x] **Step 5: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `node --test packages/presentation/design/tests/*.test.mjs packages/presentation/html/tests/*.test.mjs packages/presentation/deck/tests/*.test.mjs`
Expected: `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 test:layouts && corepack pnpm@11.28.5 test:direct-edit && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:slide-pipeline && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`
Expected: `ℹ fail 0` and `Tests  N passed (N)`.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the table `Test cases`.
