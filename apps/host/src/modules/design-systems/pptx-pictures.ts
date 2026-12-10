import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import type { PptxPicture } from '@deckagent/design'
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js'
import { XMLParser } from 'fast-xml-parser'

const ENTRY_LIMIT = 2000

const PARTS = [
  { part: 'master', folder: 'ppt/slideMasters', file: /^slideMaster(\d+)\.xml$/, root: 'p:sldMaster' },
  { part: 'layout', folder: 'ppt/slideLayouts', file: /^slideLayout(\d+)\.xml$/, root: 'p:sldLayout' },
  { part: 'slide', folder: 'ppt/slides', file: /^slide(\d+)\.xml$/, root: 'p:sld' },
] as const

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: name => name === 'p:pic' || name === 'Relationship',
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function child(value: unknown, ...path: readonly string[]): unknown {
  let at = value
  for (const key of path) at = isRecord(at) ? at[key] : undefined
  return at
}

function number(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : undefined
}

async function entries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false })
  try {
    const files = new Map<string, Uint8Array>()
    const list = await reader.getEntries()
    if (list.length > ENTRY_LIMIT) return files
    for (const entry of list) {
      if (entry.directory) continue
      files.set(entry.filename, await entry.getData(new Uint8ArrayWriter()))
    }
    return files
  } finally {
    await reader.close()
  }
}

function targets(files: ReadonlyMap<string, Uint8Array>, folder: string, name: string): Map<string, string> {
  const rels = files.get(`${folder}/_rels/${name}.rels`)
  const map = new Map<string, string>()
  if (!rels) return map
  const list = child(parser.parse(Buffer.from(rels).toString('utf8')), 'Relationships', 'Relationship')
  for (const item of Array.isArray(list) ? list : []) {
    const id = child(item, '@_Id')
    const target = child(item, '@_Target')
    if (typeof id === 'string' && typeof target === 'string' && child(item, '@_TargetMode') !== 'External')
      map.set(id, posix.normalize(posix.join(folder, target)))
  }
  return map
}

/**
 * Reads the top-level pictures of each slide master, slide layout and slide of a PPTX, with the SHA-256 hex of their
 * bytes and their box as fractions of the slide size. A file that cannot be read gives no picture (FR-099.h).
 */
export async function readPptxPictures(bytes: Uint8Array): Promise<readonly PptxPicture[]> {
  try {
    const files = await entries(bytes)
    const presentation = files.get('ppt/presentation.xml')
    if (!presentation) return []
    const size = child(parser.parse(Buffer.from(presentation).toString('utf8')), 'p:presentation', 'p:sldSz')
    const slideWidth = number(child(size, '@_cx'))
    const slideHeight = number(child(size, '@_cy'))
    if (!slideWidth || !slideHeight) return []
    const pictures: PptxPicture[] = []
    for (const kind of PARTS) {
      const names = [...files.keys()]
        .filter(name => posix.dirname(name) === kind.folder)
        .map(name => ({ name: posix.basename(name), index: Number(kind.file.exec(posix.basename(name))?.[1]) }))
        .filter(item => Number.isInteger(item.index))
        .toSorted((a, b) => a.index - b.index)
      for (const { name, index } of names) {
        const xml = files.get(`${kind.folder}/${name}`)
        if (!xml) continue
        const list = child(parser.parse(Buffer.from(xml).toString('utf8')), kind.root, 'p:cSld', 'p:spTree', 'p:pic')
        const rels = targets(files, kind.folder, name)
        for (const picture of Array.isArray(list) ? list : []) {
          const xfrm = child(picture, 'p:spPr', 'a:xfrm')
          const x = number(child(xfrm, 'a:off', '@_x'))
          const y = number(child(xfrm, 'a:off', '@_y'))
          const width = number(child(xfrm, 'a:ext', '@_cx'))
          const height = number(child(xfrm, 'a:ext', '@_cy'))
          const embed = child(picture, 'p:blipFill', 'a:blip', '@_r:embed')
          const media = typeof embed === 'string' ? files.get(rels.get(embed) ?? '') : undefined
          if (x === undefined || y === undefined || width === undefined || height === undefined || !media) continue
          pictures.push({
            hash: createHash('sha256').update(media).digest('hex'),
            part: kind.part,
            index,
            x: x / slideWidth,
            y: y / slideHeight,
            width: width / slideWidth,
            height: height / slideHeight,
          })
        }
      }
    }
    return pictures
  } catch {
    return []
  }
}
