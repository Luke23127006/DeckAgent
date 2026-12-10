# Task 59: Read the logo placement from a sample PPTX

Read this file to learn how Task 59 reads the logo placement from a sample PPTX (FR-099.h).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/tools/sources/attachment-extraction.ts` (the functions `container` and `xml`, for the use of `@zip.js/zip.js` and `fast-xml-parser`)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (the class `BrandFileStore`, the method `upload`)
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the method `start`)
- `e2e/design-system-save.test.mjs` (the function `setup`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/host/tests/fixtures/sample-pptx.mjs`, `apps/host/tests/pptx-pictures.test.mjs`
- Create: `apps/host/src/modules/design-systems/pptx-pictures.ts`
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts`, `design-systems.proposals.ts`, `index.ts` (same folder), `apps/host/src/server.ts` (the `new BrandFileStore(...)` call)
- Change: `e2e/design-system-save.test.mjs` (new tests at the end), `package.json` (the script `test:design-systems`)

**Interfaces:**
- Uses: `PptxPictureFile`, `logoPlacementFromPictures(files, logoId)` and `withBrandAssets(from, reading, uses, logo)` with `logo` of type `{ placement, from } | 'none' | null`, from `@deckagent/design`.
- Produces: `readPptxPictures(bytes: Uint8Array): Promise<readonly PptxPicture[]>`, exported from `apps/host/src/modules/design-systems/index.ts`. `BrandFileStore` gets the constructor `(parser: BrandFileParser, readPictures: (bytes: Uint8Array) => Promise<readonly PptxPicture[]> = async () => [])` and the method `pptxPictures(setupId: string): readonly PptxPictureFile[]`.

**STOP when:** Task protocol only

**Forbidden:** Change `apps/host/src/tools/sources/attachment-extraction.ts`.

- [x] **Step 1: Create the fixture `apps/host/tests/fixtures/sample-pptx.mjs`**

```js
// Builds a small sample PPTX of 12192000 x 6858000 EMU for the brand file tests. Each picture is
// [image, x, y, cx, cy] in EMU, where image is 'logo' or 'other'. Each slide has one line of text.
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const media = { logo: 'media/image1.png', other: 'media/image2.png' }
const rels = items =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`)
    .join('')}</Relationships>`
const picture = (index, [, x, y, cx, cy]) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${10 + index}" name="Picture ${index}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdP${index}"/></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr></p:pic>`
const tree = body =>
  `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${body}</p:spTree></p:cSld>`
const pictureRels = list => rels(list.map(([image], index) => [`rIdP${index}`, 'image', `../${media[image]}`]))

