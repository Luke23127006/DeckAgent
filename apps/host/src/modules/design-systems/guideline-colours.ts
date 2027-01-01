import type { BrandReading, BrandSource, DesignSystem, RuleConflict, ThemeRole } from '@deckagent/design'
import type { BrandTextFile } from './brand-files.store.ts'
import { deltaE00, hexToLab } from './color-difference.ts'
import { COLOR_TOLERANCE, declaredColors } from './declared-conflicts.ts'
import { sameThemeValue, statedValues, unaskedValue } from './design-evidence.ts'
import { asksForColor, requestedRoles, type DesignInstruction, type TurnRequest } from './design-instructions.ts'
import { quoteWords, wordKey, type QuoteFinder } from './file-quotes.ts'
import { fileKind, isGuideText, isTakenAway, type GuideReply, type ModelFile, type ModelRule } from './guide-reply.ts'
import { DECLARED_THEME } from './ooxml-theme.ts'
import { NONE_REASON } from './sample-content.ts'

/** A color of a guideline whose quote is at the cited location and has the code. */
export interface CheckedColour {
  readonly value: string
  readonly role: ThemeRole | null
  readonly isBanned: boolean
  readonly quote: string
  readonly from: BrandSource
}

/** The kind of each file and the checked colors of a reading. Each later turn uses them again. */
export interface GuideFacts {
  readonly files: readonly ModelFile[]
  readonly colours: readonly CheckedColour[]
}

/**
 * What the sources before the slides tell about a color for a role: `role` when a guideline gives it to the role,
 * `theme` for a declared theme color, `ban` when a guideline bans it, and `other` when a guideline gives it only to
 * another role.
 */
export type ColourUse = 'role' | 'theme' | 'ban' | 'other' | undefined

/** The colors of the guidelines and the declared themes of the brand files. Each color is `#RRGGBB` in upper case. */
export interface GuidelineColours {
  /** The colors that a guideline gives to the role, in the order of the reading. */
  stated(role: ThemeRole): readonly CheckedColour[]
  use(role: ThemeRole, value: string): ColourUse
  /** True when a guideline or a declared theme has the color. A sample slide and a document are no guideline. */
  has(value: string): boolean
  /** True when the text of the cited part declares the color. The counts of a style summary declare nothing. */
  declares(cite: BrandSource | undefined, value: string): boolean
}

const THEME_ROLE_OF = {
  accent: 'color.accent',
  accent2: 'color.accent2',
  accent3: 'color.accent3',
  text: 'color.text',
  muted: 'color.muted',
  background: 'color.background',
  surface: 'color.surface',
  border: 'color.border',
  none: null,
} as const satisfies Record<GuideReply['colours'][number]['role'], ThemeRole | null>

const COLOUR_ROLES = Object.values(THEME_ROLE_OF).filter(role => role !== null)

const BANNED_REASON = 'The brand guideline bans this color.'
const OPEN_COLOUR_REASON = 'The reading does not tell how the guideline uses this color.'

/** The colors of the reply with a true quote in a guideline file. The text of a sample slide is no guideline. */
export function checkColours(reply: GuideReply, quotes: QuoteFinder): CheckedColour[] {
  return reply.colours.flatMap(({ value, role, use, quote, from }) =>
    isGuideText(from.file, from.location) &&
    fileKind(reply.files, from.file, from.location) !== 'document' &&
    quoteWords(quote).includes(value.toLowerCase()) &&
    quotes.has(quote, from)
      ? [{ value, role: THEME_ROLE_OF[role], isBanned: use === 'banned', quote, from }]
      : [],
  )
}

/**
 * The rules with one ban for each sentence that bans a color. A sentence that also allows a color, or that is a part of
 * a rule already, gives no other rule.
 */
export function withColourBans(rules: readonly ModelRule[], colours: readonly CheckedColour[]): ModelRule[] {
  const key = (text: string) => ` ${wordKey(text)} `
  const known = rules.filter(rule => rule.kind !== 'none').map(rule => key(rule.text))
  const allowed = new Set(colours.filter(item => !item.isBanned).map(item => key(item.quote)))
  const bans: ModelRule[] = []
  for (const { isBanned, quote, from } of colours) {
    const text = key(quote)
    if (!isBanned || allowed.has(text) || known.some(rule => rule.includes(text) || text.includes(rule))) continue
    known.push(text)
    bans.push({ text: quote, kind: 'forbidden', from })
  }
  return [...rules, ...bans]
}

/** The facts without the bans of a sentence. */
export function withoutBan(facts: GuideFacts, sentence: string): GuideFacts {
  return {
    ...facts,
    colours: facts.colours.filter(item => !item.isBanned || wordKey(item.quote) !== wordKey(sentence)),
  }
}

