import { brotliDecompressSync } from 'node:zlib'

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

const LATIN_1_UPPER = [
  ...range(0xc0, 0xc3),
  ...range(0xc8, 0xca),
  ...range(0xcc, 0xcd),
  ...range(0xd2, 0xd5),
  ...range(0xd9, 0xda),
  0xdd,
]

/** The code points of the Vietnamese letters that are not in ASCII, in both cases. */
export const VIETNAMESE_LETTERS: readonly number[] = [
  ...LATIN_1_UPPER,
  ...LATIN_1_UPPER.map(code => code + 0x20),
  ...range(0x102, 0x103),
  ...range(0x110, 0x111),
  ...range(0x128, 0x129),
  ...range(0x168, 0x169),
  ...range(0x1a0, 0x1a1),
  ...range(0x1af, 0x1b0),
  ...range(0x1ea0, 0x1ef9),
]

export interface FontFileFacts {
  /** The count of the Vietnamese letters that have no glyph in the font. */
  readonly vietnameseMissing: number
}

interface FontTables {
  readonly flavor: number
  readonly tables: ReadonlyMap<string, DataView>
}

const OPEN_TYPE = 0x4f54544f
const FLAVORS: ReadonlySet<number> = new Set([0x00010000, 0x74727565, OPEN_TYPE])
const WOFF2 = 0x774f4632
const TABLE_LIMIT = 64
// The limit of the expanded bytes of an attachment. A small WOFF2 file can state a very large size.
const EXPANDED_LIMIT = 64 * 1024 * 1024
const HEAD_BYTES = 54
const HEAD_MAGIC = 0x5f0f3cf5

const REQUIRED = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name']

