import {
  slideLayoutFromSlides,
  type BrandSource,
  type Characteristic,
  type ChromeItem,
  type SlideLayout,
  type SlideLayoutReading,
} from '@deckagent/design'
import type { PptxSample } from './brand-files.store.ts'

/** The sample file and location that gave the winning value of one slide layout field (FR-168). */
export type LayoutSource = { field: string; from: BrandSource }

const CHROME_ROLES = ['page-number', 'deck-title', 'section-title'] as const satisfies readonly ChromeItem['role'][]

/** The samples in the order of their names (UTF-16), then of their SHA-256 hashes. Upload order has no effect. */
export function sortedSamples(files: readonly PptxSample[]): PptxSample[] {
  return files.toSorted((a, b) => {
    if (a.name !== b.name) return a.name < b.name ? -1 : 1
    if (a.hash !== b.hash) return a.hash < b.hash ? -1 : 1
    return 0
  })
}

/**
 * The value with the most votes. One vote is one file. For equal counts, the value of the first file in sorted
 * order wins, and that file is the citation.
 */
function vote<T, S>(entries: readonly { readonly value: T; readonly from: S }[]) {
  const counts = new Map<string, { value: T; from: S; count: number }>()
  for (const entry of entries) {
    const key = JSON.stringify(entry.value)
    const found = counts.get(key)
    if (found) found.count += 1
    else counts.set(key, { value: entry.value, from: entry.from, count: 1 })
  }
  let best: { value: T; from: S; count: number } | undefined
  for (const candidate of counts.values()) if (!best || candidate.count > best.count) best = candidate
  return best
}

/**
 * The slide layout of all sample decks. Each deck gives one vote for each field that it has, so a long deck cannot
 * hide a distinct style of a short deck (FR-099.k, FR-166). A chrome item in the logo corner does not vote. When two
 * roles win the same corner, the earlier role keeps it, and `sharedCorners` has the source of the later role.
 */
export function sampleLayouts(
  files: readonly PptxSample[],
  corner: ChromeItem['corner'] | undefined,
): {
  readings: SlideLayoutReading[]
  layout: SlideLayout | null
  sources: LayoutSource[]
  sharedCorners: BrandSource[]
  ratio: Characteristic | null
} {
  const sorted = sortedSamples(files)
  const readings = sorted.flatMap(file => {
    const reading = slideLayoutFromSlides(file.name, file.slides)
    return reading ? [reading] : []
  })

  const layout: { -readonly [K in keyof SlideLayout]: SlideLayout[K] } = {}
  const sources: LayoutSource[] = []
  const field = <K extends 'margin' | 'titleAlign' | 'cover' | 'section'>(key: K) => {
    const won = vote(
      readings.flatMap(reading => {
        const value = reading.slideLayout[key]
        return value === undefined ? [] : [{ value, from: reading.from }]
      }),
    )
    if (!won) return
    layout[key] = won.value
    sources.push({ field: key, from: won.from })
  }
  field('margin')
  field('titleAlign')
  field('cover')
  field('section')

  const chrome: ChromeItem[] = []
  const sharedCorners: BrandSource[] = []
  for (const role of CHROME_ROLES) {
    const won = vote(
      readings.flatMap(reading =>
        (reading.slideLayout.chrome ?? [])
          .filter(item => item.role === role && item.corner !== corner)
          .map(item => ({ value: item.corner, from: reading.from })),
      ),
    )
    if (!won) continue
    if (chrome.some(item => item.corner === won.value)) {
      sharedCorners.push(won.from)
      continue
    }
    chrome.push({ role, corner: won.value })
    sources.push({ field: `chrome.${role}`, from: won.from })
  }
  if (chrome.length > 0) layout.chrome = chrome

  const ratioVote = vote(
    sorted.flatMap(file => (file.aspectRatio === undefined ? [] : [{ value: file.aspectRatio, from: file }])),
  )
  const winner = ratioVote?.from
  const ratio: Characteristic | null =
    ratioVote && winner
      ? {
          key: 'geometry.aspect-ratio',
          status: 'known',
          value: ratioVote.value,
          provenance: {
            kind: 'declared',
            file: winner.name,
            locator: 'p:sldSz',
            method: 'ooxml.sldSz',
            scope: 'all',
            hash: winner.hash,
          },
        }
      : null

  return {
    readings,
    layout: Object.keys(layout).length > 0 ? layout : null,
    sources,
    sharedCorners,
    ratio,
  }
}
