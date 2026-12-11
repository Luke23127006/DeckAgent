import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import type { PptxPicture, PptxShape, PptxSlideFacts, PptxSlideText } from '@deckagent/design'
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

const styleParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  isArray: name => name === 'p:sp' || name === 'p:pic' || name === 'a:p' || name === 'a:r',
})

/** The parts of one kind (masters, layouts or slides), ordered by the number in the part name. */
function partNames(files: ReadonlyMap<string, Uint8Array>, kind: (typeof PARTS)[number]) {
  return [...files.keys()]
    .filter(name => posix.dirname(name) === kind.folder)
    .map(name => ({ name: posix.basename(name), index: Number(kind.file.exec(posix.basename(name))?.[1]) }))
    .filter(item => Number.isInteger(item.index))
    .toSorted((a, b) => a.index - b.index)
}

function slideSize(files: ReadonlyMap<string, Uint8Array>) {
  const presentation = files.get('ppt/presentation.xml')
  if (!presentation) return undefined
  const size = child(parser.parse(Buffer.from(presentation).toString('utf8')), 'p:presentation', 'p:sldSz')
  const width = number(child(size, '@_cx'))
  const height = number(child(size, '@_cy'))
  return width && height ? { width, height } : undefined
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
    const size = slideSize(files)
    if (!size) return []
    const { width: slideWidth, height: slideHeight } = size
    const pictures: PptxPicture[] = []
    for (const kind of PARTS) {
      for (const { name, index } of partNames(files, kind)) {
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

/** The filled shapes of a sample PPTX and a style summary of its slides, for the reading model (FR-099.i, FR-099.j). */
export interface PptxStyle {
  readonly slideCount: number
  readonly shapes: readonly PptxShape[]
  readonly summary: string | null
  /** The facts of each slide, in the order of the slide parts (FR-099.k). */
  readonly slides: readonly PptxSlideFacts[]
}

const SUMMARY_ITEMS = 8
const FILL_SHARE = 0.9

const isShapeKind = (value: unknown): value is PptxShape['kind'] =>
  value === 'rect' || value === 'roundRect' || value === 'ellipse'

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

/** Counts each key, and keeps the order of the first appearance for equal counts. */
class Tally {
  private readonly counts = new Map<string, number>()

  add(key: string): void {
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1)
  }

  line(label: string): string | undefined {
    const items = [...this.counts].toSorted((a, b) => b[1] - a[1]).slice(0, SUMMARY_ITEMS)
    return items.length > 0 ? `${label}: ${items.map(([key, count]) => `${key}: ${count}`).join('; ')}` : undefined
  }
}

/** The text of each `a:t` of a shape, joined. */
const shapeText = (shape: unknown) =>
  list(child(shape, 'p:txBody', 'a:p'))
    .flatMap(paragraph => list(child(paragraph, 'a:r')).map(run => child(run, 'a:t')))
    .map(value => (typeof value === 'string' || typeof value === 'number' ? String(value) : ''))
    .join('')

const hex = (value: unknown): string | null =>
  typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toUpperCase()}` : null

/** The text box of a shape of a slide: its box, the size of its first sized run, its alignment and colour. */
function slideText(shape: unknown, size: { width: number; height: number }): PptxSlideText | undefined {
  const xfrm = child(shape, 'p:spPr', 'a:xfrm')
  const x = number(child(xfrm, 'a:off', '@_x'))
  const y = number(child(xfrm, 'a:off', '@_y'))
  const width = number(child(xfrm, 'a:ext', '@_cx'))
  const height = number(child(xfrm, 'a:ext', '@_cy'))
  if (x === undefined || y === undefined || width === undefined || height === undefined) return undefined
  const paragraphs = list(child(shape, 'p:txBody', 'a:p'))
  const runs = paragraphs.flatMap(paragraph => list(child(paragraph, 'a:r')))
  const text = paragraphs
    .map(paragraph =>
      list(child(paragraph, 'a:r'))
        .map(run => child(run, 'a:t'))
        .map(value => (typeof value === 'string' || typeof value === 'number' ? String(value) : ''))
        .join(''),
    )
    .join(' ')
    .trim()
  if (runs.length === 0 || !text) return undefined
  const sz = runs.map(run => number(child(run, 'a:rPr', '@_sz'))).find(value => value !== undefined)
  const algn = paragraphs.map(paragraph => child(paragraph, 'a:pPr')).find(isRecord)?.['@_algn']
  return {
    text,
    x: x / size.width,
    y: y / size.height,
    width: width / size.width,
    height: height / size.height,
    size: sz === undefined ? 0 : pxOf(sz, size.width),
    align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left',
    colour: hex(child(runs[0], 'a:rPr', 'a:solidFill', 'a:srgbClr', '@_val')),
  }
}

/**
 * Reads the top-level filled shapes of each master, layout and slide of a sample PPTX, and counts the fonts, the text
 * colours and the shape fills of its slides. The theme part is not read. A file that cannot be read gives no shape.
 */
const EMU_PER_POINT = 12700
const STAGE_WIDTH = 1280

/** A run size of `a:rPr@sz` (1/100 pt) in px of the slide of DeckAgent, which is 1280 px wide. */
function pxOf(sz: number, slideWidth: number): number {
  return Math.round(((sz / 100) * EMU_PER_POINT * STAGE_WIDTH) / slideWidth)
}

export async function readPptxStyle(bytes: Uint8Array): Promise<PptxStyle> {
  const empty: PptxStyle = { slideCount: 0, shapes: [], summary: null, slides: [] }
  try {
    const files = await entries(bytes)
    const size = slideSize(files)
    if (!size) return empty
    const shapes: PptxShape[] = []
    const fonts = new Tally()
    const colours = new Tally()
    const fills = new Tally()
    let slideCount = 0
    const slides: PptxSlideFacts[] = []
    for (const kind of PARTS) {
      for (const { name, index } of partNames(files, kind)) {
        const xml = files.get(`${kind.folder}/${name}`)
        if (!xml) continue
        if (kind.part === 'slide') slideCount += 1
        const cSld = child(styleParser.parse(Buffer.from(xml).toString('utf8')), kind.root, 'p:cSld')
        const tree = child(cSld, 'p:spTree')
        const filled = list(child(tree, 'p:pic')).some(picture => {
          const width = number(child(picture, 'p:spPr', 'a:xfrm', 'a:ext', '@_cx'))
          const height = number(child(picture, 'p:spPr', 'a:xfrm', 'a:ext', '@_cy'))
          return (
            width !== undefined &&
            height !== undefined &&
            width >= FILL_SHARE * size.width &&
            height >= FILL_SHARE * size.height
          )
        })
        if (kind.part === 'slide')
          slides.push({
            background: hex(child(cSld, 'p:bg', 'p:bgPr', 'a:solidFill', 'a:srgbClr', '@_val')),
            picture: filled,
            texts: list(child(tree, 'p:sp')).flatMap(shape => slideText(shape, size) ?? []),
          })
        for (const shape of list(child(tree, 'p:sp'))) {
          if (kind.part === 'slide')
            for (const paragraph of list(child(shape, 'p:txBody', 'a:p')))
              for (const run of list(child(paragraph, 'a:r'))) {
                const sz = number(child(run, 'a:rPr', '@_sz'))
                const font = child(run, 'a:rPr', 'a:latin', '@_typeface')
                if (sz !== undefined)
                  fonts.add(`${typeof font === 'string' ? font : 'theme font'} ${pxOf(sz, size.width)} px`)
                const colour = child(run, 'a:rPr', 'a:solidFill', 'a:srgbClr', '@_val')
                if (typeof colour === 'string' && !filled) colours.add(`#${colour.toUpperCase()}`)
              }
          const xfrm = child(shape, 'p:spPr', 'a:xfrm')
          const x = number(child(xfrm, 'a:off', '@_x'))
          const y = number(child(xfrm, 'a:off', '@_y'))
          const width = number(child(xfrm, 'a:ext', '@_cx'))
          const height = number(child(xfrm, 'a:ext', '@_cy'))
          const prst = child(shape, 'p:spPr', 'a:prstGeom', '@_prst')
          const fill = child(shape, 'p:spPr', 'a:solidFill', 'a:srgbClr', '@_val')
          if (
            x === undefined ||
            y === undefined ||
            width === undefined ||
            height === undefined ||
            !isShapeKind(prst) ||
            typeof fill !== 'string' ||
            !/^[0-9a-f]{6}$/i.test(fill)
          )
            continue
          const item: PptxShape = {
            part: kind.part,
            index,
            kind: prst,
            x: x / size.width,
            y: y / size.height,
            width: width / size.width,
            height: height / size.height,
            fill: `#${fill.toUpperCase()}`,
            text: shapeText(shape).trim() !== '',
          }
          shapes.push(item)
          if (kind.part === 'slide') fills.add(item.fill)
        }
      }
    }
    const lines = [
      fonts.line('Fonts by size in px of a slide 1280 px wide, as the count of text runs'),
      colours.line('Text colours, as the count of text runs'),
      fills.line('Shape fill colours, as the count of shapes'),
    ].filter(line => line !== undefined)
    return { slideCount, shapes, summary: lines.length > 0 ? lines.join('\n') : null, slides }
  } catch {
    return empty
  }
}
