import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { ooxmlParts } from './ooxml-parts.ts'
import {
  child,
  declaredTheme,
  declaredThemeLines,
  hex,
  isRecord,
  list,
  readOoxmlTheme,
  type OoxmlTheme,
  type ThemeSlot,
} from './ooxml-theme.ts'

const STYLES = 'word/styles.xml'
const THEME = 'word/theme/theme1.xml'
const SETTINGS = 'word/settings.xml'

// The built-in styles of the summary, in its order.
const LABELS = [
  ['title', 'Title'],
  ['heading1', 'Heading 1'],
  ['heading2', 'Heading 2'],
  ['heading3', 'Heading 3'],
  ['normal', 'Normal'],
] as const

// The attribute of `w:clrSchemeMapping` for each page color, and the color of a document without that attribute.
const PAGE_COLORS: Readonly<Record<string, readonly [string, string]>> = {
  background1: ['@_w:bg1', 'light1'],
  text1: ['@_w:t1', 'dark1'],
  background2: ['@_w:bg2', 'light2'],
  text2: ['@_w:t2', 'dark2'],
}

const SLOTS: Readonly<Record<string, ThemeSlot>> = {
  dark1: 'dk1',
  light1: 'lt1',
  dark2: 'dk2',
  light2: 'lt2',
  accent1: 'accent1',
  accent2: 'accent2',
  accent3: 'accent3',
  accent4: 'accent4',
  accent5: 'accent5',
  accent6: 'accent6',
  hyperlink: 'hlink',
  followedHyperlink: 'folHlink',
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  isArray: name => name === 'w:style',
})

/** The XML of a part, or undefined when the part is missing, damaged or has a document type. */
function xmlOf(parts: ReadonlyMap<string, Uint8Array>, path: string): string | undefined {
  const bytes = parts.get(path)
  if (!bytes) return undefined
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return /<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true ? undefined : text
  } catch {
    return undefined
  }
}

const identity = (value: string) => value.replace(/\s+/gu, '').toLowerCase()

/** The paragraph styles by their identity. Word translates the ID of a style, and the name stays English. */
function paragraphStyles(xml: string): ReadonlyMap<string, unknown> {
  const styles = new Map<string, unknown>()
  for (const style of list(child(parser.parse(xml), 'w:styles', 'w:style'))) {
    if (child(style, '@_w:type') !== 'paragraph') continue
    const name = child(style, 'w:name', '@_w:val') ?? child(style, '@_w:styleId')
    if (typeof name === 'string' && !styles.has(identity(name))) styles.set(identity(name), style)
  }
  return styles
}

function fontOf(fonts: unknown, theme: OoxmlTheme | null): string | undefined {
  const reference = child(fonts, '@_w:asciiTheme') ?? child(fonts, '@_w:hAnsiTheme')
  if (reference === 'majorAscii' || reference === 'majorHAnsi') return theme?.major ?? undefined
  if (reference === 'minorAscii' || reference === 'minorHAnsi') return theme?.minor ?? undefined
  if (reference !== undefined) return undefined
  return [child(fonts, '@_w:ascii'), child(fonts, '@_w:hAnsi')]
    .flatMap(value => (typeof value === 'string' ? [value.replace(/\s+/gu, ' ').trim()] : []))
    .find(value => value !== '')
}

function sizeOf(size: unknown): string | undefined {
  const value = child(size, '@_w:val')
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) ? `${Number(value) / 2} pt` : undefined
}

/** The color of a style. A theme color with a tint or a shade is another color, so it gives no value. */
function colourOf(colour: unknown, theme: OoxmlTheme | null, mapping: unknown): string | undefined {
  if (child(colour, '@_w:themeTint') !== undefined || child(colour, '@_w:themeShade') !== undefined) return undefined
  const name = child(colour, '@_w:themeColor')
  if (name === undefined) return hex(child(colour, '@_w:val')) ?? undefined
  if (typeof name !== 'string') return undefined

  const page = PAGE_COLORS[name]
  const resolved = page ? (child(mapping, page[0]) ?? page[1]) : name
  const slot = typeof resolved === 'string' ? SLOTS[resolved] : undefined
  return slot && theme?.colors[slot]
}

/**
 * The declared theme of a DOCX, then the direct font, size and color of its built-in styles (FR-163). Returns null
 * when the file declares nothing. Word writes default sizes, so a style with only a size gives no line. A size is in
 * points of a printed page, and it is not a slide size.
 */
export async function readDocxStyle(bytes: Uint8Array): Promise<string | null> {
  const parts = await ooxmlParts(bytes, name => name === STYLES || name === THEME || name === SETTINGS).catch(
    () => new Map<string, Uint8Array>(),
  )
  const themeXml = xmlOf(parts, THEME)
  const written = themeXml === undefined ? null : readOoxmlTheme(themeXml)
  const theme = written && declaredTheme(written)
  const lines = written ? [...declaredThemeLines(written)] : []

  const stylesXml = xmlOf(parts, STYLES)
  const settingsXml = xmlOf(parts, SETTINGS)
  const mapping = settingsXml && child(parser.parse(settingsXml), 'w:settings', 'w:clrSchemeMapping')
  const styles = paragraphStyles(stylesXml ?? '')
  for (const [key, label] of LABELS) {
    const run = child(styles.get(key), 'w:rPr')
    if (!isRecord(run)) continue
    const font = fontOf(run['w:rFonts'], theme)
    const colour = colourOf(run['w:color'], theme, mapping)
    if (font === undefined && colour === undefined) continue
    const fields = [font, sizeOf(run['w:sz']), colour].filter(field => field !== undefined)
    lines.push(`${label}, declared: ${fields.join(', ')}`)
  }
  return lines.length > 0 ? lines.join('\n') : null
}
