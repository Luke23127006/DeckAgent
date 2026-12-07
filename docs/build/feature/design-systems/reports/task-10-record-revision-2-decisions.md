# Task 10 Report: Record the Revision 2 decisions in the use cases

Read this file to learn the result of Task 10, which recorded the interview, delete and saved time decisions in `docs/UCs/`.

## Files changed

- `docs/UCs/deck.md`: rows `FR-021.g`, `FR-021.h`, `FR-021.i`, `FR-021.j` and `FR-021.k` added after `FR-021.f`.
- `docs/UCs/design-systems.md`: row `FR-097.e` added after `FR-097.d`; row `FR-098.c` added after `FR-098.b`.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `git grep -n -E "^\| (FR-021\.[g-k]\|FR-097\.e\|FR-098\.c) " docs/UCs/*.md` (STOP check, before the change) | 1 | no line |
| `corepack pnpm@11.28.5 check:docs` | 0 | `check-docs: 403 file(s) checked, 0 error(s) in 0 file(s)` |
| `git grep -c -E "^\| (FR-021\.[g-k]\|FR-097\.e\|FR-098\.c) \|" -- docs/UCs` | 0 | `docs/UCs/deck.md:5`, `docs/UCs/design-systems.md:2` |
| `git diff --numstat docs/UCs` | 0 | `5 0 docs/UCs/deck.md`, `2 0 docs/UCs/design-systems.md` (additions only) |

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- `check:docs` checks structure and links. It does not prove that the Vietnamese text obeys `ste-vi`. A person must read the new rows.
- `FR-021.k` has the status `Proposed`. The product owner did not approve it yet.
