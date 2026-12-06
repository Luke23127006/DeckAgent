# Task 9: Diagnose the run owner

Read this file to learn the steps of Task 9, which records each part of the run lifecycle that expects a chat owner (ADR-001).

**Type:** Diagnosis

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/architecture/30-decisions.md` (the section `ADR-001`)
- `apps/host/src/runs/ports.ts` (the types `RunOwnerKind`, `RunOwner`, `RunPlan`, `RunContribution`)
- `apps/host/src/db/run-store.ts` (the class comment and the method that admits a run)

**Files:**
- Change, then restore in the same task: `apps/host/src/runs/ports.ts`
- Create: no file other than the report.

**Interfaces:**
- Uses: `type RunOwnerKind = 'chat'` in `apps/host/src/runs/ports.ts`.
- Produces: the report tables `Compile errors`, `Chat assumptions` and `Run storage`. Revision 3 of the plan uses them.

**STOP when:** `cmp -s /tmp/deckagent-task-09-ports.ts apps/host/src/runs/ports.ts` does not exit with code 0 at the end of Step 2.

**Forbidden:** Do not change a file in a way that stays after the task. Do not fix an assumption. Do not use `git checkout` or `git restore`, because the changes of earlier tasks are not committed.

- [x] **Step 1: Record the compile errors with a second owner kind**

Run: `cp apps/host/src/runs/ports.ts /tmp/deckagent-task-09-ports.ts`
Expected: exit code 0.

In `apps/host/src/runs/ports.ts`, change `export type RunOwnerKind = 'chat'` to `export type RunOwnerKind = 'chat' | 'design-system'`. Do not change other text.

Run: `corepack pnpm@11.28.5 exec tsc -b`
Expected: any exit code. Record the exit code in the report.

Write the table `Compile errors` with the columns `File | Line text | Containing symbol`. Write one row for each line that contains `error TS`. When no line contains `error TS`, write the table with the single row `none | none | none`.

- [x] **Step 2: Restore the file**

Run: `cp /tmp/deckagent-task-09-ports.ts apps/host/src/runs/ports.ts && cmp -s /tmp/deckagent-task-09-ports.ts apps/host/src/runs/ports.ts`
Expected: exit code 0.

Run: `corepack pnpm@11.28.5 build`
Expected: exit code 0.

- [x] **Step 3: Record the chat assumptions**

Run: `git grep -n -E "kind: 'chat'|kind === 'chat'|kind !== 'chat'|sessionId|ConversationMessage|/api/sessions/" -- apps/host/src/runs apps/host/src/db/run-store.ts apps/host/src/db/request-queries.ts apps/host/src/http apps/host/src/modules/chats/chats.run-contribution.ts apps/host/src/modules/chats/chat-requests.routes.ts`

Expected: PASS. Exit code 0 and one or more lines. FAIL: no line.

Read each line and the function that contains it. Write the table `Chat assumptions` with the columns `File | Containing symbol | Line text | Kind`. Use this table for `Kind`:

| Signal | Kind |
| --- | --- |
| The line is SQL, or it reads or writes a column of a table | `storage` |
| The line is a route path, or it registers a route | `route` |
| The line compares `kind` with `'chat'` | `branch` |
| The line uses `ConversationMessage`, the history or the messages of a chat | `conversation` |
| The line uses `sessionId` and no other row matches | `chat id` |
| No row matches | Write `unknown` and add the line to `Open items` in the report. |

- [x] **Step 4: Record the run storage**

Run: `git grep -n -E "CREATE TABLE (requests|request_activities|runtime_bindings)|owner_kind|owner_id" -- apps/host/src/db`

Expected: PASS. Exit code 0 and one or more lines. FAIL: no line.

Write the table `Run storage` with the columns `File | Table | Owner columns | Database file`. For `Database file`, read the class that opens the database of the file: write `sessions.sqlite` for `ChatDatabase`, `web.sqlite` for `SettingsDatabase`, or `unknown` and add the line to `Open items` in the report.

Answer these questions in the report, each with the file and the symbol that prove the answer:

1. Can a run with the owner `{ kind: 'design-system', id: 'setup-1' }` be admitted when no chat has the ID `setup-1`?
2. Which route streams the events of a run, and does its path contain a chat ID?
3. Which contribution adds the conversation to a run, and does each run get it?

When the code does not prove an answer, write `unknown` and add the question to `Open items`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
