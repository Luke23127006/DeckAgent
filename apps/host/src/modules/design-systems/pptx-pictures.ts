import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import type { PptxPicture, PptxShape, PptxSlideFacts, PptxSlideText } from '@deckagent/design'
import { XMLParser } from 'fast-xml-parser'
import { ooxmlParts } from './ooxml-parts.ts'
import { child, declaredThemeLines, hex, isRecord, list, number } from './ooxml-theme.ts'
import { pptxResolver, type PptxResolver } from './pptx-inheritance.ts'

const SLIDE = { part: 'slide', folder: 'ppt/slides', root: 'p:sld' } as const

const PARTS = [
  { part: 'master', folder: 'ppt/slideMasters', file: /^slideMaster(\d+)\.xml$/, root: 'p:sldMaster' },
  { part: 'layout', folder: 'ppt/slideLayouts', file: /^slideLayout(\d+)\.xml$/, root: 'p:sldLayout' },
  SLIDE,
] as const

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: false,
  isArray: name => name === 'p:pic' || name === 'Relationship' || name === 'p:sldId',
})

const styleParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  // The parser gives the raw text of `a:t`, so the space at the end of a run stays. `runText` decodes the text.
  stopNodes: ['*.a:t'],
  isArray: name => name === 'p:sp' || name === 'p:pic' || name === 'a:p' || name === 'a:r',
})

function xmlPart(files: ReadonlyMap<string, Uint8Array>, path: string): unknown {
  const bytes = files.get(path)
  return bytes ? parser.parse(Buffer.from(bytes).toString('utf8')) : undefined
}

function relationships(files: ReadonlyMap<string, Uint8Array>, folder: string, name: string) {
  const rels = xmlPart(files, `${folder}/_rels/${name}.rels`)
  return list(child(rels, 'Relationships', 'Relationship'))
}

