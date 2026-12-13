# Task 105 Report: Diagnose the stored old data

Read this file to learn the result of Task 105, which records the stored places of the values that Revision 12 removes and the result of each decoder on old data.

## Files changed

None. This task changes no source file.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `git grep -n -E "user_version\|schemaVersion\|SCHEMA_VERSION\|migrat" -- apps/host/src packages/presentation/deck/src` | 0 | lines in the three migration files and `schema.ts` |
| `git grep -n -E "deck-kind\|deckKind\|preferredLayouts\|uncovered\|kindDesignSystems" -- apps/host/src packages/contracts/src packages/presentation/deck/src packages/presentation/design/src` | 0 | lines in 19 files |
| `git grep -n -E "CREATE TABLE\|session_id" -- packages/presentation/deck/src/schema.ts apps/host/src/db/chats.migrations.ts` | 0 | the tables below |
| `git grep -n -E "mkdir\|writeFile\|rm\(\|rmSync" -- packages/presentation/deck/src/artifact-fs.ts packages/presentation/deck/src/artifact-store.ts` | 0 | `mkdirSync` and `writeFileSync` in `artifact-fs.ts` |
| `git log --format=%h -S "if (value === undefined) return template..." -- packages/presentation/design/src/index.ts` | 0 | commits `f603176`, `a7f9c38`, `8e4dab3` |

## Databases

| Database | Migration file | Function that runs the migrations | Current version |
| --- | --- | --- | --- |
| chats | `apps/host/src/db/chats.migrations.ts` | `migrateChatsDatabase` | 9 |
| settings | `apps/host/src/db/settings.migrations.ts` | `migrateSettingsDatabase` | 4 |
| workspaces | `apps/host/src/modules/workspaces/workspaces.migrations.ts` | `migrateWorkspacesDatabase` | 2 |
| deck | `packages/presentation/deck/src/schema.ts` | `initialize` → `applyMigrations`, then `verifySchema` | 11 (`initialize` accepts 1 to 11) |

## Stored items

| Item | Database | Table and column | Writer | Decoder | Covered by a fingerprint or a hash | Result on old data | Seen by the user |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `deck-kind-field` | settings | `design_systems.payload` (`deckKind`) | `design-systems.service.ts`, `save` | `design/src/index.ts`, `validDesignSystem` (via `createDesignCatalog`) | none | fails (`only(` lists the keys) | design systems library, open chat (interview and Brief use the same catalog) |
| `preferred-layouts` | settings | `design_systems.payload` (`preferredLayouts`) | `design-systems.service.ts`, `save` | `validDesignSystem` | none | fails | design systems library, open chat |
| `deck-kind-field` | deck | `brief_versions.payload` (`deckKind`) | `brief-store.ts`, `BriefStore` insert of a version | `deck/src/brief.ts`, `decodeBriefDraft` (`z.strictObject`) | none for the payload. `brief_request_receipts.fingerprint` hashes the request input, not the payload | fails | open chat, deck panel |
| `deck-kind-topic` | deck | `brief_versions.payload` (`answers[].topic`) | `brief-store.ts`, `BriefStore` insert | `decodeBriefDraft` (`z.enum(briefTopics)`) | none | fails | open chat, deck panel |
| `deck-kind-topic` | chats | the request text (`Selected answers:` line `Deck kind: …`) | `request-validation.ts`, `composeAnswerInput` | none: plain text | none | kept unread | none |
| `proposal-layouts` | none | not stored (`held` map of `design-systems.proposals.ts`) | — | — | — | — | — |
| `setup-content` | none | not stored (start body of a reading run) | — | — | — | — | — |
| `template-1-to-3` | deck | `brief_versions.payload` (`template`) | `brief-store.ts` | `decodeBriefDraft` (no catalog look-up) | none | kept unread at decode. The next `validateBriefDraft` calls `resolveDesign`, which fails | deck panel (next Brief change) |
| `template-1-to-3` | deck | `brief_versions.design` (`template`) | `brief-store.ts` | `decodeDesignSnapshot` | the snapshot `fingerprint` | kept unread at decode. `findCompatibleLayouts`, `resolveLayout`, `reviewLayouts` call `selectedTemplate`, which fails | deck panel, export |
| `template-1-to-3` | deck | `generation_intents.payload` (`design.template`) | `generation-store.ts` | `generation-store.ts` → `decodeDesignSnapshot` | the snapshot `fingerprint` | as the row above | deck panel, export |
| `template-1-to-3` | deck | `deck_designs.design` (`template`) | `deck-design-change.ts` | `currentDeckDesign` → `decodeDesignSnapshot` | the snapshot `fingerprint` | as the row above | deck panel, export |
| `template-1-to-3` | deck | `artifact_revisions.manifest` (`design.template`) | `artifact-store.ts` | `artifact-readback.ts`, `legacyDescriptor` | the artifact `digest` covers the file, not the manifest | kept unread | deck panel |
| `kind-built-ins` | deck | `brief_versions.payload` (`designSystem`, `designSystemMatch.designSystem`) | `brief-store.ts` | `decodeBriefDraft` (no look-up) | none | kept unread at decode. The next `validateBriefDraft` looks up the id and fails | deck panel (next Brief change) |
| `kind-built-ins` | deck | `brief_versions.design`, `generation_intents.payload`, `deck_designs.design` (`designSystem`) | as above | `decodeDesignSnapshot` (no look-up) | the snapshot `fingerprint` | kept unread | none (FR-106.c) |

