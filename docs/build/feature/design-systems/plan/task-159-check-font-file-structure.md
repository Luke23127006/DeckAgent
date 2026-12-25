# Task 159: Check the font file structure

Read this file to learn the steps of Task 159, which checks the table directory and the Vietnamese letters of a font file.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (FR-099.e, FR-099.f, BR-017.V6)
- `apps/host/src/modules/design-systems/brand-files.store.ts` (`firstBytesMatch`, `upload`, `keptFiles`, `BrandKeptFile`)
- `apps/host/tests/pptx-inheritance.test.mjs` (`upload` and the test `a font file needs more than its first bytes`)
- `.agents/skills/tdd/SKILL.md` (Rules of the loop)

**Files:**
- Create: `apps/host/src/modules/design-systems/font-files.ts`
- Create: `apps/host/tests/fixtures/synthetic-font.mjs`
- Create: `apps/host/tests/font-files.test.mjs`
- Change: `apps/host/src/modules/design-systems/brand-files.store.ts` (`upload`, `keptFiles`, `BrandKeptFile`)
- Change: `package.json` (`test:design-systems`: add `apps/host/tests/font-files.test.mjs`)
- Test: `apps/host/tests/pptx-inheritance.test.mjs`
- Change: `e2e/design-system-deck-start.test.mjs` (the font `Brand.otf` of the size test)

**Interfaces:**
- Produces in `font-files.ts`:

```ts
export const VIETNAMESE_LETTERS: readonly number[]
export interface FontFileFacts { readonly vietnameseMissing: number }
export function readFontFile(mediaType: 'font/ttf' | 'font/otf' | 'font/woff2', bytes: Uint8Array): FontFileFacts | null
```

- Add `readonly vietnameseMissing?: number` to `BrandKeptFile`. Only a font file has it. Task 170 uses it for a review warning.

**STOP when:** Task protocol only.

**Forbidden:** check table checksums. Reject a font for missing Vietnamese letters.

## Decisions of this task

`VIETNAMESE_LETTERS` holds 134 code points in this order:

- Upper case: U+00C0 to U+00C3, U+00C8 to U+00CA, U+00CC, U+00CD, U+00D2 to U+00D5, U+00D9, U+00DA, U+00DD.
- Lower case: U+00E0 to U+00E3, U+00E8 to U+00EA, U+00EC, U+00ED, U+00F2 to U+00F5, U+00F9, U+00FA, U+00FD.
- Latin Extended-A and B: U+0102, U+0103, U+0110, U+0111, U+0128, U+0129, U+0168, U+0169, U+01A0, U+01A1, U+01AF, U+01B0.
- Latin Extended Additional: U+1EA0 to U+1EF9.

`readFontFile` returns `null` when one check of the next table that applies to the file fails. It also returns `null` when the read of the structure or the WOFF2 decompression throws. Else it returns `{ vietnameseMissing }`, the count of the code points of `VIETNAMESE_LETTERS` that map to glyph 0 or to no glyph.

| Format | Rule |
| --- | --- |
| SFNT (`font/ttf`, `font/otf`) | The file has 12 bytes or more. The flavor (offset 0) is `0x00010000`, `true` or `OTTO`. `numTables` (offset 4) is 1 to 64. The table records (16 bytes each, from offset 12) fit in the file. Each tag has 4 bytes from 0x20 to 0x7E. Each table has offset + length within the file and an offset at or after the end of the records |
| WOFF2 (`font/woff2`) | The header has 48 bytes. The signature (offset 0) is `wOF2`. The flavor (offset 4) is `0x00010000`, `true` or `OTTO`. `length` (offset 8) is the file length. `numTables` (offset 12) is 1 to 64. The end of the table directory plus `totalCompressedSize` (offset 20) is the file length or less. `brotliDecompressSync` of `node:zlib` on the `totalCompressedSize` bytes after the directory, with `maxOutputLength` set to the sum of the table lengths, gives exactly that sum |
| WOFF2 size | The sum of the table lengths is 64 MiB or less. This is `expandedBytes` of `attachmentLimits`. A small file can state a very large sum, so check it before the decompression |
| Both | The tables `cmap`, `head`, `hhea`, `hmtx`, `maxp` and `name` exist. A flavor `0x00010000` or `true` also has `glyf` and `loca`. The flavor `OTTO` also has `CFF ` or `CFF2`. `head` has 54 bytes or more and the value `0x5F0F3CF5` at offset 12. `cmap` has a subtable of format 4 or 12 for one of the encodings below |

WOFF2 table directory: one flags byte. Bits 0 to 5 are the index of the known tag. The value 63 means that a 4-byte tag follows. Bits 6 and 7 are the transform version. Then `origLength` as `UIntBase128`. `transformLength` (`UIntBase128`) follows when the tag is `glyf` or `loca` with version 0, or another tag with a version other than 0. The length of a table in the stream is `transformLength` when it exists, else `origLength`. The tables follow each other in the stream without padding. The known tags, index 0 to 62: `cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill`. The tags `cvt `, `CFF ` and `SVG ` end with a space.

