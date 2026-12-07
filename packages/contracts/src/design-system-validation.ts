import { z } from 'zod'
import type { DesignSystemDeleteBody, DesignSystemList } from './design-systems.ts'
import { RequestValidationError } from './request-validation.ts'
import { invalidResponse, nonNegativeInt } from './validation-primitives.ts'

const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const font = z.string().min(1).max(200)
const size = z.number().positive().finite()

const themeSchema = z.strictObject({
  'color.background': color,
  'color.surface': color,
  'color.text': color,
  'color.muted': color,
  'color.accent': color,
  'color.onAccent': color,
  'color.border': color,
  'font.heading': font,
  'font.body': font,
  'type.display': size,
  'type.heading': size,
  'type.body': size,
  'type.caption': size,
  'space.unit': size,
  'type.lineHeight': size,
})

const designSystemViewSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]{1,100}$/),
    version: z.number().int().min(1),
    name: z.string().min(1).max(200),
    origin: z.enum(['built-in', 'custom']),
    theme: themeSchema,
    rules: z.array(z.string()),
    brandAssets: z.array(z.string()),
    savedAt: z.iso.datetime().nullable(),
  })
  .refine(view => (view.origin === 'built-in') === (view.savedAt === null))

const designSystemListSchema = z.strictObject({
  version: nonNegativeInt,
  designSystems: z.array(designSystemViewSchema),
})

const designSystemDeleteBodySchema = z.strictObject({ expectedVersion: nonNegativeInt })

export function decodeDesignSystemDeleteBody(value: unknown): DesignSystemDeleteBody {
  const parsed = designSystemDeleteBodySchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  return parsed.data
}

export function decodeDesignSystemList(value: unknown): DesignSystemList {
  const parsed = designSystemListSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return parsed.data
}
