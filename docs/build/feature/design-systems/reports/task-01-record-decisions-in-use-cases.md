# Task 1 Report: Record the decisions in the use cases

Read this file to learn the result of Task 1, which recorded three decisions of the product owner in `docs/UCs/` and moved OQ-030 to Resolved.

## Files changed

- `docs/UCs/design-systems.md`: rows `UC-010.A7` and `FR-096.c` replaced; rows `UC-010.A12`, `FR-096.e`, `FR-097.d` and `FR-135.c` added; the open points of the paragraph `Mỗi design system có sẵn` changed.
- `docs/UCs/deck.md`: row `UC-002.A21` changed; row `FR-093.e` added.
- `docs/open-questions.md`: row `OQ-030` moved from `Use cases` to the end of the table of `Resolved & Dropped`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 388 file(s) checked, 0 error(s) in 0 file(s)` |
| `git grep -n "oq-030" -- docs/UCs` | 1 | no line |

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- `check:docs` checks structure and links. It does not prove that the Vietnamese text obeys `ste-vi`; a person must read the new rows.
- The table of `Resolved & Dropped` is not sorted by ID in the file. The new row is at the end of the table.
