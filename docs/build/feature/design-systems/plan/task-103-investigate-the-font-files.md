# Task 103: Investigate the font files

Read this file to learn the steps of Task 103, which measures the font files of the built-in design systems.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/html/src/index.ts` (the method `fonts`)
- `packages/presentation/html/src/policy.ts` (the `@font-face` rules of `materializeArtifact`)
- `packages/presentation/pptx/src/layout-solver.ts` (the function `resolveFontFace`)

**Files:**
- No file of the repository. Put each downloaded file in a new empty folder outside the repository.

**Interfaces:** none

**STOP when:** Always, at the end of Step 4. The tasks that bundle the fonts come in a later revision.

**Forbidden:** Add a font file, a dependency or a script to the repository. Use a font file of which the licence is not the SIL Open Font License 1.1.

## Families

| Design system | Heading | Body |
| --- | --- | --- |
| Pitch Minimal | Inter Tight 700 | Inter 400 |
| Pitch Bold Dark | Space Grotesk 700 | Inter 400 |
| Pitch Playful, Lecture Kids | Baloo 2 800 | Nunito 400 |
| Lecture Calm | Lora 700 | Source Sans 3 400 |
| Student Report | Lexend 600 | Lexend 400 |
| Student Creative | Montserrat 800 | Nunito 400 |
| Heritage | Playfair Display 700 | Be Vietnam Pro 400 |
| Business Corporate | IBM Plex Sans 600 | IBM Plex Sans 400 |
| Business Green | Manrope 800 | Manrope 400 |

- [x] **Step 1: Find the source of each family**

For each family, find the repository `github.com/google/fonts` folder of the family. Read its `METADATA.pb` and its `OFL.txt`. Write the table `Sources` with the columns `Family | Folder | Licence | Variable or static | Subsets`.

Expected: each row has `OFL` and the subset `vietnamese`. A row without one of them is a finding, not a STOP.

- [x] **Step 2: Measure the files**

For each family and weight of the table `Families`, download the WOFF2 file with the subsets `latin` and `vietnamese` only. Write the table `Sizes` with the columns `Family | Weight | Bytes`. Write the total of all files.

- [x] **Step 3: Measure one slide**

Make one HTML file outside the repository. It has the two `@font-face` rules of Heritage as base64 data URLs and one slide of 10 lines of Vietnamese text. Write the size of the file in bytes in the report. Also write if Chrome draws the Vietnamese marks with the embedded fonts.

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Add the section `Results` with these answers:

- The total size of the font files, and whether each family has the `vietnamese` subset.
- The size of one HTML slide with two embedded fonts.
- The families that PowerPoint on Windows does not have. PPTX names the family, and PowerPoint uses another font when the computer does not have it.
