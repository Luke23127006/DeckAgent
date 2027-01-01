import type { BrandReading, BrandSource, DesignSystem, LogoReading, ThemeRole } from '@deckagent/design'
import type { DesignGuidance } from '@deckagent/host-contracts'
import type { BrandTextFile, PdfSample } from './brand-files.store.ts'
import {
  beforeBan,
  namedRoles,
  readInstructions,
  type DesignInstruction,
  type RuleKind,
} from './design-instructions.ts'
import { hasQuote, quoteFinder, quoteWords, type QuoteFinder } from './file-quotes.ts'
import { fileKind, isGuideText, type ModelFile, type ModelRule } from './guide-reply.ts'
import { LOGO_REASON } from './reading-forms.ts'

/**
 * The words, numbers and colors of the sample slides and of the documents. `copy` has each token outside the style
 * words, with each number and color that no clause binds to a role. `styles` has each bound literal as
 * `JSON.stringify([role, value])`. The text of a guideline is no sample copy, so its tokens are not in `copy`.
 */
export type SampleIndex = { copy: ReadonlySet<string>; styles: ReadonlySet<string> }

// The words of a style that a design can reuse (FR-167). The product owner chose this short list, so a word that is
// not in it and that a file gives counts as sample copy.
const STYLE_WORDS = [
  'accent background border color colour font gap gradient heading icon image label layout logo margin radius size',
  'slide spacing surface text title',
].join(' ')

const FUNCTION_WORDS =
  'a an the and at by for from in of on per to with use keep no avoid do not never always must prefer'

const LAYOUT_WORDS = 'cover section title body two column key figures image text pair agenda cards big number timeline'

const KEY_WORDS = [
  'color accent accent2 accent3 onaccent background surface text muted border font heading body type display caption',
  'lineheight line height space unit quote table closing card chart callout badge illustration motion staticfallback',
].join(' ')

// The units of a size, and the fixed values of the `shadow` token of the schema.
const UNIT_WORDS = 'px pt none soft strong shadow'

const VOCABULARY = new Set(
  [STYLE_WORDS, FUNCTION_WORDS, LAYOUT_WORDS, KEY_WORDS, UNIT_WORDS]
    .join(' ')
    .split(' ')
    .flatMap(word => [word, `${word}s`, `${word}es`]),
)

// The words of a style property that a number with a unit can have.
const PROPERTIES = new Set(['radius', 'gap', 'border', 'margin', 'spacing', 'size', 'columns'])

// The style summary of a sample PPTX gives only observed styles, so its literals have no single role.
const SUMMARY = 'style summary'
const ANY_ROLE = 'style'

// A text color must be readable on the page, so these colors are one choice.
const PAGE_ROLES: ReadonlySet<ThemeRole> = new Set(['color.background', 'color.surface', 'color.text', 'color.muted'])

type Token = { readonly value: string; readonly kind: 'word' | 'number' | 'color'; readonly unit: boolean }

// Letters without a case, as in Japanese, can touch a color, a number or a Latin word without a space.
const TOKEN =
  /#[0-9a-f]{6}(?![\p{LC}\p{N}])|(\d+(?:[.,]\d+)?)(px|pt)?(?![\p{LC}\p{N}])|[\p{LC}\p{N}]+|[\p{Lo}\p{Lm}]+/gu

/** The tokens of a text: NFC, lower case, whole Unicode words, decimal numbers and hex colors. */
function tokens(text: string): Token[] {
  return Array.from(text.normalize('NFC').toLowerCase().matchAll(TOKEN), match => {
    if (match[0].startsWith('#')) return { value: match[0], kind: 'color', unit: false }
    if (match[1] !== undefined)
      return { value: String(Number(match[1].replace(',', '.'))), kind: 'number', unit: match[2] !== undefined }
    return { value: match[0], kind: 'word', unit: false }
  })
}

/** True when the token is a number with the unit `px` or `pt`. */
const isSize = (items: readonly Token[], at: number) =>
  items[at]?.kind === 'number' && (items[at].unit || ['px', 'pt'].includes(items[at + 1]?.value ?? ''))

// A color, or a number that ends its clause, with the quotes or the marks of Markdown and tables around it.
const STATED_VALUE =
  '["\'`*|\\s]*(?:#[0-9a-f]{6}(?![\\p{LC}\\p{N}])|\\d+(?:[.,]\\d+)?(?:\\s*(?:px|pt))?["\'`*|\\s]*(?:$|[!?;,.()}\\]\\n\\r]))'

// The colon between a name and its value ends no clause, as in `Accent: #112233` or `"type.body": 22`.
const CLAUSE_END = new RegExp(`[!?;\\n\\r()]+|:(?!${STATED_VALUE})|[.,](?!\\d)|(?<!\\d)[.,]`, 'iu')

