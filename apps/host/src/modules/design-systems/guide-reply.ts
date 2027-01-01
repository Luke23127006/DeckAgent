import { DesignError, type BrandReading } from '@deckagent/design'
import * as z from 'zod'
import type { BrandTextFile } from './brand-files.store.ts'
import { isThemeRole, type TurnRequest } from './design-instructions.ts'
import { isReplaced } from './design-review.ts'
import { entryName, hasQuote, quoteFinder, quoteWords, wordKey } from './file-quotes.ts'
import { isRecord } from './ooxml-theme.ts'

const KEYS = [
  'theme',
  'rules',
  'notUsed',
  'conflicts',
  'fileSources',
  'profile',
  'insights',
  'files',
  'colors',
  'logo',
  'requests',
]

const COLOUR_ROLES = [
  'accent',
  'accent2',
  'accent3',
  'text',
  'muted',
  'background',
  'surface',
  'border',
  'none',
] as const

const place = z.object({ file: z.string(), location: z.string() })

const ruleSchema = z.object({
  text: z.string().trim().min(1),
  kind: z.enum(['required', 'preferred', 'forbidden', 'none']),
  from: place.nullable().default(null),
})

const fileSchema = z.object({ file: z.string(), kind: z.enum(['guideline', 'document']) })

const colourSchema = z.object({
  value: z
    .string()
    .regex(/^#[0-9a-f]{6}$/iu)
    .transform(value => value.toUpperCase()),
  // A role that the design does not have is no role. A use must be clear, because a banned color is no color.
  role: z.enum(COLOUR_ROLES).catch('none'),
  use: z.enum(['allowed', 'banned']),
  quote: z.string().trim().min(1),
  from: place,
})

// The items of `colors` have the short name of a role, so a request can have it too.
const requestSchema = z.object({
  role: z
    .string()
    .transform(role => (role.includes('.') ? role : 'color.' + role))
    .refine(isThemeRole),
  quote: z.string().trim().min(1),
})

/** A rule that the words take away or replace. It is another form of an item of `requests`. */
const removalSchema = z.object({ rule: z.string().trim().min(1), quote: z.string().trim().min(1) })

export type ModelRule = z.infer<typeof ruleSchema>
export type ModelFile = z.infer<typeof fileSchema>
export type ModelColour = z.infer<typeof colourSchema>
type ModelRequest = z.infer<typeof requestSchema>
type ModelRemoval = z.infer<typeof removalSchema>

/**
 * One reply of the model: the rules, the kind of each file and the colors with their evidence, the changes that the words
 * ask for, and all other fields.
 */
export interface GuideReply {
  readonly rules: readonly ModelRule[]
  readonly files: readonly ModelFile[]
  readonly colours: readonly ModelColour[]
  readonly requests: readonly ModelRequest[]
  readonly removals: readonly ModelRemoval[]
  readonly rest: Readonly<Record<string, unknown>>
}

function invalid(reason: string): never {
  throw new DesignError('DESIGN_READING_INVALID', reason)
}

/** The items of a list that have the correct form. An item of these lists is optional, so it does not refuse the reply. */
function validItems<T>(value: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown) => {
    const parsed = schema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })
}

/**
 * The parts of a reply. A rule with a wrong form refuses the reply, because its text without its kind can mislead. The
 * Host knows the kind of each `starting` rule, so such a rule can be only a text. The model can also give it with other
 * marks or capitals, and it is still the same rule.
 */
