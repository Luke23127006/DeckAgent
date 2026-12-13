# Task 106: Investigate the layout definitions

Read this file to learn the steps of Task 106, which measures the layout definitions of the HTML renderer and the PPTX solver.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/design/src/index.ts` (the constants `template` to `templateV4`, the functions `findCompatibleLayouts`, `designForLayout`, `slideKindStyle`)
- `packages/presentation/html/src/controlled-template.ts`
- `packages/presentation/pptx/src/layout-solver.ts` (the constant `SUPPORTED_PPTX_LAYOUTS` and the function `solvePptxSlide`)
- `packages/presentation/pptx/src/index.ts`

**Files:** none. This task changes no source file.

**Interfaces:** none

**STOP when:** This task always ends with STOP after the report. Pass 2 of Revision 12 uses the report to give the shape of the shared definition.

**Forbidden:** Change a file that is not a file of the Task protocol.

The 14 layout ids of template v4 are: `cover`, `section`, `title-body`, `two-column`, `key-figures`, `image-text`, `image-pair`, `agenda`, `cards`, `big-number`, `timeline`, `quote`, `table`, `closing`.

- [x] **Step 1: Record each layout in the HTML renderer and the PPTX solver**

Run: `git grep -n -E "layoutId|layoutIntent|da3-" -- packages/presentation/html/src packages/presentation/pptx/src`

Expected: exit code 0 and one or more lines.

Write the table `Layouts` with one row for each of the 14 layout ids, and the columns `Layout | Content kinds and capacity (design package) | HTML: CSS selectors | HTML: special cases in code | PPTX: how the solver places each node kind | PPTX: special cases in code`. A special case is a condition on the layout id, for example `layoutId === 'table'` or `expectedImages`. Write `none` when a layout has no special case.

- [x] **Step 2: Record the values that both sides repeat**

Read the CSS of `controlled-template.ts` and the constants and numbers of `layout-solver.ts`. Write the table `Repeated values` with the columns `Value | Meaning | HTML place | PPTX place | Same number`. Use this table:

| Signal | Action |
| --- | --- |
| A size, a gap, a margin, a count of columns or a count of images is in both files for the same layout | Write a row. `Same number` is `yes` or `no` |
| A value is only in one file | Do not write a row |
| A value of the slide size (1280, 720) | Write one row only |
| No row matches | Add the value to `Open items` in the report. Do not change it. |

- [x] **Step 3: Record the path of a PPTX export**

Run: `git grep -n -E "solvePptxSlide|SUPPORTED_PPTX_LAYOUTS" -- apps packages ":!*.test.*"`

Expected: exit code 0 and one or more lines.

Write the table `PPTX export path` with the columns `Step | File | Function | Input`. Start at the route of the Host or the Browser entry that exports a PPTX file, and end at `solvePptxSlide`. In the column `Input`, write if the step reads the slide HTML, the slide document, the layout id or the design snapshot.

- [x] **Step 4: Record the readers of the template layouts**

Run: `git grep -n -E "findCompatibleLayouts|resolveLayout|reviewLayouts|listTemplates|\.layouts\b" -- apps packages ":!*.test.*"`

Expected: exit code 0 and one or more lines.

Write the table `Layout readers` with the columns `File | Function | Reads (capacity, content kinds, layout ids)`.

- [x] **Step 5: Check the pass criteria**

The investigation passes when all of these are true. Write each criterion and `pass` or `fail` in the table `Criteria` of the report.

| Criterion |
| --- |
| `Layouts` has 14 rows, one for each layout id above |
| Each row of `Repeated values` names a place in both files |
| `PPTX export path` starts at a route of `apps/host/src/modules/` or an entry of `apps/web/src/`, and ends at `solvePptxSlide` |
| `Layout readers` has a row for each line of the command of Step 4 outside `packages/presentation/design/src/index.ts` |

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the tables `Layouts`, `Repeated values`, `PPTX export path`, `Layout readers`, `Criteria` and `Open items`.
