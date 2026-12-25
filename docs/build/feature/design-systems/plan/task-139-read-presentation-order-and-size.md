# Task 139: Read presentation order and size

Read this file to keep the order and aspect ratio of each sample presentation.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (slide geometry and layout, BR-017.V14 and FR-099.k)
- `docs/build/feature/design-systems/reports/task-136-measure-the-powerpoint-oracle.md` (Oracle, p6 and p8)
- `apps/host/tests/pptx-inheritance.test.mjs` (`direct`, `readDeck` and the order test)
- `apps/host/tests/pptx-styles.test.mjs` (the test for a PPTX without styled runs)
- `apps/host/src/modules/design-systems/pptx-pictures.ts` (`partNames`, `targets`, `slideSize`, `readPptxPictures` and `readPptxStyle`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`StoredFile`, `upload` and `pptxSlides`)
- `apps/host/src/tools/sources/attachment-extraction.ts` (`extract`, the PPTX branch)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts` (presentation parts, `PptxStyle` and both readers)
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`StoredFile.style`, `upload` and `pptxSlides`)
- Test: `apps/host/tests/pptx-inheritance.test.mjs` (order and size)
- Test: `apps/host/tests/pptx-styles.test.mjs` (the expected style of a valid deck)

**Interfaces:**
- Uses: `syntheticPptx(options): Promise<Uint8Array>` from `apps/host/tests/fixtures/synthetic-pptx.mjs`.
- Keeps: `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>` and `readPptxPictures(bytes: Uint8Array): Promise<readonly PptxPicture[]>`.
- Produces: private `slideParts(files: ReadonlyMap<string, Uint8Array>): readonly { name: string, index: number }[]`.
- Add `readonly aspectRatio?: number` to `PptxStyle`. Export `PptxSample` from `apps/host/src/modules/design-systems/brand-files.store.ts`.

```ts
export interface PptxSample {
  readonly name: string
  readonly slides: readonly PptxSlideFacts[]
  readonly hash: string
  readonly aspectRatio?: number
}
```

- Produces: `BrandFileStore.pptxSlides(setupId: string): readonly PptxSample[]`.

**STOP when:** Task protocol only.

**Forbidden:** Change text extraction, the slide viewport, theme resolution, inheritance or the other six `todo` tests.

- [x] **Step 1: Enable the order test and add the size test**

Remove `{ todo }` only from `slides follow the presentation order` in `apps/host/tests/pptx-inheritance.test.mjs`.
Keep its assertions. Add the following test there. Cite the slide size from the Oracle table in the header.

```js
test('the sample keeps its four by three page size', async () => {
  const data = await syntheticPptx({ size: { cx: 9144000, cy: 6858000 }, slides: [{ title: direct }] })
  const store = new BrandFileStore(
    { parse: ({ name, bytes }) => extractAttachment(name, bytes) }, readPptxPictures, readPptxStyle,
  )
  const file = await store.upload({
    sessionId: 'size', name: 'page.pptx', expectedRevision: 0, signal: new AbortController().signal,
    bytes: (async function* () { yield data })(),
  })
  need(file.state === 'ready', 'page.pptx is ready')
  const [page] = store.pptxSlides('size')
  assert.equal(page.aspectRatio, 4 / 3)
  assert.equal(page.slides[0].texts[0].size, 64)
  assert.equal(round(page.slides[0].texts[0].x), 0.0667)
})
```

In `apps/host/tests/pptx-styles.test.mjs`, add `aspectRatio: 16 / 9` beside `slideCount: 1` in the valid result.
Keep the empty result unchanged.

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(slides follow the presentation order|the sample keeps its four by three page size)$' apps/host/tests/pptx-inheritance.test.mjs`

Expected: FAIL. Exit code 1. Both named tests give `ERR_ASSERTION`. The output contains `# fail 2`.

- [x] **Step 3: Read the listed parts in both readers**

Use `slideParts` for slides in `partNames`. Retain the existing numeric order for masters and layouts.
Read `p:presentation/p:sldIdLst/p:sldId` as an array, including a single element.
Resolve each `@_r:id` with `ppt/_rels/presentation.xml.rels`. Match `@_Id` exactly. Keep document order.

| Signal | Action |
| --- | --- |
| The list is absent or empty | Return no slides. |
| An ID repeats, has no unique target or points outside the package | Reject the slide list as a unit. |
| The relationship is external or its type lacks the suffix `/slide` | Reject the slide list as a unit. |
| The target starts with `/` | Remove the initial slash before POSIX normalization. |
| The target is relative | Resolve it from `ppt/` with `posix.join`. |
| No row matches | Reject the slide list as a unit. |

Require an existing file directly under `ppt/slides/` with suffix `.xml`. Reject repeated targets and invalid paths.
Return an empty list on rejection. Never append orphan parts.
Use the target basename for XML and media relationships. Use the one-based position for every slide index.
Count only these slides. Keep the same order for text, shapes, pictures and summary ties.

- [x] **Step 4: Keep the original ratio in the store**

Require finite positive dimensions. Use the existing empty results for invalid dimensions.
Put `cx / cy` in `aspectRatio` for each valid presentation.
Keep the original fractional coordinates and `pxOf` conversion at width 1280.
Copy the ratio to the sample. Omit the field when the reader has no ratio.
Compute `hash` once with `createHash('sha256').update(bytes).digest('hex')` on the original PPTX bytes.
Keep the hash with the style in memory for geometry provenance. Do not retain the PPTX bytes.

- [x] **Step 5: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/pptx-slides.test.mjs apps/host/tests/pptx-styles.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 6`. The order test has no TODO marker.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
