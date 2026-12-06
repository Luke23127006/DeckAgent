# Task 19: Phase 2A exit check and Host persistence verification

Read this file to learn the steps of Task 19, which adds Host HTTP verification for `update-node-box` and runs the full Phase 2A exit gate.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/tests/direct-edit-http.test.mjs`
- `docs/build/direct-edit/README.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/tests/direct-edit-http.test.mjs`
- Change: `docs/build/direct-edit/README.md` (Phase 2A status row)

**Interfaces:**
- Uses Host route `PATCH /api/sessions/:sessionId/deck/slides/:slideId` and `GET /api/sessions/:sessionId/deck/slides/:slideId/revisions/:revision`.

**STOP when:**
- Any non-live test suite fails.
- `build`, `lint`, `format:check`, `check:boundaries`, `check:docs`, or `check:ui-style` exits non-zero.

**Forbidden:**
- Do not run live suites (`test:research-live`, `test:opencode-live`).

- [x] **Step 1: Add Host integration assertions for `update-node-box` persistence and rejection**

In `apps/host/tests/direct-edit-http.test.mjs`, inside `rejects edits during active run and enforces idempotency, optimistic locks, and SSE notices`, append a Phase 2A verification block after the Phase 1B `unsafeStyle` check:

```js
      // 7. Phase 2A: persists update-node-box overrides and rejects out-of-bounds boxes.
      const boxRes = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-box-1',
          expectedVersion: styleBody.version,
          expectedRevision: styleBody.slide.revision,
          operations: [
            {
              kind: 'update-node-box',
              nodeId: '__title',
              boxOverride: { x: 80, y: 40, width: 640, height: 88 },
            },
          ],
        }),
      })
      const boxText = await boxRes.text()
      assert.equal(boxRes.status, 200, boxText)
      const boxBody = JSON.parse(boxText)
      assert.equal(boxBody.slide.capabilities.freeformGeometry, true)
      assert.deepEqual(boxBody.slide.document.titleBoxOverride, { x: 80, y: 40, width: 640, height: 88 })
      assert.ok(boxBody.slide.html.includes('position:fixed;left:80px;top:40px;width:640px;height:88px'))

      const boxReread = await fetch(
        `${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}/revisions/${boxBody.slide.revision}`,
        { headers },
      ).then(r => r.json())
      assert.equal(boxReread.capabilities.freeformGeometry, true)
      assert.deepEqual(boxReread.document.titleBoxOverride, { x: 80, y: 40, width: 640, height: 88 })

      const badBox = await fetch(`${app.origin}/api/sessions/${sessionId}/deck/slides/${slideId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          editId: 'http-box-bad',
          expectedVersion: boxBody.version,
          expectedRevision: boxBody.slide.revision,
          operations: [
            {
              kind: 'update-node-box',
              nodeId: '__title',
              boxOverride: { x: 1200, y: 40, width: 200, height: 88 },
            },
          ],
        }),
      })
      assert.equal(badBox.status, 400)
      assert.equal((await badBox.json()).error.code, 'EDIT_INVALID')
```

- [x] **Step 2: Run the Host HTTP test**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-http.test.mjs`
Expected: PASS. The output contains `# fail 0`.

- [x] **Step 3: Run the full Phase 2A exit gate**

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs && corepack pnpm@11.28.5 check:ui-style`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 test:web`
Expected: PASS. All web test files pass with 0 failures.

Run: `corepack pnpm@11.28.5 test:direct-edit`
Expected: PASS. All direct edit tests pass with `# fail 0`.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: PASS. Exit code 0.

- [x] **Step 4: Mark Phase 2A Done in `docs/build/direct-edit/README.md`**

Update the Phase 2A row in `docs/build/direct-edit/README.md` from `Planned ([Revision 3](plan/README.md))` to `Done ([Revision 3](plan/README.md))`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