/** The text of a part that declares values. The counts of a style summary only describe the use of a value. */
function declaredText(file: string, part: BrandTextFile['parts'][number]): string {
  if (part.label !== 'style summary' || file.toLowerCase().endsWith('.docx')) return part.text
  return part.text
    .split('\n')
    .filter(line => line.startsWith(DECLARED_THEME.colours))
    .join('\n')
}

export function guidelineColours(files: readonly BrandTextFile[], facts: GuideFacts): GuidelineColours {
  const parts = files.flatMap(file =>
    file.parts.flatMap(part => {
      if (fileKind(facts.files, file.name, part.label) === 'document' && part.label !== 'style summary') return []
      const words = quoteWords(declaredText(file.name, part)).filter(word => word.startsWith('#'))
      return [{ file: file.name, label: part.label, colours: new Set(words.map(word => word.toUpperCase())) }]
    }),
  )
  const banned = new Set(facts.colours.filter(item => item.isBanned).map(item => item.value))
  const allowed = facts.colours.filter(item => !banned.has(item.value))
  const isGuide = ({ file, label }: (typeof parts)[number]) => label === 'style summary' || isGuideText(file, label)

  return {
    stated: role => allowed.filter(item => item.role === role),
    use(role, value) {
      if (banned.has(value)) return 'ban'
      const roles = allowed.flatMap(item => (item.value === value && item.role ? [item.role] : []))
      if (roles.includes(role)) return 'role'
      if (parts.some(({ label, colours }) => label === 'style summary' && colours.has(value))) return 'theme'
      return roles.length > 0 ? 'other' : undefined
    },
    has: value => parts.some(part => isGuide(part) && part.colours.has(value)),
    declares: (cite, value) =>
      parts.some(({ file, label, colours }) => file === cite?.file && label === cite.location && colours.has(value)),
  }
}

const isDecided = (active: readonly DesignInstruction[], role: ThemeRole) =>
  active.some(
    item => item.scope === 'all' && item.subject === role && item.operator !== 'forbid' && item.operator !== 'limit',
  )

/**
 * The reading without a color that a guideline bans, and with the color that a guideline gives to each role of `fill`
 * (FR-163). The words of the user come first, also when they ask for a color without its code.
 */
export function applyGuide(
  base: DesignSystem,
  reading: BrandReading,
  guide: GuidelineColours,
  active: readonly DesignInstruction[],
  request: TurnRequest,
  fill: 'all' | 'other' | 'none',
): BrandReading {
  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources },
    notUsed = [...reading.notUsed]
  const named = requestedRoles(request)
  const isAsked = (role: ThemeRole) =>
    reading.sources[role] === 'words' ||
    isDecided(active, role) ||
    (reading.sources[role] === 'inferred' && named.has(role)) ||
    (reading.sources[role] !== 'kept' && asksForColor(request, role))
  const slideRoles = new Set<ThemeRole>(['color.accent', 'color.accent2', 'color.accent3', 'color.text'])

  for (const role of COLOUR_ROLES) {
    // A request for a color without its code is no request for a banned color.
    const isExact = sources[role] === 'words' || isDecided(active, role)
    const value = String(theme[role]).toUpperCase()
    if (!isExact && sources[role] !== 'kept' && guide.use(role, value) === 'ban') {
      notUsed.push({ kind: 'other', text: value, reason: BANNED_REASON, from: fileSources[role] ?? null })
      Object.assign(theme, { [role]: base.theme[role] })
      sources[role] = 'kept'
      delete fileSources[role]
    }
    // The slides also give the accents and the text, so `applyObserved` fills these roles for a deck.
    if (isAsked(role) || fill === 'none' || (fill === 'other' && slideRoles.has(role))) continue
    const stated = guide
      .stated(role)
      .filter(item => !active.some(now => now.operator === 'forbid' && String(now.value).toUpperCase() === item.value))
    const [first] = stated
    if (!first || (sources[role] === 'file' && stated.some(item => item.value === value))) continue
    if (sources[role] === 'inferred' && first.value !== value) notUsed.push(unaskedValue(role, value))
    Object.assign(theme, { [role]: first.value })
    sources[role] = 'file'
    fileSources[role] = first.from
  }
  return { ...reading, theme, sources, fileSources, notUsed }
}

const SLOTS: ReadonlyMap<ThemeRole, string> = new Map([
  ['color.accent', 'accent1'],
  ['color.accent2', 'accent2'],
  ['color.accent3', 'accent3'],
])

/**
 * The conflicts between two brand files when at least one of them is a guideline that gives a color to the role
 * (FR-164). The text of a file comes before its own theme. A role that the user decided has no conflict.
 */
