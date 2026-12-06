# Task 25: Register PptxFormatAdapter in Host and run Phase 2B exit gate

Read this file to learn the steps of Task 25, which registers `PptxFormatAdapter` in Host and runs the Phase 2B exit gate.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/package.json`
- `apps/host/tsconfig.json`
- `apps/host/src/modules/deck/deck-store.ts`
- `apps/host/tests/direct-edit-http.test.mjs`
- `package.json` (the `test:direct-edit` script)
- `docs/build/direct-edit/README.md`
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/package.json` (add workspace dependency `"@deckagent/pptx-format": "workspace:*"`)
- Change: `apps/host/tsconfig.json` (add reference `../../packages/presentation/pptx`)
- Change: `apps/host/src/modules/deck/deck-store.ts` (`createDeckStore`)
- Change: `apps/host/tests/direct-edit-http.test.mjs`
- Change: `package.json` (`test:direct-edit` script)
- Change: `docs/build/direct-edit/README.md` (Phase 2B status row)

**Interfaces:**
- Uses from `@deckagent/pptx-format`: `PptxFormatAdapter`, `inspectPptx`.
- Uses Host routes `GET /api/sessions/:sessionId/deck/slides/:slideId/revisions/:revision`, `PATCH /api/sessions/:sessionId/deck/slides/:slideId`, and `PATCH /api/sessions/:sessionId/deck`.

**STOP when:**
- Any non-live test suite fails.
- `build`, `lint`, `format:check`, `check:boundaries`, `check:docs`, or `check:ui-style` exits non-zero.

**Forbidden:**
- Do not add any external npm package. Only link the existing workspace package `@deckagent/pptx-format`.
- Do not change Interview or Design Catalog HTML-only rules (`packages/presentation/design/` and `packages/presentation/deck/src/interview.ts`).
- Do not run live suites (`test:research-live`, `test:opencode-live`).

- [ ] **Step 1: Add failing Host HTTP integration test for PPTX direct editing**

Append this test to `apps/host/tests/direct-edit-http.test.mjs` (importing `createHash` from `node:crypto`, `mkdirSync` and `writeFileSync` from `node:fs`, `DatabaseSync` from `node:sqlite`, `resolveDesign` from `@deckagent/design`, `decodeSlideDocument` from `@deckagent/presentation-document`, and `PptxFormatAdapter, inspectPptx` from `@deckagent/pptx-format`):

