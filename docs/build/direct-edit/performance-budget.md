# Direct Editing Performance Budget and Latency Design

Read this file to learn the latency optimization mechanisms, performance budgets, and verification criteria for Direct Editing.

## Latency optimization architecture

Direct Editing applies **Local-First Editing**, **Optimistic UI**, and **Batched Commit** so user interactions stay immediate while Host validation and persistence run asynchronously.

1. **Local Draft State and Overlay (`apps/web/src/editor/`)**:
   - Every keystroke, list edit, note change, or layout selection updates the immutable local draft in memory immediately.
   - The active inline editor renders over the selected `EditableRegion` bounds so typing does not reload `<iframe sandbox="">` on each keystroke.
2. **Batched Commit and Command Coalescing**:
   - Rapid edits to the same `(slideId, nodeId, subPath)` coalesce into one latest operation before commit.
   - Structural operations (add/delete/reorder slide, layout switch, image replacement) flush immediately on user confirmation.
   - Text and note edits commit on blur, explicit save shortcut, or after a debounce window.
3. **Single-Flight Commit Queue and Failure Preservation**:
   - At most one HTTP edit request per deck runs in flight at a time.
   - Edits made while a commit is in flight enter `pendingOperations`. They flush next with the updated `expectedVersion` and `expectedRevision` from the completed response.
   - If a commit fails (`SESSION_BUSY`, `DECK_STALE`, `DECK_CONFLICT`, network error), the editor never drops the user's local draft. It moves failed operations back ahead of pending operations, marks the draft dirty with the typed error code, and offers retry or reload.
4. **HTTP and SSE Preview Deduplication**:
   - The HTTP edit response returns the committed `{ version, revision, slide }` directly.
   - The editor records `lastCommittedVersion` and `lastCommittedRevision`. When the subsequent `ChangeNotice` arrives on SSE with `notice.version <= lastCommittedVersion`, the hook skips redundant deck/slide refetches and avoids reloading `SlideFrame` a second time.
5. **Host Render and Validation Reuse**:
   - `ArtifactRenderer` already reuses one warm managed Chromium process with isolated incognito CDP contexts (`artifact-renderer.ts`).
   - Direct edit combines visibility validation and `EditableRegion[]` extraction into a single `Runtime.evaluate` call per slide commit, avoiding a second CDP round-trip.
   - Metadata-only edits that do not change visible slide pixels (for example `update-notes` or deck `reorder-slides` / `delete-slide`) skip CDP rendering completely and reuse existing artifact bytes and regions.

## Performance budget

Each numeric budget below is **`Approved`** by the product owner (originally agent-proposed), building on Direct Editing Architecture [[1]](#ref-1). No prior requirement in `docs/UCs/quality-attributes.md` [[2]](#ref-2) fixes Direct Editing latency values, whereas `NFR-001` and `NFR-011` set `1 s` for request acknowledgement and stop.

| Metric | Budget | Source and rationale | Measurement method |
| --- | --- | --- | --- |
| Local keystroke / command apply in `src/editor/` | `<= 16 ms` (p95) | Approved (agent-proposed): fits inside one 60 Hz frame so typing and selection feel instant. | On-demand manual profiling or benchmarking of editor commands; the automated timing test was removed from the regression suite. |
| Hit-test lookup on `EditableRegion[]` (up to 50 regions) | `<= 2 ms` (p95) | Approved (agent-proposed): pointer hover runs on every `pointermove` event. | On-demand manual profiling or benchmarking of hit testing; the automated timing test was removed from the regression suite. |
| Text edit debounce window before auto-commit | `500 ms` | Approved (agent-proposed): matches existing draft save debounce expectations and coalesces rapid typing into one Host commit. | Unit test with fake timers in `apps/web/tests/ui/deck-editor-hook.test.tsx`. |
| Metadata-only Host commit (`update-notes`, `reorder-slides`) | `<= 50 ms` (p95) | Approved (agent-proposed): SQLite transaction plus manifest copy without CDP render. | On-demand manual profiling or benchmarking of `DeckStore.editSlide` / `editDeck`; the automated timing test was removed from the regression suite. |
| Visual slide Host commit (warm CDP renderer) | `<= 600 ms` (p95) | Approved (agent-proposed): single warm CDP incognito context, `parse5`/`css-tree` build, and SQLite commit on local machine. | On-demand manual profiling or benchmarking of warm `DeckStore.editSlide` with `ArtifactRenderer`; the automated timing test was removed from the regression suite. |
| Duplicate fetches after HTTP commit + SSE notice | `0` extra `GET /deck` or `GET /revisions/:n` calls | Approved (agent-proposed): prevents `SlideFrame` flicker and redundant network/decode work. | MSW request-counter assertion in `apps/web/tests/ui/deck-editor-hook.test.tsx`. |

## Performance and resilience test criteria

1. **Coalescing test**: 20 rapid `update-node-text` commands within `500 ms` produce exactly 1 HTTP `PATCH` containing 1 coalesced operation.
2. **Single-flight queue test**: Editing while a first `PATCH` runs queues a second batch. It sends the second batch after the first response resolves with updated `version` and `revision`.
3. **Zero-data-loss test**: Returning `409 SESSION_BUSY`, `409 DECK_STALE`, or `500` keeps the user's edited text intact in Local Draft State and allows a clean retry.
4. **SSE deduplication test**: A `deck` `ChangeNotice` with `version === lastCommittedVersion` triggers `0` extra `readDeck` or `readSlide` requests. A `version > lastCommittedVersion` triggers normal invalidation.
5. **Security and integrity parity**: Overflowing user text still passes `compileArtifact` HTML/CSS sanitization, preserves `sandbox=""` on `SlideFrame`, and returns `layoutWarnings` without weakening Agent `'strict'` mode.

## References

1. <a id="ref-1"></a>[Direct Editing Architecture](architecture.md)
2. <a id="ref-2"></a>[Quality attributes](../../UCs/quality-attributes.md)
