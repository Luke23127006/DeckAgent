# Task 149 Report · Check values and logo citations

Read this file to check the results of [Task 149](../plan/task-149-check-values-and-logo-citations.md).

## Result

The Host checks each cited theme value at its cited location before it assigns a source. A delivered text fragment must contain the complete literal. A style summary gives only colors and sizes before `px`. An image that the reference tool gave in this run must have an opaque pixel with the exact RGB bytes of the color. A value that fails the check takes the base value with the source `kept`, and the claim goes to `notUsed` with the reason `The cited location does not contain this value.` A logo position needs its source to state it: the words of the user for `from: null`, or one delivered fragment at the cited location. The text must have one affirmative clause with `logo`, both corner words in order and the size. Claude executed this task in the foreground.

## Files

- Change `apps/host/src/modules/design-systems/design-evidence.ts`: add `VisualPart`, `checkCitations` and `checkedLogo`.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: keep the label and PNG pairs of the reference tool for the run, call `checkCitations` after `applyBrandReading` and before `preferWords`, call `checkedLogo` before `withBrandAssets`, and remove the logo citation from the citation list of the correction path.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: add the sentence `Cite only values present at the exact location. Give a logo position only when the source specifies both corner and size.`
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `{ todo }` from two tests and add `a real location must support both logo fields`.
- Change `apps/host/tests/design-system-creation.test.mjs`: the PNG of the visual reference test has the asserted color `#BBCCDD`.
- Change `e2e/design-system-save.test.mjs`: `read` takes `words`, and the placement test gives words that state the placement.
- Change `e2e/design-system-deck-start.test.mjs`: the `setup-words` start gives words that state the placement.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the three named tests | 1 | `# pass 0`, `# fail 3`. Each test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: the five test files | 0 | `# pass 49`, `# fail 0`, `# todo 2` |
| `typecheck`, `lint`, `check:boundaries` | 0 | Pass |
| `format:check` | 1, then 0 | The first run found one missing blank line in `design-evidence.ts`. `scripts/format-layout.mjs --write` fixed it |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 181 pass, 0 fail, 8 todo |
| `checkCitations` and `checkedLogo` on 16 sample inputs, a manual run on the built code | 0 | Each input gives the expected output |
| The same checks after the round 1 fixes | 0 | Step 5 `# pass 49`, `# fail 0`, `# todo 2`; suite 181 pass, 0 fail, 8 todo |
| The 16 sample inputs and 7 inputs from round 1, a manual run on the built code | 0 | Each input gives the expected output |
| The same checks after the round 2 fixes | 0 | Step 5 `# pass 49`, `# fail 0`, `# todo 2`; suite 181 pass, 0 fail, 8 todo |
| The earlier 23 inputs and 4 logo texts from round 2, a manual run on the built code | 0 | Each input gives the expected output. `at the top, right` gives no placement |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

The 16 sample inputs: an exact literal, a wrong literal, a file name that repeats, a size before `px` and a count in a style summary, a matching pixel, a pixel that is one byte off, PNG data that does not decode, and eight logo texts (words, a corner with a space, a negative clause, `40 px`, a wrong size, a size in another sentence, a file fragment, and corner words in the wrong order).

## Decisions in the code

- The reference tool gives a text label and then its image for each location. The Host pairs the image at position `2k + 1` of the content with location `k`.
- A font citation of the model is never checked against text, so it always fails. The theme takes a font only from a font file or the base.
- The reading input gives one file in more than one entry when its lines have different priorities, and a label can have more than one fragment. So the Host checks each fragment with the cited file name and label alone, and never joins two fragments. When two files in the setup have the same name, the Host gives none of their fragments to the checks, so their citations fail. The same rule applies to the images: an image is evidence only when one reference image or one sample PPTX has its file name.
- A new logo, that is, a logo use whose asset is not in the starting design system, gets `'none'` when no checked source and no sample PPTX gives its place. It stays unplaced, and the save asks for a placement.
- `checkedLogo` gets the user fields of this turn: the words and the values of `intent`.
- A sentence break (`.`, `!`, `?`, `;` or a line break) ends a clause, so a size in another sentence or on another line does not support the placement.
- The negative words are `not`, `no`, `never`, `without`, `avoid`, `don't`, `don’t`, `dont`, `không` and `đừng`.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found four defects. Claude fixed all four:

1. A citation failed when the reading input gave the cited file in two entries, or the label in two fragments. Now each fragment with the file name and label is checked alone.
2. A color cited at a slide label with a text fragment and an image did not reach the pixel check when the text did not have the color. Now the image row applies when the text row does not.
3. The logo check joined lines before it divided clauses, and it did not read `’` in `Don’t`. Now a line break ends a clause, and `don’t` is a negative word.
4. A new logo got the placement of the logo of the starting design system. Now a new logo stays unplaced without a checked source.

Round 2 confirmed the round 1 fixes and found two more defects. Claude fixed both:

1. Two sample PPTX files with the same name still gave their slide images to the pixel check. Now an image is evidence only when one source file has its name.
2. The corner check compared words and ignored the marks between them, so `at the top, right beside the heading` gave `top-right`. Now the check reads the clause text, and only a hyphen or white space can come between the two corner words.

Round 3 found no defect and confirmed the fixes of rounds 1 and 2. Gemini gave `T149: SIGN-OFF`.

## STOP and retries

- Step 3: the first build failed with `TS2345` because the token list of `checkedLogo` had the type `never[]`. Claude made the list with `Array.from` and the build passed.

## Not proven

- The corner and size words are English only. A Vietnamese placement, as `logo nhỏ góc trên phải`, gives no placement.
- A pixel check needs an exact RGB match. A color that an image shows only after anti-aliasing or compression fails the check.
- No test covers a new logo with a starting design system that has a placed logo. The round 1 fix for it has only a code review.
