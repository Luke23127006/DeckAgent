import type { DesignProfile } from '@deckagent/design'
import type { DesignLayoutId, LayoutCoverage } from '@deckagent/host-contracts'
import type { PdfSample, PptxSample } from './brand-files.store.ts'
import { samplePattern } from './design-profile.ts'

type Pattern = { id: DesignLayoutId; gap?: number }

/**
 * One layout, slide or page of a sample file, with the slides or pages that the Host read and the pattern of each one.
 * `sample` counts the files from 1, because two files can have one name. It has no text, image or part name.
 */
export type LayoutInput = {
  sample: number
  file: string
  unit: 'layout' | 'slide' | 'page'
  index: number
  read: number[]
  patterns: (Pattern | null)[]
}

/**
 * The inventory of the sample files (FR-169): each layout of a PPTX with its slides, also a layout without slides,
 * then each slide without a layout, then each page of a PDF. A PDF page has no pattern.
 */
export function layoutInputs(samples: readonly PptxSample[], pdfs: readonly PdfSample[]): LayoutInput[] {
  const decks = samples.flatMap(({ name: file, slides, layouts = [] }, at) => {
    const patterns = slides.map((slide): Pattern | null => {
      const found = samplePattern(slide)
      return found ? { id: found.id, ...(found.gap === undefined ? {} : { gap: found.gap }) } : null
    })
    const row = (unit: 'layout' | 'slide', index: number, read: readonly number[]): LayoutInput => ({
      sample: at + 1,
      file,
      unit,
      index,
      read: [...read],
      patterns: read.map(slide => patterns[slide - 1] ?? null),
    })
    const assigned = new Set(layouts.flatMap(layout => layout.slides))
    return [
      ...layouts.map((layout, index) => row('layout', index + 1, layout.slides)),
      ...slides.flatMap((_, index) => (assigned.has(index + 1) ? [] : [row('slide', index + 1, [index + 1])])),
    ]
  })
  const pages = pdfs.flatMap(({ name: file, pageCount }, at) =>
    Array.from(
      { length: pageCount },
      (_, index): LayoutInput => ({
        sample: samples.length + at + 1,
        file,
        unit: 'page',
        index: index + 1,
        read: [index + 1],
        patterns: [null],
      }),
    ),
  )
  return [...decks, ...pages]
}

/**
 * The coverage of the inventory by the layouts of the current draft (FR-169). A row is `mapped` when each of its
 * slides has the same layout of the draft with the same gap. It is `approximated` when a gap or a slide differs, and
 * `unmapped` without a layout of the draft. Many decks use one PowerPoint layout for all slides, so a layout whose
 * slides have two or more layouts of the draft gives one row for each of them, then one row for its other slides.
 */
export function layoutCoverage(inputs: readonly LayoutInput[], profile: DesignProfile | undefined): LayoutCoverage {
  const layouts = new Map(profile?.layouts.map(item => [item.id, item]))
  return inputs.flatMap(({ patterns, read, ...row }) => {
    const slides = patterns.map(item => (item && layouts.has(item.id) ? item : null))
    const targets = new Set(slides.flatMap(item => (item ? [item.id] : [])))
    const [only] = targets
    const groups: { target: DesignLayoutId | null; at: number[] }[] =
      targets.size > 1
        ? [...targets, null].map(target => ({
            target,
            at: slides.flatMap((item, index) => ((item?.id ?? null) === target ? [index] : [])),
          }))
        : [{ target: only ?? null, at: slides.map((_, index) => index) }]
    return groups
      .filter(({ at }) => at.length > 0 || targets.size === 0)
      .map(({ target, at }): LayoutCoverage[number] => {
        const base = { ...row, read: at.flatMap(index => read[index] ?? []) }
        if (target === null) return { ...base, status: 'unmapped', target }
        const gap = layouts.get(target)?.gap
        const exact = gap !== undefined && at.every(index => slides[index]?.gap === gap)
        return { ...base, status: exact ? 'mapped' : 'approximated', target }
      })
  })
}
