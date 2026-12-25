# Task 160 Report · Read DOCX styles

Read this file to learn the result of Task 160, which adds declared Word styles to a brand file.

## Result

A DOCX brand file with text starts with a `style summary`. The summary has the declared theme, and then the font, the size and the colour of the styles Title, Heading 1 to 3 and Normal. A citation of a colour in it gets the method `docx.declared`. A document with the default design of Word gives no summary.

## Files

- Create `apps/host/src/modules/design-systems/docx-styles.ts`: `readDocxStyle`.
- Create `apps/host/src/modules/design-systems/ooxml-parts.ts`: `ooxmlParts`, the former function `entries` with a filter.
- Change `apps/host/src/modules/design-systems/ooxml-theme.ts`: `declaredTheme`. `declaredThemeLines` uses it.
- Change `apps/host/src/modules/design-systems/pptx-pictures.ts`: use `ooxmlParts`.
- Change `apps/host/src/modules/design-systems/brand-files.store.ts`: `upload`.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: `priority` and `designSystemReadingInstructions`.
- Change `apps/host/src/modules/design-systems/design-evidence.ts`: `themeMethods`.
- Change `apps/host/tests/design-system-creation.test.mjs`: the header, one import and one test.

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the DOCX test | 1 | `DOCX_DECLARATIONS_MISSING`, `# fail 1` |
| The DOCX test after the code | 0 | `# pass 1`, `# fail 0` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| The file list of `test:design-systems`, one process for each file, at most three at one time | 0 | 220 tests, 220 pass, 0 fail, 0 todo |

## Check with Word

Word on this computer has a Vietnamese interface. It opened a probe file with the style IDs `Binhthng`, `Tiu`, `u1`, `u2` and `u3` and with the English style names. Word used them as its built-in styles. It did not use a style with the ID `Heading3` and the name `My Style` as a heading.

`readDocxStyle` also read 84 Word files that Microsoft 365 installs. Of these files, 41 give no summary. The others give their own theme, for example `accent1 #A9A57C` for Adjacency.

## Deviations from the plan

I changed three decisions of the task and updated the task file.

| First decision | New decision | Reason |
| --- | --- | --- |
| The style ID identifies a style | The style name identifies it, and the ID is for a style without a name | Word translates the ID. The first decision ignored each heading of a document from the Vietnamese Word |
| The theme colours `text1`, `text2`, `background1` and `background2` give no colour | They give their slot through `w:clrSchemeMapping` | Word writes these names for the first four theme colours |
| The size has px, and a citation can set a slide size | The size has only points, and it cannot set a slide size | Normal text of 11 pt is 15 px on a slide. The starting design system has 24 px |

A style with only a size gives no line, because Word writes default sizes in each document.

## STOP and retries

none

## Not proven

- `readDocxStyle` does not read a value that a style inherits from another style.
- The Word object model did not give the resolved theme colours. The mapping of the four page colours comes from ECMA-376 Part 1, `clrSchemeMapping`.