export async function samplePptx({ logo, other, master = [], slides = [[]] }) {
  const files = {
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
    'ppt/presentation.xml': `<?xml version="1.0"?><p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${slides
      .map((_, index) => `<p:sldId id="${256 + index}" r:id="rIdS${index + 1}"/>`)
      .join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([
      ['rIdM', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ...slides.map((_, index) => [`rIdS${index + 1}`, 'slide', `slides/slide${index + 1}.xml`]),
    ]),
    'ppt/slideMasters/slideMaster1.xml': `<?xml version="1.0"?><p:sldMaster ${NS}>${tree(master.map((item, index) => picture(index, item)).join(''))}</p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': pictureRels(master),
  }
  for (const [index, list] of slides.entries()) {
    const text = `<p:sp><p:txBody><a:p><a:r><a:t>Brand slide ${index + 1}</a:t></a:r></a:p></p:txBody></p:sp>`
    files[`ppt/slides/slide${index + 1}.xml`] =
      `<?xml version="1.0"?><p:sld ${NS}>${tree(text + list.map((item, at) => picture(at, item)).join(''))}</p:sld>`
    files[`ppt/slides/_rels/slide${index + 1}.xml.rels`] = pictureRels(list)
  }
  const writer = new ZipWriter(new Uint8ArrayWriter())
  for (const [name, text] of Object.entries(files)) await writer.add(name, new TextReader(text))
  await writer.add(`ppt/${media.logo}`, new Uint8ArrayReader(logo))
  await writer.add(`ppt/${media.other}`, new Uint8ArrayReader(other))
  return writer.close()
}
```

- [x] **Step 2: Write the failing tests**

Create `apps/host/tests/pptx-pictures.test.mjs`:

```js
/**
 * Tests: the Host reads the pictures of a sample PPTX as fractions of the slide size, with the hash of their bytes.
 * Environment: the built Host module in `lib/` and the sample PPTX of `fixtures/sample-pptx.mjs`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-pictures.test.mjs
 * Expected values source: the Decisions of docs/build/feature/design-systems/plan/README.md (Logo in a sample PPTX).
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { readPptxPictures } from '../lib/types/modules/design-systems/index.js'
import { samplePptx } from './fixtures/sample-pptx.mjs'

const logo = Uint8Array.from([1, 2, 3, 4])
const other = Uint8Array.from([5, 6, 7, 8])
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

test('The pictures of the masters and the slides have their hash and their box as fractions', async () => {
  const bytes = await samplePptx({
    logo,
    other,
    master: [['logo', 10972800, 228600, 914400, 381000]],
    slides: [[['other', 0, 0, 1219200, 685800]], [['logo', 609600, 6172200, 914400, 342900]]],
  })
  assert.deepEqual(await readPptxPictures(bytes), [
    { hash: hash(logo), part: 'master', index: 1, x: 10972800 / 12192000, y: 228600 / 6858000, width: 914400 / 12192000, height: 381000 / 6858000 },
    { hash: hash(other), part: 'slide', index: 1, x: 0, y: 0, width: 1219200 / 12192000, height: 685800 / 6858000 },
    { hash: hash(logo), part: 'slide', index: 2, x: 609600 / 12192000, y: 6172200 / 6858000, width: 914400 / 12192000, height: 342900 / 6858000 },
  ])
})

test('A file that is not a PPTX has no picture', async () => {
  assert.deepEqual(await readPptxPictures(Uint8Array.from([1, 2, 3])), [])
})
```

At the end of `e2e/design-system-save.test.mjs`, add the imports `samplePptx` from `../apps/host/tests/fixtures/sample-pptx.mjs` and `encodePng` from `../scripts/lib/png.mjs` at the top of the file, and add:

```js
const logoPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
const otherPng = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 50) })
const topRight = ['logo', 10972800, 228600, 914400, 381000]
const bottomLeft = ['logo', 609600, 6172200, 914400, 342900]

async function uploadFile(f, setupId, name, bytes) {
  const body = new FormData()
  body.append('expectedRevision', '0')
  body.append('file', new Blob([bytes]), name)
  const response = await fetch(`${f.app.origin}/api/design-systems/setups/${setupId}/files`, {
    method: 'POST',
    headers: { authorization: `Bearer ${f.app.token}` },
    body,
  })
  assert.equal(response.status, 201)
}

test('A sample PPTX gives the logo placement, and the words come first', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-p', 'logo.png', logoPng)
  const pptx = await samplePptx({ logo: logoPng, other: otherPng, master: [topRight], slides: [[topRight]] })
  await uploadFile(f, 'setup-p', 'brand.pptx', pptx)
  const placed = (await read('setup-p', empty)).proposal
  assert.deepEqual(placed.brandAssets.find(item => item.kind === 'logo').placement, { corner: 'top-right', size: 'large' })
  assert.equal(placed.logoPlacementFrom, 'file')
  assert.deepEqual(placed.logoPlacementFile, { file: 'brand.pptx', location: 'slide master 1' })
  const words = (await read('setup-p', { ...empty, logo: { corner: 'bottom-right', size: 'small', from: null } })).proposal
  assert.deepEqual(words.brandAssets.find(item => item.kind === 'logo').placement, { corner: 'bottom-right', size: 'small' })
  assert.equal(words.logoPlacementFrom, 'words')
})

test('A logo in two corners of a sample PPTX has no placement, and the proposal tells why', async t => {
  const { read, f } = await setup(t)
  await uploadFile(f, 'setup-q', 'logo.png', logoPng)
  const pptx = await samplePptx({ logo: logoPng, other: otherPng, master: [topRight], slides: [[bottomLeft]] })
  await uploadFile(f, 'setup-q', 'brand.pptx', pptx)
  const unclear = (await read('setup-q', empty)).proposal
  assert.equal(unclear.brandAssets.find(item => item.kind === 'logo').placement, undefined)
  assert.equal(unclear.logoPlacementFrom, null)
  assert.deepEqual(unclear.notUsed.at(-1), {
    kind: 'other',
    text: 'Logo position',
    reason: 'The logo is not in the same corner on each slide of this file.',
    from: { file: 'brand.pptx', location: 'slide master 1' },
  })
})
```

- [x] **Step 3: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-pictures.test.mjs e2e/design-system-save.test.mjs`
Expected: FAIL. The output contains `readPptxPictures`.

- [x] **Step 4: Implement the reading and the wiring**

- `readPptxPictures`: read the zip with `ZipReader` of `@zip.js/zip.js` (`useWebWorkers: false`) and the XML with `XMLParser` of `fast-xml-parser`. Take the slide size from `p:sldSz` of `ppt/presentation.xml`. Read the parts `ppt/slideMasters/slideMasterN.xml`, `ppt/slideLayouts/slideLayoutN.xml` and `ppt/slides/slideN.xml`, in that order, each by `N`. For each `p:pic` that is a direct child of `p:cSld/p:spTree`, take `a:off` and `a:ext` of `p:spPr/a:xfrm` and `r:embed` of `p:blipFill/a:blip`. Find the target in `_rels/<part name>.rels` of the folder of the part, relative to that folder. Skip a picture when a value is missing. Return `[]` for each error.
- `BrandFileStore.upload`: for an accepted `.pptx` file, keep `await readPictures(bytes)` with the file. `pptxPictures(setupId)` gives `{ name, pictures }` for each ready file with one or more pictures, in upload order.
- `server.ts`: `new BrandFileStore(brandParser, readPptxPictures)`.
- `DesignSystemProposals.start`: the logo is the logo of `uses`, else the logo of `from`. When there is a logo, compute `logoPlacementFromPictures(this.options.files.pptxPictures(body.setupId), logo.id)` before the run. For `kind: 'unclear'`, add the `notUsed` item of the Decision `Placement from a PPTX` at the end of `extraNotUsed`. In the executor, the `logo` argument of `withBrandAssets` is `readLogoPlacement(json, names)`, else `{ placement, from }` for `kind: 'placed'`, else `'none'` for `kind: 'unclear'`, else `null`.

- [x] **Step 5: Add the test to the script and run the checks**

In `package.json`, add ` apps/host/tests/pptx-pictures.test.mjs` to the end of the file list of the script `test:design-systems`.

Run: `corepack pnpm@11.28.5 build && node --test apps/host/tests/pptx-pictures.test.mjs e2e/design-system-save.test.mjs e2e/design-system-files.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
