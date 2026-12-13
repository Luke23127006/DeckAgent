# Task 115: Divide the setup component

Read this file to learn the steps of Task 115, which moves the parts of `design-system-setup.tsx` into page components with one responsibility each.

**Type:** Move or rename

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/pages/design-systems/design-system-setup.tsx`
- `docs/build/refactor/web-react/web-rules.md` (the folder rules and the file name rules)

**Files:**
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Create in `apps/web/src/pages/design-systems/components/`: `setup-classes.ts`, `deck-choices.tsx`, `logo-placement-fields.tsx`, `setup-footer.tsx`, `proposal-body.tsx`, `review-step.tsx`, `save-step.tsx`

**Interfaces:**
- Produces: `design-system-setup.tsx` exports `SetupStart` and `DesignSystemSetup` as before. Each new file exports only the symbols that another file imports.

**STOP when:** A move needs a change of a prop, a state or a text.

**Forbidden:** Change a function body, a name, a class name, a text or a test. Move `brand-files.tsx`, `info-tip.tsx` or `page-bar.tsx`.

Move each symbol to the file of this table:

| File | Symbols |
| --- | --- |
| `components/setup-classes.ts` | `field`, `panel` |
| `components/deck-choices.tsx` | `changedDate`, `DeckChoices` |
| `components/logo-placement-fields.tsx` | `PlacementChoice`, `chosenPlacement`, `withPlacement`, `corners`, `sizes`, `LogoPlacementFields` |
| `components/setup-footer.tsx` | `FooterSlot`, `SetupFooter` |
| `components/proposal-body.tsx` | `pixelRoles`, `ProposalBody` |
| `components/review-step.tsx` | `ReviewStep` |
| `components/save-step.tsx` | `SaveStep` |
| `design-system-setup.tsx` (stays) | `SetupStart`, `Step`, `Stage`, `Ended`, `DesignSystemSetup`, and each symbol that the table does not name |

- [x] **Step 1: Move the symbols**

Move each symbol with the table. Keep the order of the symbols in each file and each JSDoc comment with its symbol. Each file imports only what it uses.

- [x] **Step 2: Check the moves**

Run: `git grep -n -E "^(function|const) (DeckChoices|LogoPlacementFields|SetupFooter|ProposalBody|ReviewStep|SaveStep|chosenPlacement|withPlacement|pixelRoles|changedDate)\b" -- apps/web/src/pages/design-systems/design-system-setup.tsx`
Expected: no line.

Run: `git grep -n -E "from '\.\./design-system-setup" -- apps/web/src/pages/design-systems/components`
Expected: no line, or only `import type` lines.

- [x] **Step 3: Run the checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:ui-style`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000`
Expected: `Tests  N passed (N)`. N is the value in the report of Task 112.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the line count of each file of the `Files` block.
