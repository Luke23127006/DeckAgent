# Task 127: Measure the migration and publication boundaries

Read this file to measure the migration and publication boundaries.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (file structure and sources)
- `.agents/skills/asd-ste100/SKILL.md` (Structural rules)
- `packages/presentation/deck/src/schema.ts` (initialize and migrateToVersion12)
- `packages/presentation/deck/src/artifact-store.ts` (manifest)
- `packages/presentation/deck/src/deck-publication.ts` (revision inserts)
- `apps/host/src/server.ts` (brand asset cleanup)
- `apps/host/src/db/settings.migrations.ts` (design_systems and brand_assets)

**Files:**
- Create only the report under the Task protocol.

**Interfaces:**
- Uses: the repository files in Read first.
- Produces: the report tables in the steps.

**STOP when:** Task protocol only.

**Forbidden:** Open a real user database, run a migration on user files or change a production file.

- [x] **Step 1: Measure the migration on synthetic data**

Run: `corepack pnpm@11.28.5 build`

Expected: exit code 0. The probe imports built workspace dependencies.

Use a separate in-memory database for each case. Use the production initializer.
Run this command in Git Bash.

```bash
node --experimental-transform-types --input-type=module <<'JS'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from './packages/presentation/deck/src/schema.ts'
for (const version of [null, 3, 4]) {
  const db = new DatabaseSync(':memory:')
  initialize(db)
  db.exec("PRAGMA user_version=11")
  db.prepare("INSERT INTO decks VALUES('a','o','{}',1)").run()
  db.prepare("INSERT INTO slides VALUES('a','s','Title',1,1)").run()
  db.prepare("INSERT INTO revisions VALUES('a','s',1,'<section>Title</section>')").run()
  if (version !== null) {
    db.prepare("INSERT INTO generation_intents VALUES('a','i','r','generated',NULL,?)")
      .run(JSON.stringify({ design: { template: { id: 'html-basic', version } } }))
  }
  initialize(db)
  const count = db.prepare('SELECT count(*) AS n FROM revisions').get().n
  console.log(JSON.stringify({ version, count }))
  db.close()
}
JS
```

Expected: exit code 0. Each line of standard output has `version` and `count`.

Record `Version | Remaining revisions | Required outcome | Result`.
The new migration must preserve the unknown case and v4. The historical v3 deletion stays in schema 12.
Mark any difference as a blocker for the next migration. The version marker simulates a prior version on a synthetic schema.
This probe cannot prove compatibility with a real backup.

- [x] **Step 2: Locate each durable write**

Run: `git grep -nE 'INSERT INTO (revisions|artifact_revisions)|UPDATE slides SET revision|brandAssetIds|deleteUnused|migrateToVersion12|INSERT INTO design_systems' -- packages/presentation/deck/src apps/host/src`

Expected: exit code 0 and at least one line.

Record `Writer | Transaction owner | Revision key | Artifact path or column | Existing rollback | Required addition`.

| Signal | Action |
| --- | --- |
| A writer updates the current slide revision | Record the transaction for the binding, snapshot, resolved IR and pending design change |
| A writer creates a file outside SQLite | Record the cleanup owner and the crash window |
| Startup deletes brand assets or old revisions | Record the references that must survive an upgrade |
| The store inserts a custom system | Record its ID, version, payload and byte references for the copy test |
| No row matches | Add the item to the report. Do not change it. |

- [x] **Step 3: Specify the migration checks for the next revision**

Record `Operation | Owner | Recovery check` for the following operations.
Use the named paths relative to the repository root.

| Operation | Owner | Recovery check |
| --- | --- | --- |
| Copy systems and asset bytes by account | `apps/host/src/modules/design-systems/design-migration.ts` | Compare counts, IDs, versions and byte hashes. Interrupt and repeat the copy. Keep the old store until verification |
| Open and close the private database | `apps/host/src/server.ts` | Use the existing data directory. Isolate accounts and close the old cache before switching |
| Guard the legacy migration | `packages/presentation/deck/src/schema.ts` | Back up database and artifact files before the upgrade. Preserve unknown versions until verified |
| Bind a slide | `packages/presentation/deck/src/slide-bindings.ts` | Use session, slide and revision together. Roll back all rows on a stale revision or digest error |
| Recover pending work | `apps/host/src/modules/design-systems/resource-recovery.ts` | Replay by operation ID. Keep a stale head visible for reconciliation |
| Read old slides | `packages/presentation/deck/src/artifact-readback.ts` | Try the artifact manifest and file. Use legacy HTML when applicable. Reopen after cache deletion |

The migration gate passes only after all writers have an owner and each loss case has a regression fixture.
Report the gate separately from the command results. Keep all measurements in memory.

- [x] **Step 4: Check the existing migration tests**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap packages/presentation/deck/tests/old-deck-removal.test.mjs apps/host/tests/design-systems.test.mjs`

Expected: exit code 0 and `# fail 0`. Report the observed behavior separately from the target behavior.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