function slideTarget(relation: unknown): string | undefined {
  const mode = child(relation, '@_TargetMode')
  const type = child(relation, '@_Type')
  const target = child(relation, '@_Target')
  if (mode !== undefined && mode !== 'Internal') return undefined
  if (typeof type !== 'string' || !type.endsWith('/slide')) return undefined
  if (typeof target !== 'string' || /[\\?#:]/.test(target) || target.includes('\0')) return undefined

  const path = target.startsWith('/') ? posix.normalize(target.slice(1)) : posix.join('ppt', target)
  return posix.dirname(path) === 'ppt/slides' && posix.extname(path) === '.xml' ? path : undefined
}

/** A partial list would assign the wrong position to the slides after a missing or ambiguous reference. */
function slideParts(files: ReadonlyMap<string, Uint8Array>): readonly { name: string; index: number }[] {
  const presentation = xmlPart(files, 'ppt/presentation.xml')
  const slides = list(child(presentation, 'p:presentation', 'p:sldIdLst', 'p:sldId'))
  if (slides.length === 0) return []

  const byId = Map.groupBy(relationships(files, 'ppt', 'presentation.xml'), row => child(row, '@_Id'))
  const slideIds = new Set<string>()
  const paths = new Set<string>()
  for (const slide of slides) {
    const slideId = child(slide, '@_id')
    if (typeof slideId === 'string') {
      if (slideIds.has(slideId)) return []
      slideIds.add(slideId)
    }

    const id = child(slide, '@_r:id')
    if (typeof id !== 'string' || id.trim().length === 0) return []
    const matches = byId.get(id)
    if (matches?.length !== 1) return []
    const path = slideTarget(matches[0])
    if (!path || !files.has(path) || paths.has(path)) return []
    paths.add(path)
  }
  return [...paths].map((path, index) => ({ name: posix.basename(path), index: index + 1 }))
}

function partNames(files: ReadonlyMap<string, Uint8Array>, kind: (typeof PARTS)[number]) {
  if (kind.part === 'slide') return slideParts(files)
  return [...files.keys()]
    .filter(name => posix.dirname(name) === kind.folder)
    .map(name => ({ name: posix.basename(name), index: Number(kind.file.exec(posix.basename(name))?.[1]) }))
    .filter(item => Number.isInteger(item.index))
    .toSorted((a, b) => a.index - b.index)
}

function slideSize(files: ReadonlyMap<string, Uint8Array>) {
  const size = child(xmlPart(files, 'ppt/presentation.xml'), 'p:presentation', 'p:sldSz')
  const width = number(child(size, '@_cx'))
  const height = number(child(size, '@_cy'))
  if (width === undefined || height === undefined || width <= 0 || height <= 0) return undefined
  return { width, height }
}

function targets(files: ReadonlyMap<string, Uint8Array>, folder: string, name: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const item of relationships(files, folder, name)) {
    const id = child(item, '@_Id')
    const target = child(item, '@_Target')
    if (typeof id === 'string' && typeof target === 'string' && child(item, '@_TargetMode') !== 'External')
      map.set(id, target.startsWith('/') ? posix.normalize(target.slice(1)) : posix.join(folder, target))
  }
  return map
}

/** The top-level pictures of one part: the path of their media, and their box as fractions of the slide size. */
function picturesOf(
  files: ReadonlyMap<string, Uint8Array>,
  size: { readonly width: number; readonly height: number },
  kind: (typeof PARTS)[number],
  name: string,
) {
  const tree = child(xmlPart(files, `${kind.folder}/${name}`), kind.root, 'p:cSld', 'p:spTree')
  const rels = targets(files, kind.folder, name)
  return list(child(tree, 'p:pic')).flatMap(picture => {
    const xfrm = child(picture, 'p:spPr', 'a:xfrm')
    const x = number(child(xfrm, 'a:off', '@_x'))
    const y = number(child(xfrm, 'a:off', '@_y'))
    const width = number(child(xfrm, 'a:ext', '@_cx'))
    const height = number(child(xfrm, 'a:ext', '@_cy'))
    const embed = child(picture, 'p:blipFill', 'a:blip', '@_r:embed')
    const path = typeof embed === 'string' ? rels.get(embed) : undefined
    const media = path === undefined ? undefined : files.get(path)
    if (x === undefined || y === undefined || width === undefined || height === undefined || !path || !media) return []
    const box = { x: x / size.width, y: y / size.height, width: width / size.width, height: height / size.height }
    return [{ path, media, box }]
  })
}

/**
 * Reads the top-level pictures of each slide master, slide layout and slide of a PPTX, with the SHA-256 hex of their
 * bytes and their box as fractions of the slide size. A file that cannot be read gives no picture (FR-099.h).
 */
export async function readPptxPictures(bytes: Uint8Array): Promise<readonly PptxPicture[]> {
  try {
    const files = await ooxmlParts(bytes)
    const size = slideSize(files)
    if (!size) return []
    return PARTS.flatMap(kind =>
      partNames(files, kind).flatMap(({ name, index }) =>
        picturesOf(files, size, kind, name).map(({ media, box }) => ({
          hash: createHash('sha256').update(media).digest('hex'),
          part: kind.part,
          index,
          ...box,
        })),
      ),
    )
  } catch {
    return []
  }
}

const SLIDE_IMAGES = 64
const SLIDE_IMAGE_BYTES = 5_242_880
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_HEAD = [0xff, 0xd8, 0xff]

/** A picture of a slide for its slide image. `data` is base64, and the box has fractions of the slide size. */
export interface PptxSlideImage {
  /** The position of the slide in the presentation, from 1. */
  readonly index: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly mediaType: 'image/png' | 'image/jpeg'
  readonly data: string
}

function imageType(bytes: Uint8Array): PptxSlideImage['mediaType'] | null {
  const startsWith = (head: readonly number[]) => head.every((byte, index) => bytes[index] === byte)
  if (bytes.length > SLIDE_IMAGE_BYTES) return null
  return startsWith(PNG_HEAD) ? 'image/png' : startsWith(JPEG_HEAD) ? 'image/jpeg' : null
}

/**
 * The top-level PNG and JPEG pictures of the slides of a PPTX, in presentation order, for the slide images (FR-162).
 * Slides that share a picture share its data. A file that cannot be read gives no picture.
 */
export async function readPptxSlideImages(bytes: Uint8Array): Promise<readonly PptxSlideImage[]> {
  try {
    const files = await ooxmlParts(bytes)
    const size = slideSize(files)
    if (!size) return []
    const encoded = new Map<string, string>()
    const images: PptxSlideImage[] = []
    for (const { name, index } of slideParts(files))
      for (const { path, media, box } of picturesOf(files, size, SLIDE, name)) {
        const mediaType = imageType(media)
        if (!mediaType) continue
        if (images.length >= SLIDE_IMAGES) return images
        const data = encoded.get(path) ?? Buffer.from(media).toString('base64')
        encoded.set(path, data)
        images.push({ index, ...box, mediaType, data })
      }
    return images
  } catch {
    return []
  }
}

/** A slide layout of a sample PPTX: the path of its part, and the positions of its slides from 1. */
export type PptxLayout = { readonly part: string; readonly slides: readonly number[] }

/** Every slide layout of the file in the order of the paths, also a layout without slides. */
function slideLayouts(files: ReadonlyMap<string, Uint8Array>): readonly PptxLayout[] {
  const [, { folder }] = PARTS
  const layouts = new Map<string, number[]>()
  for (const path of [...files.keys()].toSorted())
    if (posix.dirname(path) === folder && posix.extname(path) === '.xml') layouts.set(path, [])
  for (const { name, index } of slideParts(files)) {
    const rows = relationships(files, SLIDE.folder, name).filter(row =>
      String(child(row, '@_Type')).endsWith('/slideLayout'),
    )
    const target = targets(files, SLIDE.folder, name).get(String(child(rows[0], '@_Id')))
    // More than one layout, or a missing part, gives no layout to the slide.
    if (rows.length === 1 && target !== undefined) layouts.get(target)?.push(index)
  }
  return [...layouts].map(([part, slides]) => ({ part, slides }))
}

/** The filled shapes of a sample PPTX and a style summary of its slides, for the reading model (FR-099.i, FR-099.j). */
export interface PptxStyle {
  readonly slideCount: number
  readonly aspectRatio?: number
  readonly shapes: readonly PptxShape[]
  readonly summary: string | null
  /** The facts of each slide, in presentation order (FR-099.k). */
  readonly slides: readonly PptxSlideFacts[]
  readonly layouts?: readonly PptxLayout[]
}

const SUMMARY_ITEMS = 8
const FILL_SHARE = 0.9

const isShapeKind = (value: unknown): value is PptxShape['kind'] =>
  value === 'rect' || value === 'roundRect' || value === 'ellipse'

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

const XML_ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }

