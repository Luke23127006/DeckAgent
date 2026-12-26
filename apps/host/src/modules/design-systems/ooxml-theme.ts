import { XMLParser } from 'fast-xml-parser'

/** The color slots of an Office theme, in the order of `a:clrScheme`. */
const THEME_SLOTS = [
  'dk1',
  'lt1',
  'dk2',
  'lt2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
] as const

export type ThemeSlot = (typeof THEME_SLOTS)[number]

/** The declared colors (`#RRGGBB`) and Latin fonts of an Office theme, with the names of their schemes. */
export interface OoxmlTheme {
  readonly colorScheme: string
  readonly fontScheme: string
  readonly colors: Readonly<Partial<Record<ThemeSlot, string>>>
  readonly major: string | null
  readonly minor: string | null
}

/** The start of each line that gives the declared theme in a style summary (FR-163). */
export const DECLARED_THEME = { colours: 'Theme colours, declared: ', fonts: 'Theme fonts, declared: ' } as const

const OFFICE_SCHEMES: ReadonlySet<string> = new Set([
  'Office',
  'Office Theme',
  'Office 2007-2010',
  'Office 2013 - 2022',
  'Office 2013 - 2022 Theme',
  'Cambria-Calibri',
])

// The default themes of Office 2007 to 2023. Office 2013 and Office 2016 exchange accent1 and accent5.
const OFFICE_COLORS: Readonly<Record<ThemeSlot, readonly string[]>> = {
  dk1: ['#000000'],
  lt1: ['#FFFFFF'],
  dk2: ['#1F497D', '#44546A', '#0E2841'],
  lt2: ['#EEECE1', '#E7E6E6', '#E8E8E8'],
  accent1: ['#4F81BD', '#5B9BD5', '#4472C4', '#156082'],
  accent2: ['#C0504D', '#ED7D31', '#E97132'],
  accent3: ['#9BBB59', '#A5A5A5', '#196B24'],
  accent4: ['#8064A2', '#FFC000', '#0F9ED5'],
  accent5: ['#4BACC6', '#4472C4', '#5B9BD5', '#A02B93'],
  accent6: ['#F79646', '#70AD47', '#4EA72E'],
  hlink: ['#0000FF', '#0563C1', '#467886'],
  folHlink: ['#800080', '#954F72', '#96607D'],
}

const OFFICE_MAJOR_FONTS: readonly string[] = ['Cambria', 'Calibri', 'Calibri Light', 'Aptos Display']
const OFFICE_MINOR_FONTS: readonly string[] = ['Calibri', 'Aptos']

// The theme of a new presentation in Google Slides. A PPTX export keeps this name when the user changes the colors.
const GOOGLE_SCHEME = 'Simple Light'

const GOOGLE_COLORS: Readonly<Record<ThemeSlot, readonly string[]>> = {
  dk1: ['#000000'],
  lt1: ['#FFFFFF'],
  dk2: ['#595959'],
  lt2: ['#EEEEEE'],
  accent1: ['#4285F4', '#FFAB40'],
  accent2: ['#212121'],
  accent3: ['#78909C'],
  accent4: ['#FFAB40'],
  accent5: ['#0097A7'],
  accent6: ['#EEFF41'],
  hlink: ['#0097A7'],
  folHlink: ['#0097A7'],
}

const GOOGLE_FONTS: readonly string[] = ['Arial']

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The value at a path of keys in a parsed XML part, or undefined. */
export function child(value: unknown, ...path: readonly string[]): unknown {
  let at = value
  for (const key of path) at = isRecord(at) ? at[key] : undefined
  return at
}

export function number(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : undefined
}

export const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

/** The color `#RRGGBB` of an XML value with 6 hex digits, or null. */
export const hex = (value: unknown): string | null =>
  typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toUpperCase()}` : null

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })

const words = (value: unknown) => (typeof value === 'string' ? value : '')

/** Reads the theme part of a PPTX or a DOCX (FR-163). Returns null when the XML is not a theme. */
export function readOoxmlTheme(xml: string): OoxmlTheme | null {
  const theme = child(parser.parse(xml), 'a:theme')
  if (!isRecord(theme)) return null

  const colorScheme = child(theme, 'a:themeElements', 'a:clrScheme')
  const fontScheme = child(theme, 'a:themeElements', 'a:fontScheme')
  const colors: Partial<Record<ThemeSlot, string>> = {}
  for (const slot of THEME_SLOTS) {
    const color = child(colorScheme, `a:${slot}`)
    const value = hex(child(color, 'a:srgbClr', '@_val')) ?? hex(child(color, 'a:sysClr', '@_lastClr'))
    if (value) colors[slot] = value
  }
  const face = (key: string) => words(child(fontScheme, key, 'a:latin', '@_typeface')).trim() || null

  return {
    colorScheme: words(child(colorScheme, '@_name')),
    fontScheme: words(child(fontScheme, '@_name')),
    colors,
    major: face('a:majorFont'),
    minor: face('a:minorFont'),
  }
}

/** The default colors of the program that gives the name to the scheme, or undefined for another name. */
function defaultColors(scheme: string): Readonly<Record<ThemeSlot, readonly string[]>> | undefined {
  if (OFFICE_SCHEMES.has(scheme)) return OFFICE_COLORS
  return scheme === GOOGLE_SCHEME ? GOOGLE_COLORS : undefined
}

/** The theme without the default values of Office or Google Slides in a scheme with a default name (FR-163). */
export function declaredTheme(theme: OoxmlTheme): OoxmlTheme {
  const scheme = theme.colorScheme.trim()
  const defaults = defaultColors(scheme)
  const colors: Partial<Record<ThemeSlot, string>> = {}
  for (const slot of THEME_SLOTS) {
    const value = theme.colors[slot]
    if (value !== undefined && !defaults?.[slot].includes(value)) colors[slot] = value
  }

  // Google Slides also gives the name of Office to its fonts, but Arial in a theme of Office is a choice of the user.
  const hasDefaultFonts = OFFICE_SCHEMES.has(theme.fontScheme.trim())
  const extra = scheme === GOOGLE_SCHEME ? GOOGLE_FONTS : []
  const face = (value: string | null, fonts: readonly string[]) =>
    value !== null && hasDefaultFonts && [...fonts, ...extra].includes(value) ? null : value

  return {
    ...theme,
    colors,
    major: face(theme.major, OFFICE_MAJOR_FONTS),
    minor: face(theme.minor, OFFICE_MINOR_FONTS),
  }
}

/** The style summary lines of the values that a theme declares, colors first. */
export function declaredThemeLines(theme: OoxmlTheme): readonly string[] {
  const { colors, major, minor } = declaredTheme(theme)
  const colours = THEME_SLOTS.flatMap(slot => (colors[slot] === undefined ? [] : [`${slot} ${colors[slot]}`]))
  const fonts = [...(major === null ? [] : [`heading ${major}`]), ...(minor === null ? [] : [`body ${minor}`])]
  return [
    ...(colours.length > 0 ? [DECLARED_THEME.colours + colours.join('; ')] : []),
    ...(fonts.length > 0 ? [DECLARED_THEME.fonts + fonts.join('; ')] : []),
  ]
}
