import { z } from 'zod'
import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import { markedRegionSchema, RequestValidationError } from './request-validation.ts'
import { nonNegativeInt } from './validation-primitives.ts'

const draftSaveBodySchema = z.strictObject({
  text: z.string().refine(s => s.isWellFormed()),
  expectedRevision: nonNegativeInt,
  attachmentIds: z
    .array(z.string())
    .refine(items => new Set(items).size === items.length)
    .optional(),
  markedRegions: z.array(markedRegionSchema).max(20).optional(),
})

const attachmentRemoveBodySchema = z.strictObject({
  expectedRevision: nonNegativeInt,
})

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
}

export interface DraftSaveBody {
  readonly text: string
  readonly expectedRevision: number
  readonly attachmentIds?: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
}

export function decodeDraftSaveBody(value: unknown): DraftSaveBody {
  const parsed = draftSaveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { text, expectedRevision, attachmentIds, markedRegions } = parsed.data
  return {
    text,
    expectedRevision,
    ...(attachmentIds === undefined ? {} : { attachmentIds }),
    ...(markedRegions === undefined
      ? {}
      : {
          markedRegions: markedRegions.map(
            (region): MarkedSlideRegion => ({
              slideId: region.slideId,
              nodeId: region.nodeId,
              label: region.label,
              ...(region.subPath === undefined ? {} : { subPath: region.subPath }),
            }),
          ),
        }),
  }
}

export function decodeAttachmentRemoveBody(value: unknown): { readonly expectedRevision: number } {
  const parsed = attachmentRemoveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}
