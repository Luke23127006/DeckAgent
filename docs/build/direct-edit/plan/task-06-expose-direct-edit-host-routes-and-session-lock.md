# Task 6: Expose direct edit Host routes and session lock

Read this file to learn the steps of Task 6, which wires direct edit routes, `DeckService` operations, and `409 SESSION_BUSY` run locking.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `apps/host/src/modules/deck/deck.service.ts`
- `apps/host/src/modules/deck/deck.routes.ts`
- `apps/host/src/modules/deck/deck.errors.ts`
- `apps/host/src/modules/deck/deck-store.ts`
- `apps/host/src/modules/deck/ports.ts`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/deck/deck-store.ts` (forward `mode` to `deps.renderer.render`)
- Change: `apps/host/src/modules/deck/deck.service.ts` (`editSlide`, `editDeck`, active run lock check)
- Change: `apps/host/src/modules/deck/deck.routes.ts` (`PATCH /api/sessions/:sessionId/deck/slides/:slideId`, `PATCH /api/sessions/:sessionId/deck`)
- Change: `apps/host/src/modules/deck/deck.errors.ts` (map `DECK_STALE`, `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, `EDIT_INVALID`, `DECK_SLIDE_NOT_FOUND`, `DECK_NOT_CONFIRMED`)
- Test: `apps/host/tests/direct-edit-http.test.mjs`

**Interfaces:**
- Uses: `decodeSlideEditRequest`, `decodeDeckEditRequest`, `SlideEditResult`, `DeckEditResult` from `@deckagent/host-contracts`, and `DeckStore.editSlide`, `DeckStore.editDeck` from `@deckagent/deck`.
- Produces:
  - `PATCH /api/sessions/:sessionId/deck/slides/:slideId` -> `200 SlideEditResult`
  - `PATCH /api/sessions/:sessionId/deck` -> `200 DeckEditResult`
  - Error status mappings: `SESSION_BUSY: 409`, `DECK_STALE: 409`, `DECK_CONFLICT: 409`, `DECK_PUBLICATION_CONFLICT: 409`, `EDIT_INVALID: 400`, `DECK_SLIDE_NOT_FOUND: 404`, `DECK_NOT_CONFIRMED: 409`.

**STOP when:** `deck.routes.ts` parses JSON without `decodeSlideEditRequest` or `decodeDeckEditRequest`, or `deck.service.ts` imports Express.

**Forbidden:** Do not bypass `DeckService` from `deck.routes.ts`. Do not use `Record<string, number>` in `deck.errors.ts`.

- [ ] **Step 1: Write the failing test**

Create `apps/host/tests/direct-edit-http.test.mjs` with a header comment following `docs/conventions/testware.md`:

```js
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startLocalWeb } from '../lib/server.js'

test('rejects edits during active run and enforces idempotency and optimistic locks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-http-'))
  const app = await startLocalWeb({ dataDir: dir, port: 0 })
  try {
    const headers = {
      authorization: `Bearer ${app.token}`,
      'content-type': 'application/json',
    }
    const created = await fetch(`${app.origin}/api/sessions`, { method: 'POST', headers, body: '{}' }).then(r =>
      r.json(),
    )
    const sessionId = created.sessionId

    const bad = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ editId: 'e1', expectedVersion: 1, expectedRevision: 1, operations: [] }),
    })
    assert.equal(bad.status, 400)

    const unconfirmed = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        editId: 'e2',
        expectedVersion: 1,
        expectedRevision: 1,
        operations: [{ kind: 'update-title', title: 'Updated' }],
      }),
    })
    assert.equal(unconfirmed.status, 409)
    const body = await unconfirmed.json()
    assert.equal(body.error.code, 'DECK_NOT_CONFIRMED')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-http.test.mjs`
Expected: FAIL. The output reports status `404` because the `PATCH` route does not exist yet.

- [ ] **Step 3: Implement `DeckService` lock, Express routes, and error status mapping**

1. Update `apps/host/src/modules/deck/deck-store.ts` so `renderCheck: (html, requiredText, signal, mode) => deps.renderer.render(html, requiredText, signal, mode)` passes `mode` through.
2. In `apps/host/src/modules/deck/deck.service.ts`:
   - Add `async editSlide(sessionId: string, slideId: string, body: unknown, signal?: AbortSignal): Promise<SlideEditResult>` and `async editDeck(sessionId: string, body: unknown, signal?: AbortSignal): Promise<DeckEditResult>`.
   - Check `this.runs.activeFor({ kind: 'chat', id: sessionId })` (or equivalent active-run check on `DeckRuns`): if an active or waiting_approval run exists, throw `new DeckWorkflowError('SESSION_BUSY')` before touching `DeckStore`.
   - Decode `body` via `decodeSlideEditRequest` / `decodeDeckEditRequest` (convert validation failures to `DeckWorkflowError('EDIT_INVALID')`) and call `this.decks.editSlide` / `this.decks.editDeck`.
3. In `apps/host/src/modules/deck/deck.routes.ts`, register `PATCH /api/sessions/:sessionId/deck/slides/:slideId` and `PATCH /api/sessions/:sessionId/deck`, passing an `AbortController` wired to `req.on('close', ...)` so client aborts cancel in-flight renders.
4. In `apps/host/src/modules/deck/deck.errors.ts`, add `EDIT_INVALID`, `DECK_STALE`, `DECK_CONFLICT`, `DECK_PUBLICATION_CONFLICT`, `DECK_SLIDE_NOT_FOUND`, and `DECK_NOT_CONFIRMED` to `DeckWorkflowErrorCode`, `deckWorkflowStatus`, and `mapDeckError`.
5. Expand `apps/host/tests/direct-edit-http.test.mjs` to test a full published deck edit, `409 SESSION_BUSY` while a run is active, `409 DECK_STALE`, `409 DECK_CONFLICT`, idempotent retry with identical `editId`, and SSE `deck` change notice delivery.

- [ ] **Step 4: Run tests and static checks**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-http.test.mjs apps/host/tests/deck-errors.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
