# Task 166: Write the labelling guide

Read this file to learn the steps of Task 166, which checks the corpus decks, splits the brands and writes the labelling guide.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/build/feature/design-systems/reports/task-137-survey-the-brand-corpus.md` (the sections `Brands`, `Counts` and `Not proven`)
- `docs/UCs/design-systems.md` (BR-017.V1, FR-163, FR-164, FR-167, FR-169)
- `packages/contracts/src/design-system-validation.ts` (the values of `layoutId`)
- `docs/conventions/docs.md`
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Create: `docs/build/feature/design-systems/benchmark/README.md`
- Change: `docs/build/README.md` (add a link to the new file below the link to the design systems plan)

**Interfaces:**
- Produces: the label file format of the section `Label files` and the table `Variants` of the new README. Task 167 reads label files in this format. Task 168 runs one variant at a time, with the brand folder layout of the table `Variants`.

**STOP when:** fewer than 20 brands are usable after Step 1. Write the report with the table and stop. This task also stops after the report for the review of the guide by the owner.

**Forbidden:** download a brand file into the repository. Write a label. Log in to a website. Read a page that needs a login.

**Permission:** this task reads public web pages of the URLs in the Task 137 report.

- [ ] **Step 1: Check the deck of each corpus brand**

For each row of the Task 137 table with `Use` set to `corpus`, open the template URL. Write the table `Decks` with the columns `Group | Brand | Deck URL | Format | Login | Usable | Guide PDF`. `Guide PDF` is the URL of a public PDF of the brand guideline without a login, or `none`.

| Signal | Format | Usable |
| --- | --- | --- |
| The page gives a `.pptx` file without a login | `pptx` | `yes` |
| The page gives a `.pdf` deck without a login, and no `.pptx` file | `pdf` | `yes` |
| The page gives a Google Slides deck with a public export | `pptx` when the PPTX export exists, else `pdf`, with the export URL | `yes` |
| The deck needs a login, or the page gives only a `.potx` file, Keynote or images | the format, or `none` | `no` |
| No row matches | `unknown` | `no`. Add the row to the report |

Count the rows with `Usable` set to `yes`. When the count is less than 20, do the STOP of this task.

- [ ] **Step 2: Split the usable brands**

Use all usable brands, also when there are more than 20. For each usable brand, compute the SHA-256 hex of the brand name as it is in the Task 137 table, in UTF-8. Sort the brands by this value, ascending. The first 6 brands are `dev`. All the other brands are `holdout`, so 21 usable brands give 15 `holdout` brands. Then apply this table one time for each group without a `dev` brand:

| Signal | Action |
| --- | --- |
| A group has no `dev` brand | Find the groups with the most `dev` brands. When two or more groups have that count, use the group of the `dev` brand with the highest hash. Change that `dev` brand to `holdout`. Change the brand with the lowest hash of the group without a `dev` brand to `dev` |
| No row matches | No change |

Write the table `Split` with the columns `Brand | Group | SHA-256 | Set`. Each variant of a brand stays in the set of the brand.

- [ ] **Step 3: Write the guide**

Write these sections in `docs/build/feature/design-systems/benchmark/README.md`, in English, after the H1 `Design System Benchmark` and the purpose line `Read this file to label the brands of the design system benchmark and to find the split.`:

1. `Corpus`: the tables `Decks`, `Split` and `Variants`. Brand files stay in a folder outside the repository. Each brand folder has one folder for each variant, with `files/`, `words.txt` and `uses.json`.
2. `Procedure`: the owner is labeller `A`. One independent checker is labeller `B`. Before the labels, the owner writes the rule list of each brand. Each item is one rule sentence of the guide PDF, copied without a change. A brand with `Guide PDF` set to `none` has an empty rule list, because no run gives its guideline to DeckAgent. Both labellers use this list and give only the kind. Each labeller labels from the guideline and the deck only, before the labeller sees an output of DeckAgent. The labellers do not talk about a brand before both label files of that brand exist. Task 167 measures Krippendorff alpha before the adjudication. Then the two labellers adjudicate each different item and record the reason in the file `adjudicated.json`.
3. `Items`: the four item kinds of the next table.
4. `Label files`: the format below.
5. `Thresholds`: the factual item kinds are `roles` and `rules`. They need an alpha of 0.80 or more. The subjective item kinds are `layouts` and `decisions`. They need 0.667 or more. The report of Task 167 marks an item kind below its floor as unreliable. The owner locks the other metric thresholds after the development pilot.

| Item kind | Answer |
| --- | --- |
| `roles` | One answer for each of the 17 roles of BR-017.V1. A colour is an upper-case hex text `#RRGGBB`. A font is a text with the family name. A size is a JSON number in pt. `space.unit` is a JSON number in px. `type.lineHeight` is a JSON number, the ratio of the line height to the size. Do not write a unit. An answer is a list of the valid values, or the text `unknown` |
| `layouts` | For each slide of the deck: a layout ID of `layoutId`, or `unmapped`. Write `cover` or `section` for the slide kind when it applies |
| `rules` | For each sentence of the rule list of the brand: the sentence and one kind of `required`, `preferred`, `forbidden` (FR-167) |
| `decisions` | For each variant: `ask` is true when the proposal must ask the user: a conflict (FR-164, UC-010.A7) or an open question (FR-171). `block` is true when the save must stop: an open conflict, an open question or a blocker (FR-099.h, FR-099.j) |

Copy this table `Variants` into the guide without a change. `the guide PDF` applies only when `Guide PDF` is not `none`. `roles` and `layouts` apply to the variants `deck` and `visuals` only. `decisions` has one item for each of the four variants.

| Variant | `files/` | `words.txt` | `uses.json` | Visuals |
| --- | --- | --- | --- | --- |
| `deck` | The usable deck and the guide PDF | `Create the design system from my brand files.` | `{}` | no |
| `visuals` | The usable deck and the guide PDF | `Create the design system from my brand files.` | `{}` | yes |
| `words` | The usable deck and the guide PDF | `Create the design system from my brand files. Use #7A1FA2 for the accent colour.` | `{}` | no |
| `conflict` | The usable deck, the guide PDF and `conflict.md` with the one line `The accent colour is #7A1FA2.` | `Create the design system from my brand files.` | `{}` | no |

Label file format, one file for each labeller and brand, at `<labels folder>/<brand>/<A or B or adjudicated>.json`:

```json
{
  "brand": "Example Brand",
  "labeller": "A",
  "roles": { "color.accent": ["#123456"], "font.heading": ["Example Sans"], "type.body": [12], "space.unit": [8], "type.lineHeight": [1.2], "type.caption": "unknown" },
  "layouts": [{ "slide": 1, "layout": "cover", "kind": "cover" }, { "slide": 2, "layout": "unmapped", "kind": null }],
  "rules": [{ "text": "Do not stretch the logo.", "kind": "forbidden" }],
  "decisions": [{ "variant": "deck", "ask": false, "block": false }, { "variant": "conflict", "ask": true, "block": true }]
}
```

The example brand and values show the format only. A real file has the four variants in `decisions`. The file `adjudicated.json` has `"labeller": "adjudicated"`. `roles` has the 17 keys of BR-017.V1.

- [ ] **Step 4: Check the documents**

Run: `corepack pnpm@11.28.5 check:docs && python -I .agents/skills/asd-ste100/scripts/ste-lint.py docs/build/feature/design-systems/benchmark/README.md`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Include the tables `Decks` and `Split`, the usable count and the count of each set.
