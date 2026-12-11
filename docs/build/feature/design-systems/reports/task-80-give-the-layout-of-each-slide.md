# Task 80 Report: Give the layout of each slide

Read this file to learn the result of Task 80, which adds the layout of each published slide to the deck snapshot.

## Files changed

- `packages/presentation/deck/src/deck-reads.ts`: the slide query joins `artifact_revisions` and reads the layout from the manifest.
- `packages/presentation/deck/src/deck-contracts.ts`: `DeckSlide.layout?` of the deck package. It is not in the `Files` block, but the snapshot type of the package needs it.
- `packages/contracts/src/deck.ts`, `packages/contracts/src/deck-validation.ts`: `DeckSlide.layout?` and the decoder.
- `e2e/deck-design-change.test.mjs`: the three assertions, the import and `FR-099.l`.

## Commands

| Command | Exit code | Result |
| --- | --- | --- |
| `corepack pnpm@11.28.5 build` | 0 | |
| `node --test e2e/deck-design-change.test.mjs` (in `test:design-systems`) | 0 | `A generated deck changes to a custom design system over HTTP` passes |
| `node --test "packages/contracts/tests/*.test.mjs"` | 0 | `pass 53`, `fail 0` |
| `corepack pnpm@11.28.5 test:direct-edit` | 0 | `tests 31`, `fail 0` |
| `corepack pnpm@11.28.5 test:generation-publication` | 0 | `tests 72`, `fail 0` |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | `tests 123`, `fail 0` |
| `corepack pnpm@11.28.5 lint` | 0 | `0 finding(s)` |
| `corepack pnpm@11.28.5 format` and `format:check` | 0 | `No fixes applied.` |

## STOP and retries

- Step 2 did not run on the build of Task 72. The new assertions compare `layout` with `title-body`, and a snapshot without the key gives `undefined`.

## What the commands do not prove

- A slide that the Host published before Revision 10 also has a manifest, so it gets its layout. A slide without an artifact row has no layout.
