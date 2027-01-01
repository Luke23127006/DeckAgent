import { DesignError } from './contracts.ts'
import type {
  BrandAsset,
  BrandReading,
  BrandSource,
  DesignSystem,
  LogoPlacement,
  NotUsedRule,
  PptxLogoPlacement,
  PptxPicture,
  PptxPictureFile,
  RuleConflict,
  ThemeRole,
  ThemeValueSource,
  ThemeValues,
} from './contracts.ts'

const FONT_ROLES = ['font.heading', 'font.body'] as const
const READING_KEYS = ['theme', 'rules', 'notUsed', 'conflicts', 'fileSources', 'ruleSources']
const SYSTEM_FONT = 'system-ui, sans-serif'
const NAME_LIMIT = 200
// The path of a file in a ZIP file can have 512 characters, and its line numbers come before it.
const LOCATION_LIMIT = 600

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const exactly = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))

const isRole = (theme: ThemeValues, key: string): key is ThemeRole => Object.hasOwn(theme, key)

function invalid(reason: string): never {
  throw new DesignError('DESIGN_READING_INVALID', reason)
}

function trimmed(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return invalid('A text value is missing or empty.')
  return value.trim()
}

function list<T>(value: unknown, item: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) return invalid('A list field is not an array.')
  return value.map(item)
}

function eachRole<T>(pick: (role: ThemeRole) => T): Record<ThemeRole, T> {
  return {
    'color.background': pick('color.background'),
    'color.surface': pick('color.surface'),
    'color.text': pick('color.text'),
    'color.muted': pick('color.muted'),
    'color.accent': pick('color.accent'),
    'color.accent2': pick('color.accent2'),
    'color.accent3': pick('color.accent3'),
    'color.onAccent': pick('color.onAccent'),
    'color.border': pick('color.border'),
    'font.heading': pick('font.heading'),
    'font.body': pick('font.body'),
    'type.display': pick('type.display'),
    'type.heading': pick('type.heading'),
    'type.body': pick('type.body'),
    'type.caption': pick('type.caption'),
    'space.unit': pick('space.unit'),
    'type.lineHeight': pick('type.lineHeight'),
  }
}

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
const SIZES = ['small', 'medium', 'large'] as const

/** A placement of a logo with a known corner and size and no other key, or `undefined`. */
export function validPlacement(value: unknown): LogoPlacement | undefined {
  if (!isRecord(value) || Object.keys(value).length !== 2) return undefined
  const corner = CORNERS.find(item => item === value.corner)
  const size = SIZES.find(item => item === value.size)
  return corner && size ? { corner, size } : undefined
}

function source(value: unknown, files: readonly string[]): BrandSource {
  if (!isRecord(value) || !exactly(value, ['file', 'location']))
    return invalid('A source needs exactly the keys file and location.')
  const file = value.file
  if (typeof file !== 'string' || !files.includes(file))
    return invalid('A source file is not the name of a supplied file: ' + String(file) + '.')
  const location = trimmed(value.location)
  if ([...location].length > LOCATION_LIMIT)
    return invalid('A source location is longer than ' + LOCATION_LIMIT + ' characters.')
  return { file, location }
}

function optionalSource(value: unknown, files: readonly string[]): BrandSource | null {
  return value === null ? null : source(value, files)
}

