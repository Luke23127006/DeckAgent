import {
  contrast,
  MIN_CONTRAST,
  type BrandReading,
  type BrandSource,
  type Characteristic,
  type DesignSystem,
  type PptxShape,
  type PptxSlideText,
} from '@deckagent/design'
import type { DesignSystemProposal } from '@deckagent/host-contracts'
import type { BrandTextFile, PptxSample } from './brand-files.store.ts'
import { declaredColors, declaredConflicts } from './declared-conflicts.ts'
import { containsLiteral, sameThemeValue } from './design-evidence.ts'
import { asksForColor, beforeBan, namedRoles, questionTopics, type DesignInstruction } from './design-instructions.ts'
import { DECLARED_THEME } from './ooxml-theme.ts'
import { clauses, SENTENCE_END } from './sample-content.ts'

const OBSERVED_ROLES = ['background', 'surface', 'accent', 'heading', 'body'] as const

export type ObservedRole = (typeof OBSERVED_ROLES)[number]

/** The weight of one color in one role on the slides of the samples, with the first slide that shows it. */
export type Observation = {
  role: ObservedRole
  value: string
  weight: number
  clusters: number
  file: string
  hash: string
  slide: number
}

// The slide has an area of 1000000 parts. The integer areas make equal areas exact.
const SLIDE_AREA = 1_000_000
/** A fill from this area is the background, as a picture from 90 percent of the slide fills it. */
const BACKGROUND_AREA = 900_000
/** A fill from this area is a panel, and a smaller fill is a mark. */
const SURFACE_AREA = 100_000
/** A smaller mark is a speck. */
const ACCENT_AREA = 1_000
/** A color with a smaller difference between its RGB channels is near grey. */
const ACCENT_CHROMA = 32
/** A title starts in the upper quarter, and it is wider than a corner label. */
const HEADING_TOP = 0.25
const HEADING_WIDTH = 0.4
/** Two boxes with a smaller difference are at the same place, as in the frame grid. */
const PLACE_TOLERANCE = 0.01

/**
 * The number that ranks a color in its role. An accent ranks by its different slides, because one large highlight on
 * one slide is not the accent of a deck. Another role ranks by its weight.
 */
const strength = (row: Observation) => (row.role === 'accent' ? row.clusters : row.weight)

