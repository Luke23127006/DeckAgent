# Task 140: Send each slide diagram

Read this file to send every slide diagram in presentation order at its original aspect ratio.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (visual consent and coverage, FR-162 and FR-169)
- `apps/host/tests/design-system-review-rules.test.mjs` (`need` and `every distinct slide reaches the model`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`PptxSample` and `pptxSlides`)
- `apps/host/src/modules/design-systems/design-references.ts`
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (`start`, the `inspect` condition and the reference tool)
- `apps/host/src/runs/ports.ts` (`ToolResult`)
- `docs/conventions/code.md` (TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules)
- `docs/conventions/testware.md` and `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (DeckAgent compatibility and Rules of the loop)
- `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)

**Files:**
- Change: `apps/host/src/modules/design-systems/design-references.ts` (`Sample`, `diagram` and `readReferences`)
- Test: `apps/host/tests/design-system-review-rules.test.mjs` (diagram coverage and dimensions)

**Interfaces:**
- Uses: `BrandFileStore.pptxSlides(setupId: string): readonly PptxSample[]`. Each sample has `name`, `slides`, `hash` and optional `aspectRatio`.
- Produces in `design-references.ts`:

```ts
type Sample = Pick<PptxSample, 'name' | 'slides' | 'aspectRatio'>
type Image = { readonly name: string, readonly bytes: Uint8Array }
function diagram(slide: PptxSlideFacts, index: number, file: PptxShapeFile | undefined, ratio: number): Buffer
export function readReferences(images: readonly Image[], samples: readonly Sample[], shapes: readonly PptxShapeFile[]):
  Promise<{ content: ToolResult['content'][number][], sources: string[], failed: string[], locations: BrandSource[] }>
```

- Import `BrandSource` from `@deckagent/design`. Keep `diagram` private. Keep `readReferences` asynchronous.

**STOP when:** Task protocol only.

**Forbidden:** Send slide text in the diagram. Change visual consent, image extraction or the text path. Real text in slide images belongs to Pass 2b.

- [x] **Step 1: Enable the coverage test and add the geometry test**

Remove `{ todo }` only from `every distinct slide reaches the model` in `apps/host/tests/design-system-review-rules.test.mjs`.
Keep all assertions. Add the two requirement IDs to the header. Replace the sentence about every test being `todo`.
Use `The remaining todo tests describe known defects.`

Add this test. The page size comes from the 720 by 540 pt PowerPoint example.
The 1280 by 720 image limit gives 960 by 720 pixels.

```js
test('a four by three diagram keeps the page ratio and the slide label', async () => {
  const slide = { texts: [], background: '#111111', picture: false }
  const result = await readReferences([], [{ name: 'page.pptx', slides: [slide], aspectRatio: 4 / 3 }], [])
  need(result.failed.length === 0, 'page.pptx rendered')
  assert.deepEqual(result.locations, [{ file: 'page.pptx', location: 'slide 1' }])
  const [label, image] = result.content
  assert.deepEqual(JSON.parse(label.text), { file: 'page.pptx', location: 'slide 1' })
  const png = Buffer.from(image.data, 'base64')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [960, 720])
})
```

- [x] **Step 2: Run the test and check the failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^(every distinct slide reaches the model|a four by three diagram)' apps/host/tests/design-system-review-rules.test.mjs`

Expected: FAIL. Exit code 1 and `# fail 2`. Both tests give `ERR_ASSERTION`.

- [x] **Step 3: Render each slide once**

Remove the first, middle and last selection. Iterate through `file.slides.entries()` for each file.
Keep equal slides separate. Each slide has its own citation (FR-169).
Preserve the order of the files and the order of the slides inside each file.
Use the one-based position for the label and the shape index. Keep each label next to its image.
Keep the current failure list. Do not assign a successful location when the PNG conversion fails.

| Signal | Action |
| --- | --- |
| The ratio is absent, nonfinite or nonpositive | Use the existing 16:9 diagram ratio. |
| The ratio is at least 16:9 | Use width 1280 and height `Math.max(1, Math.round(1280 / ratio))`. |
| The ratio is positive and less than 16:9 | Use height 720 and width `Math.max(1, Math.round(720 * ratio))`. |
| No row matches | Use width 1280 and height 720. |

Select the ratio before you calculate the dimensions. These bounds come from the existing Sharp resize limits.
Use the same dimensions for the SVG, its background, shapes and text rectangles.
Scale the text height cap by `width / 1280` because the reader measures sizes at width 1280.
Keep the existing Sharp path for uploads. Keep the original return fields.
Retain the permission check and the call order of `read_design_references` and `propose_design_system`.

- [x] **Step 4: Check the result**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs`

Expected: PASS. Exit code 0, `# fail 0` and `# todo 11`. Neither diagram test has a TODO marker.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`

Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