export function guideConflicts(
  files: readonly BrandTextFile[],
  guide: GuidelineColours,
  active: readonly DesignInstruction[],
): RuleConflict[] {
  return COLOUR_ROLES.flatMap(role => {
    if (isDecided(active, role)) return []
    const slot = SLOTS.get(role)
    const stated = guide.stated(role)
    const values = files.flatMap(file => {
      const own = stated.find(item => item.from.file === file.name)
      if (own) return [{ value: own.value, place: `${file.name}, ${own.from.location}` }]
      const declared = slot ? declaredColors(file).get(slot) : undefined
      return declared && guide.use(role, declared) !== 'ban'
        ? [{ value: declared, place: `${file.name}, ${slot}` }]
        : []
    })
    const isApart = (a: string, b: string) => deltaE00(hexToLab(a), hexToLab(b)) > COLOR_TOLERANCE
    if (stated.length === 0 || !values.some(a => values.some(b => isApart(a.value, b.value)))) return []
    const distinct = values.filter((item, at) => values.findIndex(other => other.value === item.value) === at)
    return [{ subject: role, values: distinct.map(item => `${item.value} (${item.place})`) }]
  })
}

/**
 * The unused items of the reading without a part that the design uses: a rule, a color of the theme, or a line of a
 * guideline with the color of a role, with a ban, or with only values of the design from that place. The model can give
 * such a part as unused, or as a line without an instruction. Each other item of the Host tells a true reason.
 */
export function withoutUsedLines(
  { notUsed, theme, rules, fileSources }: Pick<BrandReading, 'notUsed' | 'theme' | 'rules' | 'fileSources'>,
  model: BrandReading['notUsed'],
  colours: readonly CheckedColour[],
): BrandReading['notUsed'] {
  const places = new Map(Object.entries(fileSources))
  const isApplied = (value: string | number, { file, location }: BrandSource) =>
    Object.entries(theme).some(([role, own]) => {
      const cite = places.get(role)
      return cite?.file === file && cite.location === location && sameThemeValue(own, value)
    })
  const givesOnlyValues = (item: BrandReading['notUsed'][number]) => {
    if (item.kind !== 'other' || item.reason !== NONE_REASON || !item.from) return false
    const { from } = item
    const values = statedValues(item.text)
    return values.length > 0 && values.every(value => isApplied(value, from))
  }
  const applied = new Set([...rules, ...COLOUR_ROLES.map(role => String(theme[role]))].map(wordKey))
  const quoted = new Set(
    colours.flatMap(({ value, role, isBanned, quote }) =>
      isBanned || (role && String(theme[role]).toUpperCase() === value) ? [wordKey(quote)] : [],
    ),
  )
  // A sentence that gives a color can also be a rule. When the words take the rule away, its item stays.
  const isUsed = (item: BrandReading['notUsed'][number]) =>
    item.kind === 'other' &&
    (applied.has(wordKey(item.text)) || (quoted.has(wordKey(item.text)) && !isTakenAway(item))) &&
    model.some(own => own.kind === 'other' && own.text === item.text && own.reason === item.reason)
  return notUsed.filter(item => !isUsed(item) && !givesOnlyValues(item))
}

/**
 * An unused item for each color code of a guideline that the draft does not show: a code without a checked answer, and
 * a ban whose sentence is no rule of its own.
 */
export function openColours(
  files: readonly BrandTextFile[],
  facts: GuideFacts,
  { theme, rules, notUsed }: Pick<BrandReading, 'theme' | 'rules' | 'notUsed'>,
): BrandReading['notUsed'] {
  const shown = new Set(
    [...rules, ...notUsed.map(item => (item.kind === 'other' ? item.text : ''))].flatMap(quoteWords),
  )
  const known = new Set([
    ...facts.colours.map(item => item.value),
    ...COLOUR_ROLES.map(role => String(theme[role]).toUpperCase()),
  ])
  const items: BrandReading['notUsed'][number][] = []
  for (const { value, isBanned, from } of facts.colours)
    if (isBanned && !shown.has(value.toLowerCase())) {
      shown.add(value.toLowerCase())
      items.push({ kind: 'other', text: value, reason: BANNED_REASON, from })
    }
  for (const { name, parts } of files)
    for (const { label, text } of parts) {
      if (!isGuideText(name, label) || fileKind(facts.files, name, label) === 'document') continue
      for (const word of quoteWords(text)) {
        const value = word.toUpperCase()
        if (!word.startsWith('#') || known.has(value)) continue
        known.add(value)
        items.push({ kind: 'other', text: value, reason: OPEN_COLOUR_REASON, from: { file: name, location: label } })
      }
    }
  return items
}
