import type {
  ChromeItem,
  ChromeRole,
  PptxSlideFacts,
  PptxSlideText,
  SlideKindStyle,
  SlideLayout,
  SlideLayoutReading,
} from './contracts.ts'
import { contrast, MIN_CONTRAST } from './slide-frame.ts'

type Align = 'left' | 'center'
type Corner = ChromeItem['corner']

const titleOf = (slide: PptxSlideFacts): PptxSlideText | undefined =>
  slide.texts.reduce<PptxSlideText | undefined>(
    (best, text) => (!best || text.size > best.size ? text : best),
    undefined,
  )

const alignOf = (text: PptxSlideText): Align => (text.align === 'center' ? 'center' : 'left')

/** The most common value; on a tie, the value that comes first. */
function mostCommon<T>(values: readonly T[]): T | undefined {
  const counts = new Map<T, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: T | undefined
  let bestCount = 0
  for (const [value, count] of counts)
    if (count > bestCount) {
      best = value
      bestCount = count
    }
  return best
}

const cornerOf = (text: PptxSlideText): Corner =>
  `${text.y + text.height / 2 < 0.5 ? 'top' : 'bottom'}-${text.x + text.width / 2 < 0.5 ? 'left' : 'right'}`

/** The texts in the top or bottom band of a slide, without its title. */
const bandTexts = (slide: PptxSlideFacts): readonly PptxSlideText[] => {
  const title = titleOf(slide)
  return slide.texts.filter(text => text !== title && (text.y + text.height <= 0.12 || text.y >= 0.88))
}

/**
 * Finds the slide layout of a sample deck (FR-099.k): slide 1 is the cover, slides with another background are
 * section slides, and small texts that repeat in the top or bottom band give the corners of the chrome.
 */
export function slideLayoutFromSlides(file: string, slides: readonly PptxSlideFacts[]): SlideLayoutReading | null {
  const n = slides.length
  if (n < 3) return null
  const rest = slides.slice(1)
  const background = mostCommon(rest.flatMap(slide => (slide.background ? [slide.background] : []))) ?? null
  const plain = (slide: PptxSlideFacts) => slide.background === null || slide.background === background
  const plainRest = rest.filter(plain)
  if (plainRest.length < 2) return null

  const titles = plainRest.flatMap(slide => {
    const title = titleOf(slide)
    return title ? [title] : []
  })
  const aligns = titles.map(alignOf)
  const titleAlign: Align =
    aligns.filter(a => a === 'center').length > aligns.filter(a => a === 'left').length ? 'center' : 'left'
  const xs = titles.map(title => title.x * 1280).toSorted((a, b) => a - b)
  const middle = xs[Math.floor((xs.length - 1) / 2)]
  const margin = middle === undefined ? undefined : Math.min(96, Math.max(24, Math.round(middle)))

  let lowContrast = 0
  let pictures = 0
  const keep = (style: SlideKindStyle, from: readonly PptxSlideFacts[]): SlideKindStyle | undefined => {
    if (contrast(style.text, style.background) < MIN_CONTRAST) {
      lowContrast += 1
      return undefined
    }
    pictures += from.filter(slide => slide.picture).length
    return style
  }

  const first = slides[0]
  const firstTitle = first ? titleOf(first) : undefined
  let cover: SlideKindStyle | undefined
  if (first && firstTitle?.colour && (!plain(first) || alignOf(firstTitle) !== titleAlign))
    cover = keep(
      {
        background: first.background ?? background ?? '#FFFFFF',
        text: firstTitle.colour,
        align: alignOf(firstTitle),
        frame: plain(first),
      },
      [first],
    )

  const groups = new Map<string, PptxSlideFacts[]>()
  for (const slide of rest) {
    if (plain(slide)) continue
    const title = titleOf(slide)
    const key = [slide.background, title?.colour ?? '', title ? alignOf(title) : ''].join('|')
    groups.set(key, [...(groups.get(key) ?? []), slide])
  }
  let sectionSlides: readonly PptxSlideFacts[] = []
  for (const group of groups.values()) if (group.length > sectionSlides.length) sectionSlides = group
  let section: SlideKindStyle | undefined
  const sectionFirst = sectionSlides[0]
  const sectionTitle = sectionFirst ? titleOf(sectionFirst) : undefined
  if (sectionFirst?.background && sectionTitle?.colour)
    section = keep(
      { background: sectionFirst.background, text: sectionTitle.colour, align: alignOf(sectionTitle), frame: false },
      sectionSlides,
    )

  const found: { role: ChromeRole; corner: Corner }[] = []
  const half = (n - 1) / 2
  const pages = rest.flatMap((slide, index) =>
    bandTexts(slide)
      .filter(text => text.text.trim() === String(index + 2))
      .slice(0, 1),
  )
  const firstPage = pages[0]
  if (firstPage && pages.length >= half) found.push({ role: 'page-number', corner: cornerOf(firstPage) })

  const repeated = new Map<string, { first: PptxSlideText; count: number }>()
  for (const slide of rest)
    for (const value of new Set(bandTexts(slide).map(text => text.text.trim()))) {
      if (!value || /^\d+$/.test(value)) continue
      const text = bandTexts(slide).find(t => t.text.trim() === value)
      if (!text) continue
      const entry = repeated.get(value)
      repeated.set(value, { first: entry?.first ?? text, count: (entry?.count ?? 0) + 1 })
    }
  for (const { first: text, count } of repeated.values())
    if (count >= half) {
      found.push({ role: 'deck-title', corner: cornerOf(text) })
      break
    }

  const firstSection = slides.findIndex(slide => sectionSlides.includes(slide))
  if (firstSection > 0) {
    let current = ''
    const matches: PptxSlideText[] = []
    for (const slide of slides.slice(firstSection)) {
      if (sectionSlides.includes(slide)) current = titleOf(slide)?.text.trim().toLowerCase() ?? ''
      const match = current ? bandTexts(slide).find(text => text.text.toLowerCase().includes(current)) : undefined
      if (match) matches.push(match)
    }
    const firstMatch = matches[0]
    if (firstMatch && matches.length >= (n - firstSection) / 2)
      found.push({ role: 'section-title', corner: cornerOf(firstMatch) })
  }

  let sharedCorners = 0
  const chrome: ChromeItem[] = []
  for (const item of found)
    if (chrome.some(kept => kept.corner === item.corner)) sharedCorners += 1
    else chrome.push(item)

  const slideLayout: SlideLayout = {
    ...(margin === undefined ? {} : { margin }),
    titleAlign,
    ...(cover ? { cover } : {}),
    ...(section ? { section } : {}),
    ...(chrome.length > 0 ? { chrome } : {}),
  }
  return { slideLayout, from: { file, location: 'slides' }, lowContrast, pictures, sharedCorners }
}
