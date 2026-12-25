# Task 127 Report — Measure the migration and publication boundaries

Read this file to check the result of [Task 127](../plan/task-127-measure-resource-storage.md).

## Files

- The task checklist, this report and the two indexes

## Migration result

| Version | Remaining revisions | Required outcome | Result |
| --- | --- | --- | --- |
| No intent | 0 | Keep 1 | Block the next upgrade |
| 3 | 0 | Existing schema 12 removes it | Matches the old policy |
| 4 | 1 | Keep 1 | Pass |

The probe used three separate memory databases. It set the version marker to 11 on a synthetic schema. The missing intent case needs a recovery test before the next migration. A backup with its artifact files still needs a restore test.

## Durable writes

The slide key below includes session ID, slide ID and revision. For each new resource revision, write the binding, snapshot, resolved IR and pending design change in the same transaction. Check the expected revision and digest inside the transaction.

| Writer | Transaction owner | Revision key | Artifact path or column | Existing rollback | Required addition |
| --- | --- | --- | --- | --- | --- |
| deck-publication.ts 80–125 | Host transaction | Slide key and publication ID | artifact_revisions.manifest and digest | SQL rollback and receipt on success | Include the pending change in replay |
| deck-publication.ts 231–254 | Host transaction | Slide key | revisions HTML | SQL rollback | Preserve legacy readback |
| deck-editing.ts 303–326 | Editing host | Next slide key | artifact_revisions.manifest | SQL rollback | Retain the source and latest values |
| deck-editing.ts 367–419 | Editing host | New slide at revision 1 | artifact_revisions.manifest | SQL rollback | Copy or create an explicit binding |
| deck-design-change.ts 111–138 | Design change host | Each affected slide key | artifact_revisions.manifest | Batch SQL transaction | Keep unrelated slide choices |
| artifact-store.ts 376–431 | Artifact file store | Artifact ID and digest | Immutable file with format extension | Explicit validation cleanup | Reconcile orphan files after a crash before SQL commit |
| design-systems.store.ts 50–94 | Settings database | System ID and version | Name, payload and saved time | Immediate transaction and rollback | Copy asset IDs and byte hashes with the payload |
| server.ts 281–284 and brand-assets.store.ts 32 | Host startup | Brand asset ID | Brand bytes and design references | Cleanup uses the current reference set | Protect historical bindings before cleanup |
| deck-store.ts 406 | Deck store | Brand ID set | Saved deck metadata | Read only | Include old snapshot dependencies |
| schema.ts 108 and 152 | Deck initializer | Template version | Revisions of old decks | No restore in this probe | Back up both stores before startup |

## Recovery checks

| Operation | Owner | Recovery check |
| --- | --- | --- |
| Copy systems and asset bytes by account | `apps/host/src/modules/design-systems/design-migration.ts` | Compare counts, IDs, versions and byte hashes. Interrupt and repeat the copy. Keep the old store until verification |
| Open and close the private database | `apps/host/src/server.ts` | Use the existing data directory. Isolate accounts and close the old cache before switching |
| Guard the legacy migration | `packages/presentation/deck/src/schema.ts` | Back up database and artifact files before the upgrade. Preserve unknown versions until verified |
| Bind a slide | `packages/presentation/deck/src/slide-bindings.ts` | Use session, slide and revision together. Roll back all rows on a stale revision or digest error |
| Recover pending work | `apps/host/src/modules/design-systems/resource-recovery.ts` | Replay by operation ID. Keep a stale head visible for reconciliation |
| Read old slides | `packages/presentation/deck/src/artifact-readback.ts` | Try the artifact manifest and file. Use legacy HTML when applicable. Reopen after cache deletion |

## Verification

| Command | Exit | Result |
| --- | --- | --- |
| Task 127 initializer probe with Node 22 and `--experimental-transform-types` | 0 | Three records |
| Task 127 writer search with `git grep -nE` | 0 | 20 matching lines |
| `corepack pnpm@11.28.5 build` | 0 | Build complete |
| Node 22 with `--experimental-test-isolation=none --test` on both Step 4 files | 0 | 14 passed, zero failures |

The migration gate remains closed. No user data changed.

## Execution notes

The owner approved progress through Revision 13. The checks ran in PowerShell because Git Bash could not open a signal pipe. The [revision report](task-129-check-resource-foundation.md) lists shared retries and limitations. The document check returned 1 with `spawnSync git EPERM`. The direct check used the Git file list from PowerShell.