interface Box {
  readonly colour: string | null
  readonly kind: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** The part of a box on the slide, or nothing for a box outside the slide. */
function clip(item: PptxShape | PptxSlideText, kind: string, colour: string | null): Box[] {
  const x = Math.max(0, item.x)
  const y = Math.max(0, item.y)
  const width = Math.min(1, item.x + item.width) - x
  const height = Math.min(1, item.y + item.height) - y
  return width > 0 && height > 0 ? [{ colour: colour?.toUpperCase() ?? null, kind, x, y, width, height }] : []
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const inOrder = (boxes: readonly Box[]) =>
  boxes
    .filter(box => box.colour !== null)
    .toSorted(
      (a, b) =>
        compareText(a.colour ?? '', b.colour ?? '') ||
        compareText(a.kind, b.kind) ||
        a.x - b.x ||
        a.y - b.y ||
        a.width - b.width ||
        a.height - b.height,
    )

const near = (a: number, b: number) => Math.abs(a - b) <= PLACE_TOLERANCE

const sameBoxes = (a: readonly Box[], b: readonly Box[]) =>
  a.length === b.length &&
  a.every((box, index) => {
    const other = b[index]
    return (
      other !== undefined &&
      box.colour === other.colour &&
      box.kind === other.kind &&
      near(box.x, other.x) &&
      near(box.y, other.y) &&
      near(box.width, other.width) &&
      near(box.height, other.height)
    )
  })

function chroma(colour: string): number {
  const channels = [1, 3, 5].map(at => Number.parseInt(colour.slice(at, at + 2), 16))
  return Math.max(...channels) - Math.min(...channels)
}

/** The role of a fill from its area and its color, or null for a speck and a near grey mark. */
function fillRole(area: number, colour: string): ObservedRole | null {
  if (area >= BACKGROUND_AREA) return 'background'
  if (area >= SURFACE_AREA) return 'surface'
  return area >= ACCENT_AREA && chroma(colour) >= ACCENT_CHROMA ? 'accent' : null
}

const characters = (text: string) => [...text.replace(/\s+/gu, '')].length

/**
 * The colors on the slides of the samples, with a weight for each role (FR-165, FR-166). Slides with the same layout,
 * background, boxes and colors are one cluster, and only its first slide votes, so a repeated slide does not count
 * more. A fill votes with its area, and a text votes with its characters. The rows are in role order, the strongest
 * color first.
 */
export function observedColours(samples: readonly PptxSample[]): Observation[] {
  const rows = new Map<string, Observation>()
  const hashes = new Set<string>()
  for (const sample of samples) {
    if (hashes.has(sample.hash)) continue
    hashes.add(sample.hash)
    const clusters: { layout: string; background: string | null; shapes: Box[]; texts: Box[] }[] = []
    for (const [offset, facts] of sample.slides.entries()) {
      const slide = offset + 1
      const background = facts.background?.toUpperCase() ?? null
      const shapes = sample.shapes
        .filter(shape => shape.part === 'slide' && shape.index === slide)
        .flatMap(shape => clip(shape, shape.kind, shape.fill))
      // The text on a picture has a color for the picture, not for the design (FR-099.i).
      const texts = (facts.picture ? [] : facts.texts).flatMap(text =>
        clip(text, 'text', text.colour).map(box => ({ ...box, text: text.text })),
      )
      const layout = sample.layouts?.find(item => item.slides.includes(slide))?.part ?? ''
      const cluster = { layout, background, shapes: inOrder(shapes), texts: inOrder(texts) }
      const known = clusters.some(
        item =>
          item.layout === layout &&
          item.background === background &&
          sameBoxes(item.shapes, cluster.shapes) &&
          sameBoxes(item.texts, cluster.texts),
      )
      if (known) continue
      clusters.push(cluster)

      const votes = new Map<string, { role: ObservedRole; value: string; weight: number }>()
      const vote = (role: ObservedRole | null, value: string | null, weight: number) => {
        if (role === null || value === null || weight <= 0) return
        const key = role + value
        votes.set(key, { role, value, weight: (votes.get(key)?.weight ?? 0) + weight })
      }
      vote('background', background, SLIDE_AREA)
      for (const { colour, width, height } of shapes) {
        const area = Math.round(width * height * SLIDE_AREA)
        if (colour !== null) vote(fillRole(area, colour), colour, area)
      }
      const [heading] = texts
        .filter(text => text.y < HEADING_TOP && text.width >= HEADING_WIDTH)
        .toSorted((a, b) => a.y - b.y || a.x - b.x)
      for (const text of texts) vote(text === heading ? 'heading' : 'body', text.colour, characters(text.text))

      for (const [key, { role, value, weight }] of votes) {
        const row = rows.get(key)
        rows.set(
          key,
          row
            ? { ...row, weight: row.weight + weight, clusters: row.clusters + 1 }
            : { role, value, weight, clusters: 1, file: sample.name, hash: sample.hash, slide },
        )
      }
    }
  }
  return [...rows.values()].toSorted(
    (a, b) =>
      OBSERVED_ROLES.indexOf(a.role) - OBSERVED_ROLES.indexOf(b.role) ||
      strength(b) - strength(a) ||
      b.weight - a.weight ||
      b.clusters - a.clusters ||
      compareText(a.value, b.value),
  )
}

// The theme role of a color of the slides. A title has no color role of its own.
const COLOR_ROLES = {
  background: 'color.background',
  surface: 'color.surface',
  accent: 'color.accent',
  heading: null,
  body: 'color.text',
} as const satisfies Record<ObservedRole, string | null>

/** The subjects that a question about the colors of the role can name. */
const QUESTION_SUBJECTS: Readonly<Record<ObservedRole, readonly string[]>> = {
  background: ['color.background'],
  surface: ['color.surface'],
  accent: ['color.accent'],
  heading: ['font.heading', 'type.heading', 'type.display', 'color.text'],
  body: ['font.body', 'type.body', 'color.text'],
}

// Only the accents and the text of the draft take a color of the slides. The other roles stay characteristics.
// The text comes first, because a declared accent must not be the color of the text.
const MAPPED = ['body', 'accent'] as const
const OTHER_ACCENTS = ['color.accent2', 'color.accent3'] as const
const ACCENTS = ['color.accent', ...OTHER_ACCENTS] as const
const SLIDE_COLORS = [...ACCENTS, 'color.text'] as const

type OtherAccent = (typeof OTHER_ACCENTS)[number]
type SlideColor = (typeof SLIDE_COLORS)[number]

const REPLACED_REASON = 'Replaced by observed use.'

const HEX_TOKEN = /#[0-9a-f]{6}(?![\p{L}\p{N}])/giu
/** The parts of a list of colors with their use, as `Shape fill colours #F2DC1E and #E6EFD6`. */
const COLOR_LIST = /#[0-9a-f]{6}|\b(?:a|accents?\d?|and|as|colou?rs?|fills?|shapes?|text)\b|[\s,.]/giu

/** The place of an observation, as the source of a theme value. */
const placeOf = (row: Observation): BrandSource => ({ file: row.file, location: 'slide ' + row.slide })

/** The records of the user that give a color for the role in the whole deck. A ban or a limit gives no color. */
const requests = (active: readonly DesignInstruction[], key: string) =>
  active.filter(
    item => item.scope === 'all' && item.subject === key && item.operator !== 'forbid' && item.operator !== 'limit',
  )

/** True when the user forbids the color for the whole deck, in one of the roles or in any role. */
const isForbidden = (active: readonly DesignInstruction[], value: string, keys: readonly (string | null)[]) =>
  active.some(
    item =>
      item.operator === 'forbid' &&
      item.scope === 'all' &&
      (item.subject === 'color.any' || keys.includes(item.subject)) &&
      String(item.value).toUpperCase() === value,
  )

/** The colors of a role without the colors that the user forbids for the whole deck, the strongest first. */
const candidates = (rows: readonly Observation[], role: ObservedRole, active: readonly DesignInstruction[]) =>
  rows.filter(row => row.role === role && !isForbidden(active, row.value, [COLOR_ROLES[role]]))

/** The first color and each color with 2/3 of its strength or more (FR-165). */
function closeColors(found: readonly Observation[]): Observation[] {
  const [first] = found
  return first ? found.filter(row => 3 * strength(row) >= 2 * strength(first)) : []
}

/** The text of a part that declares values. The counts of a style summary only describe the use of a value. */
function declaredText(file: string, part: BrandTextFile['parts'][number]): string {
  const type = file.slice(file.lastIndexOf('.') + 1).toLowerCase()
  if (part.label !== 'style summary' || type === 'docx') return part.text
  if (type !== 'pptx') return ''
  return part.text
    .split('\n')
    .filter(line => line.startsWith(DECLARED_THEME.colours))
    .join('\n')
}

/** True when a guideline text or a declared theme has one of the colors. The words of a sample slide are no guideline. */
const guidelineHas = (parts: readonly BrandTextFile[], values: readonly string[]) =>
  parts.some(file =>
    file.parts.some(
      part =>
        (part.label === 'style summary' || !file.name.toLowerCase().endsWith('.pptx')) &&
        values.some(value => containsLiteral(declaredText(file.name, part), value)),
    ),
  )

type StatedUse = 'role' | 'theme' | 'avoid' | undefined

/**
 * What the sources before the slides tell about a color for a role: `role` for a guideline clause with the name of the
 * role, `theme` for a declared theme color, and `avoid` for a ban or a clause that names only other color roles.
 */
function statedUse(parts: readonly BrandTextFile[], key: SlideColor, value: string): StatedUse {
  let isRole = false
  let isTheme = false
  let isOther = false
  for (const file of parts)
    for (const part of file.parts) {
      const text = declaredText(file.name, part)
      if (!containsLiteral(text, value)) continue
      if (part.label === 'style summary') {
        isTheme = true
        continue
      }
      if (file.name.toLowerCase().endsWith('.pptx') || part.label.startsWith('slide ')) continue

      for (const sentence of text.split(SENTENCE_END).filter(item => containsLiteral(item, value))) {
        const found = clauses(sentence).filter(clause => containsLiteral(clause, value))
        const roles = found.flatMap(clause => [...namedRoles(clause, 'specific')])
        const isBanned = !containsLiteral(beforeBan(sentence), value)
        // In "Do not use the accent #112233 for text", the color is the accent, and the ban is about its use.
        const [before = ''] = sentence.toUpperCase().split(value)
        if (isBanned && !namedRoles(before, 'specific').has(key)) return 'avoid'
        if (isBanned) continue
        if (roles.includes(key)) isRole = true
        else if (roles.some(role => role.startsWith('color.'))) isOther = true
      }
    }
  if (isRole) return 'role'
  if (isTheme) return 'theme'
  return isOther ? 'avoid' : undefined
}

/** The texts of the cited part that declare values. */
const citedTexts = (parts: readonly BrandTextFile[], cite: BrandSource | undefined) =>
  parts
    .filter(file => file.name === cite?.file)
    .flatMap(file =>
      file.parts.filter(part => part.label === cite?.location).map(part => declaredText(file.name, part)),
    )

/**
 * True when the user or a guideline decides the role, so that the use on the slides changes nothing: a value from the
 * words, a record of the user for the role or the value, a value that a cited text declares, or a value of the model
 * when a guideline has a candidate.
 */
function isDecided(
  reading: BrandReading,
  key: SlideColor,
  values: readonly string[],
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): boolean {
  return (
    reading.sources[key] === 'words' ||
    requests(active, key).length > 0 ||
    requests(active, 'color.any').some(item => sameThemeValue(String(item.value), reading.theme[key])) ||
    citedTexts(parts, reading.fileSources[key]).some(text => containsLiteral(text, reading.theme[key])) ||
    (reading.sources[key] !== 'kept' && guidelineHas(parts, values))
  )
}

/** True when the values are two or more different colors of the role on the slides. */
function areObserved(values: readonly string[], found: readonly Observation[]): boolean {
  const colors = new Set(values.map(value => value.trim().toUpperCase()))
  return colors.size > 1 && [...colors].every(color => found.some(row => row.value === color))
}

/**
 * The accent roles that neither the user, a guideline nor a declared theme decides. The color of another role is no
 * decision, but a guideline can give one color to two roles by their names. A value of the model for a role that the
 * words name is the request of the user, also with a file source.
 */
function openAccents(
  draft: BrandReading,
  model: BrandReading,
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
  named: ReadonlySet<string>,
): OtherAccent[] {
  const holders = new Map<string, SlideColor>([
    [draft.theme['color.text'].toUpperCase(), 'color.text'],
    [draft.theme['color.accent'].toUpperCase(), 'color.accent'],
  ])
  const open: OtherAccent[] = []
  for (const key of OTHER_ACCENTS) {
    const value = draft.theme[key].toUpperCase()
    const holder = holders.get(value)
    // The user asks for one color in two roles with its code, or with the names of both roles, as in "Make accent 2
    // the same as the accent". The user does not ask for it when the Host changed the color of the holder.
    const isRepeatAsked =
      draft.sources[key] === 'words' ||
      (holder !== undefined &&
        named.has(holder) &&
        (model.sources[holder] === 'kept' || sameThemeValue(model.theme[holder], value)))
    const isAsked =
      draft.conflicts.some(item => item.subject === key && (item.scope ?? 'all') === 'all') ||
      citedTexts(parts, draft.fileSources[key])
        .flatMap(clauses)
        .some(clause => namedRoles(clause, 'specific').has(key) && containsLiteral(clause, value)) ||
      (draft.sources[key] !== 'kept' && named.has(key) && (holder === undefined || isRepeatAsked))
    if (isAsked || (holder === undefined && isDecided(draft, key, [], parts, active))) holders.set(value, key)
    else open.push(key)
  }
  return open
}

/** The colors of the accents and of the text without the roles of `open`. */
const settledColors = ({ theme }: BrandReading, open: readonly OtherAccent[]) =>
  new Set(SLIDE_COLORS.filter(key => !open.some(item => item === key)).map(key => theme[key].toUpperCase()))

/** The declared theme color of an accent, as `accent1` for the main accent, that is not used and not forbidden. */
function declaredAccent(
  key: (typeof ACCENTS)[number],
  used: ReadonlySet<string>,
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): { value: string; from: BrandSource } | undefined {
  const slot = key === 'color.accent' ? 'accent1' : key.slice('color.'.length)
  for (const file of parts) {
    const value = declaredColors(file).get(slot)
    if (value && !used.has(value) && !isForbidden(active, value, ['color.accent', key]))
      return { value, from: { file: file.name, location: 'style summary' } }
  }
  return undefined
}

/**
 * The draft with the declared theme color of each role of `open`, as `accent2` for `color.accent2`. A declared color
 * comes before the use on the slides (FR-163). A color that another role has, or that the user forbids, is no value.
 * Files that declare different colors for the role are a conflict for the user (FR-164).
 */
function declareAccents(
  draft: BrandReading,
  open: readonly OtherAccent[],
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): BrandReading {
  const theme = { ...draft.theme },
    sources = { ...draft.sources }
  const cites: Partial<Record<OtherAccent, BrandSource>> = {}
  const used = settledColors(draft, open)
  for (const key of open) {
    const declared = declaredAccent(key, used, parts, active)
    if (!declared) continue
    Object.assign(theme, { [key]: declared.value })
    sources[key] = 'file'
    cites[key] = declared.from
    used.add(declared.value)
  }
  const conflicts = [...draft.conflicts, ...declaredConflicts({ theme, fileSources: cites }, parts, active)]
  return { ...draft, theme, sources, fileSources: { ...draft.fileSources, ...cites }, conflicts }
}

/**
 * The draft with a different color in each role of `open` (FR-166.a, FR-166.b). The strongest color of the slides that
 * no other role uses comes first, and then a color of `model` for an accent. Without such a color, a role takes its
 * value of `base`, or another accent of `base` when a role already has that value. Without `base` it keeps its value.
 */
function fillAccents(
  draft: BrandReading,
  open: readonly OtherAccent[],
  model: BrandReading,
  rows: readonly Observation[],
  active: readonly DesignInstruction[],
  base?: DesignSystem,
): BrandReading {
  const theme = { ...draft.theme },
    sources = { ...draft.sources },
    fileSources = { ...draft.fileSources }
  const used = settledColors(draft, open)
  for (const key of open) {
    const set = (value: string, source: BrandReading['sources'][OtherAccent], from?: BrandSource) => {
      Object.assign(theme, { [key]: value })
      sources[key] = source
      if (from) fileSources[key] = from
      else delete fileSources[key]
    }
    const isFree = (value: string) =>
      !used.has(value.toUpperCase()) && !isForbidden(active, value.toUpperCase(), ['color.accent', key])
    const order = [key, ...ACCENTS]
    const row = rows.find(item => item.role === 'accent' && isFree(item.value))
    const given = order.find(other => model.sources[other] !== 'kept' && isFree(model.theme[other]))

    if (row) set(row.value, 'file', placeOf(row))
    else if (given) set(model.theme[given], model.sources[given], model.fileSources[given])
    else if (base) {
      const start = order.find(other => isFree(base.theme[other])) ?? key
      set(base.theme[start], start === key ? 'kept' : 'inferred')
    }
    used.add(theme[key].toUpperCase())
  }
  return { ...draft, theme, sources, fileSources }
}

/**
 * The unused items without the colors of the accents and the text. Only a list of colors changes. Another item, as a
 * gradient between two colors, and a replaced color from the words of the user stay.
 */
function withoutUsed({ notUsed, theme }: BrandReading): BrandReading['notUsed'] {
  const used = SLIDE_COLORS.map(key => theme[key].toUpperCase())
  return notUsed.flatMap(item => {
    if (item.kind !== 'other' || item.text.replace(COLOR_LIST, '') !== '') return [item]
    if (item.reason === 'Changed during review.' && item.from === null) return [item]
    const colors = [...item.text.matchAll(HEX_TOKEN)]
    const left = colors.map(match => match[0]).filter(value => !used.includes(value.toUpperCase()))
    const first = colors.at(0),
      last = colors.at(-1)
    if (left.length === colors.length || !first || !last) return [item]
    const text = item.text.slice(0, first.index) + left.join(', ') + item.text.slice(last.index + last[0].length)
    return left.length ? [{ ...item, text }] : []
  })
}

/** An unused item for each file color of the model that the draft does not use. */
function replacedColors(model: BrandReading, theme: DesignSystem['theme']): BrandReading['notUsed'] {
  const used = new Set(SLIDE_COLORS.map(key => theme[key].toUpperCase()))
  return SLIDE_COLORS.flatMap(key => {
    const text = model.theme[key].toUpperCase()
    const from = model.fileSources[key]
    if (!from || used.has(text)) return []
    used.add(text)
    return [{ kind: 'other' as const, text, reason: REPLACED_REASON, from }]
  })
}

/**
 * The reading of a later turn with different accents. When the turn gives an accent or the text the color of another
 * accent, that accent takes a free color, so that the draft keeps the colors of the slides. An accent from the words
 * of the user stays.
 */
export function separateAccents(
  prior: BrandReading,
  reading: BrandReading,
  rows: readonly Observation[],
  active: readonly DesignInstruction[],
): BrandReading {
  const isChanged = (key: SlideColor) => !sameThemeValue(prior.theme[key], reading.theme[key])
  const open = OTHER_ACCENTS.filter(
    key =>
      reading.sources[key] !== 'words' &&
      !isChanged(key) &&
      SLIDE_COLORS.some(other => isChanged(other) && sameThemeValue(reading.theme[other], reading.theme[key])),
  )
  const draft = fillAccents(reading, open, prior, rows, active)
  return { ...draft, notUsed: withoutUsed(draft) }
}

/**
 * The reading with the accents and the text color that the slides use (FR-165, FR-166). The words of the user, a
 * guideline and a declared theme come first. An image or a suggestion of the model comes after the slides. Two colors
 * of the slides are never a conflict. Without an observed color, a value of the model needs a file source or a
 * request of the user, and another value becomes the base value. When the model leaves out a role, the main accent of a
 * declared theme comes first. Then comes a color of the slides that a guideline gives to the role, a close color that a
 * theme declares, and the strongest color that no guideline bans or gives to another role.
 */
export function applyObserved(
  base: DesignSystem,
  reading: BrandReading,
  rows: readonly Observation[],
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
  words: string,
): BrandReading {
  const theme = { ...reading.theme },
    sources = { ...reading.sources },
    fileSources = { ...reading.fileSources }
  let conflicts = reading.conflicts
  const named = { all: namedRoles(words), specific: namedRoles(words, 'specific') }
  // A color that the user asks for in another accent role is not the accent.
  const taken = OTHER_ACCENTS.flatMap(key => requests(active, key)).map(item => String(item.value).toUpperCase())
  for (const role of MAPPED) {
    const key = COLOR_ROLES[role]
    const found = candidates(rows, role, active)
    const free = found.filter(row => role !== 'accent' || !taken.includes(row.value))
    const values = closeColors(found).map(row => row.value)
    if (isDecided(reading, key, values, parts, active)) continue
    const open = conflicts.filter(item => item.subject === key && (item.scope ?? 'all') === 'all')
    const observed = open.filter(item => areObserved(item.values, found) && !guidelineHas(parts, item.values))
    conflicts = conflicts.filter(item => !observed.includes(item))
    // A color that the user asks for without a code, as in "Make the accent warmer", is in the value of the model. The
    // model can cite the deck for it. A word for all colors, as in "Use the colors of my deck", does not put a guess
    // before a color of the slides.
    const requested =
      role === 'accent' && free.length > 0
        ? sources[key] !== 'kept' && asksForColor(words, key)
        : sources[key] === 'inferred' && (free.length > 0 ? named.specific : named.all).has(key)
    if (observed.length < open.length || requested) continue

    const isOmitted = role === 'accent' && sources[key] === 'kept'
    const used = new Set([...taken, theme['color.text'].toUpperCase()])
    const declared = isOmitted ? declaredAccent('color.accent', used, parts, active) : undefined
    const leader =
      free.find(row => statedUse(parts, key, row.value) === 'role') ??
      closeColors(free).find(row => statedUse(parts, key, row.value) === 'theme') ??
      free.find(row => statedUse(parts, key, row.value) !== 'avoid')
    const chosen = declared ?? (leader && { value: leader.value, from: placeOf(leader) })
    if (!chosen) {
      if (fileSources[key] || sources[key] !== 'inferred') continue
      Object.assign(theme, { [key]: base.theme[key] })
      sources[key] = 'kept'
      continue
    }
    // Text for a dark slide cannot go on the light background of the draft. It must not block the save.
    const unreadable = (['color.background', 'color.surface'] as const).some(
      background =>
        contrast(chosen.value, theme[background]) < MIN_CONTRAST &&
        contrast(theme['color.text'], theme[background]) >= MIN_CONTRAST,
    )
    if (role === 'body' && unreadable) continue
    Object.assign(theme, { [key]: chosen.value })
    sources[key] = 'file'
    fileSources[key] = chosen.from
    if (declared) {
      const cites = { 'color.accent': declared.from }
      conflicts = [...conflicts, ...declaredConflicts({ theme, fileSources: cites }, parts, active)]
    }
  }

  const draft = { ...reading, theme, sources, fileSources, conflicts }
  const openIn = (item: BrandReading) => openAccents(item, reading, parts, active, named.specific)
  const declared = declareAccents(draft, openIn(draft), parts, active)
  const filled = fillAccents(declared, openIn(declared), reading, rows, active, base)
  return { ...filled, notUsed: [...withoutUsed(filled), ...replacedColors(reading, filled.theme)] }
}

/**
 * The questions of the model without the questions about two colors of the slides (FR-165). The Host gives a warning
 * for such colors, and an open question blocks the save. A question with a scope or with another subject stays.
 */
export function withoutObservedQuestions(
  questions: readonly string[],
  rows: readonly Observation[],
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): string[] {
  return questions.filter(question => {
    const values = Array.from(question.matchAll(HEX_TOKEN), match => match[0])
    const { subjects, scopes } = questionTopics(question)
    if (scopes.length > 0 || subjects.length === 0 || guidelineHas(parts, values)) return true
    return !OBSERVED_ROLES.some(
      role =>
        subjects.every(subject => QUESTION_SUBJECTS[role].includes(subject)) &&
        areObserved(values, candidates(rows, role, active)),
    )
  })
}

/** The method of an observation. An accent counts slides, another fill has an area, and a text has characters. */
const methodOf = (role: ObservedRole) =>
  role === 'accent'
    ? 'pptx.observed.slides'
    : role === 'heading' || role === 'body'
      ? 'pptx.observed.characters'
      : 'pptx.observed.area'

/** The strongest color of each role as a characteristic of the design, with its evidence. */
export function observedCharacteristics(
  rows: readonly Observation[],
  active: readonly DesignInstruction[],
): Characteristic[] {
  return OBSERVED_ROLES.flatMap(role => {
    const [leader] = candidates(rows, role, active)
    if (!leader) return []
    const { file, location } = placeOf(leader)
    return [
      {
        key: 'color.observed-' + role,
        status: 'known' as const,
        value: leader.value,
        provenance: {
          kind: 'observed' as const,
          file,
          locator: location,
          method: methodOf(role),
          scope: 'all',
          hash: leader.hash,
        },
      },
    ]
  })
}

/** The method of each theme value that has the color and the place of an observation. */
export function observedMethods(
  rows: readonly Observation[],
  proposal: Pick<DesignSystemProposal, 'theme' | 'sources' | 'fileSources'>,
): Partial<Record<SlideColor, string>> {
  const methods: Partial<Record<SlideColor, string>> = {}
  for (const key of SLIDE_COLORS) {
    const role = key === 'color.text' ? 'body' : 'accent'
    const cite = proposal.fileSources[key]
    const known = rows.some(
      row =>
        row.role === role &&
        sameThemeValue(row.value, proposal.theme[key]) &&
        cite?.file === row.file &&
        cite.location === placeOf(row).location,
    )
    if (proposal.sources[key] === 'file' && known) methods[key] = methodOf(role)
  }
  return methods
}

/**
 * A warning for each role with two or more close colors on the slides (FR-165). It names each of them, and it does not
 * block the save. An accent or a text color with another source is already decided, and so is a background or a surface
 * from the words.
 */
export function observedWarnings(
  rows: readonly Observation[],
  proposal: Pick<DesignSystemProposal, 'theme' | 'sources' | 'fileSources'>,
  active: readonly DesignInstruction[],
): string[] {
  const applied = observedMethods(rows, proposal)
  return OBSERVED_ROLES.flatMap(role => {
    const close = closeColors(candidates(rows, role, active)).map(row => row.value)
    if (close.length < 2) return []
    if ((role === 'accent' || role === 'body') && applied[COLOR_ROLES[role]] === undefined) return []
    if ((role === 'background' || role === 'surface') && proposal.sources[COLOR_ROLES[role]] === 'words') return []
    return [`Observed ${role} colors are close. Review ${close.slice(0, -1).join(', ')} and ${close.at(-1)}.`]
  })
}
