# Task 12 Report: Add the catalog to the brief path

Read this file to learn the result of Task 12, which stopped at Step 4 because `test:generation-publication` gave 9 failed tests, not 7, and then became Done by decision of the product owner.

## Status

STOP at Step 4. The code change and the tests of the task pass. On 2026-12-07 the product owner accepted the result: the two extra failed tests of `test:generation-publication` are recorded as a probable unstable suite, and the task is `Done`.

## Files changed

- `packages/presentation/deck/src/brief-store.ts`: `validateBriefDraft(value, catalog)` checks each reference with `resolveDesign(selection, catalog)`. `BriefStorage` takes `catalog: () => DesignCatalog`. `save` reads the catalog once and gives it to `validateBriefDraft` and `resolveDesign`. `decode` uses `decodeBriefDraft`.
- `packages/presentation/deck/src/interview.ts`: `interviewState(input, unavailableSources = false, catalog = builtInDesignCatalog)` uses `decodeBriefDraft`. The suggestions of `design-system` are the names of `listDesignSystems(catalog)`. `skipInterview(input, catalog = builtInDesignCatalog)` starts with `decodeBriefDraft` and ends with `validateBriefDraft(result, catalog)`.
- `packages/presentation/deck/src/generation-contracts.ts`: `DeckOptions.designCatalog?: () => DesignCatalog`.
- `packages/presentation/deck/src/deck-store.ts`: `designCatalog(): DesignCatalog` (the option, else `builtInDesignCatalog`). `BriefStorage` gets `() => this.designCatalog()`.
- `packages/presentation/deck/src/image-store.ts`: the only Brief check uses `decodeBriefDraft`.
- `packages/presentation/deck/src/index.ts`: exports `decodeBriefDraft`.
- `apps/host/src/modules/deck/brief/brief-workflow.ts`: `catalog()` returns `this.decks.designCatalog()`. `save` gives it to `validateBriefDraft`.
- `apps/host/src/modules/deck/brief/deck-run-plan.ts`: the constant `initial` uses `decodeBriefDraft`.
- `apps/host/src/modules/deck/brief/deck-run-tools.ts`: `executeStageBrief` gives `briefs.catalog()` to `validateBriefDraft`.
- `packages/presentation/deck/tests/deck-brief.test.mjs`: source comment and three new tests.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build; node --test packages/presentation/deck/tests/deck-brief.test.mjs` (Step 2) | 1 | `ℹ pass 0`, `ℹ fail 1` (the import of `decodeBriefDraft` failed, expected) |
| `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/deck-brief.test.mjs` | 0 | `ℹ pass 10`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:brief-foundation` | 0 | `ℹ pass 26`, `ℹ fail 0` |
| `corepack pnpm@11.28.5 test:deck-review` | 1 | `ℹ pass 19`, `ℹ fail 9` (expected) |
| `corepack pnpm@11.28.5 test:generation-publication` | 1 | `ℹ pass 63`, `ℹ fail 9`. **Expected `ℹ fail 7`** |
| `corepack pnpm@11.28.5 test:layouts` | 1 | `ℹ pass 8`, `ℹ fail 2` (expected) |
| `corepack pnpm@11.28.5 lint` | 0 | `check-source-language: 0 finding(s)`, `check-ui-style: 0 finding(s)` |
| `corepack pnpm@11.28.5 check:boundaries` | 0 | no finding |
| `corepack pnpm@11.28.5 format:check` (after the fixes in `STOP and retry`) | 0 | `format-layout: 0 finding(s)`, `No fixes applied` |

## Failed tests of `test:generation-publication`

The nine failed tests after the change:

- `a later image request resumes saved progress without restaging Brief or Outline`
- `a stale image ID reports the current positions and cannot silently complete a failed search`
- `changing image provider resumes only missing positions and keeps the prepared image across reopening`
- `Create deck prepares images, then MCP templates v2 publish all seven layouts through the real local renderer`
- `Create deck prepares images, then MCP templates v3 publish all seven layouts through the real local renderer`
- `one bounded MCP recovery pass resolves missing source-page images and publishes a deck with honest Pexels credits`
- `questions do not search, recover or create revisions and Stop preserves the prior image progress`
- `Stop during image recovery keeps the staged Brief and Outline uncommitted`
- `unresolved sources remain visible after a single repair pass without an endless request`

All nine are in the image research path. The reports of Revision 1 give the count 7, not the names. So this report cannot tell which two tests are new.

A comparison run put the nine source files back to `HEAD` and ran the suite again. Claude Code stopped that run before the end, because the computer was low on memory. The partial run listed six failed tests, and four of them are not in the list above. The source files were then copied back from the saved copies, and `build` ran again. The partial run suggests that the result of this suite changes from run to run, but it does not prove it.

## Items from decision tables

none

## STOP and retry

- Step 4, `test:generation-publication`: `ℹ fail 9`, Expected `ℹ fail 7`. STOP.
- Step 3, `image-store.ts`: the plan names the method `reserveImageSearch`. The method that calls `validateBriefDraft` is `prepareImages`. It is the only call in the file, so the change went there.
- Step 4, `format:check`: two failures. `format-layout` asked for blank lines between three declarations in `deck-brief.test.mjs`. Biome wrapped the long calls in `brief-store.ts`, `interview.ts` and the `garden` constant. `biome format --write` ran on those three files only. The values and the logic did not change.

## What the commands do not prove

- The cause of the two extra failed tests in `test:generation-publication`. A full run of the suite on `HEAD`, on a computer with enough free memory, can give the baseline names.
- The JavaScript tests that call `validateBriefDraft(value)` with one argument still pass, because `resolveDesign` uses its default catalog when `catalog` is `undefined`. TypeScript callers must give the catalog.
