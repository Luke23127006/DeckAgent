# Task 154 Report · Check the reopened design

Read this file to learn the result of Task 154, which checks each saved definition and its report when the Host reads them again.

## Result

`catalog`, `list` and `report` read the store through one private path, `readCatalog`. This path checks each custom definition and its report together with the checks of a save. An inconsistent pair makes each of the three calls give `DESIGN_SYSTEMS_UNREADABLE`. The Host changes no row, and it opens no source file.

## Files

- Change `apps/host/src/modules/design-systems/design-systems.service.ts`: add `readCatalog` and the function `placedLogo`. `catalog` and `report` use `readCatalog`, and `list` uses `catalog`.
- Change `apps/host/tests/design-system-creation.test.mjs`: add the test `reopen checks a saved definition and report together without rewriting either`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the named test | 1 | `# pass 0`, `# fail 1`, `# todo 0`. The test gives `code: 'ERR_ASSERTION'` |
| Step 5: the four test files | 0 | `# pass 44`, `# fail 0`, `# todo 0` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 188 pass, 0 fail, 6 todo |
| `e2e/deck-design-follow-up.test.mjs`, `e2e/local-foundation.test.mjs`, `e2e/pricing-slides.test.mjs` | 0 | `# pass 20`, `# fail 0` |
| `readCatalog` checks on a copy of the local `web.sqlite` of the owner, a manual run | 0 | 2 custom rows, both without a report. Both pass, and `catalog()` gives the catalog |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- `readCatalog` gives each row its ID, version and name, and runs `createDesignCatalog` before it makes `DraftFields`. It reads the report of each row by the row ID. It does not use `report.from.id`.
- The report map has only custom rows. A built-in ID and an unknown ID give `DESIGN_SYSTEM_NOT_FOUND` from `report`, as before, because the store has no row for them.
- A logo of a design with a report must have a placement. `logoPlacementFrom` is not null exactly when a logo is placed, and `logoPlacementFile` is not null exactly when `logoPlacementFrom` is `file`. These are the same rules as the proposal schema.
- A storage error is not changed. A JSON error, a `DesignError` and an invalid report give `DESIGN_SYSTEMS_UNREADABLE`.
- `server.ts` calls `catalog` in the argument of `brandAssets.deleteUnused`, so a failed check stops the start before the Host deletes a file.

## Deviations from the plan

none

## Review

Gemini (`gemini-4-hydrogen-xhigh`) reviewed the task, because Codex has no credits. Round 1 found no defect against Step 3, Step 4 or the read paths, and gave `T154: SIGN-OFF`.

## STOP and retries

none

## Not proven

- A database from an earlier version can have a saved report with open questions or citations that the save of Task 153 blocks. Such a database now gives `DESIGN_SYSTEMS_UNREADABLE` at the start, and `list` fails, so the user cannot delete the row in the page. The local database of the owner has no such row. No test uses a database from an earlier version.
- `readCatalog` checks each custom design at each read. No test measures the time with many saved designs.
