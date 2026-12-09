import { DesignError } from './contracts.ts'
import type {
  BrandReading,
  BrandSource,
  DesignSystem,
  NotUsedRule,
  RuleConflict,
  ThemeRole,
  ThemeValueSource,
  ThemeValues,
} from './contracts.ts'

const FONT_ROLES = ['font.heading', 'font.body'] as const
const SYSTEM_FONT = 'system-ui, sans-serif'
const NAME_LIMIT = 200
const LOCATION_LIMIT = 100

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const exactly = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))

const isRole = (theme: ThemeValues, key: string): key is ThemeRole => Object.hasOwn(theme, key)

function invalid(): never {
  throw new DesignError('DESIGN_READING_INVALID')
}

function trimmed(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return invalid()
  return value.trim()
}

function list<T>(value: unknown, item: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) return invalid()
  return value.map(item)
}

function eachRole<T>(pick: (role: ThemeRole) => T): Record<ThemeRole, T> {
  return {
    'color.background': pick('color.background'),
    'color.surface': pick('color.surface'),
    'color.text': pick('color.text'),
    'color.muted': pick('color.muted'),
    'color.accent': pick('color.accent'),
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

function source(value: unknown, files: readonly string[]): BrandSource {
  if (!isRecord(value) || !exactly(value, ['file', 'location'])) return invalid()
  const file = value.file
  if (typeof file !== 'string' || !files.includes(file)) return invalid()
  const location = trimmed(value.location)
  if ([...location].length > LOCATION_LIMIT) return invalid()
  return { file, location }
}

function optionalSource(value: unknown, files: readonly string[]): BrandSource | null {
  return value === null ? null : source(value, files)
}

function readValue(role: ThemeRole, value: unknown): string | number {
  if (role.startsWith('color.')) {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) return invalid()
    return value.toUpperCase()
  }
  if (role.startsWith('font.')) {
    const font = trimmed(value)
    if ([...font].length > NAME_LIMIT) return invalid()
    return font
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return invalid()
  return value
}

/** Applies the reading of the brand rules of a user to the theme and the rules of the starting design system. */
export function applyBrandReading(from: DesignSystem, reading: unknown, files: readonly string[]): BrandReading {
  if (
    !isRecord(reading) ||
    !exactly(reading, ['theme', 'rules', 'notUsed', 'conflicts', 'fileSources', 'ruleSources']) ||
    !isRecord(reading.theme) ||
    !isRecord(reading.fileSources)
  )
    return invalid()

  const theme: ThemeValues = { ...from.theme }
  const changed = new Set<ThemeRole>()
  const fonts = new Map<ThemeRole, string>()
  for (const [key, entry] of Object.entries(reading.theme)) {
    if (!isRole(from.theme, key)) return invalid()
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
    if (!isRole(from.theme, key) || !Object.hasOwn(reading.theme, key)) return invalid()
    const found = source(entry, files)
    if (changed.has(key)) fileSources[key] = found
  }

  const rules = list(reading.rules, trimmed)
  const ruleSources = list(reading.ruleSources, item => optionalSource(item, files))
  if (ruleSources.length !== rules.length) return invalid()
  const other = list(reading.notUsed, (item): NotUsedRule => {
    if (!isRecord(item) || !exactly(item, ['text', 'reason', 'from'])) return invalid()
    return {
      kind: 'other',
      text: trimmed(item.text),
      reason: trimmed(item.reason),
      from: optionalSource(item.from, files),
    }
  })
  const conflicts = list(reading.conflicts, (item): RuleConflict => {
    if (!isRecord(item) || !exactly(item, ['subject', 'values'])) return invalid()
    const values = list(item.values, trimmed)
    if (values.length < 2) return invalid()
    return { subject: trimmed(item.subject), values }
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
