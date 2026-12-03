# Task 14: Phase 1B exit check and theme switch verification

Read this file to learn the steps of Task 14, which adds Host route verification for `update-node-style` and runs the full Phase 1B exit gate.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/tests/direct-edit-routes.test.mjs`
- `docs/build/direct-edit/README.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/tests/direct-edit-routes.test.mjs`
- Change: `docs/build/direct-edit/README.md` (Phase 1B status row)

**Interfaces:**
- Uses Host route `PATCH /api/sessions/:sessionId/deck/slides/:slideId` and `GET /api/sessions/:sessionId/deck/slides/:slideId/revisions/:revision`.

**STOP when:**
- Any non-live test suite fails.
- `build`, `lint`, `format:check`, `check:boundaries`, or `check:docs` exits non-zero.

**Forbidden:**
- Do not run live suites (`test:research-live`, `test:opencode-live`).

- [x] **Step 1: Add Host integration test for `update-node-style` persistence and capabilities**

Append a test to `apps/host/tests/direct-edit-routes.test.mjs` that:
1. Sends `PATCH /api/sessions/:sessionId/deck/slides/:slideId` with `operations: [{ kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: '#1d4ed8', fontWeight: 'bold', textAlign: 'center' } }]`.
2. Asserts HTTP `200`, `result.slide.capabilities.nodeStyleOverrides === true`, `result.slide.document.titleStyleOverrides` equals `{ color: '#1d4ed8', fontWeight: 'bold', textAlign: 'center' }`, and `result.slide.html` contains `color:#1d4ed8`.
3. Reads the committed revision via `GET /api/sessions/:sessionId/deck/slides/:slideId/revisions/:revision` and checks that `titleStyleOverrides` and `capabilities.nodeStyleOverrides === true` persist.
4. Sends an invalid style payload `{ kind: 'update-node-style', nodeId: '__title', styleOverrides: { color: 'javascript:alert(1)' } }` and asserts HTTP `400` with `code: 'INVALID_REQUEST'`.

- [x] **Step 2: Run the Host route test**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-routes.test.mjs`
Expected: PASS. The output contains `# fail 0`.

- [x] **Step 3: Run the full Phase 1B exit gate**

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 test:web`
Expected: PASS. All web test files pass with 0 failures.

Run: `node --test packages/presentation/document/tests/slide-edit.test.mjs packages/contracts/tests/direct-edit-validation.test.mjs packages/presentation/html/tests/html-patch.test.mjs packages/presentation/html/tests/html-template-v3.test.mjs apps/host/tests/direct-edit-routes.test.mjs apps/host/tests/direct-edit-performance.test.mjs`
Expected: PASS. The output contains `# fail 0`.

Run: `corepack pnpm@11.28.5 test:local-foundation`
Expected: PASS. Exit code 0.

- [x] **Step 4: Mark Phase 1B Done in `docs/build/direct-edit/README.md`**

Update the Phase 1B row in `docs/build/direct-edit/README.md` from `Pending` to `Done ([Revision 2](plan/README.md))`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
