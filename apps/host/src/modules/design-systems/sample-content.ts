import { DesignError, type BrandReading, type DesignSystem, type ThemeRole } from '@deckagent/design'
import type { decodeDesignGuidance } from '@deckagent/host-contracts'
import type { BrandTextFile } from './brand-files.store.ts'
import { namedRoles, readInstructions, type DesignInstruction } from './design-instructions.ts'

type Guidance = NonNullable<ReturnType<typeof decodeDesignGuidance>>
type RuleKind = 'required' | 'preferred' | 'forbidden'

/**
 * The words, numbers and colors of the brand files. `copy` has each token outside the style words, with each number
 * and color that no clause binds to a role. `styles` has each bound literal as `JSON.stringify([role, value])`.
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
// The words that mark a clause as an example, a note or customer data, not a guideline.
const EXAMPLE_WORDS = new Set(['example', 'examples', 'note', 'notes', 'customer', 'customers'])
// The style summary of a sample PPTX gives only observed styles, so its literals have no single role.
const SUMMARY = 'style summary'
const ANY_ROLE = 'style'

type Token = { readonly value: string; readonly kind: 'word' | 'number' | 'color'; readonly unit: boolean }

const TOKEN = /#[0-9a-f]{6}(?![\p{L}\p{N}])|(\d+(?:[.,]\d+)?)(px|pt)?(?![\p{L}\p{N}])|[\p{L}\p{N}]+/gu

/** The tokens of a text: NFC, lower case, whole Unicode words, decimal numbers and hex colors. */
function tokens(text: string): Token[] {
  return Array.from(text.normalize('NFC').toLowerCase().matchAll(TOKEN), match => {
    if (match[0].startsWith('#')) return { value: match[0], kind: 'color', unit: false }
    if (match[1] !== undefined)
      return { value: String(Number(match[1].replace(',', '.'))), kind: 'number', unit: match[2] !== undefined }
    return { value: match[0], kind: 'word', unit: false }
  })
}

/** The clauses of a text. A mark ends a clause, but the point or the comma of a decimal number does not. */
export function clauses(text: string): string[] {
  return text
    .split(/[!?;:\n\r()]+|[.,](?!\d)|(?<!\d)[.,]/u)
    .map(clause => clause.trim())
    .filter(Boolean)
}

const key = (role: string, value: string) => JSON.stringify([role, value])

/** The value of a theme value or a number as an index token. */
const literal = (value: string | number) => (typeof value === 'number' ? String(value) : value.toLowerCase())

/** Adds the tokens of one clause of a file to the index. A number or a color without a role in its clause is copy. */
function indexClause(clause: string, copy: Set<string>, styles: Set<string>) {
  const roles = [...namedRoles(clause)]
  const items = tokens(clause)
  const colors = roles.filter(role => role.startsWith('color.'))
  const sizes = roles.filter(role => role.startsWith('type.') || role.startsWith('space.'))
  const properties = items.filter(item => item.kind === 'word' && PROPERTIES.has(item.value)).map(item => item.value)
  for (const [at, item] of items.entries()) {
    if (item.kind === 'word') {
      if (!VOCABULARY.has(item.value)) copy.add(item.value)
      continue
    }
    const unit = item.unit || ['px', 'pt'].includes(items[at + 1]?.value ?? '')
    const bound = item.kind === 'color' ? colors : [...sizes, ...(unit ? properties : [])]
    if (bound.length === 0) copy.add(item.value)
    for (const role of bound) styles.add(key(role, item.value))
  }
}

/** The index of every original text part of the brand files, before the Host cuts the prompt. */
export function indexSamples(files: readonly BrandTextFile[]): SampleIndex {
  const copy = new Set<string>(),
    styles = new Set<string>()
  for (const file of files)
    for (const part of file.parts) {
      if (part.label === SUMMARY) {
        // A style summary gives colors and sizes before `px`. Its other numbers are counts.
        const items = tokens(part.text)
        for (const [at, item] of items.entries())
          if (item.kind === 'color' || (item.kind === 'number' && (item.unit || items[at + 1]?.value === 'px')))
            styles.add(key(ANY_ROLE, item.value))
        continue
      }
      for (const clause of clauses(part.text)) indexClause(clause, copy, styles)
    }
  return { copy, styles }
}