## Deck rows

| Database | Table | Key columns | References | Part |
| --- | --- | --- | --- | --- |
| deck | `decks` | `session_id` | — | deck |
| deck | `slides` | `session_id`, `slide_id` | `decks` | deck |
| deck | `revisions` | `session_id`, `slide_id`, `revision` | `slides` | deck |
| deck | `publications` | `session_id`, `publication_id` | `decks` | deck |
| deck | `generation_intents` | `session_id` | `decks` | deck |
| deck | `artifact_revisions` | `session_id`, `slide_id`, `revision` | `revisions` | deck |
| deck | `deck_designs` | `session_id` | `decks` | deck |
| deck | `prepared_images` | `session_id`, `outline_id`, `image_key` | `outline_proposals` | deck |
| deck | `outline_heads` | `session_id` | — | outline |
| deck | `outline_proposals` | `session_id`, `outline_id` | — | outline |
| deck | `outline_details` | `session_id`, `outline_id` | `outline_proposals` | outline |
| deck | `brief_heads` | `session_id` | — | Brief |
| deck | `brief_versions` | `brief_id`, `version` | `brief_heads` | Brief |
| deck | `brief_request_receipts` | `request_id` | `brief_versions` | Brief |
| deck | `image_search_attempts` | `request_id` (has `session_id`) | — | other |

The tables of the chats database (`requests`, `request_events`, `runtime_bindings`, `sessions`, `messages`, `attachments`, `sources`, …) keep the conversation of the chat. FR-145.b keeps them.

## Deck files

| Folder or file pattern | Writer | Deleted by |
| --- | --- | --- |
| `<artifact_id>.<extension>` in the artifact root | `artifact-fs.ts`, `writeFileSync` in the write of an artifact | `artifact-readback.ts`, `recover`: at start, it deletes each managed file that no `artifact_revisions` row and no `prepared_images` row keeps |
| `<assetId>.png` of an image in the artifact root | `artifact-fs.ts` | the same `recover` |

## Template version

| Database | Table and column | JSON path of the version | Reader |
| --- | --- | --- | --- |
| deck | `brief_versions.payload` | `template.version` | `decodeBriefDraft`, then `image-store.ts`, `brief-rules.ts`, `deck-run-tools.ts`, `deck-run-plan.ts` (`template?.version === 1`) |
| deck | `brief_versions.design` | `template.version` | `brief-store.ts` → `decodeDesignSnapshot`, then `deck-generation.ts` (`version < 3`), `image-store.ts` (`?? 1 < 2`) |
| deck | `generation_intents.payload` | `design.template.version` | `generation-store.ts` → `decodeDesignSnapshot`, then `artifact-stage.ts`, `artifact-store.ts` (`>= 2`), `generation-prompts.ts` (`>= 3`), `generation-run-plan.ts` (`>= 2`) |
| deck | `deck_designs.design` | `template.version` | `currentDeckDesign` → `decodeDesignSnapshot` |
| deck | `artifact_revisions.manifest` | `design.template.version` | `legacyDescriptor` |

Other branches on the version in `design/src/index.ts`: `findCompatibleLayouts` (`fallbackAllowed` when `version < 3`), `resolveLayout` (`custom` layout), `reviewLayouts` (`version < 3`).

## Deck without a template ref

| Case | Version that the code gives today | Version at the time when the deck was made |
| --- | --- | --- |
| A deck without a `deck_designs` row | `currentDeckDesign` returns `generation.design` of `generation_intents.payload`. That snapshot always has `template`, because `resolveDesign` always writes it | The version in that snapshot |
| A deck without a `generation_intents` row (deck schema before version 5) | No design snapshot. `legacyDescriptor` reads `design.template` of the artifact manifest | Version 1: the table came before template v2 (`f603176`, 2026-11-22) |
| A Brief without `template` | `interview.ts` writes the default template ref into the Brief before the Brief is ready, and `resolveDesign` writes it into `brief_versions.design` | The default of `selectedTemplate(undefined)`: v1 before `f603176` (2026-11-22), v2 until `a7f9c38` (2026-11-23), v3 until `8e4dab3` (2026-12-11), v4 after |

## Open items

- `image_search_attempts` has `session_id` but no reference to a deck table. The planner decides if the migration of FR-145 removes its rows.
- A deck without a `generation_intents` row has no design snapshot. The planner decides if the migration treats it as version 1 (the report above says yes).

## STOP and retry

none

## What the commands do not prove

- The diagnosis reads the code. It does not open a real database of the user, so it does not count the rows of each case.
- "Seen by the user" follows the callers by reading. No test ran the old data against the code of Revision 12.
