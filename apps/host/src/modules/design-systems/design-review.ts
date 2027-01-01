import {
  contrast,
  DesignError,
  designForLayout,
  MIN_CONTRAST,
  slideKindStyle,
  type DesignSnapshot,
  type DesignSystem,
  type BrandReading,
  type BrandSource,
  type DesignProfile,
} from '@deckagent/design'
import type {
  DesignImportReport,
  DesignSystemProposal,
  DesignInsights,
  DesignReview,
  DesignLayoutId,
} from '@deckagent/host-contracts'
import { draftSnapshot, type DraftFields } from './design-draft.ts'
import { sameThemeValue, themeMethods } from './design-evidence.ts'
import {
  decidedInstructions,
  layoutOf,
  questionTopics,
  supersededRule,
  type RuleKind,
  type DesignInstruction,
} from './design-instructions.ts'
import { hasQuote, wordKey } from './file-quotes.ts'
import type { GuidelineColours } from './guideline-colours.ts'

const REPLACED_REASON = 'Replaced by your rules.'

type UnusedText = Extract<BrandReading['notUsed'][number], { kind: 'other' }>

/** True for the unused item of a rule that the words of the user replace. The model can explain it after the reason. */
export const isReplaced = (item: BrandReading['notUsed'][number]): item is UnusedText =>
  item.kind === 'other' && item.reason.startsWith(REPLACED_REASON)