/** The text of a clause for an exact match: NFC, lower case, single spaces and no end mark. */
const exact = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .replace(/[.!?;:,\s]+$/u, '')
    .trim()

/** The clause at the cited location that is the rule, or null. A fragment is never joined with another one. */
function citedClause(rule: string, from: BrandReading['ruleSources'][number], supplied: readonly BrandTextFile[]) {
  if (!from) return null
  const wanted = exact(rule)
  for (const file of supplied) {
    if (file.name !== from.file) continue
    for (const part of file.parts) {
      if (part.label !== from.location) continue
      const found = part.text
        .split(/[!?;\n\r]+|\.(?!\d)|(?<!\d)\./u)
        .map(exact)
        .find(clause => clause === wanted)
      if (found !== undefined) return { file: file.name, clause: found }
    }
  }
  return null
}

/** True when a cited clause is a guideline: a plain directive of a `.md` or `.txt` file, not an example or a note. */
function isGuideline(cited: { readonly file: string; readonly clause: string } | null) {
  if (!cited || !/\.(md|txt)$/iu.test(cited.file)) return false
  return !tokens(cited.clause).some(item => EXAMPLE_WORDS.has(item.value))
}

const KIND_OF: Readonly<Record<DesignInstruction['operator'], RuleKind>> = {
  require: 'required',
  limit: 'required',
  forbid: 'forbidden',
  set: 'preferred',
  prefer: 'preferred',
}

/** The kind of a new rule, from the first row of FR-167 that applies. A label of the model is never used. */
function ruleKind(
  rule: string,
  cited: { readonly file: string; readonly clause: string } | null,
  user: readonly DesignInstruction[],
): RuleKind {
  for (const item of readInstructions(rule, 0)) {
    const match = user.find(
      record => record.subject === item.subject && record.scope === item.scope && record.operator === item.operator,
    )
    if (match) return KIND_OF[match.operator]
  }
  if (cited && isGuideline(cited) && tokens(cited.clause).some(item => VOCABULARY.has(item.value))) {
    if (/^(must|always)\b/u.test(cited.clause)) return 'required'
    if (/^(never|do not)\b/u.test(cited.clause)) return 'forbidden'
  }
  return 'preferred'
}

/**
 * The reading and the guidance without sample content (FR-167, FR-168). A new value, rule or visual text with a token
 * of the brand files that the user did not write, and that no style evidence supports, does not enter the design.
 * A starting value and the words of the user always stay. The Host gives each new rule its kind from evidence.
 */
export function cleanSample(
  base: DesignSystem,
  reading: BrandReading,
  guidance: Guidance | undefined,
  words: string,
  index: SampleIndex,
  supplied: readonly BrandTextFile[],
): { reading: BrandReading; guidance: Guidance | undefined } {
  if (guidance?.ruleKinds && guidance.ruleKinds.length !== reading.rules.length)
    throw new DesignError('DESIGN_READING_INVALID', 'profile.ruleKinds needs one item for each rule.')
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
  for (const role of Object.keys(theme).filter((item): item is ThemeRole => Object.hasOwn(base.theme, item))) {
    const value = theme[role]
    if (value === base.theme[role] || role.startsWith('font.')) continue
    if (!isCopy(literal(value)) || styled(role, literal(value))) continue
    Object.assign(theme, { [role]: base.theme[role] })
    sources[role] = 'kept'
    delete fileSources[role]
  }

  const instructions = readInstructions(words, 0)
  const rules: string[] = [],
    ruleSources: BrandReading['ruleSources'][number][] = [],
    ruleKinds: RuleKind[] = []
  for (const [at, rule] of reading.rules.entries()) {
    const from = reading.ruleSources[at] ?? null
    const inherited = base.rules.indexOf(rule)
    if (inherited < 0) {
      const cited = citedClause(rule, from, supplied)
      if ((from && !cited) || (!isGuideline(cited) && hasCopy(rule))) continue
    }
    rules.push(rule)
    ruleSources.push(from)
    ruleKinds.push(
      inherited >= 0
        ? (base.profile?.ruleKinds[inherited] ?? 'preferred')
        : ruleKind(rule, citedClause(rule, from, supplied), instructions),
    )
  }

  const cleaned = { ...reading, theme, sources, fileSources, rules, ruleSources }
  if (!guidance) return { reading: cleaned, guidance }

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
    reading: cleaned,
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