export function decodeGuideReply(json: unknown, starting: readonly string[]): GuideReply {
  if (!isRecord(json)) return invalid('The argument json needs one object with the keys ' + KEYS.join(', ') + '.')
  const { rules: ruleList, files, colors, requests, ...rest } = json
  const unknown = Object.keys(rest).filter(key => !KEYS.includes(key))
  if (unknown.length > 0)
    return invalid('The reading has unknown keys: ' + unknown.join(', ') + '. Use only ' + KEYS.join(', ') + '.')

  if (Object.hasOwn(json, 'theme') && !Array.isArray(ruleList))
    return invalid('A complete reading needs the key rules with a list. Each rule is { text, kind, from }.')

  const rows = Array.isArray(ruleList)
    ? ruleList.map((item: unknown) =>
        typeof item === 'string' && starting.includes(item) ? { text: item, kind: 'preferred', from: null } : item,
      )
    : (ruleList ?? [])
  const rules = z.array(ruleSchema).safeParse(rows)
  if (!rules.success) {
    const issues = rules.error.issues.slice(0, 3)
    return invalid(issues.map(issue => ['rules', ...issue.path].join('.') + ': ' + issue.message).join('; '))
  }
  const known = new Map(starting.map(rule => [wordKey(rule), rule]))
  const exact = (rule: string) => known.get(wordKey(rule)) ?? rule
  return {
    rules: rules.data.map(rule => ({ ...rule, text: exact(rule.text) })),
    files: validItems(files, fileSchema),
    colours: validItems(colors, colourSchema),
    requests: validItems(requests, requestSchema),
    removals: validItems(requests, removalSchema).map(item => ({ ...item, rule: exact(item.rule) })),
    rest,
  }
}

/** The request of a turn. An item of the model counts only when the words have its quote (FR-161.a, FR-163.a). */
export function turnRequest(
  words: string,
  { requests, removals }: Pick<GuideReply, 'requests' | 'removals'>,
): TurnRequest {
  const isAsked = ({ quote }: { readonly quote: string }) => hasQuote(words, quote)
  return {
    words,
    roles: new Set(requests.filter(isAsked).map(({ role }) => role)),
    removedRules: removals.filter(isAsked).map(({ rule }) => rule),
  }
}

/** The items of both lists. An item of the answer never changes an item that the reading has. */
function withNew<T>(before: readonly T[], answer: readonly T[], id: (item: T) => string): T[] {
  const known = new Set(before.map(id))
  return [...before, ...answer.filter(item => !known.has(id(item)))]
}

/**
 * The reading after one more reply. An answer without a theme only adds items. Another reply is the complete reading
 * again, so a part that the model takes away stays away. Only an empty list of rules, files or colors keeps its items.
 */
export function joinReplies(before: GuideReply | null, reply: GuideReply): GuideReply {
  if (!before) return reply
  if (!Object.hasOwn(reply.rest, 'theme'))
    return {
      rules: withNew(before.rules, reply.rules, item => wordKey(item.text)),
      files: withNew(before.files, reply.files, item => item.file),
      colours: withNew(before.colours, reply.colours, item => item.value),
      requests: withNew(before.requests, reply.requests, item => item.role),
      removals: withNew(before.removals, reply.removals, item => wordKey(item.rule)),
      rest: { ...before.rest, ...reply.rest },
    }
  return {
    rules: reply.rules.length > 0 ? reply.rules : before.rules,
    files: reply.files.length > 0 ? reply.files : before.files,
    colours: reply.colours.length > 0 ? reply.colours : before.colours,
    requests: reply.requests.length > 0 ? reply.requests : before.requests,
    removals: reply.removals.length > 0 ? reply.removals : before.removals,
    rest: reply.rest,
  }
}

/** A text part that can state a rule or a color: no text of a sample slide and no style summary. */
export const isGuideText = (file: string, label: string) =>
  label !== 'style summary' && !label.startsWith('slide ') && !file.toLowerCase().endsWith('.pptx')

/** The kind that the model gives to the file of a part, or null. The model can name a ZIP file or the file in it. */
export function fileKind(files: readonly ModelFile[], file: string, label: string): ModelFile['kind'] | null {
  const entry = entryName(file, label)
  const names = entry === file ? [file] : [entry, `${file} (${entry})`, file]
  for (const name of names) {
    const found = files.find(item => item.file === name)
    if (found) return found.kind
  }
  return null
}

/** How the reading takes each file with guide text. The Host reads a file without a kind as a guideline. */
export function fileKinds(files: readonly BrandTextFile[], kinds: readonly ModelFile[]): ModelFile[] {
  return files.flatMap(({ name, parts }) => {
    const labels = parts.map(part => part.label).filter(label => isGuideText(name, label))
    const first = new Map(labels.toReversed().map(label => [entryName(name, label), label]))
    return [...first]
      .toReversed()
      .map(([file, label]) => ({ file, kind: fileKind(kinds, name, label) ?? ('guideline' as const) }))
  })
}

const ABOVE_LIMIT = 160

export const REMOVED_RULE_REASON = 'You removed this rule during review.'