/** The clauses of a text. A mark ends a clause, but the point or the comma of a decimal number does not. */
function clauses(text: string): string[] {
  return text
    .split(CLAUSE_END)
    .map(clause => clause.trim())
    .filter(Boolean)
}

const key = (role: string, value: string) => JSON.stringify([role, value])

/** The value of a theme value or a number as an index token. */
const literal = (value: string | number) => (typeof value === 'number' ? String(value) : value.toLowerCase())

/** Adds the tokens of one clause of a sample to the index. A number or a color without a role in its clause is copy. */
function indexClause(clause: string, copy: Set<string>, styles: Set<string>) {
  const items = tokens(clause)
  for (const { kind, value } of items) if (kind === 'word' && !VOCABULARY.has(value)) copy.add(value)
  if (items.every(item => item.kind === 'word')) return

  // A general word in a ban, as in "Avoid these colors: #FF0000", is no role for the color.
  const roles = [...namedRoles(clause, beforeBan(clause) === clause ? 'all' : 'specific')]
  const colors = roles.filter(role => role.startsWith('color.'))
  const sizes = roles.filter(role => role.startsWith('type.') || role.startsWith('space.'))
  const properties = items.filter(item => item.kind === 'word' && PROPERTIES.has(item.value)).map(item => item.value)
  for (const [at, item] of items.entries()) {
    if (item.kind === 'word') continue
    const bound = item.kind === 'color' ? colors : [...sizes, ...(isSize(items, at) ? properties : [])]
    if (bound.length === 0) copy.add(item.value)
    for (const role of bound) styles.add(key(role, item.value))
  }
}

/**
 * The PDF files that the model reads as a document and that have no slide pages. The look of such a report is no design
 * to follow (FR-099.o). A slide deck in a PDF file is a document for the model too, and its look is a sample.
 */
export function reportNames(pdfs: readonly PdfSample[], kinds: readonly ModelFile[]): ReadonlySet<string> {
  const reports = pdfs.filter(pdf => !pdf.isLandscape && fileKind(kinds, pdf.name, SUMMARY) === 'document')
  return new Set(reports.map(pdf => pdf.name))
}

/** The index of the original text of the sample slides and the documents, before the Host cuts the prompt. */
export function indexSamples(
  files: readonly BrandTextFile[],
  kinds: readonly ModelFile[],
  reports: ReadonlySet<string>,
): SampleIndex {
  const copy = new Set<string>(),
    styles = new Set<string>(),
    guide = new Set<string>()
  for (const file of files)
    for (const part of file.parts) {
      if (part.label === SUMMARY) {
        if (reports.has(file.name)) continue
        // A style summary gives colors and sizes before `px`. Its other numbers are counts.
        const items = tokens(part.text)
        for (const [at, item] of items.entries())
          if (item.kind === 'color' || (item.kind === 'number' && (item.unit || items[at + 1]?.value === 'px')))
            styles.add(key(ANY_ROLE, item.value))
        continue
      }
      const text = part.text.normalize('NFC')
      if (isGuideText(file.name, part.label) && fileKind(kinds, file.name, part.label) !== 'document')
        for (const item of tokens(text)) guide.add(item.value)
      else for (const clause of clauses(text)) indexClause(clause, copy, styles)
    }
  return { copy: new Set([...copy].filter(value => !guide.has(value))), styles }
}

const KIND_OF: Readonly<Record<DesignInstruction['operator'], RuleKind>> = {
  require: 'required',
  limit: 'required',
  forbid: 'forbidden',
  set: 'preferred',
  prefer: 'preferred',
}

const REPLACED_REASON = 'Replaced by your rules.'
const DOCUMENT_REASON = 'DeckAgent reads this file as a document, not as a brand guideline.'
const QUOTE_REASON = 'The cited location does not contain this sentence.'
export const NONE_REASON = 'The file gives no instruction in this sentence.'
const SAMPLE_BAN_REASON = 'A sample slide cannot ban something for the design.'
const COPY_REASON = 'The rule has sample content of a brand file.'
/** The text of an unused rule with sample content. The report does not keep the content (FR-167). */
const COPY_TEXT = 'A rule with sample content'

/** What the Host knows about the sources of a reading. */
export interface RuleEvidence {
  /** All the words of the user, of every turn. */
  readonly words: string
  readonly index: SampleIndex
  readonly files: readonly ModelFile[]
  /** The names of `reportNames`. */
  readonly reports: ReadonlySet<string>
  readonly quotes: QuoteFinder
}

