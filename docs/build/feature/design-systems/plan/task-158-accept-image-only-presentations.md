# Task 158: Accept image-only presentations

Read this file to learn the steps of Task 158, which makes a PPTX with slides and no text a ready brand file (FR-099.e).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-099.b, FR-099.e)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandFileParser`, `upload` of `BrandFileStore`, the PPTX branch and the field `read` of the view)
- `apps/host/src/tools/sources/attachment-extraction.ts` (`Budget`, the PPTX branch of `extract`, `extractAttachment`)
- `apps/host/src/tools/sources/attachment.types.ts` (`AttachmentParseInput`), `apps/host/src/tools/sources/attachment-parser.ts` (`run`, the call `child.send`), `apps/host/src/tools/sources/parser-worker.ts`
- `apps/host/tests/pptx-inheritance.test.mjs` (`upload`, `readDeck` and the test `an image-only PPTX is a usable brand file`)
- `apps/host/tests/fixtures/synthetic-pptx.mjs` (`syntheticPptx`)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`BrandFileParser` and `upload`)
- Change: `apps/host/src/tools/sources/attachment-extraction.ts` (`Budget`, the PPTX branch of `extract`, `extractAttachment`)
- Change: `apps/host/src/tools/sources/attachment.types.ts` (`AttachmentParseInput`), `apps/host/src/tools/sources/attachment-parser.ts` (the message of `child.send`), `apps/host/src/tools/sources/parser-worker.ts` (the message check and the call)
- Change: `apps/host/src/modules/design-systems/pptx-pictures.ts` (`targets`)
- Change: `apps/host/tests/fixtures/synthetic-pptx.mjs` (`relationships`, `syntheticPptx`)
- Test: `apps/host/tests/pptx-inheritance.test.mjs`

**Interfaces:**
- Keep `BrandFileStore.upload(input): Promise<BrandFileView>` and the type `BrandFileView`.
- Add `readonly brandFile?: true` to `AttachmentParseInput` and to the input of `BrandFileParser.parse`. Only `BrandFileStore.upload` sets it. Task 161 uses the same flag for PDF.
- Change to `extractAttachment(name: string, bytes: Uint8Array, options: { readonly brandFile?: boolean } = {}): Promise<ParsedAttachment>`. `AttachmentParser` sends `brandFile` in the worker message only when it is `true`. `parser-worker.ts` accepts a message without `brandFile` as now, gives `SourceError('INVALID_REQUEST')` only when `brandFile` exists and is not `true`, and passes `{ brandFile: message.brandFile === true }`.
- Uses: `readPptxStyle(bytes: Uint8Array): Promise<PptxStyle>`. `PptxStyle.slideCount` is the number of slides in the presentation order.

**STOP when:** Task protocol only.

**Forbidden:** accept a file without text for a chat attachment. Remove a check of the archive or the XML.

## Decisions of this task

| Signal after the parse of a `.pptx` | State | `rejectionCode` | `read` |
| --- | --- | --- | --- |
| One or more text parts, or a style summary | `ready` | `null` | `true` |
| No text part, no style summary, and `slideCount` is 1 or more | `ready` | `null` | `true` |
| No text part, no style summary, and `slideCount` is 0 | `rejected` | `ATTACHMENT_UNREADABLE` | `false` |
| The parser throws | `rejected` | the code of the current `failureCode` | `false` |

`read` is `true` for an image-only PPTX because the Host reads its slide facts for the slide layout (FR-099.k) and, with visuals, its slide images.

Extraction. Add `units: number` to `Budget`, with 0 at the start. The PPTX branch of `extract` sets it to the number of slides only when the PPTX is the file itself. Then the `entry` argument of `extract` is `undefined`. A PPTX in a ZIP file does not set it. At the end of `extractAttachment`, no part gives `ATTACHMENT_UNREADABLE` as now. The exception: `options.brandFile` is `true` and `units` is 1 or more. Then it returns the result with an empty `parts`. The other file types and the chat attachments keep the current rule.

Relationship targets. A target that starts with `/` starts at the package root (ECMA-376 Part 2, part names). The PPTX branch of `extract` and the function `targets` of `pptx-pictures.ts` join such a target with the folder of the part. The first defect rejects the file. The second defect loses its pictures. In both places, remove the first `/` of such a target and do not join it with the folder. Keep the check that a slide part starts with `ppt/slides/`.

- [x] **Step 1: Write the failing tests**

In `apps/host/tests/pptx-inheritance.test.mjs`, remove `{ todo }` from the test `an image-only PPTX is a usable brand file`. Add these tests after it:

```js
test('an image-only PPTX keeps its slides', async () => {
  const data = await syntheticPptx({ slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  const file = await upload('picture.pptx', data)
  assert.deepEqual(
    { state: file.state, rejectionCode: file.rejectionCode, read: file.read },
    { state: 'ready', rejectionCode: null, read: true },
  )
})

test('a PPTX without slides and without text is rejected', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [] })
  const file = await upload('empty.pptx', data)
  assert.deepEqual(
    { state: file.state, rejectionCode: file.rejectionCode, read: file.read },
    { state: 'rejected', rejectionCode: 'ATTACHMENT_UNREADABLE', read: false },
  )
})
```

`picture.pptx` has the synthetic theme, so its style summary has the declared theme lines and `read` is `true`. `empty.pptx` has the Office theme, no slide and no text.

Add these two tests after them:

```js
test('an image-only PPTX without a declared theme is ready', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  const file = await upload('plain.pptx', data)
  assert.deepEqual({ state: file.state, read: file.read }, { state: 'ready', read: true })
})