function readValue(role: ThemeRole, value: unknown): string | number {
  if (role.startsWith('color.')) {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
      return invalid(role + ' needs a colour in the form #RRGGBB.')
    return value.toUpperCase()
  }
  if (role.startsWith('font.')) {
    const font = trimmed(value)
    if ([...font].length > NAME_LIMIT) return invalid(role + ' is longer than ' + NAME_LIMIT + ' characters.')
    return font
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return invalid(role + ' needs a number above 0.')
  return value
}

/** Applies the reading of the brand rules of a user to the theme and the rules of the starting design system. */
export function applyBrandReading(from: DesignSystem, reading: unknown, files: readonly string[]): BrandReading {
  const keys = [...READING_KEYS, ...(isRecord(reading) && Object.hasOwn(reading, 'logo') ? ['logo'] : [])]
  if (!isRecord(reading) || !exactly(reading, keys) || !isRecord(reading.theme) || !isRecord(reading.fileSources))
    return invalid(
      'The reading needs exactly the keys ' + keys.join(', ') + ', with objects for theme and fileSources.',
    )

  const theme: ThemeValues = { ...from.theme }
  const changed = new Set<ThemeRole>()
  const fonts = new Map<ThemeRole, string>()
  for (const [key, entry] of Object.entries(reading.theme)) {
    if (!isRole(from.theme, key)) return invalid(key + ' is not a theme role.')
    const value = readValue(key, entry)
    if (key.startsWith('font.') && value !== SYSTEM_FONT) {
      fonts.set(key, String(value))
      continue
    }
    Object.assign(theme, { [key]: value })
    changed.add(key)
  }

  const fileSources: Partial<Record<ThemeRole, BrandSource>> = {}
  for (const [key, entry] of Object.entries(reading.fileSources)) {
    if (!isRole(from.theme, key) || !Object.hasOwn(reading.theme, key))
      return invalid('fileSources.' + key + ' needs a theme role that has a value in theme.')
    const found = source(entry, files)
    if (changed.has(key)) fileSources[key] = found
  }

  const rules = list(reading.rules, trimmed)
  const ruleSources = list(reading.ruleSources, item => optionalSource(item, files))
  if (ruleSources.length !== rules.length) return invalid('ruleSources needs one item for each rule.')
  const other = list(reading.notUsed, (item): NotUsedRule => {
    if (!isRecord(item) || !exactly(item, ['text', 'reason', 'from']))
      return invalid('Each notUsed item needs exactly the keys text, reason and from.')
    return {
      kind: 'other',
      text: trimmed(item.text),
      reason: trimmed(item.reason),
      from: optionalSource(item.from, files),
    }
  })
  const conflicts = list(reading.conflicts, (item): RuleConflict => {
    const keysOf = 'Each conflict needs the keys subject and values, and it can have the key scope.'
    if (!isRecord(item)) return invalid(keysOf)
    const scoped = Object.hasOwn(item, 'scope')
    if (!exactly(item, scoped ? ['subject', 'values', 'scope'] : ['subject', 'values'])) return invalid(keysOf)
    const values = list(item.values, trimmed)
    if (values.length < 2) return invalid('Each conflict needs two or more values.')
    const scope = scoped ? trimmed(item.scope) : undefined
    if (scope !== undefined && (scope.length > 100 || !scope.isWellFormed()))
      return invalid('A conflict scope is longer than 100 characters.')
    return { subject: trimmed(item.subject), values, ...(scope === undefined ? {} : { scope }) }
  })
  const unusedFonts = FONT_ROLES.flatMap((role): NotUsedRule[] => {
    const value = fonts.get(role)
    return value === undefined ? [] : [{ kind: 'font', role, value }]
  })

  return {
    theme,
    sources: eachRole(
      (role): ThemeValueSource => (changed.has(role) ? (Object.hasOwn(fileSources, role) ? 'file' : 'words') : 'kept'),
    ),
    rules,
    notUsed: [...other, ...unusedFonts],
    conflicts,
    fileSources,
    ruleSources,
    logoPlacementFrom: null,
    logoPlacementFile: null,
  }
}

/** The placement of the logo that a reading gives, with its sentence and the file of the sentence. */
export interface LogoReading {
  readonly placement: LogoPlacement
  readonly quote: string
  /** `null` when the sentence is in the words of the user. */
  readonly from: BrandSource | null
}

/** The placement of the logo that a reading gives, or `null` (FR-099.h). */
export function readLogoPlacement(reading: unknown, files: readonly string[]): LogoReading | null {
  if (!isRecord(reading) || reading.logo === undefined || reading.logo === null) return null
  const logo = reading.logo
  if (!isRecord(logo) || !exactly(logo, ['corner', 'size', 'quote', 'from']))
    return invalid('logo needs exactly the keys corner, size, quote and from.')
  const placement = validPlacement({ corner: logo.corner, size: logo.size })
  if (!placement)
    return invalid('logo needs a corner of ' + CORNERS.join(', ') + ' and a size of ' + SIZES.join(', ') + '.')
  return { placement, quote: trimmed(logo.quote), from: optionalSource(logo.from, files) }
}

/** The font family of a font asset: `da-` and the first 16 hex characters of its hash. */
export function brandFontFamily(asset: BrandAsset): string {
  return `da-${asset.id.slice(3, 19)}`
}

/** The theme value of a font asset. The system font is the fallback (FR-099.f). */
export function brandFontValue(asset: BrandAsset): string {
  return `"${brandFontFamily(asset)}", ${SYSTEM_FONT}`
}

const assetOrder = (asset: BrandAsset) => (asset.kind === 'logo' ? 0 : asset.role === 'font.heading' ? 1 : 2)

/**
 * Adds the logo and font files that the user gave a use to the reading. Each use takes the place of the asset of the
 * same kind and role of the starting design system. Each font sets its theme role (FR-099.e, FR-099.f).
 */
export function withBrandAssets(
  from: DesignSystem,
  reading: BrandReading,
  uses: readonly BrandAsset[],
  logo: { readonly placement: LogoPlacement; readonly from: BrandSource | null } | 'none' | null = null,
): { readonly reading: BrandReading; readonly brandAssets: readonly BrandAsset[] } {
  const slot = (asset: BrandAsset) => asset.role ?? 'logo'
  const replaced = new Set(uses.map(slot))
  const kept = from.brandAssets.find(asset => asset.kind === 'logo')?.placement
  const given = logo === 'none' ? null : logo
  const placement = logo === 'none' ? undefined : (given?.placement ?? kept)
  const placed = (asset: BrandAsset): BrandAsset => {
    if (asset.kind !== 'logo') return asset
    const bare = { id: asset.id, kind: asset.kind, name: asset.name, mediaType: asset.mediaType, role: asset.role }
    return placement ? { ...bare, placement } : bare
  }
  const brandAssets = [...from.brandAssets.filter(asset => !replaced.has(slot(asset))), ...uses]
    .map(placed)
    .toSorted((a, b) => assetOrder(a) - assetOrder(b))
  const hasLogo = brandAssets.some(asset => asset.kind === 'logo')
  const logoPlacementFrom = !hasLogo || !placement ? null : given ? (given.from ? 'file' : 'words') : 'kept'
  const theme: ThemeValues = { ...reading.theme }
  const sources = { ...reading.sources }
  const fileSources = { ...reading.fileSources }
  const fontRoles = new Set<string>()
  for (const asset of uses) {
    if (asset.kind !== 'font' || asset.role === null) continue
    fontRoles.add(asset.role)
    Object.assign(theme, { [asset.role]: brandFontValue(asset) })
    sources[asset.role] = 'file'
    fileSources[asset.role] = { file: asset.name, location: 'font file' }
  }
  return {
    reading: {
      ...reading,
      theme,
      sources,
      fileSources,
      notUsed: reading.notUsed.filter(item => item.kind !== 'font' || !fontRoles.has(item.role)),
      logoPlacementFrom,
      logoPlacementFile: logoPlacementFrom === 'file' ? (given?.from ?? null) : null,
    },
    brandAssets,
  }
}

const PART_ORDER = { master: 0, layout: 1, slide: 2 } as const
const PART_NAME = { master: 'slide master', layout: 'slide layout', slide: 'slide' } as const

const SIZE_HEIGHTS = [
  ['small', 24],
  ['medium', 32],
  ['large', 40],
] as const

function pictureCorner(picture: PptxPicture): LogoPlacement['corner'] | null {
  const x = picture.x + picture.width / 2
  const y = picture.y + picture.height / 2
  const side = x <= 0.25 ? 'left' : x >= 0.75 ? 'right' : null
  const edge = y <= 0.25 ? 'top' : y >= 0.75 ? 'bottom' : null
  return side && edge ? `${edge}-${side}` : null
}

function pictureSize(picture: PptxPicture): LogoPlacement['size'] {
  const height = picture.height * 720
  let best: LogoPlacement['size'] = 'small'
  let distance = Number.POSITIVE_INFINITY
  for (const [size, value] of SIZE_HEIGHTS) {
    const next = Math.abs(height - value)
    if (next < distance) {
      best = size
      distance = next
    }
  }
  return best
}

/** The logo placement in the pictures of sample PPTX files: the pictures with the bytes of the logo (FR-099.h). */
export function logoPlacementFromPictures(files: readonly PptxPictureFile[], logoId: string): PptxLogoPlacement | null {
  const hash = logoId.slice(3)
  const found = files.flatMap(file =>
    file.pictures
      .filter(picture => picture.hash === hash)
      .toSorted((a, b) => PART_ORDER[a.part] - PART_ORDER[b.part] || a.index - b.index)
      .map(picture => ({ file: file.name, picture })),
  )
  const first = found[0]
  if (!first) return null
  const from = { file: first.file, location: `${PART_NAME[first.picture.part]} ${first.picture.index}` }
  const corner = pictureCorner(first.picture)
  if (!corner || found.some(item => pictureCorner(item.picture) !== corner)) return { kind: 'unclear', from }
  return { kind: 'placed', placement: { corner, size: pictureSize(first.picture) }, from }
}

/** Takes away a logo or a font of a proposal. A font role gets the starting value, or the system font (FR-096.f). */
export function removeBrandAsset(
  from: DesignSystem,
  reading: BrandReading,
  brandAssets: readonly BrandAsset[],
  assetId: string,
): { readonly reading: BrandReading; readonly brandAssets: readonly BrandAsset[] } | null {
  const asset = brandAssets.find(item => item.id === assetId)
  if (!asset) return null
  const rest = brandAssets.filter(item => item.id !== assetId)
  if (asset.kind === 'logo' || asset.role === null)
    return { reading: { ...reading, logoPlacementFrom: null, logoPlacementFile: null }, brandAssets: rest }
  const role = asset.role
  const start = from.theme[role]
  const theme: ThemeValues = { ...reading.theme, [role]: start.startsWith('"da-') ? SYSTEM_FONT : start }
  const fileSources = Object.fromEntries(Object.entries(reading.fileSources).filter(([key]) => key !== role))
  return {
    reading: { ...reading, theme, sources: { ...reading.sources, [role]: 'kept' }, fileSources },
    brandAssets: rest,
  }
}

const collapse = (value: string) => value.trim().replace(/\s+/g, ' ').normalize('NFC')

/** Gives the name that the Host saves: trimmed, one space for each run of white space, Unicode NFC (FR-097.f, FR-097.g). */
export function normalizeDesignSystemName(value: unknown): string {
  if (typeof value !== 'string') throw new DesignError('DESIGN_SYSTEM_NAME_INVALID')
  const name = collapse(value)
  const length = [...name].length
  if (length < 1 || length > NAME_LIMIT) throw new DesignError('DESIGN_SYSTEM_NAME_INVALID')
  return name
}

/** Two names are the same name after trim, one space for each run of white space, NFC and lower case (FR-097.f). */
export function sameDesignSystemName(a: string, b: string): boolean {
  return collapse(a).toLowerCase() === collapse(b).toLowerCase()
}
