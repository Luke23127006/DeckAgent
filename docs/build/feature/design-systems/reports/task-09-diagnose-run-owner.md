# Task 9 Report: Diagnose the run owner

Read this file to learn the result of Task 9, which recorded each part of the run lifecycle that expects a chat owner (ADR-001).

## Files changed

- `apps/host/src/runs/ports.ts`: changed in Step 1 and restored in Step 2 (`cmp -s` exit code 0). No change stays.

## Commands

| Command | Exit code | Summary |
| --- | --- | --- |
| `cp apps/host/src/runs/ports.ts /tmp/deckagent-task-09-ports.ts` | 0 | |
| `corepack pnpm@11.28.5 exec tsc -b` (with `RunOwnerKind = 'chat' \| 'design-system'`) | 0 | no line with `error TS` |
| `cp /tmp/deckagent-task-09-ports.ts apps/host/src/runs/ports.ts && cmp -s ...` | 0 | restored |
| `corepack pnpm@11.28.5 build` | 0 | |
| `git grep -n -E "kind: 'chat'\|kind === 'chat'\|kind !== 'chat'\|sessionId\|ConversationMessage\|/api/sessions/" -- ...` | 0 | 28 lines |
| `git grep -n -E "CREATE TABLE (requests\|request_activities\|runtime_bindings)\|owner_kind\|owner_id" -- apps/host/src/db` | 0 | 32 lines |

## Compile errors

| File | Line text | Containing symbol |
| --- | --- | --- |
| none | none | none |

The type checker does not find the chat assumptions. Each assumption is a runtime check or a value of type `string`.

## Chat assumptions