// The known table tags of WOFF2, in the order of their index. A tag has four characters.
const KNOWN_TAGS = (
  'cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT ' +
  'VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG sbix acnt avar bdat bloc bsln cvar ' +
  'fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map(tag => tag.padEnd(4))

// The platform and the encoding of a Unicode character map, in the order of preference.
const ENCODINGS = [
  [3, 10],
  [0, 4],
  [0, 6],
  [3, 1],
  [0, 3],
  [0, 2],
  [0, 1],
  [0, 0],
] as const

/** A part of a view. It throws a RangeError when the part is not in the view, as each read of a DataView does. */
function part(view: DataView, offset: number, length = view.byteLength - offset): DataView {
  if (offset + length > view.byteLength) throw new RangeError('The part is not in the font file.')
  return new DataView(view.buffer, view.byteOffset + offset, length)
}

function tagAt(view: DataView, offset: number): string | null {
  const codes = range(offset, offset + 3).map(at => view.getUint8(at))
  return codes.every(code => code >= 0x20 && code <= 0x7e) ? String.fromCharCode(...codes) : null
}

function sfntTables(file: DataView): FontTables | null {
  const count = file.getUint16(4)
  const end = 12 + count * 16
  if (count < 1 || count > TABLE_LIMIT) return null

  const tables = new Map<string, DataView>()
  for (let at = 12; at < end; at += 16) {
    const tag = tagAt(file, at)
    const offset = file.getUint32(at + 8)
    if (tag === null || offset < end) return null
    tables.set(tag, part(file, offset, file.getUint32(at + 12)))
  }
  return { flavor: file.getUint32(0), tables }
}

function woff2Tables(file: DataView): FontTables | null {
  const count = file.getUint16(12)
  const compressed = file.getUint32(20)
  if (file.getUint32(0) !== WOFF2 || file.getUint32(8) !== file.byteLength) return null
  if (count < 1 || count > TABLE_LIMIT) return null

  let at = 48
  const base128 = () => {
    let value = 0
    for (let index = 0; index < 5; index++) {
      const byte = file.getUint8(at++)
      value = value * 128 + (byte & 127)
      if (byte < 128) return value
    }
    throw new RangeError('The number has more than five bytes.')
  }
  const entries: { readonly tag: string; readonly length: number }[] = []
  for (let index = 0; index < count; index++) {
    const flags = file.getUint8(at++)
    let tag = KNOWN_TAGS[flags & 63] ?? null
    if ((flags & 63) === 63) {
      tag = tagAt(file, at)
      at += 4
    }
    if (tag === null) return null
    // The version 0 of `glyf` and `loca` is a transform. For another table, it is the original table.
    const version = flags >> 6
    const original = base128()
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0
    entries.push({ tag, length: transformed ? base128() : original })
  }

  const size = entries.reduce((sum, entry) => sum + entry.length, 0)
  if (size > EXPANDED_LIMIT) return null
  const stream = brotliDecompressSync(part(file, at, compressed), { maxOutputLength: size })
  if (stream.byteLength !== size) return null

  const data = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  const tables = new Map<string, DataView>()
  let offset = 0
  for (const { tag, length } of entries) {
    tables.set(tag, part(data, offset, length))
    offset += length
  }
  return { flavor: file.getUint32(4), tables }
}

/** The glyph of a code point in a segment map (format 4), or 0. */
function segmentGlyph(map: DataView, code: number): number {
  const size = map.getUint16(6)
  const starts = 16 + size
  for (let at = 0; at < size; at += 2) {
    if (code > map.getUint16(14 + at)) continue
    const start = map.getUint16(starts + at)
    if (code < start) return 0
    const delta = map.getInt16(starts + size + at)
    const rangeAt = starts + 2 * size + at
    const rangeOffset = map.getUint16(rangeAt)
    if (rangeOffset === 0) return (code + delta) & 0xffff
    const glyph = map.getUint16(rangeAt + rangeOffset + 2 * (code - start))
    return glyph === 0 ? 0 : (glyph + delta) & 0xffff
  }
  return 0
}

/** The glyph of a code point in a group map (format 12), or 0. */
function groupGlyph(map: DataView, code: number): number {
  const count = map.getUint32(12)
  for (let index = 0; index < count; index++) {
    const at = 16 + index * 12
    const start = map.getUint32(at)
    if (code >= start && code <= map.getUint32(at + 4)) return map.getUint32(at + 8) + code - start
  }
  return 0
}

/** The glyph function of the preferred Unicode character map, or null when the font has none. */
function glyphs(cmap: DataView): ((code: number) => number) | null {
  const records = Array.from({ length: cmap.getUint16(2) }, (_, index) => ({
    platform: cmap.getUint16(4 + index * 8),
    encoding: cmap.getUint16(6 + index * 8),
    offset: cmap.getUint32(8 + index * 8),
  }))
  for (const [platform, encoding] of ENCODINGS) {
    const record = records.find(item => item.platform === platform && item.encoding === encoding)
    if (!record) continue
    const map = part(cmap, record.offset)
    const format = map.getUint16(0)
    if (format === 12) return code => groupGlyph(map, code)
    if (format === 4) return code => segmentGlyph(map, code)
  }
  return null
}

function facts({ flavor, tables }: FontTables): FontFileFacts | null {
  const outlines =
    flavor === OPEN_TYPE ? tables.has('CFF ') || tables.has('CFF2') : tables.has('glyf') && tables.has('loca')
  if (!FLAVORS.has(flavor) || !outlines || !REQUIRED.every(tag => tables.has(tag))) return null

  const head = tables.get('head')
  const cmap = tables.get('cmap')
  if (!head || !cmap || head.byteLength < HEAD_BYTES || head.getUint32(12) !== HEAD_MAGIC) return null
  const glyph = glyphs(cmap)
  return glyph && { vietnameseMissing: VIETNAMESE_LETTERS.filter(code => glyph(code) === 0).length }
}

/**
 * Reads the table directory and the character map of a font file. Returns null when the file is not a complete font
 * (FR-099.e). The function does not check the checksums or the outlines.
 */
export function readFontFile(
  mediaType: 'font/ttf' | 'font/otf' | 'font/woff2',
  bytes: Uint8Array,
): FontFileFacts | null {
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    const font = mediaType === 'font/woff2' ? woff2Tables(file) : sfntTables(file)
    return font && facts(font)
  } catch {
    return null
  }
}
