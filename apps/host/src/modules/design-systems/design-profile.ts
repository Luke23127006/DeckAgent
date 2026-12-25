import { DesignError, type DesignProfile, type DesignSystem, type PptxSlideFacts } from '@deckagent/design'
import {
  decodeDesignGuidance,
  decodeDesignInsights,
  designGuidanceIssues,
  designInsightsIssues,
} from '@deckagent/host-contracts'

type Guidance = NonNullable<ReturnType<typeof decodeDesignGuidance>>

export function separateGuidance(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || (!('profile' in input) && !('insights' in input)))
    return { reading: input, guidance: undefined, insights: {} }
  const { profile, insights: value, ...reading }: Record<string, unknown> = { ...input }
  const profileValue = profile === undefined ? {} : profile
  const insightsValue = value === undefined ? {} : value
  const guidance = decodeDesignGuidance(profileValue)
  const insights = decodeDesignInsights(insightsValue)
  if (!guidance) throw new DesignError('DESIGN_READING_INVALID', designGuidanceIssues(profileValue))
  if (!insights) throw new DesignError('DESIGN_READING_INVALID', designInsightsIssues(insightsValue))
  return { reading, guidance, insights }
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
  guidance: Guidance | undefined,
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
