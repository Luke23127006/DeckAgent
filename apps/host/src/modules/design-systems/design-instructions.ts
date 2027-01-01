import { isLayoutId, layoutIds, type RuleConflict, type ThemeRole } from '@deckagent/design'

/**
 * One instruction in the words of the user: a subject, a scope and an operator, read clause by clause (FR-096.e,
 * FR-161, FR-167). The Host checks the model reading against these records. The model still reads all other words.
 */
export interface DesignInstruction {
  readonly id: string
  readonly turn: number
  readonly subject: string
  readonly scope: string
  readonly operator: 'set' | 'require' | 'prefer' | 'forbid' | 'limit'
  readonly value: string | number | null
  readonly text: string
  readonly replaces: readonly string[]
}

interface Token {
  readonly raw: string
  readonly start: number
  readonly end: number
  readonly low: string
  readonly fold: string
  readonly bare: string
  readonly kind: 'hex' | 'number' | 'word' | 'break'
}

// A record of every theme role, so that a new role cannot be missing from the list.
const THEME_ROLES: Readonly<Record<ThemeRole, true>> = {
  'color.background': true,
  'color.surface': true,
  'color.text': true,
  'color.muted': true,
  'color.accent': true,
  'color.accent2': true,
  'color.accent3': true,
  'color.onAccent': true,
  'color.border': true,
  'font.heading': true,
  'font.body': true,
  'type.display': true,
  'type.heading': true,
  'type.body': true,
  'type.caption': true,
  'space.unit': true,
  'type.lineHeight': true,
}

const ROLE_BY_LOWER = new Map(Object.keys(THEME_ROLES).map(key => [key.toLowerCase(), key]))

// Only a whole theme key such as `color.accent` keeps a dot inside a token. Another dot ends a word, so
// `cards.Use` and `color.Avoid` are two clauses.
const THEME_KEYS = Object.keys(THEME_ROLES)
  .toSorted((a, b) => b.length - a.length)
  .map(key => key.replace('.', '\\.'))
  .join('|')

const TOKEN = new RegExp(
  `#[0-9a-f]{6}(?![\\p{LC}\\p{N}])|(?:${THEME_KEYS})(?![\\p{L}\\p{N}])|\\d+(?:\\.\\d+)?|[\\p{L}\\p{M}\\p{N}]+(?:['\\u2019-][\\p{L}\\p{M}\\p{N}]+)*|\\n|\\S`,
  'giu',
)

const GRAVE = '\u0300'

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function tokenize(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map(match => {
    const raw = match[0]
    const start = match.index
    const kind = /^#[0-9a-f]{6}$/i.test(raw)
      ? 'hex'
      : /^\d/.test(raw)
        ? 'number'
        : /^[\p{L}\p{M}\p{N}]/u.test(raw)
          ? 'word'
          : 'break'
    const folded = fold(raw)
    // `bare` also folds the letter d with stroke (U+0111), only for the color aliases and the limit phrases.
    return {
      raw,
      start,
      end: start + raw.length,
      low: raw.toLowerCase(),
      fold: folded,
      bare: folded.replaceAll('\u0111', 'd'),
      kind,
    }
  })
}

type Phrase = readonly string[]

const phrases = (...items: string[]): Phrase[] =>
  items.map(item => item.split(' ')).toSorted((a, b) => b.length - a.length)

// Operators, conjunctions and scope words compare lower-case tokens with their tones, because a folded word can
// be another word: the Vietnamese word for orange folds to the word for a ban. A word without tones is kept only
// when it has no other common meaning in an instruction.
const CONJUNCTIONS = new Set(['and', 'but', 'v\u00e0', 'va', 'nh\u01b0ng'])
// Words that make a clause unsure. The reader gives no record for it, and the model reading decides it.
const EXCEPTIONS = phrases('except', 'unless', 'other than', 'ngo\u1ea1i tr\u1eeb', 'tr\u1eeb khi', 'tr\u1eeb')
const NEGATION_WORDS = new Set(['not', 'no', 'kh\u00f4ng', 'khong'])
const ARTICLES = new Set(['the', 'a', 'an', 'each', 'every'])

const NEGATIVE = phrases(
  'do not',
  "don't",
  'don\u2019t',
  'must not',
  'should not',
  'not',
  'cannot',
  'never',
  'avoid',
  'without',
  'no',
  'kh\u00f4ng d\u00f9ng',
  'kh\u00f4ng s\u1eed d\u1ee5ng',
  'kh\u00f4ng n\u00ean',
  'kh\u00f4ng \u0111\u01b0\u1ee3c',
  'kh\u00f4ng ph\u1ea3i',
  '\u0111\u1eebng',
  'tr\u00e1nh',
  'c\u1ea5m',
  'khong dung',
  'khong su dung',
  'khong nen',
  'khong duoc',
  'khong phai',
)

const MUST = phrases('must', 'always', 'required', 'b\u1eaft bu\u1ed9c', 'lu\u00f4n', 'bat buoc', 'luon')

const LIMIT = phrases(
  'no more than',
  'at most',
  'up to',
  't\u1ed1i \u0111a',
  'kh\u00f4ng qu\u00e1',
  'toi da',
  'khong qua',
)

