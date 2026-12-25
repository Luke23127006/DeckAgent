import { z } from 'zod'
import type { ResourceRow } from './resource-index-validation.ts'

const text = z.string().refine(value => value.trim().length > 0)
const item = z.strictObject({ id: text, label: text, value: z.number().finite(), unit: text })
const items = z.array(item).refine(values => new Set(values.map(v => v.id)).size === values.length)
const common = { title: text, ratio: text }

const slots = z.union([
  z
    .strictObject({ ...common, plans: items, featured: text.optional() })
    .refine(input => input.featured === undefined || input.plans.some(plan => plan.id === input.featured)),
  z.strictObject({ ...common, metrics: items }),
])

export type Item = z.infer<typeof item>
export type SlotInput = z.infer<typeof slots>

export function decodeSlots(value: unknown): SlotInput {
  const result = slots.safeParse(value)
  if (!result.success) throw new Error('SLOT_INVALID')
  return result.data
}

export function slotShape(input: SlotInput) {
  if ('plans' in input) return { slot: 'plans', intent: 'pricing', items: input.plans, featured: input.featured }
  return { slot: 'metrics', intent: 'highlight-metrics', items: input.metrics, featured: undefined }
}

export function bindSlots(row: ResourceRow, value: unknown) {
  const input = decodeSlots(value)
  const { slot, intent, items, featured } = slotShape(input)
  if (row.slot !== slot || row.intent !== intent || row.ratio !== input.ratio) throw new Error('SLOT_INVALID')
  if (items.length < row.min || items.length > row.max) throw new Error('CAPACITY')
  return {
    title: input.title,
    items: items.map(item => ({ ...item, nodeId: slot + '.' + item.id, featured: item.id === featured })),
  }
}