/** The color of a fill with an opacity over a background: each RGB channel is `alpha * fill + (1 - alpha) * background`. */
function blend(fill: string, background: string, alpha: number) {
  const channel = (color: string, at: number) => Number.parseInt(color.slice(at, at + 2), 16)
  return (
    '#' +
    [1, 3, 5]
      .map(at => Math.round(alpha * channel(fill, at) + (1 - alpha) * channel(background, at)))
      .map(value => value.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  )
}

/** The lowest contrast of large text and of a graphic (WCAG 2.2, 1.4.3 and 1.4.11). */
const LARGE_TEXT_CONTRAST = 3

/** 14 pt on a slide of 1280 px, which is 960 pt wide, in full pixels. */
const READABLE_BODY = 19

// The layouts with their own frame and colors. A closing slide uses the cover style.
const FRAME_LAYOUTS = ['title-body', 'cover', 'section'] as const

/** True when a fill of the effective frame of a layout is hard to read against the text of the layout. */
function lowFrameContrast(snapshot: DesignSnapshot, layout: (typeof FRAME_LAYOUTS)[number]) {
  const design = designForLayout(snapshot, layout)
  const text = design.theme['color.text']
  const gradient = slideKindStyle(snapshot, layout)?.gradient
  const backgrounds = [design.theme['color.background'], ...(gradient ? [gradient] : [])]
  return (design.frame ?? []).some(shape => {
    const fill = shape.fill
    return (
      fill !== null &&
      backgrounds.some(background => contrast(blend(fill, background, shape.opacity ?? 1), text) < MIN_CONTRAST)
    )
  })
}

/**
 * The blockers and the warnings of the entire draft (FR-099.j, FR-170). The Host checks the theme contrast, the
 * catalog entry and the render snapshot of the draft, the required and the excluded layouts of the review, the
 * effective frame of each slide kind against its text, and the logo corner against the chrome.
 */
export function checkDesign(draft: DraftFields, review?: DesignReview): { blocking: string[]; warnings: string[] } {
  const { theme } = draft
  const blocking: string[] = []
  const warnings: string[] = []
  for (const background of ['color.background', 'color.surface'] as const) {
    if (contrast(theme['color.text'], theme[background]) < MIN_CONTRAST)
      blocking.push('Increase contrast between color.text and ' + background + '.')
    if (contrast(theme['color.muted'], theme[background]) < MIN_CONTRAST)
      warnings.push('Check muted text against ' + background + '.')
    if (contrast(theme['color.accent'], theme[background]) < LARGE_TEXT_CONTRAST)
      warnings.push(
        `Check the accent color against the ${background} color. Big numbers and card titles use the accent.`,
      )
  }
  if (contrast(theme['color.onAccent'], theme['color.accent']) < MIN_CONTRAST)
    warnings.push('Check the text color on the accent background.')
  if (
    theme['type.heading'] < theme['type.body'] ||
    theme['type.display'] < theme['type.heading'] ||
    theme['type.body'] < theme['type.caption']
  )
    warnings.push('Check the order of display, heading, body and caption sizes.')
  if (theme['type.body'] < READABLE_BODY)
    warnings.push(`The type.body is small for a slide. A size of ${READABLE_BODY} px or more is easier to read.`)
  let snapshot: DesignSnapshot | null = null
  try {
    snapshot = draftSnapshot(draft)
  } catch (error) {
    if (!(error instanceof DesignError)) throw error
    blocking.push('Check the design values.')
  }
  const layouts = new Set<string>(draft.profile?.layouts.map(item => item.id) ?? [])
  for (const id of review?.requiredLayouts ?? [])
    if (!layouts.has(id)) blocking.push('Review the required layout ' + id + '.')
  for (const id of review?.excludedLayouts ?? [])
    if (layouts.has(id)) blocking.push('Remove the excluded layout ' + id + '.')
  const drawn = snapshot
  if (drawn && FRAME_LAYOUTS.some(layout => lowFrameContrast(drawn, layout)))
    blocking.push('Increase contrast between color.text and the frame.')
  const corner = draft.brandAssets.find(asset => asset.kind === 'logo')?.placement?.corner
  if (corner && draft.slideLayout?.chrome?.some(item => item.corner === corner))
    blocking.push('Move the logo to another corner.')
  return { blocking: [...new Set(blocking)], warnings: [...new Set(warnings)] }
}

// The blockers that `checkDesign` gives from the draft alone. The save computes them again from the placed draft.
const DRAFT_BLOCKERS = [
  'Increase contrast between color.text and ',
  'Check the design values.',
  'Review the required layout ',
  'Remove the excluded layout ',
  'Move the logo to another corner.',
]

/**
 * The blockers of the exact data of a save (FR-168, FR-171): the checks of the entire draft, the blockers, the
 * conflicts and the open questions of the report, the count of rule sources, and the citation of each theme source.
 * A `file` source needs a citation, and a `kept` or `inferred` source has none. A `words` source has a citation only
 * for a font that the user selected for the role. With no report, only the draft is checked.
 */
export function checkFinal(draft: DraftFields, report: DesignImportReport | null): string[] {
  const blocking = [...checkDesign(draft, report?.review).blocking]
  if (report) {
    // A blocker of the draft in the review can be stale: the final logo placement can resolve it.
    blocking.push(
      ...(report.review?.blocking ?? []).filter(message => !DRAFT_BLOCKERS.some(start => message.startsWith(start))),
    )
    if (report.conflicts.length) blocking.push('Answer the open conflicts.')
    if (report.review?.questions?.length) blocking.push('Answer the open questions.')
    if (report.ruleSources.length !== draft.rules.length) blocking.push('Check the sources of the rules.')
    for (const role of Object.keys(draft.theme) as (keyof typeof draft.theme)[]) {
      const source = report.sources[role]
      const cite = report.fileSources[role]
      const font = draft.brandAssets.find(asset => asset.kind === 'font' && asset.role === role)
      const selected =
        !!font &&
        cite?.file === font.name &&
        cite.location === 'font file' &&
        !!report.review?.fileUses?.some(row => row.file === font.name && row.use === role && row.source === 'words')
      const valid = source === 'file' ? !!cite : source === 'words' ? !cite || selected : !cite
      if (!valid) blocking.push('Check the source of ' + role + '.')
    }
  }
  return [...new Set(blocking)]
}

/** The layout IDs of the global records with the operator. */
function globalLayouts(instructions: readonly DesignInstruction[], operator: DesignInstruction['operator']) {
  const ids = new Set<DesignLayoutId>()
  for (const item of instructions) {
    const id = layoutOf(item.subject)
    if (id && item.scope === 'all' && item.operator === operator) ids.add(id)
  }
  return [...ids]
}

/** The layout IDs that the user requires for the whole deck (FR-167). */
export function requiredLayouts(instructions: readonly DesignInstruction[]): DesignLayoutId[] {
  return globalLayouts(instructions, 'require')
}

const isColorRole = (subject: string): subject is keyof BrandReading['theme'] & `color.${string}` =>
  subject.startsWith('color.') && subject !== 'color.any'

const ruleKey = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#]+/gu, ' ')
    .trim()

/**
 * The user instructions for one layout or one part of the deck that the rules do not have yet. Each becomes a rule
 * with its kind, and it does not change the whole deck (FR-167).
 */
export function scopedRules(
  rules: readonly string[],
  instructions: readonly DesignInstruction[],
): { text: string; kind: RuleKind }[] {
  const known = new Set(rules.map(ruleKey))
  const result = new Map<string, { text: string; kind: RuleKind }>()
  for (const item of instructions) {
    if (item.scope === 'all' || !item.text || known.has(ruleKey(item.text))) continue
    const kind =
      item.operator === 'forbid'
        ? 'forbidden'
        : item.operator === 'require' || item.operator === 'limit'
          ? 'required'
          : 'preferred'
    const found = result.get(item.text)
    if (!found || (found.kind === 'preferred' && kind !== 'preferred') || kind === 'forbidden')
      result.set(item.text, { text: item.text, kind })
  }
  return [...result.values()]
}

/**
 * The reading with the inherited rules that later turns do not replace (FR-161). A replaced rule leaves the rules,
 * also when the model repeats it, and stays once in `notUsed`. `removed` has the rules that the words take away
 * (FR-161.a). The new rules come first, then the inherited rules in their order. Each rule keeps its source.
 */
export function preserveRules(
  from: DesignSystem,
  reading: BrandReading,
  refining: boolean,
  history: readonly DesignInstruction[],
  kinds: ReadonlyMap<string, RuleKind>,
  removed: readonly string[],
): BrandReading {
  const rows = reading.rules.map((rule, index) => ({ rule, source: reading.ruleSources[index] ?? null }))
  // The model can also name a new rule of the words. Such a rule has no source, and the words do not take it away.
  const known = new Set([...from.rules, ...rows.flatMap(row => (row.source ? [row.rule] : []))].map(wordKey))
  const taken = new Set(removed.map(wordKey).filter(rule => known.has(rule)))
  const isSuperseded = (rule: string) => taken.has(wordKey(rule)) || supersededRule(rule, history, kinds.get(rule))
  const inheriting = refining || from.id !== 'deckagent-neutral'
  const extra = inheriting ? from.rules.filter(rule => !reading.rules.includes(rule)) : []
  const kept = rows.filter(row => !isSuperseded(row.rule))
  const replaced = new Map(
    [...rows.filter(row => !kept.includes(row)).map(row => row.rule), ...extra.filter(isSuperseded)].map(
      rule => [wordKey(rule), rule] as const,
    ),
  )
  const added = extra.filter(rule => !replaced.has(wordKey(rule)))
  return {
    ...reading,
    rules: [...kept.map(row => row.rule), ...added],
    ruleSources: [...kept.map(row => row.source), ...added.map(() => null)],
    notUsed: [
      // The model can explain a replaced rule in its own words. The item of the Host tells the same.
      ...reading.notUsed.filter(item => item.kind !== 'other' || !replaced.has(wordKey(item.text))),
      ...Array.from(replaced, ([words, text]) => ({
        kind: 'other' as const,
        text,
        reason: REPLACED_REASON,
        from: rows.find(row => wordKey(row.rule) === words)?.source ?? null,
      })),
    ],
  }
}

/**
 * The open conflicts after a change of the rules. A rule that leaves the draft is no value of a conflict any more, and
 * a conflict needs two values, so the user answers it when one of its two rules goes (UC-010.A7, FR-096.p). A value can
 * have the place of its rule after the text, so its rule is the longest one with all its words in the value.
 */
export function withoutGoneRules(
  conflicts: BrandReading['conflicts'],
  before: readonly string[],
  after: readonly string[],
): BrandReading['conflicts'] {
  const now = new Set(after.map(wordKey))
  const rules = [...new Set([...before, ...after].map(wordKey))].toSorted((a, b) => b.length - a.length)
  const isGone = (value: string) => {
    const rule = rules.find(item => hasQuote(value, item))
    return rule !== undefined && !now.has(rule)
  }
  return conflicts.flatMap(conflict => {
    const values = conflict.values.filter(value => !isGone(value))
    return values.length > 1 ? [{ ...conflict, values }] : []
  })
}

// A literal instruction takes precedence over a value read from a file (UC-010.A12). Only a role with one distinct
// value for the whole deck changes.
export function preferWords(reading: BrandReading, instructions: readonly DesignInstruction[]): BrandReading {
  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  const notUsed = [...reading.notUsed]
  let conflicts = reading.conflicts
  const values = new Map<keyof typeof theme, Set<string>>()
  for (const item of instructions) {
    if (item.scope !== 'all' || item.operator === 'forbid' || item.operator === 'limit') continue
    if (!isColorRole(item.subject) || typeof item.value !== 'string') continue
    values.set(item.subject, (values.get(item.subject) ?? new Set()).add(item.value))
  }
  for (const [key, set] of values) {
    const [value] = [...set]
    const file = fileSources[key]
    if (set.size !== 1 || value === undefined || !file) continue
    if (theme[key] !== value)
      notUsed.push({ kind: 'other', text: String(theme[key]), reason: REPLACED_REASON, from: file })
    Object.assign(theme, { [key]: value })
    sources[key] = 'words'
    delete fileSources[key]
    conflicts = conflicts.filter(c => !(c.subject === key && (c.scope ?? 'all') === 'all'))
  }
  return { ...reading, theme, sources, fileSources, notUsed, conflicts }
}

const HIDDEN_REASON = 'The contrast of this color with the background is below 4.5.'

/** True for a value that the Host only counted on the pages of a PDF. */
const isPdfCount = (from: BrandSource | undefined) =>
  from?.location === 'style summary' && from.file.toLowerCase().endsWith('.pdf')

/**
 * The reading with a readable muted text (decisions of the owner on 27/12/2026). A new background can hide the muted
 * color of `base`. When no file and no words give a muted color, the muted text then takes the text color. A color that
 * is only counted on the pages of a PDF is no decision of a brand, so a hidden one gives way to the muted color of
 * `start` or to the text color. A color in the text of a guideline stays.
 */
export function withReadableMuted(
  start: DesignSystem,
  base: DesignSystem,
  reading: BrandReading,
  guide: GuidelineColours,
): BrandReading {
  const { theme, sources } = reading
  const muted = theme['color.muted']
  const background = theme['color.background']
  const isReadable = (value: string) => contrast(value, background) >= MIN_CONTRAST
  if (isReadable(muted)) return reading

  const source = sources['color.muted']
  const from = reading.fileSources['color.muted']
  const isCounted = source === 'file' && isPdfCount(from) && !guide.has(muted.toUpperCase())
  const isInherited =
    source !== 'file' &&
    source !== 'words' &&
    !sameThemeValue(background, base.theme['color.background']) &&
    sameThemeValue(muted, base.theme['color.muted'])
  if (!isCounted && !isInherited) return reading

  const own = start.theme['color.muted']
  const text = theme['color.text']
  const isOwn = isCounted && (isReadable(own) || !isReadable(text))
  const other = isReadable(text) ? text : muted
  const value = isOwn ? own : other
  if (sameThemeValue(value, muted)) return reading

  const fileSources = { ...reading.fileSources }
  delete fileSources['color.muted']
  return {
    ...reading,
    theme: { ...theme, 'color.muted': value },
    sources: { ...sources, 'color.muted': isOwn ? 'kept' : 'inferred' },
    fileSources,
    notUsed: isCounted
      ? [...reading.notUsed, { kind: 'other', text: `color.muted ${muted}`, reason: HIDDEN_REASON, from: from ?? null }]
      : reading.notUsed,
  }
}

/** The profile without the layouts that the user forbids for the whole deck. A limit or a preference is no ban. */
export function filterLayouts(
  profile: DesignProfile | undefined,
  instructions: readonly DesignInstruction[],
): { profile: DesignProfile | undefined; removed: DesignProfile['layouts']; excluded: DesignLayoutId[] } {
  const excluded = globalLayouts(instructions, 'forbid')
  const removed = profile?.layouts.filter(item => excluded.includes(item.id)) ?? []
  return {
    profile: profile ? { ...profile, layouts: profile.layouts.filter(item => !excluded.includes(item.id)) } : undefined,
    removed,
    excluded,
  }
}

export function reviewProposal(
  proposal: DesignSystemProposal,
  from: DesignSystem,
  words: string,
  insights: DesignInsights,
  instructions: readonly DesignInstruction[],
  edited: string[] = [],
  references: string[] = [],
): DesignReview {
  const { blocking, warnings } = checkDesign(proposal, {
    blocking: [],
    warnings: [],
    inheritedRules: [],
    requiredLayouts: requiredLayouts(decidedInstructions(instructions, proposal.conflicts)),
    ...(insights.excludedLayouts ? { excludedLayouts: insights.excludedLayouts } : {}),
  })
  const { theme, profile, notUsed } = proposal
  const questions = [...(insights.questions ?? [])]
  const colors = Object.entries(theme).flatMap(([key, value]) => (key.startsWith('color.') ? [String(value)] : []))
  // The Host applies neither side of an open conflict, so its records block nothing (FR-164).
  const decided = decidedInstructions(instructions, proposal.conflicts)
  // A theme edit gives a `set` record with the text of its role and its value.
  const lastEdit = Math.max(
    0,
    ...decided.flatMap(item =>
      item.operator === 'set' && item.text === item.subject + ' ' + item.value ? [item.turn] : [],
    ),
  )
  for (const item of decided) {
    if (item.scope !== 'all' || typeof item.value !== 'string') continue
    if (item.subject !== 'color.any' && !isColorRole(item.subject)) continue
    const value = item.value.toUpperCase()
    const included = isColorRole(item.subject)
      ? String(theme[item.subject]).toUpperCase() === value
      : colors.some(color => color.toUpperCase() === value)
    if (item.operator === 'forbid') {
      if (included) blocking.push('Remove the excluded color ' + item.value + '.')
      continue
    }
    if (item.operator !== 'set' && item.operator !== 'require') continue
    // A theme edit after a request for any color can change that color away. An edit of a role replaces the records
    // of the role, so it needs no other check.
    const replaced =
      item.subject === 'color.any' &&
      lastEdit > item.turn &&
      notUsed.some(
        entry =>
          entry.kind === 'other' && entry.text.toUpperCase() === value && entry.reason === 'Changed during review.',
      )
    if (!included && !replaced) blocking.push('Check the requested color ' + item.value + '.')
  }
  if (notUsed.some(item => item.kind === 'font'))
    warnings.push('Add the missing font files or review the fallback fonts.')
  if (!profile?.layouts.length) warnings.push('No preferred layout was identified.')
  const needsConfirmation =
    // Only a deck can be the sole starting input. A file-only request still needs a design.
    (!proposal.deck ||
      !!(words.trim() || insights.purpose || insights.audience || insights.direction || references.length)) &&
    !edited.includes('keepBase') &&
    !proposal.brandAssets.length &&
    !proposal.frame.length &&
    !proposal.slideLayout &&
    !profile?.layouts.length &&
    !Object.keys(profile?.tokens ?? {}).length &&
    !Object.keys(profile?.visual ?? {}).length &&
    !Object.keys(profile?.components ?? {}).length &&
    proposal.rules.every(rule => from.rules.includes(rule)) &&
    // An inherited source of a saved version is not a change, so the check compares the values.
    (Object.keys(theme) as (keyof typeof theme)[]).every(role => sameThemeValue(theme[role], from.theme[role])) &&
    !notUsed.length
  if (needsConfirmation) {
    questions.push('No change was detected. Which colors, layout or style should change?')
    blocking.push('Confirm the starting design or revise the draft.')
  }
  const inheritedRules = proposal.rules.flatMap((rule, i) => (from.rules.includes(rule) ? [i] : []))
  // The Host gives the inferred roles and the methods from the final sources. A label of the model is not used.
  const roles = Object.keys(theme) as (keyof typeof theme)[]
  return {
    ...insights,
    inferred: roles.filter(role => proposal.sources[role] === 'inferred'),
    methods: themeMethods(proposal, edited),
    needsConfirmation,
    questions: [...new Set(questions)],
    inheritedRules,
    blocking,
    warnings,
    ...(references.length ? { references } : {}),
    ...(edited.length ? { edited } : {}),
  }
}

export function retainEvidence(prior: BrandReading, reading: BrandReading): BrandReading {
  const sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  // A replaced rule stays once in notUsed, with the source of the rule in the prior reading.
  const notUsed = [...prior.notUsed]
  for (const item of reading.notUsed) {
    if (!isReplaced(item)) {
      notUsed.push(item)
      continue
    }
    if (notUsed.some(old => isReplaced(old) && old.text === item.text)) continue
    const at = prior.rules.findIndex(rule => wordKey(rule) === wordKey(item.text))
    notUsed.push({ ...item, from: item.from ?? prior.ruleSources[at] ?? null })
  }
  for (const key of Object.keys(sources) as (keyof typeof sources)[]) {
    const same = sameThemeValue(reading.theme[key], prior.theme[key])
    // A value that equals the value of the prior turn keeps the prior evidence, also when the model repeats it.
    if (sources[key] === 'kept' || (same && prior.sources[key] !== 'kept' && sources[key] !== 'words')) {
      sources[key] = prior.sources[key]
      const file = prior.fileSources[key]
      if (file) fileSources[key] = file
      else delete fileSources[key]
    } else if (!same && prior.sources[key] !== 'kept') {
      notUsed.push({
        kind: 'other',
        text: String(prior.theme[key]),
        reason: 'Changed during review.',
        from: prior.fileSources[key] ?? null,
      })
    }
  }
  return {
    ...reading,
    sources,
    fileSources,
    notUsed,
    // A rule keeps the source of the same rule text at the same occurrence in the prior reading.
    ruleSources: reading.rules.map((rule, i) => {
      const count = reading.rules.slice(0, i).filter(item => item === rule).length
      const at = prior.rules.flatMap((item, index) => (item === rule ? [index] : []))[count]
      return reading.ruleSources[i] ?? (at === undefined ? null : (prior.ruleSources[at] ?? null))
    }),
    ...(reading.logoPlacementFrom === 'kept'
      ? { logoPlacementFrom: prior.logoPlacementFrom, logoPlacementFile: prior.logoPlacementFile }
      : {}),
  }
}

/** The text of a question for a comparison: NFC and no white space at the ends. */
const questionKey = (question: string) => question.normalize('NFC').trim()

/**
 * The subject and the scope that a question asks about, or null when the question is unbound. The aliases and the
 * scope words are the ones of the instruction reader, and a role name needs no value. A question binds one subject
 * and at most one scope.
 */
function questionSubject(question: string): { readonly subject: string; readonly scope: string } | null {
  const { subjects, scopes } = questionTopics(question)
  const [subject] = subjects
  return subject && subjects.length === 1 && scopes.length <= 1 ? { subject, scope: scopes[0] ?? 'all' } : null
}

/** True when a change of the user answers the subject and the scope: a value for a role, or a decision about a layout or a visual. */
function answers(bound: { readonly subject: string; readonly scope: string }, change: DesignInstruction) {
  if (change.subject !== bound.subject || change.scope !== bound.scope) return false
  // A layout or a visual subject, as a gradient, has no value, so a decision about it is the answer.
  if (layoutOf(bound.subject) || bound.subject.startsWith('visual.'))
    return change.operator === 'require' || change.operator === 'forbid' || change.operator === 'prefer'
  return (change.operator === 'set' || change.operator === 'require') && change.value !== null
}

/**
 * The open questions after a turn (FR-171). A prior question stays until a change of this turn answers its subject
 * and scope, or a label `Q`, its number from 1 and a colon gives an answer. The label starts a line or follows a space
 * or a mark. An answered question stays closed when the new reading of this turn repeats its text, because the answer of
 * the user comes first. An open question that the reading repeats stays once. New questions follow in reading order. An
 * unbound question stays until a numbered answer.
 */
export function mergeQuestions(
  prior: readonly string[],
  current: readonly string[],
  words: string,
  changes: readonly DesignInstruction[],
): string[] {
  const numbered = new Set<number>()
  // A user often answers several questions on one line, as `Q1: Yes. Q2: No.`, so a label can follow a space or a mark.
  for (const match of words.matchAll(/(?:^|[\s.,;:!?)])q(\d+)\s*:\s*\S/giu)) {
    const number = Number(match[1])
    if (number >= 1 && number <= prior.length) numbered.add(number)
  }
  const answered = prior.filter((question, at) => {
    if (numbered.has(at + 1)) return true
    const bound = questionSubject(question)
    return bound !== null && changes.some(change => answers(bound, change))
  })
  const closed = new Set(answered.map(questionKey))
  const open = [...prior, ...current].map(questionKey).filter(text => text && !closed.has(text))
  return [...new Set(open)]
}