const VERBS = phrases('use', 'prefer', 'd\u00f9ng', 's\u1eed d\u1ee5ng', '\u01b0u ti\u00ean', 'su dung', 'uu tien')

// Words that join one scope to another, as in "on cover or closing".
const SCOPE_JOINS = new Set(['or', 'ho\u1eb7c', 'hoac'])

const SCOPE_WORDS = new Set(['on', 'in', 'inside', 'within', 'tr\u00ean', 'tren', 'trong'])

// Words that a clause can have without a change to its meaning, as in "cards, the tables or any timelines".
const FILLERS = new Set([
  'the',
  'a',
  'an',
  'any',
  'all',
  'or',
  'nor',
  'ho\u1eb7c',
  'hoac',
  'other',
  'c\u00e1c',
  'cac',
  'm\u00e0u',
  'mau',
  'color',
  'colour',
  'colors',
  'colours',
  // Function words of a simple request, as in "Accent is not #FF0000" and "Chu nen dung #111111".
  'is',
  'are',
  'be',
  'should',
  'please',
  'n\u00ean',
  'h\u00e3y',
  'l\u00e0',
])

const LAYOUT_ALIASES: readonly (readonly [string, (typeof layoutIds)[number]])[] = [
  ['two column', 'two-column'],
  ['two columns', 'two-column'],
  ['two-columns', 'two-column'],
  ['2 cot', 'two-column'],
  ['hai cot', 'two-column'],
  ['card', 'cards'],
  ['timelines', 'timeline'],
  ['tables', 'table'],
  ['bang so sanh', 'table'],
  ['key figures', 'key-figures'],
  ...layoutIds.map(id => [id, id] as const),
]

const LAYOUTS = LAYOUT_ALIASES.map(([words, id]) => ({ words: words.split(' '), id })).toSorted(
  (a, b) => b.words.length - a.words.length,
)

