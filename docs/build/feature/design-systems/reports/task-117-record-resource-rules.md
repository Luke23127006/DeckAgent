# Task 117 Report — Record the product rules for reusable layouts

Read this file to check the result of [Task 117](../plan/task-117-record-resource-rules.md).

## Files

- `docs/UCs/README.md`
- `docs/UCs/design-systems.md`
- `docs/UCs/deck.md`
- The task checklist, this report and the two indexes

## Product decisions

The glossary in `docs/UCs/README.md` now links a system to versioned resources. Templates can have private revisions. The interview starts with a compatible default. Schema 12 keeps its historical deletion rule.

| Rule | File | Replaced wording | New observable outcome |
| --- | --- | --- | --- |
| FR-146 | design-systems.md | Brand input only | Import words, files or a deck style. Review rules, assets, patterns, unused items and sample slides before saving |
| FR-147 | design-systems.md | No resource hierarchy | Separate primitive shapes from reusable units, components, layouts, variants, themes and templates |
| FR-148 | design-systems.md | No record of layout use | Record the exact layout after successful use. Ignore previews, cancellations, unchanged refs and data edits |
| FR-149 | design-systems.md | Changes limited to a slide | Apply a style change to its active system and slide. Fork a shared structure privately. Keep the original |
| FR-150 | design-systems.md | No dependency review | Show dependent layouts before updating a library component. Apply only the selected changes |
| FR-151 | design-systems.md | Fixed samples | Use the slide renderer for gallery previews. Allow agent changes and new private template revisions |
| FR-152 | deck.md | Two required selections | Allow a compatible system instead of the template default. Preserve the user's content, sources and notes |
| FR-153 | deck.md | Fixed template candidates | Search the active system first. Search the common library automatically. Create missing layouts under current rules |
| FR-154 | deck.md | One system for every slide | Preserve slide selections on a deck change. Offer an explicit batch action with a preview |
| FR-155 | deck.md | No reset with current data | Support theme only, system replacement and reset. Retain the latest content and try the original layout on reset |
| FR-156 | deck.md | One result for all outputs | Keep manual drafts with warnings. Block loss during generation, apply and export. Report each output separately |
| FR-157 | design-systems.md | No submission boundary | Keep private designs local. Share only an explicit, sanitized submission with the selected audience |
| FR-158 | design-systems.md | No submission limits | Limit submissions. Merge retries. Return reasons. Permit correction or withdrawal. Keep private work usable |
| FR-159 | design-systems.md | No publication check | Recheck rights and content before publication. Only a publisher can release a version for the specified audience |
| FR-160 | design-systems.md | No static equivalent | Keep a complete static state for motion. Introduce playback after static output checks |

## Verification

| Command | Exit | Result |
| --- | --- | --- |
| Task 117 identifier search with `git grep` | 1 | No conflict |
| `git diff --check -- docs/UCs` | 0 | No whitespace errors |
| Direct document checks before the reports | 0 | 693 documents, zero errors |

These requirements describe intended behavior. They do not measure the current UI.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
