import { z } from 'zod'
import { RequestValidationError } from './request-validation.ts'
import { entityId, nonNegativeInt, positiveInt, invalidResponse } from './validation-primitives.ts'
import { themeSchema } from './design-system-validation.ts'

const label = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine(value => value.isWellFormed() && !/[\r\n]/.test(value))

const quickStartSchema = z.strictObject({ name: label(100), expectedVersion: nonNegativeInt })
const layoutSchema = z.enum(['cards', 'table'])

const planSchema = z.strictObject({
  label: label(32),
  value: z.number().finite().min(-999999999).max(999999999).multipleOf(0.01),
  unit: label(12),
})

const contentSchema = z.strictObject({
  title: label(64),
  plans: z.array(planSchema).length(3),
  featured: z.int().min(0).max(2).nullable(),
})

const slideSchema = z.strictObject({
  id: entityId,
  revision: positiveInt,
  layout: layoutSchema,
  content: contentSchema,
  theme: themeSchema,
})

const deckSchema = z.strictObject({
  designVersion: positiveInt,
  version: nonNegativeInt,
  layout: layoutSchema,
  slides: z.array(slideSchema),
})

export type PricingLayout = z.infer<typeof layoutSchema>
export type PricingContent = z.infer<typeof contentSchema>
export type PricingDeck = z.infer<typeof deckSchema>
export type PricingSlide = z.infer<typeof slideSchema>

function request<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Invalid pricing request')
  return parsed.data
}

export function decodeQuickStart(value: unknown) {
  return request(quickStartSchema, value)
}

export function decodePricingDeck(value: unknown): PricingDeck {
  const parsed = deckSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}

const saveSchema = z.strictObject({
  id: entityId,
  version: nonNegativeInt,
  designVersion: positiveInt,
  revision: nonNegativeInt,
  layout: z.union([layoutSchema, z.literal('auto')]),
  content: contentSchema,
})

export type PricingSave = z.infer<typeof saveSchema>

export function decodePricingSave(value: unknown): PricingSave {
  return request(saveSchema, value)
}

const draftRequestSchema = z.strictObject({
  selection: z.strictObject({ provider: label(200), model: label(300) }),
  prompt: z.string().trim().min(1).max(4000),
})

export type PricingDraftRequest = z.infer<typeof draftRequestSchema>

export function decodePricingDraftRequest(value: unknown): PricingDraftRequest {
  return request(draftRequestSchema, value)
}

export function decodePricingContent(value: unknown): PricingContent {
  const parsed = contentSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}