```js
test('edits and inserts PPTX slides over Host HTTP routes without CDP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da-edit-http-pptx-'))
  const app = await startLocalWeb({ dataDir: dir, port: 0 })
  try {
    const headers = { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' }
    const created = await fetch(`${app.origin}/api/sessions`, { method: 'POST', headers, body: '{}' }).then(r =>
      r.json(),
    )
    const sessionId = created.sessionId
    await app.close()

    const dbPath = join(dir, 'databases', 'decks.sqlite')
    const artifactRoot = join(dir, 'files', 'decks')
    mkdirSync(artifactRoot, { recursive: true })
    const adapter = new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })
    const design = resolveDesign()
    const doc = decodeSlideDocument({
      schemaVersion: 1,
      slideId: 's1',
      title: 'Host PPTX Title',
      layoutIntent: 'title-body',
      nodes: [{ id: 'n1', kind: 'bullets', items: ['First bullet'] }],
      provenance: [
        { text: 'Host PPTX Title', kind: 'wording', origin: 'user' },
        { text: 'First bullet', kind: 'wording', origin: 'user' },
      ],
    })
    const source = adapter.context({ design, layoutId: 'title-body', assets: [], document: doc }).starter
    const built = await adapter.build(source, { design, layoutId: 'title-body', assets: [], document: doc })
    const digest = createHash('sha256').update(built.bytes).digest('hex')
    writeFileSync(join(artifactRoot, 'artifact-http-pptx.pptx'), built.bytes)

    const seedStore = new DeckStore(dbPath, { formats: [adapter], artifactRoot })
    seedStore.confirm(sessionId, { outlineId: 'out-pptx', slides: [{ slideId: 's1', title: 'Host PPTX Title' }] })
    seedStore.close()

    const db = new DatabaseSync(dbPath)
    db.prepare('UPDATE slides SET revision=1 WHERE session_id=? AND slide_id=?').run(sessionId, 's1')
    db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(sessionId, 's1', 1, '')
    db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)').run(
      sessionId,
      's1',
      1,
      'artifact-http-pptx',
      digest,
      JSON.stringify({
        policyVersion: built.descriptor.policyVersion,
        artifact: built.descriptor,
        document: doc,
        nativeSource: source,
        sourceDigest: createHash('sha256').update(source).digest('hex'),
        assets: [],
        design,
        layoutId: 'title-body',
        sourceRefs: [],
        provenance: doc.provenance,
        imageOmissions: [],
        regions: built.regions,
        layoutWarnings: built.layoutWarnings,
      }),
    )
    db.close()

    const reopened = await startLocalWeb({ dataDir: dir, port: 0 })
    try {
      const authHeaders = { authorization: `Bearer ${reopened.token}`, 'content-type': 'application/json' }
      const readRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck/slides/s1/revisions/1`, {
        headers: authHeaders,
      })
      assert.equal(readRes.status, 200)
      const readBody = await readRes.json()
      assert.equal(readBody.preview?.kind, 'image')
      assert.equal(readBody.preview?.mediaType, 'image/svg+xml')
      assert.deepEqual(readBody.capabilities, {
        text: true,
        notes: true,
        layoutSwitch: true,
        nodeStyleOverrides: false,
        freeformGeometry: false,
      })

      const patchRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck/slides/s1`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          editId: 'http-pptx-edit-1',
          expectedVersion: 1,
          expectedRevision: 1,
          operations: [
            { kind: 'update-title', title: 'Updated Host PPTX' },
            { kind: 'update-notes', notes: 'HTTP speaker note' },
          ],
        }),
      })
      assert.equal(patchRes.status, 200)
      const patchBody = await patchRes.json()
      assert.equal(patchBody.slide.revision, 2)
      assert.equal(patchBody.slide.preview?.kind, 'image')

      const insertRes = await fetch(`${reopened.origin}/api/sessions/${sessionId}/deck`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          editId: 'http-pptx-insert-1',
          expectedVersion: 2,
          operations: [{ kind: 'insert-slide', slideId: 's2', title: 'New PPTX Slide', layoutIntent: 'cover' }],
        }),
      })
      assert.equal(insertRes.status, 200)
      const insertBody = await insertRes.json()
      assert.equal(insertBody.deck.slides.length, 2)

      const verifyStore = new DeckStore(dbPath, { formats: [adapter], artifactRoot })
      try {
        const native = verifyStore.nativeArtifact(sessionId, 's1', 2)
        const inspected = await inspectPptx(native.bytes)
        assert.match(inspected.slideXml[0], /<a:t>Updated Host PPTX<\/a:t>/)
        assert.match(inspected.notesXml[0], /HTTP speaker note/)
      } finally {
        verifyStore.close()
      }
    } finally {
      await reopened.close()
    }
  } finally {
    await app.close().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run the Host HTTP test and check that it fails**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/direct-edit-http.test.mjs`
Expected: FAIL. Host returns `FORMAT_UNAVAILABLE` because `PptxFormatAdapter` is not registered in `createDeckStore`.

- [ ] **Step 3: Register `PptxFormatAdapter` in Host and update `test:direct-edit`**

1. Add `"@deckagent/pptx-format": "workspace:*"` to `dependencies` in `apps/host/package.json`.
2. Add `{ "path": "../../packages/presentation/pptx" }` to `references` in `apps/host/tsconfig.json`.
3. Run `corepack pnpm@11.28.5 install --offline` to link the local workspace package.
4. In `apps/host/src/modules/deck/deck-store.ts`, import `PptxFormatAdapter` from `@deckagent/pptx-format` and pass `formats: [new HtmlFormatAdapter(), new PptxFormatAdapter({ 'system-ui, sans-serif': 'Arial' })]` to `new DeckStore(...)`.
5. In root `package.json`, add `packages/presentation/pptx/tests/pptx-layout-solver.test.mjs`, `packages/presentation/pptx/tests/pptx-adapter.test.mjs`, and `packages/presentation/deck/tests/pptx-direct-editing.test.mjs` to the `test:direct-edit` script.

- [ ] **Step 4: Run the full Phase 2B exit gate**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 check:docs && corepack pnpm@11.28.5 check:ui-style`
Expected: PASS. Exit code 0.

Run: `corepack pnpm@11.28.5 test:web`
Expected: PASS. All web test files pass with 0 failures.

Run: `corepack pnpm@11.28.5 test:direct-edit`
Expected: PASS. All direct edit tests pass with `# fail 0`.

Run: `corepack pnpm@11.28.5 test:brief-foundation && corepack pnpm@11.28.5 test:deck-review && corepack pnpm@11.28.5 test:generation-publication && corepack pnpm@11.28.5 test:local-foundation`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Mark Phase 2B Done in `docs/build/direct-edit/README.md`**

Update the Phase 2B row in `docs/build/direct-edit/README.md` from `Planned ([Revision 4](plan/README.md))` to `Done ([Revision 4](plan/README.md))`.

- [ ] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