// The longer primary-color alias comes first, so `mau chu dao` is the accent. These aliases keep their tones. Without
// tones, the word for text has the letters of the word for main, `accent` of `label`, and `secondary` of `overlay`.
const TONED_ALIASES: readonly (readonly [string, ThemeRole])[] = [
  ['m\u00e0u ch\u1eef', 'color.text'],
  ['ch\u1eef', 'color.text'],
  ['m\u00e0u nh\u1ea5n', 'color.accent'],
  ['m\u00e0u nh\u1ea5n ch\u00ednh', 'color.accent'],
  ['m\u00e0u ph\u1ee5', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n ph\u1ee5', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n ph\u1ee5 1', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n ph\u1ee5 2', 'color.accent3'],
  ['m\u00e0u nh\u1ea5n 2', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n 3', 'color.accent3'],
  ['m\u00e0u nh\u1ea5n th\u1ee9 2', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n th\u1ee9 3', 'color.accent3'],
  ['m\u00e0u nh\u1ea5n th\u1ee9 hai', 'color.accent2'],
  ['m\u00e0u nh\u1ea5n th\u1ee9 ba', 'color.accent3'],
]

const COLOR_ALIASES: readonly (readonly [string, ThemeRole])[] = [
  ['mau chu dao', 'color.accent'],
  ['mau phu 1', 'color.accent2'],
  ['mau phu 2', 'color.accent3'],
  ['secondary accent', 'color.accent2'],
  ['secondary color', 'color.accent2'],
  ['secondary colour', 'color.accent2'],
  ['second accent', 'color.accent2'],
  ['third accent', 'color.accent3'],
  ['primary color', 'color.accent'],
  ['primary colour', 'color.accent'],
  ['main color', 'color.accent'],
  ['main colour', 'color.accent'],
  ['text color', 'color.text'],
  ['text colour', 'color.text'],
  ['accent 2', 'color.accent2'],
  ['accent 3', 'color.accent3'],
  ['mau chinh', 'color.accent'],
  ['mau nen', 'color.background'],
  ['accent2', 'color.accent2'],
  ['accent3', 'color.accent3'],
  ['background', 'color.background'],
  ['accent', 'color.accent'],
  ['text', 'color.text'],
]

const OTHER_ACCENTS: readonly ThemeRole[] = ['color.accent2', 'color.accent3']
const ALL_ACCENTS: readonly ThemeRole[] = ['color.accent', ...OTHER_ACCENTS]

// The names of more than one accent. The color of a subtitle starts with the letters of a secondary color, and an exact
// color with the letters of the main color. They name no role.
const PLURAL_ALIASES: readonly (readonly [string, readonly ThemeRole[]])[] = [
  ['accents', ALL_ACCENTS],
  ['c\u00e1c m\u00e0u nh\u1ea5n', ALL_ACCENTS],
  ['secondary accents', OTHER_ACCENTS],
  ['secondary colors', OTHER_ACCENTS],
  ['secondary colours', OTHER_ACCENTS],
  ['c\u00e1c m\u00e0u ph\u1ee5', OTHER_ACCENTS],
  ['c\u00e1c m\u00e0u nh\u1ea5n ph\u1ee5', OTHER_ACCENTS],
  ['m\u00e0u ph\u1ee5 \u0111\u1ec1', []],
  ['c\u00e1c m\u00e0u ph\u1ee5 \u0111\u1ec1', []],
  ['m\u00e0u ch\u00ednh x\u00e1c', []],
  ['mau chinh xac', []],
]

const COLORS = [
  ...COLOR_ALIASES.map(([words, role]) => ({ words: words.split(' '), roles: [role], key: 'bare' as const })),
  ...TONED_ALIASES.map(([words, role]) => ({ words: words.split(' '), roles: [role], key: 'low' as const })),
  ...PLURAL_ALIASES.map(([words, roles]) => ({ words: words.split(' '), roles, key: 'low' as const })),
].toSorted((a, b) => b.words.length - a.words.length)

function startsWith(tokens: readonly Token[], at: number, words: Phrase, key: 'low' | 'fold' | 'bare' = 'fold') {
  return words.every((word, offset) => tokens[at + offset]?.[key] === word)
}

function phraseAt(tokens: readonly Token[], at: number, list: readonly Phrase[], key: 'low' | 'fold' | 'bare') {
  return list.find(words => startsWith(tokens, at, words, key))?.length ?? 0
}

/** The longest name of a color at `at`. */
const colorAt = (tokens: readonly Token[], at: number) =>
  COLORS.find(item => startsWith(tokens, at, item.words, item.key))

/**
 * The text before its ban, as `Do not` or `Avoid`, or the complete text without a ban. A ban with an exception, as in "Do
 * not use a color other than #112233", can allow the values after it, so the text has no ban.
 */
export function beforeBan(text: string): string {
  const tokens = tokenize(text)
  const has = (list: readonly Phrase[]) => tokens.find((_, at) => phraseAt(tokens, at, list, 'low') > 0)
  const ban = has(NEGATIVE)
  return ban && !has(EXCEPTIONS) ? text.slice(0, ban.start) : text
}

/** The length of a limit phrase at `at` when an integer follows it, else 0. */
function limitAt(tokens: readonly Token[], at: number) {
  const length = phraseAt(tokens, at, LIMIT, 'low')
  const next = tokens[at + length]
  return length > 0 && next?.kind === 'number' && /^\d+$/.test(next.raw) ? length : 0
}

type Target =
  | { readonly at: number; readonly kind: 'layout'; readonly subject: string }
  | { readonly at: number; readonly kind: 'role'; readonly subject: string }
  | { readonly at: number; readonly kind: 'hex'; readonly value: string }
  | { readonly at: number; readonly kind: 'number'; readonly value: number }

type Marker = { readonly at: number; readonly kind: 'negative' | 'must' | 'verb' | 'limit'; readonly value?: number }

interface Clause {
  readonly start: number
  /** The index after the last token of the clause. A boundary token is in no clause. */
  end: number
  readonly targets: Target[]
  readonly markers: Marker[]
  /** The layout IDs of the scope phrase. An empty list is the whole deck. */
  readonly scopes: string[]
  /**
   * The boundary before the clause: `sentence` for the start of a sentence, `join` for a conjunction or a comma, and
   * `split` for a new operator.
   */
  readonly opener: 'sentence' | 'join' | 'split'
  /** The count of words that are not targets, operators or fillers. */
  extra: number
  /** The index of a scope word that starts no scope phrase, or -1. A target after it makes the clause unsure. */
  looseScope: number
  /** True when the clause has a word that makes the reading unsure, such as `except` or `not required`. */
  unsure: boolean
  /** True when the clause has `or`. The sentence of the clause gives no record. */
  alternative: boolean
  /** True when the clause has an exception word, such as `except` or `tru`. The sentence gives no record. */
  exception: boolean
}

/**
 * The records of one turn of the words of the user. Each clause gives one record for each target. A clause that
 * names no recognized target gives no record, and the model reading decides it.
 */
export function readInstructions(words: string, turn: number): DesignInstruction[] {
  const text = words.normalize('NFC')
  const tokens = tokenize(text)
  const clauses: Clause[] = []
  const open = (at: number, opener: Clause['opener']): Clause => {
    const clause = {
      start: at,
      end: at,
      targets: [],
      markers: [],
      scopes: [],
      opener,
      extra: 0,
      looseScope: -1,
      unsure: false,
      alternative: false,
      exception: false,
    }
    clauses.push(clause)
    return clause
  }
  let clause = open(0, 'sentence')

  for (let at = 0; at < tokens.length; ) {
    const token = tokens[at]
    if (!token) break
    if (token.kind === 'break' || CONJUNCTIONS.has(token.low)) {
      // Only a full stop, a question mark or an exclamation mark ends a sentence. Another break, as in "Do not use cards
      // (on cover)" or a line break, keeps the sentence, so that the checks of the sentence see all of it.
      const kind = ['.', '!', '?'].includes(token.raw) ? 'sentence' : 'join'
      // A conjunction or another break after a sentence end, as in ". And" or ".\n", does not continue the sentence
      // before it.
      const empty = at === clause.start && clause.opener !== 'split'
      clause.end = at
      clause = open(at + 1, empty ? clause.opener : kind)
      at += 1
      continue
    }
    const limit = limitAt(tokens, at)
    const negative = limit ? 0 : phraseAt(tokens, at, NEGATIVE, 'low')
    const must = phraseAt(tokens, at, MUST, 'low')
    const verb = phraseAt(tokens, at, VERBS, 'low')
    const operator = limit || negative || must || verb
    // A new operator after a complete target starts a new clause, as in "Use cards avoid gradients".
    if (operator && clause.targets.some(target => target.kind !== 'role')) {
      clause.end = at
      clause = open(at, 'split')
    }
    if (limit) {
      clause.markers.push({ at, kind: 'limit', value: Number(tokens[at + limit]?.raw) })
      at += limit + 1
      continue
    }
    if (operator) {
      // A must word after a negation, as in "not required", does not ask for the target.
      // A must word after a negation in the clause, as in "not required" or "Don't always", asks for nothing.
      const negated =
        clause.markers.some(marker => marker.kind === 'negative') ||
        tokens.slice(clause.start, at).some(item => NEGATION_WORDS.has(item.low))
      if (must && !negative && negated) clause.unsure = true
      clause.markers.push({ at, kind: negative ? 'negative' : must ? 'must' : 'verb' })
      at += operator
      continue
    }
    const exception = phraseAt(tokens, at, EXCEPTIONS, 'low')
    if (exception) {
      clause.exception = true
      at += exception
      continue
    }
    if (SCOPE_WORDS.has(token.low)) {
      const skip = ARTICLES.has(tokens[at + 1]?.low ?? '') ? 2 : 1
      const layout = LAYOUTS.find(item => startsWith(tokens, at + skip, item.words))
      if (layout) {
        // A second scope phrase in one clause, as in "#111111 on cover or #222222 on closing", has an unsure link
        // to the values.
        if (clause.scopes.length > 0) clause.unsure = true
        clause.scopes.push(layout.id)
        at += skip + layout.words.length
        for (;;) {
          const join = tokens[at]
          const article = ARTICLES.has(tokens[at + 1]?.low ?? '') ? 1 : 0
          const next =
            join && SCOPE_JOINS.has(join.low)
              ? LAYOUTS.find(item => startsWith(tokens, at + 1 + article, item.words))
              : null
          if (!next) break
          clause.scopes.push(next.id)
          at += 1 + article + next.words.length
        }
        continue
      }
      if (clause.looseScope < 0 && tokens[at + 1] && tokens[at + 1]?.kind !== 'break') clause.looseScope = at
    }
    if (token.low === 'per' && tokens[at + 1]?.low === 'slide') {
      at += 2
      continue
    }
    if (token.kind === 'hex') {
      clause.targets.push({ at, kind: 'hex', value: token.raw.toUpperCase() })
      at += 1
      continue
    }
    const role = ROLE_BY_LOWER.get(token.low)
    if (role) {
      clause.targets.push({ at, kind: 'role', subject: role })
      at += 1
      continue
    }
    if (token.fold === 'gradient' || token.fold === 'gradients') {
      clause.targets.push({ at, kind: 'layout', subject: 'visual.gradient' })
      at += 1
      continue
    }
    // A name of two or three roles binds no value.
    const color = colorAt(tokens, at)
    const [subject, another] = color?.roles ?? []
    if (color && subject && !another) {
      clause.targets.push({ at, kind: 'role', subject })
      at += color.words.length
      continue
    }
    // The Vietnamese name of all accents has the name of the main accent in it, and its first color can be another one.
    if (color?.roles === ALL_ACCENTS) {
      clause.extra += 1
      at += color.words.length
      continue
    }
    // `nen` names the background only after `mau` or with its own grave tone. A circumflex alone is not the background.
    if (token.fold === 'nen' && token.raw.normalize('NFD').includes(GRAVE)) {
      clause.targets.push({ at, kind: 'role', subject: 'color.background' })
      at += 1
      continue
    }
    const layout = LAYOUTS.find(item => startsWith(tokens, at, item.words))
    if (layout && isLayoutId(layout.id)) {
      clause.targets.push({ at, kind: 'layout', subject: 'layout.' + layout.id })
      at += layout.words.length
      continue
    }
    // A number is a literal only when no layout alias such as `2 cot` starts with it.
    if (token.kind === 'number') {
      clause.targets.push({ at, kind: 'number', value: Number(token.raw) })
      at += 1
      continue
    }
    if (SCOPE_JOINS.has(token.low)) clause.alternative = true
    if (!FILLERS.has(token.low)) clause.extra += 1
    at += 1
  }

  clause.end = tokens.length
  // A split before an operator is sure only when both parts have an operator and the new part has a target. Else
  // the operator can belong to the part before it, as in "No cards required" or "Cards should not be #FF0000".
  for (const [index, current] of clauses.entries()) {
    const previous = clauses[index - 1]
    if (current.opener !== 'split' || !previous) continue
    if (previous.markers.length === 0 || current.targets.length === 0) {
      previous.unsure = true
      current.unsure = true
    }
  }
  const sentences: Clause[][] = []
  for (const current of clauses) {
    const open = sentences.at(-1)
    if (current.opener === 'sentence' || !open) sentences.push([current])
    else open.push(current)
  }
  const records: DesignInstruction[] = []
  for (const sentence of sentences) {
    // An exception or an alternative, as in "Do not use cards, except on cover" and "Always use cards, or avoid
    // tables", can change each clause of the sentence. The sentence gives no record.
    if (sentence.some(item => item.exception || item.alternative)) continue
    const from = records.length
    let operated = false
    for (const current of sentence) {
      if (current.end <= current.start) continue
      const first = tokens[current.start]
      const last = tokens[current.end - 1]
      if (!first || !last) continue
      // A clause gives records only when the reader knows each word in it: a target, an operator, a scope phrase or
      // a filler. Another word, as in "Do not use borders for cards", can change the meaning of the clause and of the
      // clauses after it, so the rest of the sentence gives no record. A scope word that starts no known scope
      // phrase, as in "in charts", gives the clause an unknown scope.
      if (current.unsure || current.looseScope >= 0 || current.extra > 0) break
      // A clause without an operator after a clause with one can continue that operator, as in "Do not use background
      // #FFFFFF and text #111111", so the rest of the sentence gives no record.
      if (operated && current.markers.length === 0) break
      if (current.markers.length > 0) operated = true
      const clauseText = text.slice(first.start, last.end).trim()
      const scopes = current.scopes.length > 0 ? current.scopes : ['all']
      for (const scope of scopes)
        for (const item of emit(current))
          records.push({
            id: '',
            turn,
            subject: item.subject,
            scope,
            operator: item.operator,
            value: item.value,
            text: clauseText,
            replaces: [],
          })
    }
    // A scope word in a sentence, as in "On cover use #111111" or "Do not use cards, on cover.", can belong to a
    // clause that has no scope of its own. When a record of the sentence has the scope of the whole deck, the
    // sentence gives no record.
    const scopeWord = sentence.some(item =>
      tokens.slice(item.start, item.end).some(token => SCOPE_WORDS.has(token.low)),
    )
    if (scopeWord && records.slice(from).some(record => record.scope === 'all')) records.length = from
  }
  // The IDs follow the final order of the records.
  return records.map((record, index) => ({ ...record, id: turn + ':' + index }))
}

/**
 * The records of one clause. The reader abstains when it is not sure, because a missing record leaves the clause to
 * the model reading, but a wrong record blocks the save or removes a layout. A `set` or a `prefer` record needs a
 * role word, a positive verb or a must word in the clause. A `forbid` record needs a negative word in the clause. A
 * clause does not take an operator, a role or a scope from another clause.
 */
function emit(clause: Clause) {
  const result: { subject: string; operator: DesignInstruction['operator']; value: string | number | null }[] = []
  const before = (kind: Marker['kind'], at: number) =>
    clause.markers.find(marker => marker.kind === kind && marker.at < at)
  const positive = clause.markers.some(marker => marker.kind === 'verb' || marker.kind === 'must')
  const roleBefore = (at: number, color: boolean) =>
    clause.targets.findLast(item => item.kind === 'role' && item.at < at && item.subject.startsWith('color.') === color)
  // A ban with a count, as in "Do not use more than 3 cards", is a limit that the reader does not know.
  const counted = clause.targets.some(target => target.kind === 'number' && !roleBefore(target.at, false))
  if (counted && clause.markers.some(marker => marker.kind === 'negative')) return result
  const bound = new Set<number>()
  for (const target of clause.targets) {
    if (target.kind !== 'hex' && target.kind !== 'number') continue
    // A literal after a count limit describes the limited targets, as in "At most 2 #FF0000 cards".
    if (before('limit', target.at)) continue
    const color = target.kind === 'hex'
    const role = roleBefore(target.at, color)
    if (role) bound.add(role.at)
    // A color role after the value, before the next value, makes the role of the value unsure, as in
    // "Use dark text on #FFFFFF background".
    const next = clause.targets.find(item => item.kind === 'hex' && item.at > target.at)?.at ?? Infinity
    const after = clause.targets.some(
      item => item.kind === 'role' && item.subject.startsWith('color.') && item.at > target.at && item.at < next,
    )
    if (color && after) {
      for (const item of clause.targets)
        if (item.kind === 'role' && item.at > target.at && item.at < next) bound.add(item.at)
      continue
    }
    const named = role?.kind === 'role' ? role.subject : null
    if (before('negative', target.at)) {
      if (named || color) result.push({ subject: named ?? 'color.any', operator: 'forbid', value: target.value })
      continue
    }
    if (named || (color && positive))
      result.push({ subject: named ?? 'color.any', operator: 'set', value: target.value })
  }
  for (const target of clause.targets) {
    if (target.kind === 'hex' || target.kind === 'number' || bound.has(target.at)) continue
    const limit = before('limit', target.at)
    if (limit?.value !== undefined) {
      // A count limit is about a layout. A limit for another subject, as in "No more than 2 accent colors", gives
      // no record.
      if (layoutOf(target.subject)) result.push({ subject: target.subject, operator: 'limit', value: limit.value })
      continue
    }
    if (before('negative', target.at)) result.push({ subject: target.subject, operator: 'forbid', value: null })
    else if (before('must', target.at)) result.push({ subject: target.subject, operator: 'require', value: null })
    else if (positive) result.push({ subject: target.subject, operator: 'prefer', value: null })
  }
  return result
}

/** The layout ID of a layout subject, or null for another subject. */
export function layoutOf(subject: string) {
  const id = subject.startsWith('layout.') ? subject.slice('layout.'.length) : ''
  return isLayoutId(id) ? id : null
}

/** The key of a record or a conflict: its subject and its scope. An absent scope is the whole design. */
function keyOf(subject: string, scope: string | undefined) {
  return subject.trim().toLowerCase() + '\u0000' + (scope?.trim().toLowerCase() || 'all')
}

const recordKey = (item: DesignInstruction) => keyOf(item.subject, item.scope)

const conflictKey = (item: RuleConflict) => keyOf(item.subject, item.scope)

/** The values without a repeat, in their first order. Hex colors compare without case. */
function distinct(values: readonly string[]) {
  const seen = new Set<string>()
  return values.filter(value => {
    const key = value.toUpperCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The values without a bare color that another value gives with its file, as `#0B6E4F (a.pptx, accent1)`. */
function withoutBareColors(values: readonly string[]) {
  const named = values.map(value => value.toUpperCase())
  return values.filter(value => !named.some(other => other.startsWith(value.toUpperCase() + ' (')))
}

/**
 * The history with the records of a new turn. Each new record replaces each active earlier record with its subject
 * and scope (FR-161). A record never replaces a record of its own turn, so that two values of one turn stay a
 * conflict.
 */
export function mergeInstructions(
  prior: readonly DesignInstruction[],
  next: readonly DesignInstruction[],
): DesignInstruction[] {
  const active = activeInstructions(prior)
  return [
    ...prior,
    ...next.map(item => ({
      ...item,
      replaces: active.filter(old => recordKey(old) === recordKey(item)).map(old => old.id),
    })),
  ]
}

/** The records that no later record replaces, in history order. Only these records change the proposal. */
export function activeInstructions(history: readonly DesignInstruction[]): DesignInstruction[] {
  const replaced = new Set(history.flatMap(item => item.replaces))
  return history.filter(item => !replaced.has(item.id))
}

const DECIDING: readonly DesignInstruction['operator'][] = ['set', 'require', 'forbid']

/**
 * The open conflicts after a turn (UC-010.A7, FR-164). Two values of one turn for one subject and scope are a
 * conflict, and the Host applies neither. A clear `set`, `require` or `forbid` of the turn answers the conflict of
 * its subject and scope. A preference and a ban of a value answer nothing. A conflict that the turn does not answer stays open, and a
 * repeated conflict keeps its values in their first order.
 */
export function mergeConflicts(
  prior: readonly RuleConflict[],
  current: readonly RuleConflict[],
  active: readonly DesignInstruction[],
  turn: number,
): RuleConflict[] {
  const groups = new Map<string, DesignInstruction[]>()
  for (const item of active) {
    if (item.turn !== turn || !DECIDING.includes(item.operator)) continue
    groups.set(recordKey(item), [...(groups.get(recordKey(item)) ?? []), item])
  }
  const asked: RuleConflict[] = []
  const answered = new Set<string>()
  for (const [key, items] of groups) {
    // A required value is a value too, as in a theme edit and a required rule for one color in one review.
    const sets = distinct(
      items.flatMap(item => (item.operator !== 'forbid' && item.value !== null ? [String(item.value)] : [])),
    )
    const forbidden = items.filter(item => item.operator === 'forbid')
    const clash =
      sets.length > 1 ||
      (items.some(item => item.operator === 'require') && forbidden.length > 0) ||
      items.some(
        item =>
          item.operator !== 'forbid' &&
          item.value !== null &&
          forbidden.some(ban => String(ban.value).toUpperCase() === String(item.value).toUpperCase()),
      )
    const [first] = items
    if (!clash || !first) {
      // A ban of a value chooses no value, so the conflict of the role stays open. A ban of a layout is a decision.
      if (!items.every(item => item.operator === 'forbid' && item.value !== null)) answered.add(key)
      continue
    }
    const literal = distinct(items.map(item => (item.value === null ? item.text : String(item.value))))
    const values = literal.length > 1 ? literal : distinct(items.map(item => item.text))
    if (values.length > 1)
      asked.push({ subject: first.subject, values, ...(first.scope === 'all' ? {} : { scope: first.scope }) })
  }
  const result: RuleConflict[] = []
  for (const item of [...prior, ...current, ...asked]) {
    const index = result.findIndex(open => conflictKey(open) === conflictKey(item))
    const open = result[index]
    if (open) result[index] = { ...open, values: withoutBareColors(distinct([...open.values, ...item.values])) }
    else result.push(item)
  }
  return result.filter(item => !answered.has(conflictKey(item)))
}

/**
 * The active records without the records of an open conflict. The Host applies neither side of a conflict, so only
 * these records change the colors, the layouts and the rules, and only these records block a save (UC-010.A7).
 */
export function decidedInstructions(
  active: readonly DesignInstruction[],
  conflicts: readonly RuleConflict[],
): DesignInstruction[] {
  const open = new Set(conflicts.map(conflictKey))
  return active.filter(item => !open.has(recordKey(item)))
}

/** What a rule asks: an obligation, a preference or a ban. */
export type RuleKind = 'required' | 'preferred' | 'forbidden'

/**
 * True when the user words replace each instruction of a rule (FR-161, UC-010.A12). A request of the rule is replaced
 * when no record with the clause text of the rule is active, an active record has its subject and scope, and no
 * active record agrees with it. A record with a value agrees when it has the same value and the same direction, so a
 * theme edit (`set`) confirms a required color, but a preference does not. A record without a value, as for a layout, agrees only with the same
 * operator. A rule from a file or from the model can be replaced, also in the turn that gives it. A rule without
 * records is replaced only when a replaced record has its exact text.
 */
export function supersededRule(rule: string, history: readonly DesignInstruction[], kind?: RuleKind): boolean {
  const active = activeInstructions(history)
  // The text of a ban can have no word of a ban, as an item below a heading. Then only its kind shows the ban.
  const parsed = readInstructions(rule, 0).map(item =>
    kind === 'forbidden' && item.operator !== 'limit' ? { ...item, operator: 'forbid' as const } : item,
  )
  if (!parsed.length) {
    const text = rule
      .trim()
      .replace(/[.!?]+$/u, '')
      .trim()
    return (
      history.some(item => item.text === text && !active.includes(item)) && !active.some(item => item.text === text)
    )
  }
  // A theme edit gives a `set` record, so `set` and `require` are one direction. Each other operator is its own.
  const direction = (operator: DesignInstruction['operator']) => (operator === 'set' ? 'require' : operator)
  return parsed.every(item => {
    // The records with the clause text of the rule are the records of the rule. A rule from a review has its own
    // kind, so its records can have another operator than the parsed rule.
    const own = history.filter(old => recordKey(old) === recordKey(item) && old.text === item.text)
    if (own.some(old => active.includes(old))) return false
    const operator = own.at(-1)?.operator ?? item.operator
    const related = active.filter(now => recordKey(now) === recordKey(item))
    const agrees = (now: DesignInstruction) =>
      now.value === null && item.value === null
        ? now.operator === operator
        : direction(now.operator) === direction(operator) &&
          String(now.value).toUpperCase() === String(item.value).toUpperCase()
    return related.length > 0 && !related.some(agrees)
  })
}

const COLOR_KEYS = Object.keys(THEME_ROLES)
  .filter(isThemeRole)
  .filter(key => key.startsWith('color.'))

// Words that name a theme role without a color alias. A word can name two roles, as `heading` names the font and
// the size of headings.
const ROLE_WORDS: readonly (readonly [string, readonly ThemeRole[]])[] = [
  ['heading', ['font.heading', 'type.heading']],
  ['headings', ['font.heading', 'type.heading']],
  ['title', ['font.heading', 'type.heading', 'type.display']],
  ['titles', ['font.heading', 'type.heading', 'type.display']],
  ['body', ['font.body', 'type.body']],
  ['font', ['font.heading', 'font.body']],
  ['fonts', ['font.heading', 'font.body']],
  ['typeface', ['font.heading', 'font.body']],
  ['caption', ['type.caption']],
  ['captions', ['type.caption']],
  ['display', ['type.display']],
  ['line', ['type.lineHeight']],
  ['spacing', ['space.unit']],
  ['space', ['space.unit']],
  ['border', ['color.border']],
  ['borders', ['color.border']],
  ['surface', ['color.surface']],
  ['muted', ['color.muted']],
  ['color', COLOR_KEYS],
  ['colors', COLOR_KEYS],
  ['colour', COLOR_KEYS],
  ['colours', COLOR_KEYS],
  ['palette', COLOR_KEYS],
]

const GENERIC_COLORS = new Set(['color', 'colors', 'colour', 'colours'])

/**
 * The theme roles that the words name, with or without a value. A request without a value, as "Make the accent
 * warmer", names the accent. The Host uses this list only to keep from undoing a change that the user can ask for.
 * With `specific`, a word for all colors, as in "Use the colors of my deck", names no role.
 */
export function namedRoles(words: string, extent: 'all' | 'specific' = 'all'): Set<ThemeRole> {
  const tokens = tokenize(words.normalize('NFC'))
  const found = new Set<ThemeRole>()
  // The roles that the token before names. A generic color word after a color role, as `color` in `background
  // color`, belongs to that role. After another role, as in `body color`, it names the text color.
  let previous: ThemeRole[] = []
  for (let at = 0; at < tokens.length; ) {
    const token = tokens[at]
    if (!token) break
    // A color alias names its own role, so `color` in `text color` does not name the other colors.
    const color = colorAt(tokens, at)
    if (color?.roles.length) {
      for (const item of color.roles) found.add(item)
      previous = [...color.roles]
      at += color.words.length
      continue
    }
    const words = token.low === 'm\u00e0u' ? 'color' : token.fold
    if (previous.length && GENERIC_COLORS.has(words)) {
      if (!previous.some(item => item.startsWith('color.'))) found.add('color.text')
      previous = []
      at += 1
      continue
    }
    const named: ThemeRole[] = []
    const role = ROLE_BY_LOWER.get(token.low)
    if (role && isThemeRole(role)) named.push(role)
    // `nen` names the background only with its own grave tone, and `mau` names a color only with its tone.
    if (token.fold === 'nen' && token.raw.normalize('NFD').includes(GRAVE)) named.push('color.background')
    const general = GENERIC_COLORS.has(words) || words === 'palette'
    if (extent === 'all' || !general) for (const [word, roles] of ROLE_WORDS) if (words === word) named.push(...roles)
    for (const item of named) found.add(item)
    previous = named
    at += 1
  }
  return found
}

/**
 * The words of one turn, the roles that they ask to change, and the rules that they take away. The model reads the
 * roles and the rules, so a request counts in each language and without the name of a role. The Host checks the quote
 * of each one (FR-161.a, FR-163.a).
 */
export interface TurnRequest {
  readonly words: string
  readonly roles: ReadonlySet<ThemeRole>
  readonly removedRules: readonly string[]
}

/** The roles that the words name or ask to change. */
export const requestedRoles = ({ words, roles }: TurnRequest, extent?: 'all' | 'specific'): ReadonlySet<ThemeRole> =>
  new Set([...namedRoles(words, extent), ...roles])

const SENTENCE_MARKS = new Set(['.', ',', ';', '!', '?', '\n'])
const DETERMINERS = new Set([...ARTICLES, 'one', 'm\u1ed9t'])

// The verbs before the name of a color that give its use or its source, as in "Take the accent from my deck".
const USE_VERBS: readonly Phrase[] = [
  ...VERBS,
  ...phrases('take', 'keep', 'get', 'extract', 'l\u1ea5y', 'gi\u1eef', 'gi\u1eef nguy\u00ean', 'tr\u00edch'),
  ...phrases('lay', 'giu', 'giu nguyen', 'trich'),
]

// The words after the name of a color that give its use or its source, as in "the accent for titles".
const USE_LINKS = new Set(['for', 'of', 'from', 'per', 'cho', 'c\u1ee7a', 't\u1eeb', 'tu', 'm\u1ed7i', ...SCOPE_WORDS])

/** The end of a list of color names, as in "the accent and the text color", that starts with the name before `end`. */
function colorListEnd(tokens: readonly Token[], end: number): number {
  let last = end
  while (GENERIC_COLORS.has(tokens[last]?.fold ?? '')) last += 1
  if (!CONJUNCTIONS.has(tokens[last]?.low ?? '')) return last

  let next = last + 1
  while (DETERMINERS.has(tokens[next]?.low ?? '')) next += 1
  const color = colorAt(tokens, next)
  return color ? colorListEnd(tokens, next + color.words.length) : last
}

/** True when the text around a color name only tells its use or its source, as in "Use the accent for titles". */
function isUse(tokens: readonly Token[], start: number, end: number): boolean {
  let first = start
  while (DETERMINERS.has(tokens[first - 1]?.low ?? '')) first -= 1
  const last = colorListEnd(tokens, end)

  const before = tokens[first - 1]
  const after = tokens[last]
  const opens =
    !before ||
    before.kind === 'break' ||
    CONJUNCTIONS.has(before.low) ||
    USE_VERBS.some(verb => startsWith(tokens, first - verb.length, verb, 'low'))
  return opens && (!after || SENTENCE_MARKS.has(after.raw) || USE_LINKS.has(after.low))
}

/**
 * True when the words ask for a color of the role without its code, as in "Make the accent green". The Host knows no
 * names of colors, so each sentence with the role asks for one, but not a sentence about its use or its source.
 */
export function asksForColor({ words, roles }: TurnRequest, role: ThemeRole): boolean {
  if (roles.has(role)) return true
  const tokens = tokenize(words.normalize('NFC'))
  for (let at = 0; at < tokens.length; ) {
    const color = colorAt(tokens, at)
    const end = at + (color?.words.length ?? 1)
    const isNamed = color?.roles.includes(role) || ROLE_BY_LOWER.get(tokens[at]?.low ?? '') === role
    if (isNamed && !isUse(tokens, at, end)) return true
    at = end
  }
  return false
}

export function isThemeRole(key: string): key is ThemeRole {
  return Object.hasOwn(THEME_ROLES, key)
}

/**
 * The subjects and the scopes that a text names, with the aliases and the scope words of `readInstructions`. A layout
 * after a scope word, as `on cover`, is a scope. Another layout, a theme role or a gradient is a subject. The Host uses
 * this to find what an open question asks about (FR-171).
 */
export function questionTopics(words: string): {
  readonly subjects: readonly string[]
  readonly scopes: readonly string[]
} {
  const tokens = tokenize(words.normalize('NFC'))
  const subjects = new Set<string>(namedRoles(words))
  const scopes: string[] = []
  for (let at = 0; at < tokens.length; ) {
    const token = tokens[at]
    if (!token) break
    if (SCOPE_WORDS.has(token.low)) {
      const skip = ARTICLES.has(tokens[at + 1]?.low ?? '') ? 2 : 1
      const scope = LAYOUTS.find(item => startsWith(tokens, at + skip, item.words))
      if (scope) {
        if (!scopes.includes(scope.id)) scopes.push(scope.id)
        at += skip + scope.words.length
        continue
      }
    }
    const layout = LAYOUTS.find(item => startsWith(tokens, at, item.words))
    if (layout && isLayoutId(layout.id)) {
      subjects.add('layout.' + layout.id)
      at += layout.words.length
      continue
    }
    if (token.fold === 'gradient' || token.fold === 'gradients') subjects.add('visual.gradient')
    at += 1
  }
  return { subjects: [...subjects], scopes }
}
