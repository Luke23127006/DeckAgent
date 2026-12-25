import { posix } from 'node:path'
import { XMLParser } from 'fast-xml-parser'
import { child, hex, isRecord, list, number, readOoxmlTheme, type OoxmlTheme } from './ooxml-theme.ts'

/** The text properties of a run after the inheritance. The size is in 1/100 pt, as in `a:rPr@sz`. */
export interface ResolvedRun {
  readonly size: number | undefined
  readonly colour: string | null
  readonly font: string | null
}

/** Resolves the box and the text properties of the shapes of a slide through its layout, master and theme (FR-163). */
export interface PptxResolver {
  /** The box `[x, y, cx, cy]` in EMU, or undefined when no level gives it. */
  box(slidePath: string, shape: unknown): readonly [number, number, number, number] | undefined
  run(slidePath: string, shape: unknown, paragraph: unknown, run: unknown): ResolvedRun
  /** The theme of the first slide master, or null. */
  theme(): OoxmlTheme | null
}

type PlaceholderType = 'title' | 'body' | 'dt' | 'ftr' | 'sldNum' | 'hdr'

interface Placeholder {
  readonly shape: unknown
  /** Null for a type that has no text style in the master, for example a picture. */
  readonly type: PlaceholderType | null
  readonly idx: string | undefined
}

interface Sheet {
  readonly root: unknown
  readonly placeholders: readonly Placeholder[]
}

interface Chain {
  readonly slide: unknown
  readonly layout: Sheet
  readonly master: Sheet
  readonly theme: OoxmlTheme | null
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  isArray: name => name === 'p:sp' || name === 'Relationship' || name === 'p:sldMasterId',
})

const TYPES: Readonly<Record<string, PlaceholderType>> = {
  title: 'title',
  ctrTitle: 'title',
  body: 'body',
  subTitle: 'body',
  obj: 'body',
  dt: 'dt',
  ftr: 'ftr',
  sldNum: 'sldNum',
  hdr: 'hdr',
}

const TEXT_STYLES: Readonly<Record<PlaceholderType, string>> = {
  title: 'p:titleStyle',
  body: 'p:bodyStyle',
  dt: 'p:otherStyle',
  ftr: 'p:otherStyle',
  sldNum: 'p:otherStyle',
  hdr: 'p:otherStyle',
}

// The fill elements of a run. A run has at most one of them.
const FILLS = ['a:solidFill', 'a:noFill', 'a:gradFill', 'a:blipFill', 'a:pattFill', 'a:grpFill'] as const

/** The placeholder of a shape. An empty `<p:ph/>` is a body placeholder, and the parser gives it as an empty text. */
function placeholderOf(shape: unknown): Placeholder | undefined {
  const properties = child(shape, 'p:nvSpPr', 'p:nvPr')
  if (!isRecord(properties) || !Object.hasOwn(properties, 'p:ph')) return undefined
  const type = child(properties, 'p:ph', '@_type')
  const idx = child(properties, 'p:ph', '@_idx')
  return {
    shape,
    type: type === undefined ? 'body' : typeof type === 'string' ? (TYPES[type] ?? null) : null,
    idx: typeof idx === 'string' ? idx : undefined,
  }
}

function boxOf(shape: unknown): readonly [number, number, number, number] | undefined {
  const xfrm = child(shape, 'p:spPr', 'a:xfrm')
  const x = number(child(xfrm, 'a:off', '@_x'))
  const y = number(child(xfrm, 'a:off', '@_y'))
  const cx = number(child(xfrm, 'a:ext', '@_cx'))
  const cy = number(child(xfrm, 'a:ext', '@_cy'))
  return x === undefined || y === undefined || cx === undefined || cy === undefined ? undefined : [x, y, cx, cy]
}

/** The color of a fill element. A color with a child element, for example `a:lumMod`, is another color. */
function colourOf(fill: unknown, chain: Chain): string | null {
  const direct = child(fill, 'a:srgbClr')
  const colour = direct ?? child(fill, 'a:schemeClr')
  if (!isRecord(colour) || Object.keys(colour).some(key => !key.startsWith('@_'))) return null
  if (direct !== undefined) return hex(colour['@_val'])

  const name = colour['@_val']
  if (typeof name !== 'string') return null
  // The map gives the slot of `bg1`, `tx1`, `bg2` and `tx2`. A name that is not in the map is a slot.
  const override = (sheet: unknown) => child(sheet, 'p:clrMapOvr', 'a:overrideClrMapping')
  const map = override(chain.slide) ?? override(chain.layout.root) ?? child(chain.master.root, 'p:clrMap')
  const slot = child(map, `@_${name}`) ?? name
  const value = typeof slot === 'string' ? child(chain.theme?.colors, slot) : undefined
  return typeof value === 'string' ? value : null
}

function fontOf(face: string, theme: OoxmlTheme | null): string | null {
  if (face === '+mj-lt') return theme?.major ?? null
  if (face === '+mn-lt') return theme?.minor ?? null
  return face.startsWith('+') ? null : face
}

/** The font and the color of the style of a shape, in the form of `a:rPr`. */
function fontReference(shape: unknown): unknown {
  const reference = child(shape, 'p:style', 'a:fontRef')
  if (!isRecord(reference)) return undefined
  const idx = reference['@_idx']
  const typeface = idx === 'major' ? '+mj-lt' : idx === 'minor' ? '+mn-lt' : undefined
  return {
    'a:latin': { '@_typeface': typeface },
    ...(Object.keys(reference).some(key => key.startsWith('a:')) && { 'a:solidFill': reference }),
  }
}

