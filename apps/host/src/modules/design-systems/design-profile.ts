import { DesignError, type DesignProfile, type DesignSystem, type PptxSlideFacts } from '@deckagent/design'
import {
  questionLimit,
  readDesignGuidance,
  readDesignInsights,
  type DesignGuidance,
  type DesignInsights,
  type RemovedPart,
} from '@deckagent/host-contracts'
import { isRecord } from './ooxml-theme.ts'

/** The insights with the start of each long question. A question that goes away does not block the save (FR-171). */
function withShortQuestions(insights: unknown): unknown {
  if (!isRecord(insights) || !Array.isArray(insights['questions'])) return insights
  const questions = insights['questions'].map((item: unknown) => {
    if (typeof item !== 'string' || item.trim().length <= questionLimit) return item
    return (
      item
        .trim()
        .slice(0, questionLimit - 1)
        .toWellFormed() + '\u2026'
    )
  })
  return { ...insights, questions }
}

/**
 * The profile and the insights of a reading. Each of their parts is optional, so a part with a wrong form does not
 * refuse the reading. `removed` has each such part for the user.
 */
export function separateGuidance({ profile = {}, insights = {} }: Readonly<Record<string, unknown>>): {
  guidance: DesignGuidance
  insights: DesignInsights
  removed: RemovedPart[]
} {
  const guide = readDesignGuidance(profile)
  const insight = readDesignInsights(withShortQuestions(insights))
  if (!guide.data) throw new DesignError('DESIGN_READING_INVALID', 'The field profile needs one object.')
  if (!insight.data) throw new DesignError('DESIGN_READING_INVALID', 'The field insights needs one object.')
  return { guidance: guide.data, insights: insight.data, removed: [...guide.removed, ...insight.removed] }
}

/**
 * The layout of the first row of non-overlapping body boxes of a slide, with its gap up to 96 px. This is a structural
 * hint, without text or images of the slide.
 */
export function samplePattern(slide: PptxSlideFacts): DesignProfile['layouts'][number] | undefined {
  const body = slide.texts.filter(box => box.y >= 0.12 && box.y + box.height <= 0.88 && box.width > 0 && box.height > 0)
  for (const first of body) {
    const row = body
      .filter(box => Math.abs(box.y - first.y) <= Math.min(first.height, box.height) / 2)
      .toSorted((a, b) => a.x - b.x)
    if (row.length < 2 || row.length > 5) continue
    const gaps = row.slice(1).map((box, i) => box.x - (row[i]?.x ?? 0) - (row[i]?.width ?? 0))
    if (gaps.some(g => g < 0)) continue
    const gap = Math.round(1280 * Math.min(...gaps))
    const dates = row.every(box => /^(?:Q[1-4](?:\s+\d{4})?|(?:19|20)\d{2})$/i.test(box.text.trim()))
    const metrics = row.every(box => /^[+-]?\d[\d,.]*\s*[%kKmMbB]?$/.test(box.text.trim()))
    const aligned = row.every(
      box =>
        body.filter(other => other.y >= box.y + box.height && Math.abs(other.x - box.x) < box.width / 4).length >= 2,
    )
    const id =
      dates && row.length >= 3
        ? 'timeline'
        : aligned && row.length <= 4
          ? 'table'
          : metrics && row.length <= 3
            ? 'key-figures'
            : row.length === 2
              ? 'two-column'
              : row.length === 3
                ? 'cards'
                : undefined
    if (!id) continue
    return { id, source: 'sample', ...(gap <= 96 ? { gap } : {}) }
  }
  return undefined
}

function sampleLayouts(slides: readonly PptxSlideFacts[]): DesignProfile['layouts'] {
  return slides.flatMap(slide => samplePattern(slide) ?? [])
}

export function proposalProfile(
  from: DesignSystem,
  rules: readonly string[],
  guidance: DesignGuidance | undefined,
  slides: readonly PptxSlideFacts[],
): DesignProfile | undefined {
  const samples = sampleLayouts(slides)
  const previous = from.profile
  if (!guidance && !previous && !samples.length) return undefined
  const ruleKinds =
    guidance?.ruleKinds ?? rules.map(rule => previous?.ruleKinds[from.rules.indexOf(rule)] ?? 'preferred')
  const visual = { ...previous?.visual, ...guidance?.visual }
  if (ruleKinds.length !== rules.length)
    throw new DesignError('DESIGN_READING_INVALID', 'profile.ruleKinds needs one item for each rule.')
  if (visual.motion && !visual.staticFallback)
    throw new DesignError('DESIGN_READING_INVALID', 'profile.visual.motion needs profile.visual.staticFallback.')

  const layouts = new Map<string, DesignProfile['layouts'][number]>()
  const inherited = previous?.layouts ?? []
  for (const item of guidance?.layouts ?? []) {
    const original = samples.find(row => row.id === item.id) ?? inherited.find(row => row.id === item.id)
    if (original && Object.keys(item).length === 1) layouts.set(item.id, original)
    else layouts.set(item.id, { ...original, ...item, source: 'agent' })
  }
  for (const item of [...samples, ...inherited]) if (!layouts.has(item.id)) layouts.set(item.id, item)
  const components = { ...previous?.components }
  for (const key of ['card', 'table', 'chart', 'callout', 'badge', 'quote'] as const) {
    if (guidance?.components?.[key]) components[key] = { ...components[key], ...guidance.components[key] }
  }
  return {
    ...(previous?.characteristics ? { characteristics: previous.characteristics } : {}),
    ...(Object.keys(components).length ? { components } : {}),
    layouts: [...layouts.values()],
    tokens: { ...previous?.tokens, ...guidance?.tokens },
    visual,
    ruleKinds,
  }
}