| File | Containing symbol | Line text | Kind |
| --- | --- | --- | --- |
| `apps/host/src/db/request-queries.ts` | `readOwner` | `if (row.owner_kind !== 'chat') throw new DatabaseError('SESSION_CORRUPT', ...)` | `storage` |
| `apps/host/src/db/request-queries.ts` | `readOwner` | `return { kind: 'chat', id: String(row.owner_id) }` | `storage` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.sourceCatalogue` | `sourceCatalogue(sessionId: string) {` | `chat id` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.sourceCatalogue` | `return this.sessionDb.run(() => readSourceCatalogue(this.db, sessionId))` | `chat id` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.reserveResearch` | `reserveResearch(requestId: string, sessionId: string): void {` | `chat id` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.reserveResearch` | `this.sessionDb.transaction(() => reserveResearchAttempt(this.db, requestId, sessionId))` | `chat id` |
| `apps/host/src/db/run-store.ts` | the method after `SqliteRunStore.reserveResearch` (saves the research results) | `sessionId: string,` | `chat id` |
| `apps/host/src/db/run-store.ts` | the method after `SqliteRunStore.reserveResearch` (saves the research results) | `return this.sessionDb.transaction(() => saveResearchResults(this.db, requestId, sessionId, query, result))` | `chat id` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.researchSources` | `researchSources(sessionId: string): readonly ResearchSource[] {` | `chat id` |
| `apps/host/src/db/run-store.ts` | `SqliteRunStore.researchSources` | `return this.sessionDb.run(() => readResearchSources(this.db, sessionId))` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `SessionChangeTopic` | `version(sessionId: string): number` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `SessionChangeRoutesOptions` | `readonly exists?: (sessionId: string) => Promise<boolean>` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `'/api/sessions/:sessionId/changes',` | `route` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `params({ sessionId: /^[\w-]{1,100}$/ }),` | `route` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `const sessionId = param(req, 'sessionId')` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `if (session.exists && !(await session.exists(sessionId))) throw new HttpError(404, 'SESSION_NOT_FOUND')` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `const unsubscribes = session.topics.map(entry => feed.subscribe(entry.topic, sessionId, send))` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `key: sessionId,` | `chat id` |
| `apps/host/src/http/change-feed.ts` | `createChangeRoutes` | `version: entry.version(sessionId),` | `chat id` |
| `apps/host/src/http/multipart.ts` | `AttachmentUploadTarget.upload` | `readonly sessionId: string` | `chat id` |
| `apps/host/src/http/multipart.ts` | `receiveAttachment` | `sessionId: string,` | `chat id` |
| `apps/host/src/http/multipart.ts` | `receiveAttachment` | `sessionId,` | `chat id` |
| `apps/host/src/http/start-host.ts` | `StartHostOptions` | `readonly sessionExists?: (sessionId: string) => Promise<boolean>` | `chat id` |
| `apps/host/src/modules/chats/chats.run-contribution.ts` | module imports | `import type { ConversationMessage, RunContribution } from '../../runs/ports.ts'` | `conversation` |
| `apps/host/src/modules/chats/chats.run-contribution.ts` | `createConversationContribution` | `if (context.owner.kind !== 'chat') return {}` | `branch` |
| `apps/host/src/modules/chats/chats.run-contribution.ts` | `createConversationContribution` | `const messages: ConversationMessage[] = []` | `conversation` |
| `apps/host/src/runs/ports.ts` | `ConversationMessage` | `export interface ConversationMessage {` | `conversation` |
| `apps/host/src/runs/ports.ts` | `RunResource` | `export type RunResource = { readonly kind: 'conversation'; readonly messages: readonly ConversationMessage[] }` | `conversation` |

The first row also compares with `'chat'` (signal `branch`). The row `storage` comes first in the decision table, so the table writes `storage`.

## Run storage

All rows are in `apps/host/src/db/`. `openChatStorage` in `apps/host/src/server.ts` opens these tables with `new ChatDatabase(path)` on `sessions.sqlite`.

| File | Table | Owner columns | Database file |
| --- | --- | --- | --- |
| `chats.migrations.ts` (an old schema) | `requests` | `session_id` (references `sessions(id)`) | `sessions.sqlite` |
| `chats.migrations.ts` (an old schema) | `runtime_bindings` | `session_id` (references `sessions(id)`) | `sessions.sqlite` |
| `chats.migrations.ts` (`requestTablesV9`) | `requests` | `owner_kind`, `owner_id`; index `requests_owner`; unique index `requests_one_active` for active runs | `sessions.sqlite` |
| `chats.migrations.ts` (`requestTablesV9`) | `runtime_bindings` | `owner_key` (the value of `runOwnerKey`, `<kind>:<id>`) | `sessions.sqlite` |
| `chats.migrations.ts` (`migrateRequestsV8ToV9`) | `requests_v9` | `owner_kind`, `owner_id` | `sessions.sqlite` |
| `chats.migrations.ts` (`migrateRuntimeBindingsV8ToV9`) | `runtime_bindings_v9` | `owner_key` | `sessions.sqlite` |
| `request-queries.ts` | `requests` | `owner_kind`, `owner_id` in `readOwner` and in three `WHERE owner_kind = ? AND owner_id = ?` queries | `sessions.sqlite` |
| `run-store.ts` | `requests` | `owner_kind`, `owner_id` in `SqliteRunStore.admit` and in one query of the previous run | `sessions.sqlite` |

The search found no `CREATE TABLE request_activities`. The events table of the current schema is `request_events`.

## Answers

1. **No.** `SqliteRunStore.admit` (`apps/host/src/db/run-store.ts`) calls the hook `beforeAdmit`. The hook in `openChatStorage` (`apps/host/src/server.ts`) calls `chats.requireSessionInTx(input.owner.id)`, `attachments.validateReadyInTx` and `chats.admitUserMessageInTx` with the owner ID and does not read the owner kind. With no chat `setup-1`, `requireSessionInTx` stops the admission. Also, after an admission, `readOwner` (`apps/host/src/db/request-queries.ts`) throws `SESSION_CORRUPT` for each stored run with an owner kind other than `chat`. The hook `onSettle` writes the answer into the chat with `chats.appendAssistantMessageInTx(owner.id, ...)`.
2. **`GET /api/requests/:requestId/events`** in `apps/host/src/modules/chats/chat-requests.routes.ts` (`streamRequestEvents`). The path has the request ID, not a chat ID. The route `POST /api/requests` takes `sessionId` in the body (`packages/host/contracts/src/request-validation.ts`), so the start of a run needs a chat ID. The change feed `GET /api/sessions/:sessionId/changes` (`createChangeRoutes`) has a chat ID in its path.
3. **`createConversationContribution`** in `apps/host/src/modules/chats/chats.run-contribution.ts`, with the name `conversation`. It returns `{}` when `context.owner.kind !== 'chat'`, so only a run with a chat owner gets the conversation.

## Open items

none

## Items from decision tables

none

## STOP and retry

none

## What the commands do not prove

- The search of Step 3 covers only the paths that the task names. Other modules (for example `apps/host/src/modules/deck/`) can also expect a chat owner.
- A compile with no error does not prove that a second owner kind works. Answer 1 shows three runtime checks that stop it.
