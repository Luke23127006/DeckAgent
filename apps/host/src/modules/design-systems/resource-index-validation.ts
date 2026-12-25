import { z } from 'zod'
import type { Pin } from './resource-graph.ts'

const key = z
  .string()
  .min(1)
  .refine(value => value.trim() === value)

const positive = z.int().positive()
const unique = (items: readonly string[]) => new Set(items).size === items.length
const refSchema = z.strictObject({ origin: z.enum(['local', 'server']), id: key, version: positive })
const digest = z.string().regex(/^[a-f0-9]{64}$/)

const outputSchema = z.strictObject({
  format: z.enum(['html', 'pptx', 'pdf', 'svg', 'png', 'google-slides']),
  renderer: key,
  profile: key,
  editable: z.array(key).refine(unique),
  fallback: z.boolean(),
})

const shape = { intent: key, slot: key, ratio: key }

const needSchema = z.strictObject({
  ...shape,
  count: positive,
  outputs: z
    .array(outputSchema)
    .min(1)
    .refine(outputs => unique(outputs.map(output => output.format))),
})

const resourceRowsSchema = z.array(
  z
    .strictObject({
      ...shape,
      ...outputSchema.shape,
      ref: refSchema,
      digest,
      variant: key,
      min: z.int().nonnegative(),
      max: positive,
      state: z.enum(['passed', 'stale', 'pending', 'failed', 'unsupported']),
    })
    .refine(row => row.min <= row.max),
)

export type ResourceRef = z.infer<typeof refSchema>
export type Output = z.infer<typeof outputSchema>
export type Format = Output['format']
export type Need = z.infer<typeof needSchema>
export type ResourceRow = z.infer<typeof resourceRowsSchema>[number]

export function decodeNeed(value: unknown): Need {
  return needSchema.parse(value)
}

export function decodeResourceRows(value: unknown): ResourceRow[] {
  return resourceRowsSchema.parse(value)
}

const pinSchema = z.strictObject({ ref: refSchema, digest })

export function decodePin(value: unknown): Pin {
  return pinSchema.parse(value)
}
