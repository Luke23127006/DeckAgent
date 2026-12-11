import { z } from 'zod'
import type { DesignChangeRequest, DesignChangeResult } from './deck.ts'
import { decodeDeckSnapshot } from './deck-validation.ts'
import { RequestValidationError } from './request-validation.ts'
import { entityId, invalidResponse, nonEmptyText, nonNegativeInt, positiveInt } from './validation-primitives.ts'

const themeRoles = [
  'color.background',
  'color.surface',
  'color.text',
  'color.muted',
  'color.accent',
  'color.accent2',
  'color.accent3',
  'color.onAccent',
  'color.border',
  'font.heading',
  'font.body',
  'type.display',
  'type.heading',
  'type.body',
  'type.caption',
  'space.unit',
  'type.lineHeight',
] as const

const designSystemRef = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,100}$/),
  version: positiveInt,
})

const requestSchema = z.strictObject({
  changeId: entityId,
  expectedVersion: positiveInt,
  designSystem: designSystemRef,
})

const themeValue = z.union([z.string(), z.number().finite()])

const resultSchema = z.strictObject({
  deck: z.unknown(),
  replaced: z.array(z.strictObject({ role: z.enum(themeRoles), from: themeValue, to: themeValue })),
  checked: z.strictObject({
    slides: nonNegativeInt,
    warnings: z.array(z.strictObject({ slideId: entityId, codes: z.array(nonEmptyText).min(1) })),
  }),
})

export function decodeDesignChangeRequest(value: unknown): DesignChangeRequest {
  const parsed = requestSchema.safeParse(value)
  if (!parsed.success) throw new RequestValidationError('INVALID_REQUEST', 'Design change payload is invalid')
  return parsed.data
}

export function decodeDesignChangeResult(value: unknown, sessionId: string): DesignChangeResult {
  const parsed = resultSchema.safeParse(value)
  if (!parsed.success) return invalidResponse()
  return { ...parsed.data, deck: decodeDeckSnapshot(parsed.data.deck, sessionId) }
}