/** The text of a raw `a:t` value. One pass decodes each entity, so `&amp;lt;` gives `&lt;`. */
function runText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(lt|gt|quot|apos|amp));/g, (raw, hexCode, code, name) => {
    if (name) return XML_ENTITIES[name] ?? raw
    const point = hexCode ? Number.parseInt(hexCode, 16) : Number(code)
    return point <= 0x10ffff ? String.fromCodePoint(point) : raw
  })
}

/** The text of the runs of a paragraph, joined. */
const paragraphText = (paragraph: unknown) =>
  list(child(paragraph, 'a:r'))
    .map(run => runText(child(run, 'a:t')))
    .join('')

/** The text of each `a:t` of a shape, joined. */
const shapeText = (shape: unknown) =>
  list(child(shape, 'p:txBody', 'a:p'))
    .map(paragraphText)
    .join('')

/**
 * The text box of a shape of a slide: its box, the size and the colour of its first run, and its alignment. The box,
 * the size and the colour come through the layout, the master and the theme (FR-163).
 */
function slideText(
  shape: unknown,
  size: { width: number; height: number },
  path: string,
  resolver: PptxResolver,
): PptxSlideText | undefined {
  const box = resolver.box(path, shape)
  if (!box) return undefined
  const [x, y, width, height] = box
  const paragraphs = list(child(shape, 'p:txBody', 'a:p'))
  const text = paragraphs.map(paragraphText).join(' ').trim()
  const [first] = paragraphs.flatMap(paragraph => list(child(paragraph, 'a:r')).map(run => ({ paragraph, run })))
  if (!first || !text) return undefined
  const { size: sz, colour } = resolver.run(path, shape, first.paragraph, first.run)
  const algn = paragraphs.map(paragraph => child(paragraph, 'a:pPr')).find(isRecord)?.['@_algn']
  return {
    text,
    x: x / size.width,
    y: y / size.height,
    width: width / size.width,
    height: height / size.height,
    size: sz === undefined ? 0 : pxOf(sz, size.width),
    align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left',
    colour,
  }
}