/** The place of a rule: the words of the user, a guideline, a document or a sample slide. */
function placeOf(from: BrandSource | null, files: readonly ModelFile[]): 'words' | 'guideline' | 'document' | 'sample' {
  if (!from) return 'words'
  if (!isGuideText(from.file, from.location)) return 'sample'
  return fileKind(files, from.file, from.location) === 'document' ? 'document' : 'guideline'
}

/**
 * The reason that the design does not use the logo position of a reading, or null (FR-099.h, FR-168.a). The model reads
 * the corner and the size. The Host checks that a file has the complete sentence at its place, or that the words of the
 * user have the quote, so the check is the same for each language. A sentence that the model also gives as a ban or as
 * no instruction gives no position.
 */
export function logoRefusal(
  { quote, from }: LogoReading,
  { words, files, quotes }: Pick<RuleEvidence, 'words' | 'files' | 'quotes'>,
  rules: readonly ModelRule[],
): string | null {
  if (placeOf(from, files) === 'document') return DOCUMENT_REASON
  const isStated = from ? quotes.has(quote, from) : hasQuote(words, quote)
  const isRefused = rules.some(
    rule =>
      (rule.kind === 'forbidden' || rule.kind === 'none') &&
      rule.from?.file === from?.file &&
      rule.from?.location === from?.location &&
      hasQuote(rule.text, quote),
  )
  return isStated && !isRefused ? null : LOGO_REASON
}

/**
 * The reading and the guidance without sample content (FR-167, FR-168). A new value, rule or visual text with a token
 * of a sample slide or a document that the user did not write, and that no style evidence supports, does not enter the
 * design. A starting value and the words of the user always stay.
 *
 * The model gives the kind of a guideline rule, and the Host checks that the sentence is at its location. A rule keeps
 * its ban or goes to `notUsed`, because a ban with another kind has the opposite meaning.
 */