type UnusedItem = BrandReading['notUsed'][number]

/** True for the unused item of a rule that the words or an edit of the user take away. */
export const isTakenAway = (item: UnusedItem): item is Extract<UnusedItem, { kind: 'other' }> =>
  item.kind === 'other' && (item.reason === REMOVED_RULE_REASON || isReplaced(item))

/** The unused items without a rule that the design has again, because a later turn or an edit gave it back. */
export function withoutRestoredRules({ notUsed, rules }: Pick<BrandReading, 'notUsed' | 'rules'>): UnusedItem[] {
  const current = new Set(rules.map(wordKey))
  return notUsed.filter(item => !isTakenAway(item) || !current.has(wordKey(item.text)))
}

/**
 * The line above each rule in its guideline, or null. The text of a rule alone can hide its meaning, as an item below
 * the heading "Don't", so the user sees the line in the review. Another rule of the same place is not that line, also
 * when the draft no longer has it.
 */
export function linesAbove(
  files: readonly BrandTextFile[],
  { rules, ruleSources, notUsed }: Pick<BrandReading, 'rules' | 'ruleSources' | 'notUsed'>,
): (string | null)[] {
  const quotes = quoteFinder(files)
  const placed = [
    ...rules.map((text, index) => ({ text, from: ruleSources[index] ?? null })),
    ...notUsed.filter(isTakenAway),
  ]
  return rules.map((rule, index) => {
    const from = ruleSources[index]
    if (!from || !isGuideText(from.file, from.location)) return null
    const others = placed.filter(item => item.from?.file === from.file && item.from.location === from.location)
    const line = quotes.lineAbove(
      rule,
      from,
      others.map(item => item.text),
    )
    return line && line.length > ABOVE_LIMIT ? line.slice(0, ABOVE_LIMIT).trimEnd() + '\u2026' : line
  })
}

/** The facts that a reading leaves open: each file without a kind, and each color code without an answer. */
export interface OpenFacts {
  readonly files: readonly string[]
  readonly colours: readonly { readonly value: string; readonly from: z.infer<typeof place> }[]
}

export function openFacts(reply: GuideReply, files: readonly BrandTextFile[]): OpenFacts {
  const open = new Set<string>()
  const answered = new Set(reply.colours.map(item => item.value))
  const colours = new Map<string, OpenFacts['colours'][number]>()
  for (const { name, parts } of files)
    for (const { label, text } of parts) {
      if (!isGuideText(name, label)) continue
      const kind = fileKind(reply.files, name, label)
      if (kind === null) open.add(entryName(name, label))
      if (kind === 'document') continue
      for (const word of quoteWords(text)) {
        const value = word.toUpperCase()
        if (/^#[0-9A-F]{6}$/u.test(value) && !answered.has(value) && !colours.has(value))
          colours.set(value, { value, from: { file: name, location: label } })
      }
    }
  return { files: [...open], colours: [...colours.values()] }
}

/**
 * The question of the Host for the open facts, or null. `keptRules` has the rules that the reading calls unused, but
 * that stay, because no request of the words takes them away (FR-161.a). The Host asks one time, and the question is no
 * repair of the model.
 */
export function factsQuestion({ files, colours }: OpenFacts, keptRules: readonly string[]): string | null {
  const lists: readonly { readonly key: string; readonly text: string }[] = [
    ...(files.length > 0 ? [{ key: 'files', text: 'files has no kind for: ' + files.join(', ') + '.' }] : []),
    ...(colours.length > 0
      ? [{ key: 'colors', text: 'colors has no item for: ' + colours.map(item => item.value).join(', ') + '.' }]
      : []),
    ...(keptRules.length > 0
      ? [
          {
            key: 'requests',
            text: `requests has no item { rule, quote } with the words that take these rules away: ${keptRules.map(rule => JSON.stringify(rule)).join(', ')}. The Host keeps each rule that the words do not take away.`,
          },
        ]
      : []),
  ]
  if (lists.length === 0) return null
  return [
    'The Host keeps this reading and needs more facts. This is no error.',
    ...lists.map(item => item.text),
    `Call propose_design_system again. This time, json has only the missing items: { ${lists.map(item => item.key).join(', ')} }.`,
  ].join('\n')
}
