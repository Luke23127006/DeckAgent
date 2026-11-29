# Task 9: Phase 1A exit check and performance verification

Read this file to learn the steps of Task 9, which adds Direct Editing performance tests and runs the Phase 1A exit gate.

**Type:** Code

**Read first:**
- [Global Constraints](README.md#global-constraints) and [Task protocol](README.md#task-protocol) in `README.md`
- `docs/build/direct-edit/performance-budget.md`
- `docs/build/direct-edit/README.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/web/tests/editor-performance.test.ts`
- Create: `apps/host/tests/direct-edit-performance.test.mjs`
- Change: `docs/build/direct-edit/README.md` (mark Phase 1A status `Done` after all checks pass)

**Interfaces:**
- Uses: `apps/web/src/editor/index.ts`, `DeckStore.editSlide` and `DeckStore.editDeck` from `@deckagent/deck`, and `artifactRenderer` from `apps/host/lib/modules/deck/rendering/index.js`.
- Produces: automated performance regression guards for all budgets in `docs/build/direct-edit/performance-budget.md`.

**STOP when:** Any non-live test suite, `build`, `lint`, `format:check`, `check:boundaries`, `check:docs`, or performance budget assertion fails.

**Forbidden:** Do not run live suites (`test:research-live`, `test:opencode-live`). Do not loosen a budget threshold to make a failing test pass without stopping and reporting.

- [x] **Step 1: Write the performance budget tests**

1. Create `apps/web/tests/editor-performance.test.ts` with a header comment following `docs/conventions/testware.md`:
   - Measure 100 sequential `applyLocalEdit` + `undoEdit` + `redoEdit` operations and assert p95 `<= 16 ms`.
   - Build 50 `EditableRegion` items inside `1280x720`, run 1,000 `hitTestRegion` queries, and assert p95 `<= 2 ms`.
2. Create `apps/host/tests/direct-edit-performance.test.mjs` with a header comment following `docs/conventions/testware.md`:
   - Warm up `ArtifactRenderer` once on a temp directory, then time 5 `editSlide` `update-notes` (metadata-only) commits and assert p95 `<= 50 ms`.
   - Time 5 warm `editSlide` `update-title` visual commits with `ArtifactRenderer` (`'user-edit'` mode) and assert p95 `<= 600 ms`.

- [x] **Step 2: Run the performance tests**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/editor-performance.test.ts && node --test apps/host/tests/direct-edit-performance.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

- [x] **Step 3: Run all static checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs`
Expected: PASS. Exit code 0 for every command.

- [x] **Step 4: Run all non-live test suites**

Run: `corepack pnpm@11.28.5 test:web && corepack pnpm@11.28.5 test:local-foundation && corepack pnpm@11.28.5 test:model-requests && corepack pnpm@11.28.5 test:source-permissions && corepack pnpm@11.28.5 test:attachments && corepack pnpm@11.28.5 test:research && corepack pnpm@11.28.5 test:images && corepack pnpm@11.28.5 test:outline-workflow && corepack pnpm@11.28.5 test:brief-foundation && corepack pnpm@11.28.5 test:deck-review && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:slide-pipeline && corepack pnpm@11.28.5 test:session-persistence && corepack pnpm@11.28.5 test:tools-browser && corepack pnpm@11.28.5 test:opencode-resources && corepack pnpm@11.28.5 test:browser-smoke && corepack pnpm@11.28.5 test:env-startup && corepack pnpm@11.28.5 test:http-edge && corepack pnpm@11.28.5 test:local-web && corepack pnpm@11.28.5 test:layouts`
Expected: PASS. Every suite exits 0 with `# fail 0`.

- [x] **Step 5: Update Phase 1A status and write the report file**

1. Update the Phase 1A row in `docs/build/direct-edit/README.md` from `Planned` to `Done`.
2. Do the step `Write the report file and stop` of the Task protocol.