export function cleanSample(
  base: DesignSystem,
  reading: BrandReading,
  guidance: DesignGuidance,
  kinds: readonly ModelRule['kind'][],
  { words, index, files, reports, quotes }: RuleEvidence,
): { reading: BrandReading; guidance: DesignGuidance } {
  const user = new Set(tokens(words).map(item => item.value))
  const styled = (role: string, value: string) =>
    index.styles.has(key(role, value)) || index.styles.has(key(ANY_ROLE, value))
  const isCopy = (value: string) => index.copy.has(value) && !user.has(value)
  // A text has copy when one of its tokens is copy and no style evidence of any role has the token.
  const hasCopy = (text: string) =>
    tokens(text).some(
      item =>
        isCopy(item.value) &&
        (item.kind === 'word' || ![...index.styles].some(style => style.endsWith(`,${JSON.stringify(item.value)}]`))),
    )
  const unsupported = (role: string, value: number | undefined) =>
    value !== undefined && isCopy(String(value)) && !styled(role, String(value))

  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  const roles = Object.keys(theme).filter((item): item is ThemeRole => Object.hasOwn(base.theme, item))
  const restore = (role: ThemeRole) => {
    Object.assign(theme, { [role]: base.theme[role] })
    sources[role] = 'kept'
    delete fileSources[role]
  }

  const named = namedRoles(words)
  const isPageNamed = [...PAGE_ROLES].some(role => named.has(role))
  const isReport = (from: BrandSource | null | undefined) => from?.location === SUMMARY && reports.has(from.file)
  const refused = roles.filter(
    role =>
      isReport(fileSources[role]) &&
      !user.has(literal(theme[role])) &&
      !(PAGE_ROLES.has(role) ? isPageNamed : named.has(role)),
  )
  // Without its text color, a page color without a source can make the text of the start unreadable.
  const page = refused.find(role => PAGE_ROLES.has(role))
  const paired = roles.filter(
    role => page && PAGE_ROLES.has(role) && !fileSources[role] && !user.has(literal(theme[role])),
  )
  const looks = [...refused, ...paired].flatMap(role => {
    const from = fileSources[role] ?? (page && fileSources[page]) ?? null
    return theme[role] === base.theme[role] ? [] : [{ role, value: theme[role], from }]
  })
  for (const role of [...refused, ...paired]) restore(role)
  // A line of the model about a refused color can tell that the design uses it.
  const codes = new Set(looks.map(item => literal(item.value)))
  const notUsed: BrandReading['notUsed'][number][] = [
    ...reading.notUsed.filter(
      item => !(item.kind === 'other' && isReport(item.from) && quoteWords(item.text).some(word => codes.has(word))),
    ),
    ...looks.map(({ role, value, from }) => ({
      kind: 'other' as const,
      text: `${role} ${value}`,
      reason: DOCUMENT_REASON,
      from,
    })),
  ]

  for (const role of roles) {
    const value = theme[role]
    if (value === base.theme[role] || role.startsWith('font.')) continue
    if (!isCopy(literal(value)) || styled(role, literal(value))) continue
    const cite = fileSources[role]
    if (cite && placeOf(cite, files) === 'document')
      notUsed.push({ kind: 'other', text: `${role} ${value}`, reason: DOCUMENT_REASON, from: cite })
    restore(role)
  }

  const instructions = readInstructions(words, 0)
  const own = quoteFinder([{ name: 'words', parts: [{ label: 'words', text: words }] }])
  const requested = new Set(
    instructions.flatMap(item => (item.operator === 'forbid' ? [] : [String(item.value).toLowerCase()])),
  )
  /** The kind of a rule from the words of the user. A label of the model needs these words, but a ban always stays. */
  const kindOfWords = (rule: string, kind: RuleKind): RuleKind => {
    for (const item of readInstructions(rule, 0)) {
      const match = instructions.find(
        record => record.subject === item.subject && record.scope === item.scope && record.operator === item.operator,
      )
      if (match) return KIND_OF[match.operator]
    }
    return kind === 'forbidden' || own.has(rule, { file: 'words', location: 'words' }) ? kind : 'preferred'
  }

  const rules: string[] = [],
    ruleSources: BrandReading['ruleSources'][number][] = [],
    ruleKinds: RuleKind[] = []
  const refuse = (text: string, reason: string, from: BrandSource | null) => {
    if (!notUsed.some(item => item.kind === 'other' && item.text === text && item.reason === reason))
      notUsed.push({ kind: 'other', text, reason, from })
  }
  for (const [at, rule] of reading.rules.entries()) {
    const from = reading.ruleSources[at] ?? null
    const kind = kinds[at] ?? 'preferred'
    const keep = (value: RuleKind) => {
      if (rules.includes(rule)) return
      rules.push(rule)
      ruleSources.push(from)
      ruleKinds.push(value)
    }
    const inherited = base.rules.indexOf(rule)
    if (inherited >= 0) {
      keep(base.profile?.ruleKinds[inherited] ?? 'preferred')
      continue
    }

    const place = placeOf(from, files)
    const isQuoted = from !== null && quotes.has(rule, from)
    if (kind === 'none') {
      if (place === 'guideline' && isQuoted) refuse(rule, NONE_REASON, from)
    } else if (place === 'document') refuse(rule, DOCUMENT_REASON, from)
    else if (place === 'guideline') {
      const isAsked = kind === 'forbidden' && quoteWords(rule).some(word => word.startsWith('#') && requested.has(word))
      if (!isQuoted) refuse(rule, QUOTE_REASON, from)
      else if (isAsked) refuse(rule, REPLACED_REASON, from)
      else keep(kind)
    } else if (from?.location === SUMMARY || hasCopy(rule) || (from !== null && !isQuoted))
      refuse(COPY_TEXT, COPY_REASON, from)
    else if (place === 'words') keep(kindOfWords(rule, kind))
    else if (kind === 'forbidden') refuse(rule, SAMPLE_BAN_REASON, from)
    else keep('preferred')
  }

  type Surface = { radius?: number; gap?: number; border?: number }
  const surface = <T extends Surface>(item: T): T => {
    const result = { ...item }
    for (const field of ['radius', 'gap', 'border'] as const)
      if (unsupported(field, result[field])) delete result[field]
    return result
  }
  const visual = { ...guidance.visual }
  for (const field of Object.keys(visual).filter((item): item is keyof typeof visual => Object.hasOwn(visual, item))) {
    const text = visual[field]
    if (text !== undefined && hasCopy(text)) delete visual[field]
  }
  if (visual.motion && !visual.staticFallback && !base.profile?.visual.staticFallback) delete visual.motion
  const components = guidance.components && { ...guidance.components }
  if (components)
    for (const name of ['card', 'table', 'chart', 'callout', 'badge', 'quote'] as const) {
      const item = components[name]
      if (item) components[name] = surface(item)
    }
  const tokensOf = guidance.tokens && surface(guidance.tokens)
  if (tokensOf && unsupported('columns', tokensOf.gridColumns)) delete tokensOf.gridColumns
  return {
    reading: { ...reading, theme, sources, fileSources, notUsed, rules, ruleSources },
    guidance: {
      ...guidance,
      ...(guidance.visual ? { visual } : {}),
      ...(components ? { components } : {}),
      ...(tokensOf ? { tokens: tokensOf } : {}),
      ...(guidance.layouts ? { layouts: guidance.layouts.map(surface) } : {}),
      ruleKinds,
    },
  }
}
