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