/** The first source that defines a property gives its value. A source has the form of `a:rPr`. */
function resolve(sources: readonly unknown[], chain: Chain): ResolvedRun {
  const fill = sources
    .flatMap(source =>
      FILLS.filter(key => isRecord(source) && Object.hasOwn(source, key)).map(key => ({ source, key })),
    )
    .at(0)
  const face = sources
    .map(source => child(source, 'a:latin', '@_typeface'))
    .find(value => typeof value === 'string' && value.trim() !== '')
  return {
    size: sources.map(source => number(child(source, '@_sz'))).find(value => value !== undefined),
    colour: fill?.key === 'a:solidFill' ? colourOf(child(fill.source, 'a:solidFill'), chain) : null,
    font: typeof face === 'string' ? fontOf(face, chain.theme) : null,
  }
}

/** A resolver for the parts of one PPTX. It parses each part one time. */
export function pptxResolver(files: ReadonlyMap<string, Uint8Array>): PptxResolver {
  const parts = new Map<string, unknown>()
  const chains = new Map<string, Chain>()

  const textOf = (path: string) => {
    const bytes = files.get(path)
    return bytes ? Buffer.from(bytes).toString('utf8') : undefined
  }

  const part = (path: string | undefined): unknown => {
    if (path === undefined) return undefined
    if (!parts.has(path)) {
      const xml = textOf(path)
      parts.set(path, xml === undefined ? undefined : parser.parse(xml))
    }
    return parts.get(path)
  }

  /** The path of the first part that a part uses with a matching relationship. */
  const related = (path: string | undefined, matches: (relation: unknown) => boolean): string | undefined => {
    if (path === undefined) return undefined
    const folder = posix.dirname(path)
    const relations = part(`${folder}/_rels/${posix.basename(path)}.rels`)
    const relation = list(child(relations, 'Relationships', 'Relationship')).find(
      item => child(item, '@_TargetMode') !== 'External' && matches(item),
    )
    const target = child(relation, '@_Target')
    if (typeof target !== 'string') return undefined
    return target.startsWith('/') ? posix.normalize(target.slice(1)) : posix.join(folder, target)
  }

  const hasType = (type: string) => (relation: unknown) => {
    const name = child(relation, '@_Type')
    return typeof name === 'string' && name.endsWith(`/${type}`)
  }

  const themeOf = (masterPath: string | undefined): OoxmlTheme | null => {
    const path = related(masterPath, hasType('theme'))
    const xml = path === undefined ? undefined : textOf(path)
    return xml === undefined ? null : readOoxmlTheme(xml)
  }

  const sheet = (path: string | undefined, root: string): Sheet => {
    const element = child(part(path), root)
    return {
      root: element,
      placeholders: list(child(element, 'p:cSld', 'p:spTree', 'p:sp')).flatMap(shape => placeholderOf(shape) ?? []),
    }
  }

  const chainOf = (slidePath: string): Chain => {
    const known = chains.get(slidePath)
    if (known) return known
    const layoutPath = related(slidePath, hasType('slideLayout'))
    const masterPath = related(layoutPath, hasType('slideMaster'))
    const chain: Chain = {
      slide: child(part(slidePath), 'p:sld'),
      layout: sheet(layoutPath, 'p:sldLayout'),
      master: sheet(masterPath, 'p:sldMaster'),
      theme: themeOf(masterPath),
    }
    chains.set(slidePath, chain)
    return chain
  }

  /** The placeholders of the layout and the master that a placeholder of a slide inherits from. */
  const inherited = (chain: Chain, own: Placeholder | undefined) => {
    if (!own?.type) return {}
    // `idx` is 0 when the layout does not give it (ECMA-376, `p:ph`).
    const layout = chain.layout.placeholders.find(item =>
      own.idx === undefined ? item.type === own.type : (item.idx ?? '0') === own.idx,
    )
    const master = layout?.type ? chain.master.placeholders.find(item => item.type === layout.type) : undefined
    return { layout: layout?.shape, master: master?.shape }
  }

  return {
    box(slidePath, shape) {
      const own = boxOf(shape)
      if (own) return own
      const { layout, master } = inherited(chainOf(slidePath), placeholderOf(shape))
      return boxOf(layout) ?? boxOf(master)
    },

    run(slidePath, shape, paragraph, run) {
      const chain = chainOf(slidePath)
      const own = placeholderOf(shape)
      const level = `a:lvl${(number(child(paragraph, 'a:pPr', '@_lvl')) ?? 0) + 1}pPr`
      const listed = (item: unknown) => child(item, 'p:txBody', 'a:lstStyle', level, 'a:defRPr')
      const { layout, master } = inherited(chain, own)
      const shapes = [shape, layout, master]
      const styles = own
        ? own.type && child(chain.master.root, 'p:txStyles', TEXT_STYLES[own.type])
        : child(part('ppt/presentation.xml'), 'p:presentation', 'p:defaultTextStyle')
      // PowerPoint reads each list style before the first font reference.
      const sources = [
        child(run, 'a:rPr'),
        child(paragraph, 'a:pPr', 'a:defRPr'),
        ...shapes.map(listed),
        ...shapes.map(fontReference),
        child(styles, level, 'a:defRPr'),
      ]
      return resolve(sources, chain)
    },

    theme() {
      const presentation = 'ppt/presentation.xml'
      const [master] = list(child(part(presentation), 'p:presentation', 'p:sldMasterIdLst', 'p:sldMasterId'))
      const id = child(master, '@_r:id')
      return typeof id === 'string' ? themeOf(related(presentation, item => child(item, '@_Id') === id)) : null
    },
  }
}
