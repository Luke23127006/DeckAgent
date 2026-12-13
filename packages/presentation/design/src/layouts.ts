import type { Layout } from './contracts.ts'

export const layoutIds = [
  'cover',
  'section',
  'title-body',
  'two-column',
  'key-figures',
  'image-text',
  'image-pair',
  'agenda',
  'cards',
  'big-number',
  'timeline',
  'quote',
  'table',
  'closing',
] as const

export type LayoutId = (typeof layoutIds)[number]

export type LayoutComposition =
  | 'words'
  | 'composition-words'
  | 'composition'
  | 'metric-words'
  | 'image-text'
  | 'image-pair'

export interface LayoutDefinition {
  readonly contentKinds: Layout['contentKinds']
  readonly capacity: Layout['capacity']
  readonly composition: LayoutComposition
  readonly images: 0 | 1 | 2
}

export const layoutDefinitions: Readonly<Record<LayoutId, LayoutDefinition>> = Object.freeze({
  cover: { contentKinds: ['subtitle'], capacity: { title: 80, subtitle: 160 }, composition: 'words', images: 0 },
  section: {
    contentKinds: ['lead', 'text'],
    capacity: { title: 80, lead: 180, text: 300 },
    composition: 'words',
    images: 0,
  },
  'title-body': {
    contentKinds: ['bullets'],
    capacity: { title: 80, minBullets: 1, maxBullets: 5, bullet: 140 },
    composition: 'composition-words',
    images: 0,
  },
  'two-column': {
    contentKinds: ['columns'],
    capacity: { title: 80, columns: 2, minBullets: 1, maxBullets: 3, bullet: 120 },
    composition: 'composition',
    images: 0,
  },
  'key-figures': {
    contentKinds: ['metrics', 'source-note'],
    capacity: { title: 80, minMetrics: 1, maxMetrics: 3, value: 24, label: 80, note: 160 },
    composition: 'metric-words',
    images: 0,
  },
  'image-text': {
    contentKinds: ['image', 'bullets'],
    capacity: { title: 80, images: 1, minBullets: 1, maxBullets: 3, bullet: 100, caption: 120 },
    composition: 'image-text',
    images: 1,
  },
  'image-pair': {
    contentKinds: ['image', 'bullets'],
    capacity: { title: 80, images: 2, minBullets: 1, maxBullets: 2, bullet: 90, caption: 100 },
    composition: 'image-pair',
    images: 2,
  },
  agenda: {
    contentKinds: ['bullets'],
    capacity: { title: 80, minBullets: 2, maxBullets: 6, bullet: 60 },
    composition: 'composition-words',
    images: 0,
  },
  cards: {
    contentKinds: ['columns'],
    capacity: { title: 80, minColumns: 2, maxColumns: 3, minBullets: 1, maxBullets: 3, bullet: 90 },
    composition: 'composition',
    images: 0,
  },
  'big-number': {
    contentKinds: ['metrics', 'source-note'],
    capacity: { title: 80, minMetrics: 1, maxMetrics: 1, value: 12, label: 120, note: 160 },
    composition: 'metric-words',
    images: 0,
  },
  timeline: {
    contentKinds: ['metrics'],
    capacity: { title: 80, minMetrics: 3, maxMetrics: 5, value: 16, label: 70 },
    composition: 'metric-words',
    images: 0,
  },
  quote: {
    contentKinds: ['lead', 'source-note'],
    capacity: { title: 80, lead: 220, note: 80 },
    composition: 'words',
    images: 0,
  },
  table: {
    contentKinds: ['columns'],
    capacity: { title: 80, minColumns: 2, maxColumns: 4, minBullets: 3, maxBullets: 6, bullet: 40 },
    composition: 'composition',
    images: 0,
  },
  closing: { contentKinds: ['subtitle'], capacity: { title: 80, subtitle: 160 }, composition: 'words', images: 0 },
})

export function isLayoutId(value: string): value is LayoutId {
  return (layoutIds as readonly string[]).includes(value)
}
