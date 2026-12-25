# Task 159 Report · Check the font file structure

Read this file to learn the result of Task 159, which checks the table directory and the Vietnamese letters of a font file.

## Result

The Host accepts a TTF, OTF or WOFF2 file only when its table directory, its required tables and its Unicode character map are complete. The kept file has the count of the Vietnamese letters without a glyph, for the warning of Task 170. No missing letter rejects a font.

## Files

- Create `apps/host/src/modules/design-systems/font-files.ts`: `VIETNAMESE_LETTERS`, `FontFileFacts` and `readFontFile`.
- Change `apps/host/src/modules/design-systems/brand-files.store.ts`: `upload`, `BrandKeptFile` and `StoredFile`.
- Create `apps/host/tests/fixtures/synthetic-font.mjs` and `apps/host/tests/font-files.test.mjs`.
- Change `apps/host/tests/pptx-inheritance.test.mjs`: the font test has no `{ todo }`, and the constant `todo` is gone.
- Change `e2e/design-system-deck-start.test.mjs`: the font of the size test.
- Change `package.json`: the file list of `test:design-systems`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the two test files | 1 | `ERR_MODULE_NOT_FOUND` for `font-files.js`, and `not ok` for the font test |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 4: the six test files | 0 | 39 tests, 39 pass, 0 fail, 0 todo |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass, after one retry of `lint` and `format:check` |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 219 tests, 219 pass, 0 fail, 0 todo |

## Check with installed fonts

A script read the 327 font files of the Windows font folder with `readFontFile` and with fontTools 4.61.1.

| Result of `readFontFile` | Fonts | fontTools |
| --- | --- | --- |
| A count | 316 | The same count for each font |
| `null` | 10 | Only a symbol character map, for example Wingdings and Webdings |
| `null` | 1 | Not a TrueType or OpenType file |

`readFontFile` also read 88 WOFF2 files of other programs in the temporary folder. None gave `null`. The count was 0 for 77 files and 92 for 11 files. No other reader gave these counts, because the computer has no Brotli module for fontTools.

## Deviations from the plan

I added a limit of 64 MiB for the size of the tables that a WOFF2 file states, with one test. The value is `expandedBytes` of `attachmentLimits`. Without the limit, a small file can use all memory during the decompression.

## STOP and retries

`lint` failed one time with `unicorn(no-useless-spread)`, and `format:check` failed one time. I changed the code and ran both again.

## Not proven

- The check does not read the outlines. A font with damaged outlines passes.
