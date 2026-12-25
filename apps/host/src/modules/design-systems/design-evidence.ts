import type { BrandReading, BrandSource, DesignSystem, ThemeRole, readLogoPlacement } from '@deckagent/design'
import type { DesignImportReport, DesignSystemProposal, DesignSystemThemeRole } from '@deckagent/host-contracts'
import type { BrandTextFile } from './brand-files.store.ts'
import { namedRoles, type DesignInstruction } from './design-instructions.ts'

// A complete hex color. A longer hex string or a word after it is not the same token.
const HEX = /(?<![\p{L}\p{N}#])#[0-9a-f]{6}(?![\p{L}\p{N}])/giu
// A signed integer or decimal number with an optional `px` unit. A number inside an identifier, as in `gpt-4` or
// `h1`, a number in a hex token, and a percentage are not literals.
const NUMBER = /(?<![\p{L}\p{N}#.,_]|[\p{L}\p{N}_][+-])[+-]?\d+(?:[.,]\d+)?(?:\s*px)?(?![\p{L}\p{N}%]|[.,]\d)/giu

const normalize = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').trim()

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

/**
 * True when the text has the literal as a complete token (FR-163). A hex color compares without case. A number
 * compares by its value, with an optional `px` unit. A font compares as a complete name without case.
 */
export function containsLiteral(text: string, value: string | number): boolean {
  const words = normalize(text)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return false
    return [...words.matchAll(NUMBER)].some(
      match => Number(match[0].replace(/\s*px$/iu, '').replace(',', '.')) === value,
    )
  }
  const literal = normalize(value)
  if (!literal) return false
  if (/^#[0-9a-f]{6}$/iu.test(literal))
    return [...words.matchAll(HEX)].some(match => match[0].toUpperCase() === literal.toUpperCase())
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(literal)}(?![\\p{L}\\p{N}])`, 'iu').test(words)
}

const same = (a: string | number | null, b: string | number) =>
  a !== null &&
  (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) : a.toUpperCase() === b.toUpperCase())

const roles = (theme: BrandReading['theme']) => Object.keys(theme) as ThemeRole[]

/**
 * The reading with the source of each theme value from the evidence that the Host can check (FR-163, FR-170). A user
 * instruction for the role and the value gives `words`. A file citation gives `file`. A literal in the words of this
 * turn gives `words` when no ban or other role takes it. Another changed value is `inferred`. An omitted role, or
 * the base value without evidence, keeps the base value with the source `kept`. A label of the model is no evidence.
 */
export function attributeTheme(
  base: DesignSystem,
  reading: BrandReading,
  words: string,
  active: readonly DesignInstruction[],
): BrandReading {
  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  const notUsed = [...reading.notUsed]
  for (const role of roles(theme)) {
    const value = theme[role]
    const restore = () => {
      Object.assign(theme, { [role]: base.theme[role] })
      sources[role] = 'kept'
      delete fileSources[role]
    }
    if (sources[role] === 'kept') {
      restore()
      continue
    }
    const requested = active.some(
      item =>
        item.scope === 'all' &&
        item.subject === role &&
        (item.operator === 'set' || item.operator === 'require') &&
        same(item.value, value),
    )
    const cite = fileSources[role]
    if (requested) {
      sources[role] = 'words'
      // The words of the user take precedence. The file citation stays only in notUsed.
      if (cite) notUsed.push({ kind: 'other', text: String(value), reason: 'Replaced by your rules.', from: cite })
      delete fileSources[role]
      continue
    }
    if (cite) {
      sources[role] = 'file'
      continue
    }
    const banned = active.some(item => item.operator === 'forbid' && same(item.value, value))
    // Only a record for another theme role binds the value. A layout limit, as "No more than 18 cards", binds no role.
    const bound = active.some(
      item =>
        item.operator !== 'forbid' &&
        item.subject !== role &&
        Object.hasOwn(theme, item.subject) &&
        same(item.value, value),
    )

    if (containsLiteral(words, value) && !banned && !bound) sources[role] = 'words'
    else if (value === base.theme[role]) restore()
    else sources[role] = 'inferred'
  }
  return { ...reading, theme, sources, fileSources, notUsed }
}

/**
 * The reading with the file value of a prior reading for each role that the model changed without evidence (Step 3
 * of FR-170). The words of this turn must not name the role, and no active record can forbid the prior value. The
 * role gets the source `kept`, so that `retainEvidence` restores the file source of the prior reading.
 */
export function keepFileEvidence(
  prior: BrandReading,
  reading: BrandReading,
  active: readonly DesignInstruction[],
  words: string,
): BrandReading {
  const theme = { ...reading.theme },
    sources = { ...reading.sources }
  const named = namedRoles(words)
  for (const role of roles(theme)) {
    if (sources[role] !== 'inferred' || prior.sources[role] !== 'file' || named.has(role)) continue
    const value = prior.theme[role]
    if (active.some(item => item.operator === 'forbid' && same(item.value, value))) continue
    Object.assign(theme, { [role]: value })
    sources[role] = 'kept'
  }
  return { ...reading, theme, sources }
}

/** The method of a value with a file citation: a declared or an observed style, an image, or the text of the file. */
function fileMethod(cite: BrandSource | undefined): string {
  if (cite === undefined) return 'file.text'
  const type = cite.file.slice(cite.file.lastIndexOf('.') + 1).toLowerCase()
  if (cite.location === 'style summary')
    return type === 'docx' ? 'docx.declared' : type === 'pdf' ? 'pdf.summary' : 'pptx.summary'
  // The text of a PDF page has the label `p. N`, and its image has `page N`.
  return cite.location === 'reference image' || (type === 'pdf' && /^page \d+$/.test(cite.location))
    ? 'image.pixel'
    : 'file.text'
}

/**
 * The method that gives each theme value of a proposal (FR-168). A direct edit is `user.edit`. A font file is
 * `user.selection` or `file.assignment`. A literal of the user is `user.words`. A value of the model is
 * `model.inference`, and a kept value is `base`. `fileMethod` gives the method of a file citation.
 */
export function themeMethods(
  p: DesignSystemProposal,
  edited: readonly string[],
): Partial<Record<DesignSystemThemeRole, string>> {
  const methods: Partial<Record<DesignSystemThemeRole, string>> = {}
  for (const role of Object.keys(p.sources) as DesignSystemThemeRole[]) {
    const source = p.sources[role]
    const cite = p.fileSources[role]
    methods[role] = edited.includes(role)
      ? 'user.edit'
      : cite?.location === 'font file'
        ? source === 'words'
          ? 'user.selection'
          : 'file.assignment'
        : source === 'words'
          ? 'user.words'
          : source === 'file'
            ? fileMethod(cite)
            : source === 'inferred'
              ? 'model.inference'
              : 'base'
  }
  return methods
}

/** An image that the model got in this run: its file and label, and its PNG with exact colors in base64. */
export type VisualPart = { from: BrandSource; png: string }

const REJECTED_REASON = 'The cited location does not contain this value.'

// A size before `px` in a style summary. A number without `px` in a summary is a count, not a size.
const PIXELS = /(?<![\p{L}\p{N}#.,_]|[\p{L}\p{N}_][+-])([+-]?\d+(?:[.,]\d+)?)\s*px(?![\p{L}\p{N}])/giu

/** The one item with the key, or null when no item or more than one item has it. */
function single<T>(items: readonly T[], key: (item: T) => boolean): T | null {
  const found = items.filter(key)
  return found.length === 1 ? (found[0] ?? null) : null
}

/**
 * The texts of the delivered fragments at the location, each one alone. The reading input can give one file in more
 * than one entry, and a label in more than one fragment, so the Host never joins two fragments.
 */
function fragments(parts: readonly BrandTextFile[], from: BrandSource): string[] {
  return parts.flatMap(file =>
    file.name === from.file ? file.parts.filter(part => part.label === from.location).map(part => part.text) : [],
  )
}

/** True when the text of a fragment has the value. A style summary gives only colors and sizes before `px`. */
function fragmentHas(text: string, label: string, value: string | number) {
  if (label !== 'style summary') return containsLiteral(text, value)
  if (typeof value === 'number')
    return [...normalize(text).matchAll(PIXELS)].some(match => Number((match[1] ?? '').replace(',', '.')) === value)
  return /^#[0-9a-f]{6}$/iu.test(value) && containsLiteral(text, value)
}

/** True when the PNG has an opaque pixel with the exact RGB bytes of the color. */
async function pixelHas(png: string, color: string, decoded: Map<string, Promise<Buffer | null>>) {
  if (!decoded.has(png))
    decoded.set(
      png,
      import('sharp').then(
        ({ default: sharp }) => sharp(Buffer.from(png, 'base64')).ensureAlpha().raw().toBuffer(),
        () => null,
      ),
    )
  const pixels = await decoded.get(png)?.catch(() => null)
  if (!pixels) return false
  const [r, g, b] = [1, 3, 5].map(at => Number.parseInt(color.slice(at, at + 2), 16))
  for (let at = 0; at + 3 < pixels.length; at += 4)
    if (pixels[at] === r && pixels[at + 1] === g && pixels[at + 2] === b && pixels[at + 3] === 255) return true
  return false
}

/**
 * The reading with only the cited theme values that the Host finds at the cited location (FR-163, FR-168). A text
 * fragment must have the complete literal, and an image must have an opaque pixel with the exact color. A value that
 * fails the check takes the base value with the source `kept`, and its claim goes to `notUsed`. The Host never looks
 * for the value at another location, and a font citation of the model is never evidence.
 */
export async function checkCitations(
  base: DesignSystem,
  reading: BrandReading,
  parts: readonly BrandTextFile[],
  visuals: readonly VisualPart[],
): Promise<BrandReading> {
  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  const notUsed = [...reading.notUsed]
  const decoded = new Map<string, Promise<Buffer | null>>()
  const reject = (role: ThemeRole) => {
    Object.assign(theme, { [role]: base.theme[role] })
    sources[role] = 'kept'
    delete fileSources[role]
    notUsed.push({ kind: 'other', text: role, reason: REJECTED_REASON, from: null })
  }
  for (const role of roles(theme)) {
    const cite = fileSources[role]
    if (!cite) continue
    const value = theme[role]
    if (role.startsWith('font.')) {
      reject(role)
      continue
    }
    // The first row of FR-168 that applies: a fragment with the literal, then an image with the exact color.
    if (fragments(parts, cite).some(text => fragmentHas(text, cite.location, value))) continue
    const image =
      role.startsWith('color.') && typeof value === 'string'
        ? single(visuals, item => item.from.file === cite.file && item.from.location === cite.location)
        : null
    if (image && typeof value === 'string' && (await pixelHas(image.png, value, decoded))) continue
    reject(role)
  }
  return { ...reading, theme, sources, fileSources, notUsed }
}

const LOGO_NEGATIVE = new Set([
  'not',
  'no',
  'never',
  'without',
  'avoid',
  "don't",
  'dont',
  'don\u2019t',
  'kh\u00f4ng',
  '\u0111\u1eebng',
])

const LOGO_PIXELS: Readonly<Record<string, number>> = { small: 24, medium: 32, large: 40 }

/** A pattern for the words as a whole phrase of a lower-case text. */
const phrase = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'u')

/** True when one affirmative clause of the text names the logo, the corner and the size of the placement. */
function statesPlacement(text: string, placement: { readonly corner: string; readonly size: string }) {
  const [vertical = '', horizontal = ''] = placement.corner.split('-')
  // Only a hyphen or white space can come between the two corner words.
  const corner = phrase(`${vertical}(?:-|\\s+)${horizontal}`)
  const size = phrase(`${placement.size}|${LOGO_PIXELS[placement.size] ?? 0}\\s*px`)
  return text.split(/[.!?;\n\r]+/u).some(clause => {
    const lower = normalize(clause).toLowerCase()
    const tokens = Array.from(lower.matchAll(/[\p{L}\p{N}'\u2019]+/gu), match => match[0])
    if (!tokens.includes('logo') || tokens.some(token => LOGO_NEGATIVE.has(token))) return false
    return corner.test(lower) && size.test(lower)
  })
}

/**
 * The logo placement of the reading when its source states it (FR-099.h, FR-099.i). A placement without a file
 * needs the words of the user. A placement from a file needs one delivered fragment at its location. One text must
 * have one affirmative clause with `logo`, both corner words in order and the size. Otherwise the placement is null.
 */
export function checkedLogo(
  logo: ReturnType<typeof readLogoPlacement>,
  words: string,
  parts: readonly BrandTextFile[],
): ReturnType<typeof readLogoPlacement> {
  if (!logo) return null
  const texts = logo.from ? fragments(parts, logo.from) : [words]
  return texts.some(text => statesPlacement(text, logo.placement)) ? logo : null
}

/** True when two theme values are one value. A color compares in upper case, and another value exactly. */
export function sameThemeValue(a: string | number | undefined, b: string | number | undefined): boolean {
  return typeof a === 'string' && typeof b === 'string' ? a.toUpperCase() === b.toUpperCase() : a === b
}

/** The index of the occurrence `count` of the item in the list, from 0, or -1. */
function occurrence(list: readonly string[], item: string, count: number) {
  let seen = 0
  for (const [at, value] of list.entries()) {
    if (value !== item) continue
    if (seen === count) return at
    seen += 1
  }
  return -1
}

/**
 * The first reading of a saved design system with the evidence of its import report for each value that did not
 * change (FR-097.d, FR-168). A changed value keeps only the current evidence. A font file that this setup assigns
 * is a new selection, so it keeps the current evidence. A rule keeps the source of the same rule text at the same
 * occurrence. The Host does not check a saved citation against the files of this setup.
 */
export function inheritEvidence(
  from: DesignSystem,
  report: DesignImportReport | null,
  reading: BrandReading,
): BrandReading {
  if (!report) return reading
  const sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  for (const role of roles(reading.theme)) {
    const prior = report.sources[role]
    if (!prior || !sameThemeValue(reading.theme[role], from.theme[role])) continue
    if (reading.fileSources[role]?.location === 'font file') continue
    sources[role] = prior
    const cite = report.fileSources[role]
    if (cite) fileSources[role] = { file: cite.file, location: cite.location }
    else delete fileSources[role]
  }
  const counts = new Map<string, number>()
  const ruleSources = reading.rules.map((rule, at) => {
    const count = counts.get(rule) ?? 0
    counts.set(rule, count + 1)
    const saved = occurrence(from.rules, rule, count)
    const cite = saved < 0 ? null : (report.ruleSources[saved] ?? null)
    return cite ? { file: cite.file, location: cite.location } : (reading.ruleSources[at] ?? null)
  })
  return { ...reading, sources, fileSources, ruleSources }
}