test('a chat attachment still needs text', async () => {
  const data = await syntheticPptx({ theme: officeTheme, slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] })
  await assert.rejects(extractAttachment('plain.pptx', data), { code: 'ATTACHMENT_UNREADABLE' })
  const parser = new AttachmentParser()
  try {
    const signal = new AbortController().signal
    const brand = await parser.parse({ name: 'plain.pptx', bytes: data, signal, brandFile: true })
    assert.deepEqual(brand.parts, [])
    await assert.rejects(parser.parse({ name: 'plain.pptx', bytes: data, signal }), { code: 'ATTACHMENT_UNREADABLE' })
  } finally {
    await parser.close()
  }
})
```

In `apps/host/tests/fixtures/synthetic-pptx.mjs`, add the option `absolute = false` to `syntheticPptx`. When it is `true`, each target in the relationship parts of `ppt/` is the full part name with `/` at the start. Add this test after them:

```js
test('a target that starts at the package root gives the same deck', async () => {
  const options = {
    layoutTitle: { scheme: 'accent1' },
    slides: [{ title: { text: 'Title 1' }, picture: { box: [0, 0, 1219200, 685800] } }],
  }
  const relative = await syntheticPptx(options)
  const absolute = await syntheticPptx({ ...options, absolute: true })
  assert.equal((await upload('absolute.pptx', absolute)).state, 'ready')
  assert.deepEqual(await readPptxStyle(absolute), await readPptxStyle(relative))
  const pictures = await readPptxPictures(absolute)
  assert.equal(pictures.length, 1)
  assert.deepEqual(pictures, await readPptxPictures(relative))
})
```

In the function `upload` of the test file, change the parser to `{ parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) }`. Make sure that `officeTheme` is in the import from `./fixtures/synthetic-pptx.mjs`. Add it when it is not there. Add `import { AttachmentParser } from '../lib/types/tools/index.js'`.

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs`
Expected: FAIL. The output contains `not ok` for `an image-only PPTX is a usable brand file`, `an image-only PPTX keeps its slides`, `an image-only PPTX without a declared theme is ready`, `a chat attachment still needs text` and `a target that starts at the package root gives the same deck`.

- [x] **Step 3: Apply the decision table in `upload`**

In the branch of the read types, parse the file with `brandFile: true`. For a `.pptx`, read the pictures and the style before the check for text parts. Put the style summary first in `parts`, as now. Then apply the decision table of this task. Set `read` of the view from the table. Keep the order of the other fields of the view.

- [x] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/pptx-styles.test.mjs apps/host/tests/pptx-pictures.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-reading.test.mjs e2e/design-system-files.test.mjs apps/host/tests/attachment-parser.test.mjs`
Expected: PASS. Exit code 0, `# fail 0` and `# todo 1`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
