# Task 161: Read PDF fonts, fills and pages

Read this file to extract PDF evidence and send pages with consent.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (files, visuals and citations, FR-099.e, FR-162, FR-163 and FR-168)
- `apps/host/src/tools/sources/attachment-extraction.ts` (`Budget`, `extractAttachment`, PDF branch of `extract` and `textPart`), `apps/host/src/tools/sources/attachment-parser.ts` (`isParsedAttachment`)
- `apps/host/node_modules/pdfjs-dist/types/src/display/api.d.ts` (`canvasFactory`, `RenderParameters`)
- Each symbol that `Files` names
- `apps/host/tests/design-system-creation.test.mjs` (`createProposals`, `input` and `reading`), `apps/host/src/tools/sources/attachment.types.ts` (`attachmentLimits`)
- `apps/web/src/pages/design-systems/design-system-setup.tsx` (`visualInput`), `apps/web/tests/design-system-setup.test.tsx` (`answerUploads` and `mount`), `apps/web/src/text.ts` (`visualConsent`)
- `docs/design/README.md` (Browser), `apps/web/DESIGN.md` (Design system review), `apps/web/PRODUCT.md` (Accessibility & Inclusion)
- `docs/conventions/code.md` (Browser, Style, TypeScript and Validation), `docs/conventions/project-structure.md` (Dependency rules), `docs/conventions/testware.md`, `docs/conventions/docs.md` (file structure)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop), `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Create: `apps/host/src/tools/sources/brand-pdf.ts`
- Change in `apps/host/src/tools/sources/`: `attachment.types.ts` (`ParsedAttachment`), `attachment-parser.ts` (`isParsedAttachment`), `attachment-extraction.ts` (`Budget`, `extract` and `extractAttachment`)
- Change in `apps/host/src/modules/design-systems/`: `brand-files.store.ts` (`BrandFileParser`, `StoredFile`, `upload` and `pdfSamples`), `design-references.ts` (`readReferences`), `design-systems.proposals.ts` (`DesignSystemProposalsOptions.files` and `start`), `design-evidence.ts` (`themeMethods`), `design-systems.prompts.ts` (`designSystemReadingInstructions`)
- Change: `apps/web/src/pages/design-systems/design-system-setup.tsx` (`visualInput` and preview button), `apps/web/src/text.ts` (`designSystemSetupText.visualConsent`)
- Test: `apps/host/tests/design-system-creation.test.mjs` and `apps/web/tests/design-system-setup.test.tsx`

**Interfaces:**
- In `attachment.types.ts` export `type PdfPage = { page: number; bytes: Uint8Array }` and `type PdfFacts = { pageCount: number; summary: string | null; pages: PdfPage[] }`. Add `readonly pdf?: PdfFacts` to `ParsedAttachment` and the result of `BrandFileParser.parse`. Repeat both types locally in the store. Modules cannot import tools.
- Keep `extractAttachment(name: string, bytes: Uint8Array, options: { readonly brandFile?: boolean } = {}): Promise<ParsedAttachment>`. Export `readBrandPdf(bytes: Uint8Array): Promise<PdfFacts>` from `brand-pdf.ts`.
- Export `type PdfSample = { name: string; pageCount: number; pages: readonly PdfPage[] }` from the store. Add `BrandFileStore.pdfSamples(setupId: string): readonly PdfSample[]`.
- Use `readReferences(images: readonly Image[], samples: readonly Sample[], shapes: readonly PptxShapeFile[], pdfs: readonly PdfSample[] = []): Promise<{ content: ToolResult['content'][number][]; sources: string[]; failed: string[]; locations: BrandSource[] }>`.

**STOP when:** the document lacks `canvasFactory.create` or `destroy`. Record `PDF_CANVAS_FACTORY_MISSING`.

**Forbidden:** Import `@napi-rs/canvas`. Start Chromium for PDFs. Change ordinary uploads. Store images on disk. Add non-ASCII literals, escapes or comments to production code.

- [x] **Step 1: Write the failing tests**

Cite FR-099.e, FR-162 and Step 3 limits in both headers. Add the Host test and helper.

```js
import { AttachmentParser } from '../lib/types/tools/index.js'
import sharp from 'sharp'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
function brandPdfBytes(stream, count = 1) {
  const kids = Array.from({ length: count }, (_, i) => i + 5 + ' 0 R')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${count} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ...kids.map(() => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>')]
  let data = '%PDF-1.4\n', xref = '0000000000 65535 f \n'
  for (const [i, obj] of objects.entries()) {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += `${i + 1} 0 obj\n${obj}\nendobj\n`
  }
  return Buffer.from(data + `xref\n0 ${objects.length + 1}\n${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`, 'ascii')
}
test('PDF pages need consent and text uses operator evidence', async t => {
  const db = new SettingsDatabase(':memory:'), parser = new AttachmentParser(), files = new BrandFileStore(parser)
  t.after(async () => { db.close(); await parser.close() })
  const upload = (name, bytes) => files.upload({ sessionId: 'import', name, expectedRevision: 0,
    bytes: (async function* () { yield bytes })(), signal: new AbortController().signal })
  const scan = brandPdfBytes('q 200 0 0 100 0 0 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID FF0000> EI Q', 5)
  const task = getDocument({ data: new Uint8Array(scan), verbosity: 0 }), f = (await task.promise).canvasFactory
  await task.destroy()
  assert.ok(f?.create && f.destroy, 'PDF_CANVAS_FACTORY_MISSING')
  await parser.parse({ name: 'ok.pdf', bytes: brandPdfBytes('BT /F1 12 Tf 10 40 Td (OK) Tj ET'), signal: new AbortController().signal })
  const file = await upload('scan.pdf', scan)
  assert.deepEqual([file.state, file.read, file.rejectionCode], ['ready', false, null], 'PDF_PAGES_REJECTED')
  const tool = 'read_design_references', run = inspect => createProposals(db.db, system(db.db), files, reading, inspect)
  const yes = run(async tools => {
    const { content } = await tools.executor.execute(tool, {})
    assert.equal(content.length, 8)
    assert.deepEqual(content.filter(c => c.type === 'text').map(c => JSON.parse(c.text).location), ['page 1', 'page 2', 'page 3', 'page 4'])
    const png = sharp(Buffer.from(content[1].data, 'base64')), m = await png.metadata()
    assert.deepEqual([m.format, m.width, m.height], ['png', 1280, 640])
    assert.deepEqual([...(await png.extract({ left: 640, top: 320, width: 1, height: 1 }).removeAlpha().raw().toBuffer())], [255, 0, 0])
  })
  const { proposal } = await yes.start({ ...input, words: '', inspectVisuals: true })
  assert.deepEqual(proposal.review.references, ['page 1', 'page 2', 'page 3', 'page 4'].map(page => 'scan.pdf · ' + page))
  assert.deepEqual(proposal.notUsed.filter(item => item.text === 'scan.pdf').map(item => item.reason),
    ['DeckAgent read only a part of this file.'])
  await upload('type.PDF', brandPdfBytes('0 1 0 RG 0 0 1 rg 0 0 5 5 re f 1 0 0 rg 0 0 10 10 re f 1 0 0 rg BT /F1 12 Tf 10 40 Td (Guide) Tj ET'))
  const [doc] = files.readFiles('import')
  assert.deepEqual(doc.parts[0], { label: 'style summary', text: 'PDF fonts: Helvetica: 1\nPDF fills: #FF0000: 2; #0000FF: 1' })
  assert.deepEqual([doc.parts[1].label, doc.parts[1].text.trim()], ['p. 1', 'Guide'])
  // An image of 20 million pixels is over the limit. The text and the fills of its page stay.
  const large = 'BT /F1 12 Tf (Large) Tj ET 0 0 1 rg BI /W 5000 /H 4000 /CS /RGB /BPC 8 /F /AHx ID FF0000> EI'
  assert.equal((await upload('large.pdf', brandPdfBytes(large))).read, true)
  assert.match(files.readFiles('import')[1].parts[0].text, /^PDF fills: #0000FF: 1$/m)
  assert.deepEqual(files.pdfSamples('import').map(sample => sample.pages.length), [4, 1, 0])
  const no = run(async tools => {
    assert.equal(tools.schemas.some(s => s.name === tool), false)
    assert.equal((await tools.executor.execute(tool, {})).isError, true)
  })
  assert.equal((await no.start({ ...input, inspectVisuals: false })).proposal.review.references, undefined)
})
```

Add `'scan.pdf': fileView('scan.pdf', 'bf-scan', { read: false })` to `uploadAnswers`. Append the web test.

```tsx
it('requires consent for a PDF with images alone', async () => {
  answerUploads(['scan.pdf'])
  mount({ from: neutral, change: false, chooseStart: false })
  await userEvent.upload(screen.getByLabelText('Choose brand files'), new File(['abc'], 'scan.pdf'))
  await screen.findByText('Ready')
  const box = screen.queryByRole('checkbox', { name: /PDF pages/ }), button = screen.getByRole('button', { name: 'Create preview' })
  if (!box) throw new Error('PDF_CONSENT_MISSING')
  expect(box).not.toBeChecked()
  expect(button).toBeDisabled()
  await userEvent.click(box)
  await waitFor(() => expect(button).toBeEnabled())
})
```

- [x] **Step 2: Run the tests and check the failures**

Before each command of this task, run `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp'`.

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap --test-name-pattern='^PDF pages need consent' apps/host/tests/design-system-creation.test.mjs`
Expected: FAIL. The worker reads `ok.pdf`. The scan assertion gives exit code 1 and `PDF_PAGES_REJECTED`.
Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-setup.test.tsx -t 'requires consent for a PDF'`
Expected: FAIL. After `Ready`, the checkbox check gives exit code 1 and `PDF_CONSENT_MISSING`.

- [x] **Step 3: Implement `readBrandPdf` in the parser worker**

- Append the same `options` parameter after `entry` in `extract`. Call `extract(name, bytes, budget, undefined, options)` only at the top level. Keep cancellation, all limits and the text loop. For a top-level brand PDF, call `readBrandPdf(bytes)` after the text loop, and set `budget.pdf` and `budget.units = pdf.numPages`.
- `readBrandPdf` opens the file two times with `useSystemFonts: false`, `disableFontFace: true`, `useWasm: false` and `verbosity: 0`. Always call `task.destroy()` in `finally`.
- Open it first for the facts, with `fontExtraProperties: true`, `maxImageSize: 0` and `stopAtErrors: false`. PDF.js then decodes no image, and a scan of 200 pages stays in the 30 s of the parser. Read each page in order, and ignore a page that fails. Pair `fnArray` and `argsArray` from `await page.getOperatorList()` by index. Use `OPS` from `pdfjs-dist/legacy/build/pdf.mjs`. Call `page.cleanup()` in `finally`.
- Open it then for the images, with `maxImageSize: attachmentLimits.pixels` and `stopAtErrors: true`.

| Signal | Action |
| --- | --- |
| `OPS.setFont` with a string ID at argument 0 | Await `page.commonObjs.get(id, resolve, reject)` through a Promise. Read the string `name`. Remove one initial `/^[A-Z]{6}\+/`. Trim it. |
| `OPS.setFillRGBColor` with `#` and six hex digits at argument 0 | Keep the upper-case colour. PDF.js converts device colours to this form. |
| Other operator, missing name or invalid colour | Ignore it. Never count a stroke. |

- Ignore empty names. Count each value across pages. Give the eight values with the highest count, as the style summary of a PPTX does. For equal counts, keep the first occurrence order. Use the labels and separators of the test. Omit empty lines. Join with `\n` or return `null` for no lines.
- Give PNGs of pages 1 to 4 only, to bound memory. Fit the rotated viewport at `min(1280/width,720/height)` from scale 1. Floor each dimension to at least one pixel.
- Narrow `pdf.canvasFactory` with two checks: callable `create(width, height): { canvas: unknown; context: unknown }` and `destroy(pair): void`. Narrow `pair.canvas` with a check of callable `getContext` and `toBuffer`. Await `page.render({ canvas, viewport }).promise`. Copy `canvas.toBuffer('image/png')`. Always call `factory.destroy(pair)` in `finally`.
- Reduce an oversized PNG with the image loop to `attachmentLimits.imageBytes`. A page that does not render completely gives no image. PDF.js gives a short operator list without an error when it stops at a page. So count `showText`, `constructPath` and `setFillRGBColor` in both reads of the page, and use -1 for no operators. When the two numbers differ, give no image. Return `pdf` outside `parts`. Check IPC with Zod. Require 1 to 200 pages, unique indices in `1..min(4,pageCount)` and PNGs within the byte limit.

- [x] **Step 4: Connect `pdfSamples` to `readReferences`**

- Keep the empty-parts exception for `options.brandFile === true && budget.units >= 1`. Accept a PDF with text or a page image. Prepend any summary as `style summary`. Set PDF `read` from parts, with the summary. Keep upload order. Exclude page bytes from `readFiles`.
- Add `pdfSamples` to the store port. In `start` allow PDF images only for `!previous && body.inspectVisuals`. Count them once per file for the empty-input guard, `inspect` and `visualNames`. Exclude these PDFs from `unread`. Pass them as argument four of `readReferences`. After slides call `add(name, 'page ' + page, bytes)` in page order. List missing images within the cap in `failed` with the same separator as slides. Report later pages via `CUT_REASON` once per file.
- Use `pdf.summary` for PDF `style summary` and `image.pixel` for page images in `themeMethods`. Tell the model that a PDF summary counts observed fonts and fills, and that page N is only for an image from the tool. Add ready PDFs to `visualInput`. Allow PDF alone with consent. Start `visualConsent` with `Send reference images, slide images and the first four PDF pages per file to the selected model.` Keep its second sentence.

- [x] **Step 5: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/design-system-creation.test.mjs apps/host/tests/design-system-files.test.mjs apps/host/tests/attachment-parser.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.
Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web --pool=threads --maxWorkers=2 design-system-setup.test.tsx`
Expected: exit code 0.
Run: `corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:ui-visual`
Expected: exit code 0.
Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.
Run: `corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that meet the suite baseline in Global Constraints. Record each retry.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
