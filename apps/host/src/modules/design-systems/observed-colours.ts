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
import { containsLiteral, sameThemeValue } from './design-evidence.ts'
import { namedRoles, questionTopics, type DesignInstruction } from './design-instructions.ts'
import { DECLARED_THEME } from './ooxml-theme.ts'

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

// Only the accent and the text of the draft take a color of the slides. The other roles stay characteristics.
const MAPPED = ['accent', 'body'] as const

const REPLACED_REASON = 'Replaced by observed use.'

const HEX_TOKEN = /#[0-9a-f]{6}(?![\p{L}\p{N}])/giu

/** The place of an observation, as the source of a theme value. */
const placeOf = (row: Observation): BrandSource => ({ file: row.file, location: 'slide ' + row.slide })

/** The colors of a role without the colors that the user forbids for the whole deck, the strongest first. */
function candidates(rows: readonly Observation[], role: ObservedRole, active: readonly DesignInstruction[]) {
  return rows.filter(
    row =>
      row.role === role &&
      !active.some(
        item =>
          item.operator === 'forbid' &&
          item.scope === 'all' &&
          (item.subject === COLOR_ROLES[role] || item.subject === 'color.any') &&
          String(item.value).toUpperCase() === row.value,
      ),
  )
}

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

/**
 * True when the user or a guideline decides the role, so that the use on the slides changes nothing: a value from the
 * words, a record of the user for the role, a value that a cited text declares, or a guideline with a candidate.
 */
function isDecided(
  reading: BrandReading,
  key: 'color.accent' | 'color.text',
  values: readonly string[],
  parts: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): boolean {
  const cite = reading.fileSources[key]
  return (
    reading.sources[key] === 'words' ||
    active.some(
      item => item.scope === 'all' && item.subject === key && item.operator !== 'forbid' && item.operator !== 'limit',
    ) ||
    (cite !== undefined &&
      parts.some(
        file =>
          file.name === cite.file &&
          file.parts.some(
            part => part.label === cite.location && containsLiteral(declaredText(file.name, part), reading.theme[key]),
          ),
      )) ||
    guidelineHas(parts, values)
  )
}

/** True when the values are two or more different colors of the role on the slides. */
function areObserved(values: readonly string[], found: readonly Observation[]): boolean {
  const colors = new Set(values.map(value => value.trim().toUpperCase()))
  return colors.size > 1 && [...colors].every(color => found.some(row => row.value === color))
}

/**
 * The reading with the accent and the text color that the slides use (FR-165, FR-166). The words of the user, a
 * guideline and a declared theme come first. An image or a suggestion of the model comes after the slides. Two colors
 * of the slides are never a conflict. Without an observed color, a value of the model needs a file source or a
 * request of the user, and another value becomes the base value.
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
  const notUsed = [...reading.notUsed]
  let conflicts = reading.conflicts
  const named = { all: namedRoles(words), specific: namedRoles(words, 'specific') }
  for (const role of MAPPED) {
    const key = COLOR_ROLES[role]
    const found = candidates(rows, role, active)
    const [leader] = found
    const values = closeColors(found).map(row => row.value)
    if (isDecided(reading, key, values, parts, active)) continue
    const open = conflicts.filter(item => item.subject === key && (item.scope ?? 'all') === 'all')
    const observed = open.filter(item => areObserved(item.values, found) && !guidelineHas(parts, item.values))
    conflicts = conflicts.filter(item => !observed.includes(item))
    // A color that the user asks for without a code, as in "Make the accent warmer", is in the value of the model. A
    // word for all colors, as in "Use the colors of my deck", does not put a guess before a color of the slides.
    const requested = sources[key] === 'inferred' && (leader ? named.specific : named.all).has(key)
    if (observed.length < open.length || requested) continue
    const cite = fileSources[key]
    if (!leader) {
      if (cite || sources[key] !== 'inferred') continue
      Object.assign(theme, { [key]: base.theme[key] })
      sources[key] = 'kept'
      continue
    }
    // Text for a dark slide cannot go on the light background of the draft. It must not block the save.
    const unreadable = (['color.background', 'color.surface'] as const).some(
      background =>
        contrast(leader.value, theme[background]) < MIN_CONTRAST &&
        contrast(theme['color.text'], theme[background]) >= MIN_CONTRAST,
    )
    if (role === 'body' && unreadable) continue
    // Another accent that has the leader takes the color of the model, so that the draft keeps both colors.
    const twin =
      role === 'accent' && sources[key] !== 'kept'
        ? (['color.accent2', 'color.accent3'] as const).find(
            other => sources[other] !== 'words' && sameThemeValue(theme[other], leader.value),
          )
        : undefined
    if (!sameThemeValue(theme[key], leader.value)) {
      if (twin) {
        Object.assign(theme, { [twin]: theme[key] })
        sources[twin] = sources[key]
        if (cite) fileSources[twin] = cite
        else delete fileSources[twin]
      } else if (cite) notUsed.push({ kind: 'other', text: theme[key], reason: REPLACED_REASON, from: cite })
    }
    Object.assign(theme, { [key]: leader.value })
    sources[key] = 'file'
    fileSources[key] = placeOf(leader)
  }
  return { ...reading, theme, sources, fileSources, notUsed, conflicts }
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
): Partial<Record<'color.accent' | 'color.text', string>> {
  const methods: Partial<Record<'color.accent' | 'color.text', string>> = {}
  for (const role of MAPPED) {
    const key = COLOR_ROLES[role]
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