`cmap` encodings, in this order of preference: (3, 10), (0, 4), (0, 6), (3, 1), (0, 3), (0, 2), (0, 1), (0, 0). Use the first encoding that has a subtable of format 4 or 12.

Glyph of a code point `c`. Format 12: `nGroups` (uint32 at +12), then groups of 12 bytes `startCharCode, endCharCode, startGlyphID` (uint32). The glyph is `startGlyphID + c - startCharCode` in the group that contains `c`, else 0. Format 4: `segCountX2` (uint16 at +6). From +14: `endCode[segCount]`, 2 reserved bytes, `startCode[segCount]`, `idDelta[segCount]` (int16), `idRangeOffset[segCount]`. Find the first segment `i` with `c <= endCode[i]`. When `c < startCode[i]`, the glyph is 0. When `idRangeOffset[i]` is 0, the glyph is `(c + idDelta[i]) & 0xFFFF`. Else read the uint16 `g` at the offset of `idRangeOffset[i]` itself plus `idRangeOffset[i] + 2 * (c - startCode[i])`. The glyph is 0 when `g` is 0, else `(g + idDelta[i]) & 0xFFFF`.

Upload. A font file passes `firstBytesMatch` and then `readFontFile`. `null` gives `ATTACHMENT_UNREADABLE`. Keep `vietnameseMissing` with the kept bytes. `keptFiles` gives it for a font.

- [x] **Step 1: Write the failing tests**

Create `apps/host/tests/fixtures/synthetic-font.mjs`:

```js
// Builds minimal SFNT and WOFF2 font files for the Host tests. Each glyph is empty. Checksums are 0.
import { brotliCompressSync } from 'node:zlib'

const u16 = n => Buffer.from([(n >> 8) & 255, n & 255])
const u32 = n => Buffer.from([(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255])

const base128 = n => {
  const out = [n & 127]
  for (let rest = n >>> 7; rest > 0; rest >>>= 7) out.unshift((rest & 127) | 128)
  return Buffer.from(out)
}

function tables(flavor, codePoints) {
  const sorted = codePoints.toSorted((a, b) => a - b)
  const groups = sorted.map((cp, i) => Buffer.concat([u32(cp), u32(cp), u32(i + 1)]))
  const sub = Buffer.concat([u16(12), u16(0), u32(16 + groups.length * 12), u32(0), u32(groups.length), ...groups])
  const head = Buffer.alloc(54)
  head.writeUInt32BE(0x00010000, 0)
  head.writeUInt32BE(0x5f0f3cf5, 12)
  const result = {
    cmap: Buffer.concat([u16(0), u16(1), u16(3), u16(10), u32(12), sub]),
    head,
    hhea: Buffer.alloc(36),
    hmtx: Buffer.alloc(4),
    maxp: Buffer.concat([u32(0x00005000), u16(sorted.length + 1)]),
    name: Buffer.concat([u16(0), u16(0), u16(6)]),
  }
  if (flavor === 'otf') result['CFF '] = Buffer.from([1, 0, 4, 4])
  else Object.assign(result, { glyf: Buffer.alloc(0), loca: Buffer.alloc((sorted.length + 2) * 2) })
  return Object.entries(result)
}

export function syntheticSfnt({ flavor = 'ttf', codePoints = [0x41], drop = [] } = {}) {
  const entries = tables(flavor, codePoints).filter(([tag]) => !drop.includes(tag))
  let offset = 12 + entries.length * 16
  const records = []
  const data = []
  for (const [tag, bytes] of entries) {
    records.push(Buffer.concat([Buffer.from(tag, 'latin1'), u32(0), u32(offset), u32(bytes.length)]))
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)])
    data.push(padded)
    offset += padded.length
  }
  const version = flavor === 'otf' ? Buffer.from('OTTO', 'latin1') : u32(0x00010000)
  return Buffer.concat([version, u16(entries.length), u16(0), u16(0), u16(0), ...records, ...data])
}

export function syntheticWoff2({ codePoints = [0x41], drop = [], padding = 0 } = {}) {
  const entries = tables('ttf', codePoints).filter(([tag]) => !drop.includes(tag))
  if (padding) entries.push(['DATA', Buffer.alloc(padding)])
  const flags = tag => Buffer.from([63 | (tag === 'glyf' || tag === 'loca' ? 192 : 0)])
  const directory = Buffer.concat(
    entries.map(([tag, bytes]) => Buffer.concat([flags(tag), Buffer.from(tag, 'latin1'), base128(bytes.length)])),
  )
  const stream = brotliCompressSync(Buffer.concat(entries.map(([, bytes]) => bytes)))
  const header = Buffer.alloc(48)
  header.write('wOF2', 0, 'latin1')
  header.writeUInt32BE(0x00010000, 4)
  header.writeUInt32BE(48 + directory.length + stream.length, 8)
  header.writeUInt16BE(entries.length, 12)
  header.writeUInt32BE(stream.length, 20)
  return Buffer.concat([header, directory, stream])
}
```