const EMU_PER_POINT = 12700
const STAGE_WIDTH = 1280

/** A run size of `a:rPr@sz` (1/100 pt) in px of the slide of DeckAgent, which is 1280 px wide. */
function pxOf(sz: number, slideWidth: number): number {
  return Math.round(((sz / 100) * EMU_PER_POINT * STAGE_WIDTH) / slideWidth)
}

/**
 * Reads the top-level filled shapes of each master, layout and slide of a sample PPTX, and counts the fonts, the text
 * colours and the shape fills of its slides. The fonts, the sizes and the text colours come through the layout, the
 * master and the theme. The summary starts with the declared theme of the first master (FR-163). A file that cannot be
 * read gives no shape.
 */
export async function readPptxStyle(bytes: Uint8Array): Promise<PptxStyle> {
  const empty: PptxStyle = { slideCount: 0, shapes: [], summary: null, slides: [] }
  try {
    const files = await ooxmlParts(bytes)
    const size = slideSize(files)
    if (!size) return empty
    const shapes: PptxShape[] = []
    const fonts = new Tally()
    const colours = new Tally()
    const fills = new Tally()
    const slides: PptxSlideFacts[] = []
    const resolver = pptxResolver(files)
    for (const kind of PARTS) {
      for (const { name, index } of partNames(files, kind)) {
        const path = `${kind.folder}/${name}`
        const xml = files.get(path)
        if (!xml) continue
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
            texts: list(child(tree, 'p:sp')).flatMap(shape => slideText(shape, size, path, resolver) ?? []),
          })
        for (const shape of list(child(tree, 'p:sp'))) {
          if (kind.part === 'slide')
            for (const paragraph of list(child(shape, 'p:txBody', 'a:p')))
              for (const run of list(child(paragraph, 'a:r'))) {
                const { size: sz, colour, font } = resolver.run(path, shape, paragraph, run)
                if (sz !== undefined) fonts.add(`${font ?? 'unknown font'} ${pxOf(sz, size.width)} px`)
                if (colour && !filled) colours.add(colour)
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
    const theme = resolver.theme()
    const layouts = slideLayouts(files)
    const lines = [
      ...(theme ? declaredThemeLines(theme) : []),
      fonts.line('Fonts by size in px of a slide 1280 px wide, as the count of text runs'),
      colours.line('Text colours, as the count of text runs'),
      fills.line('Shape fill colours, as the count of shapes'),
    ].filter(line => line !== undefined)
    return {
      slideCount: slides.length,
      aspectRatio: size.width / size.height,
      shapes,
      summary: lines.length > 0 ? lines.join('\n') : null,
      slides,
      ...(layouts.length > 0 ? { layouts } : {}),
    }
  } catch {
    return empty
  }
}
