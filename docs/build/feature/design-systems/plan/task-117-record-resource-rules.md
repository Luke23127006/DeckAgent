# Task 117: Record the product rules for reusable layouts

Read this file to record the product rules for reusable layouts.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `docs/UCs/README.md` (glossary for Theme, Template and Design System)
- `docs/UCs/design-systems.md` (UC-010 and BR-017)
- `docs/UCs/deck.md` (FR-093, BR-018, FR-145 and the interview)
- `docs/conventions/use-cases.md` (rule table)
- `.agents/skills/write-use-case/SKILL.md` (use case rules)
- `.agents/skills/ste-vi/SKILL.md` (structure)

**Files:**
- Change: `docs/UCs/README.md` (glossary)
- Change: `docs/UCs/design-systems.md` (scope and rules of UC-010)
- Change: `docs/UCs/deck.md` (common rules, UC-001 and UC-002)

**Interfaces:**
- Uses: the repository files in Read first.
- Produces: the report tables in the steps.

**STOP when:** Task protocol only.

**Forbidden:** Change the legacy deletion policy or claim that the feature exists.

- [x] **Step 1: Check the identifiers**

Run: `git grep -nE 'FR-1(4[6-9]|5[0-9]|60)([^0-9]|$)' -- docs/UCs`

Expected: exit code 1 and no line. Stop on a collision.

- [x] **Step 2: Align the terms and existing rules**

Keep the existing rule IDs and their history. Mark the old wording that conflicts with the table as superseded in the source column.
Give each replacement a link to the new rule in the same file or to its use case.

| Signal | Action |
| --- | --- |
| The glossary excludes layouts from a design system | Define a system as a theme, brand assets, words and versioned resource references |
| The template definition excludes private templates | Allow private revisions with a default system, a layout set and a suggested order |
| The interview asks for both selections unconditionally | Preselect the template default. Permit a compatible alternative |
| The deck rule forces one system on every slide | Keep one deck default. Permit a slide selection |
| The deck rule requires an automatic update to the newest version | Keep pinned references until the user accepts a change |
| A rule removes old templates at schema 12 | Keep the historical limit of that migration |
| No row matches | Add the item to the report. Do not change it. |

- [x] **Step 3: Add the following requirements in Vietnamese**

Use the current rule tables. Put 146 through 151 and 157 through 160 under UC-010.
Put 152 and 153 under UC-001. Put 154 through 156 under UC-002.
Use the prefix `FR-`. Keep the existing column order. Record the product owner as the source of the behavior.
Mark delegated details as decisions under owner authority. State the reason from the last column.

| Number | Observable rule | Reason or source |
| --- | --- | --- |
| 146 | Import words, files or a deck style. Review rules, assets, patterns, unused items and sample slides before saving | Owner, Q3 and Q16 |
| 147 | Separate primitive shapes from reusable units, components, layouts, variants, themes and templates | Owner, Q4 |
| 148 | Record the exact layout after successful use. Ignore previews, cancellations, unchanged refs and data edits | Delegated D1, reuse without extra copies |
| 149 | Apply a style change to its active system and slide. Fork a shared structure privately. Keep the original | Owner, Q9 |
| 150 | Show dependent layouts before updating a library component. Apply only the selected changes | Delegated Q11, avoid indirect changes |
| 151 | Use the slide renderer for gallery previews. Allow agent changes and new private template revisions | Delegated Q15, consistent reviews |
| 152 | Allow a compatible system instead of the template default. Preserve the user's content, sources and notes | Owner, Q2 |
| 153 | Search the active system first. Search the common library automatically. Create missing layouts under current rules | Owner, Q1 and Q3 |
| 154 | Preserve slide selections on a deck change. Offer an explicit batch action with a preview | Delegated D2, preserve other slides |
| 155 | Support theme only, system replacement and reset. Retain the latest content and try the original layout on reset | Owner, Q10 |
| 156 | Keep manual drafts with warnings. Block loss during generation, apply and export. Report each output separately | Owner, Q8 and Q13 |
| 157 | Keep private designs local. Share only an explicit, sanitized submission with the selected audience | Delegated D5, reduce disclosure |
| 158 | Limit submissions. Merge retries. Return reasons. Permit correction or withdrawal. Keep private work usable | Owner request, 15 December 2026 |
| 159 | Recheck rights and content before publication. Only a publisher can release a version for the specified audience | Owner request, curated library |
| 160 | Keep a complete static state for motion. Introduce playback after static output checks | Delegated D6, preserve all information |

Record the table `Rule | File | Replaced wording | New observable outcome`.
Keep the setup draft and the outline confirmation. Leave canvas controls and seed production with their owners.

- [x] **Step 4: Check the use cases**

Run: `corepack pnpm@11.28.5 check:docs && git diff --check -- docs/UCs`

Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
