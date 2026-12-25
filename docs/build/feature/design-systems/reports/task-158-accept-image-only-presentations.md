# Task 158 Report · Accept image-only presentations

Read this file to learn the result of Task 158, which makes a PPTX with slides and no text a ready brand file.

## Result

A PPTX with one or more slides is a ready brand file, also without text and without a declared theme. The Host reads its slide facts and its slide images. A PPTX without slides, text and a declared theme stays rejected. A chat attachment still needs text or an image.

A PPTX with relationship targets that start at the package root is also ready, and its pictures stay in the facts.

## Files

- Change `apps/host/src/tools/sources/attachment.types.ts`: `brandFile` of `AttachmentParseInput`.
- Change `apps/host/src/tools/sources/attachment-parser.ts` and `apps/host/src/tools/sources/parser-worker.ts`: the message has `brandFile` only when it is `true`.
- Change `apps/host/src/tools/sources/attachment-extraction.ts`: `units` of `Budget`, the options of `extractAttachment` and the target of a slide.
- Change `apps/host/src/modules/design-systems/brand-files.store.ts`: `BrandFileParser` and `upload`.
- Change `apps/host/src/modules/design-systems/pptx-pictures.ts`: `targets`.
- Change `apps/host/tests/fixtures/synthetic-pptx.mjs`: the option `absolute`.
- Change `apps/host/tests/pptx-inheritance.test.mjs`: one test without `{ todo }`, five new tests and the parser of `upload`.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `pptx-inheritance.test.mjs` | 1 | `not ok` for the four tests of the task and for the test of the package root |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 4: the seven test files and `attachment-errors.test.mjs` | 0 | 70 tests, 69 pass, 0 fail, 1 todo |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 214 tests, 213 pass, 0 fail, 1 todo |

## Deviations from the plan

The first text of the task did not have the relationship targets. ECMA-376 Part 2 lets a target start at the package root, and the package library of .NET writes such targets. `extract` rejected these files, and `targets` lost their pictures. I added the decision and the test to the task file.

## STOP and retries

none

## Not proven

- No test uses a file from another program with targets at the package root. The test changes the targets of a synthetic deck.
- An image-only presentation in a ZIP file still gives no content.
