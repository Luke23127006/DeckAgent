# Task 105: Diagnose the stored old data

Read this file to learn the steps of Task 105, which finds the stored places of the removed values and the result of each decoder.

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/deck/src/schema.ts`
- `apps/host/src/db/settings.migrations.ts`
- `apps/host/src/db/chats.migrations.ts` (only the function that selects the migration by version)
- `packages/presentation/design/src/index.ts` (the functions `selectedTemplate`, `validDesignSystem`, `resolveDesign`, `decodeDesignSnapshot`)

**Files:** none. This task changes no source file.

**Interfaces:** none

**STOP when:** Task protocol only

**Forbidden:** Change a file that is not a file of the Task protocol.

The removed items of this task are:

| Item | Search pattern |
| --- | --- |
| `deck-kind-topic` | `deck-kind` |
| `deck-kind-field` | `deckKind` |
| `preferred-layouts` | `preferredLayouts` |
| `proposal-layouts` | `uncoveredContent\|uncovered` |
| `setup-content` | `content` in `packages/contracts/src/design-systems.ts` and `packages/contracts/src/design-system-validation.ts` |
| `template-1-to-3` | `version === 1\|version === 2\|version === 3\|template\?\.version` |
| `kind-built-ins` | the `id` values of `kindDesignSystems` in `packages/presentation/design/src/built-in-design-systems.ts` |

- [x] **Step 1: Record the databases and their versions**

Run: `git grep -n -E "user_version|schemaVersion|SCHEMA_VERSION|migrat" -- apps/host/src packages/presentation/deck/src`

Expected: exit code 0 and one or more lines.

Write the table `Databases` with the columns `Database | Migration file | Function that runs the migrations | Current version`. Write one row for each database of the Host: chats, settings, workspaces and the deck database of `packages/presentation/deck/src/schema.ts`.

- [x] **Step 2: Record the stored places of each item**

Run: `git grep -n -E "deck-kind|deckKind|preferredLayouts|uncovered|kindDesignSystems" -- apps/host/src packages/contracts/src packages/presentation/deck/src packages/presentation/design/src`

Expected: exit code 0 and one or more lines.

For each item of the table above, find each place where code writes it into a table or a file. Read the writer and follow the value to the `INSERT`, `UPDATE` or file write. Write the table `Stored items` with the columns `Item | Database | Table and column (or file path) | Writer (file, function) | Decoder (file, function) | Covered by a fingerprint or a hash (file, function, or none)`. A payload is covered when code computes a hash or a fingerprint of it and compares or stores that value, for example `decodeDesignSnapshot` and the table `brief_request_receipts`. When the code never stores the item, write one row with `not stored` in the column `Table and column`. For `kind-built-ins`, write a row for each place that stores the id of a selected design system. Examples are the design system answer of the Brief and `designSystem` of a deck snapshot.

- [x] **Step 3: Record what each decoder does with old data**

For each row of `Stored items` that is not `not stored`, read the decoder. Write the column `Result on old data` in the same table. It tells what the decoder does with a stored value of an item that the code of Revision 12 does not have. Use this table:

| Signal | Result on old data |
| --- | --- |
| The decoder lists the allowed keys (for example `only(`, `.strict()`, `z.object` without `.loose()`) and the item is a key | `fails` |
| The decoder compares the value with a closed list (for example `z.enum`, a `const` array, `===` on each value) | `fails` |
| The decoder copies the object without a check of the keys | `kept unread` |
| The decoder reads the template version and throws for a version that is not in the code | `fails` |
| The reader looks up a design system id in the catalog and throws when the id is not in the catalog | `fails` |
| The reader keeps a design system id without a look-up in the catalog | `kept unread` |
| No row matches | Write `unknown` and add the row to `Open items` in the report. |

For each row with `fails`, follow the callers of the decoder up to a route of `apps/host/src/modules/` or a start function of the Host. Write the column `Seen by the user` with one of: `chat list`, `open chat`, `deck panel`, `design systems library`, `export`, `Host start`, `other: <route>`.

- [x] **Step 4: Record the rows of a deck**

Run: `git grep -n -E "CREATE TABLE|session_id" -- packages/presentation/deck/src/schema.ts apps/host/src/db/chats.migrations.ts`

Expected: exit code 0 and one or more lines.

Write the table `Deck rows` with the columns `Database | Table | Key columns | References | Part of the deck, the outline or the Brief`. Write one row for each table that keeps data of one chat. Use this table for the last column:

| Signal | Value |
| --- | --- |
| The table name starts with `deck`, `slide`, `revision`, `publication`, `artifact`, `generation` or `prepared_image` | `deck` |
| The table name starts with `outline` | `outline` |
| The table name starts with `brief` | `Brief` |
| No row matches | Write `other` and add the row to `Open items` in the report. |

Then run: `git grep -n -E "mkdir|writeFile|rm\(|rmSync" -- packages/presentation/deck/src/artifact-fs.ts packages/presentation/deck/src/artifact-store.ts`

Expected: exit code 0 and one or more lines.

Write the table `Deck files` with the columns `Folder or file pattern | Writer (file, function) | Deleted by (file, function, or none)`.

- [x] **Step 5: Record where the template version of a deck is**

Write the table `Template version` with the columns `Database | Table and column | JSON path of the version | Reader (file, function)`. Use the rows of `Stored items` with the item `template-1-to-3` and the readers of `selectedTemplate` and `decodeDesignSnapshot`.

Then run: `git log --format=%h -S "if (value === undefined) return template" -- packages/presentation/design/src/index.ts`

Expected: exit code 0.

Write the table `Deck without a template ref` with the columns `Case | Version that the code gives today (file, function) | Version at the time when the deck was made`. Write one row for a deck without a `deck_designs` row and one row for a Brief or a snapshot without a template ref. For the last column, read the commits of the command output and write the template version that `selectedTemplate(undefined)` returned in each period. Write `unknown` when the history does not tell, and add the row to `Open items`.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. The report has the tables `Databases`, `Stored items`, `Deck rows`, `Deck files`, `Template version`, `Deck without a template ref` and `Open items`.