Create `apps/host/tests/font-files.test.mjs`. Start it with the test comment of the Global Constraints. The sources are the OpenType specification (table directory, `head`, `cmap`) and the W3C WOFF File Format 2.0 Recommendation (header, table directory, known tags):

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { VIETNAMESE_LETTERS, readFontFile } from '../lib/types/modules/design-systems/font-files.js'
import { syntheticSfnt, syntheticWoff2 } from './fixtures/synthetic-font.mjs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

test('the Vietnamese letters are 134 code points', () => {
  assert.equal(VIETNAMESE_LETTERS.length, 134)
  assert.equal(new Set(VIETNAMESE_LETTERS).size, 134)
  assert.ok(VIETNAMESE_LETTERS.includes(0x1ef9) && VIETNAMESE_LETTERS.includes(0x0111))
})

test('a TrueType and an OpenType file with all tables are valid', () => {
  assert.deepEqual(readFontFile('font/ttf', syntheticSfnt()), { vietnameseMissing: 134 })
  assert.deepEqual(readFontFile('font/otf', syntheticSfnt({ flavor: 'otf' })), { vietnameseMissing: 134 })
  const full = syntheticSfnt({ codePoints: [0x41, ...VIETNAMESE_LETTERS] })
  assert.deepEqual(readFontFile('font/ttf', full), { vietnameseMissing: 0 })
})

test('a font without a required table or with a short table directory is not valid', () => {
  assert.equal(readFontFile('font/ttf', syntheticSfnt({ drop: ['cmap'] })), null)
  assert.equal(readFontFile('font/otf', syntheticSfnt({ flavor: 'otf', drop: ['CFF '] })), null)
  assert.equal(readFontFile('font/ttf', syntheticSfnt().subarray(0, 40)), null)
  assert.equal(readFontFile('font/otf', Buffer.from('OTTO')), null)
})

test('a WOFF2 file gives its cmap after decompression', () => {
  assert.deepEqual(readFontFile('font/woff2', syntheticWoff2()), { vietnameseMissing: 134 })
  const full = syntheticWoff2({ codePoints: VIETNAMESE_LETTERS.slice(0, 100) })
  assert.deepEqual(readFontFile('font/woff2', full), { vietnameseMissing: 34 })
  assert.equal(readFontFile('font/woff2', syntheticWoff2({ drop: ['head'] })), null)
  assert.equal(readFontFile('font/woff2', syntheticWoff2().subarray(0, 60)), null)
  assert.equal(readFontFile('font/woff2', syntheticWoff2({ padding: 65 * 1024 * 1024 })), null)
})

test('a real TrueType font with format 4 gives its missing Vietnamese letters', async () => {
  const path = createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf')
  assert.deepEqual(readFontFile('font/ttf', await readFile(path)), { vietnameseMissing: 92 })
})
```

In `e2e/design-system-deck-start.test.mjs`, the size test uploads `Buffer.concat([Buffer.from('OTTO'), Buffer.alloc(300000)])` as `Brand.otf`. Change it to `Buffer.concat([syntheticSfnt({ flavor: 'otf' }), Buffer.alloc(300000)])` and import `syntheticSfnt` from `../apps/host/tests/fixtures/synthetic-font.mjs`. The zero bytes after the tables keep the file size of the test.

In `apps/host/tests/pptx-inheritance.test.mjs`, remove `{ todo }` from `a font file needs more than its first bytes`. Remove the `todo` constant when no test uses it.

- [x] **Step 2: Run the tests and check the failures**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/font-files.test.mjs apps/host/tests/pptx-inheritance.test.mjs`
Expected: FAIL. Exit code 1. The output contains `ERR_MODULE_NOT_FOUND` and `synthetic-font.mjs` or `font-files.js`, because `font-files.test.mjs` stops at its imports. The output also contains `not ok` for `a font file needs more than its first bytes`.

- [x] **Step 3: Implement `readFontFile` and the upload check**

Apply the decisions of this task. Read numbers with `DataView` in big-endian order. Return `null` for each read past the end of a buffer.

- [x] **Step 4: Run the tests and the checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/font-files.test.mjs apps/host/tests/pptx-inheritance.test.mjs apps/host/tests/brand-font-renderer.test.mjs e2e/design-system-asset-cleanup.test.mjs e2e/design-system-deck-start.test.mjs e2e/design-system-files.test.mjs`
Expected: PASS. Exit code 0, `# fail 0` and `# todo 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0, or only failures that obey the suite baseline of the README.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
