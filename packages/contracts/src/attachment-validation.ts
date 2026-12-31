import { z } from 'zod'
import type { MarkedSlideRegion } from '@deckagent/presentation-document'
import type { ContextRef } from './requests.ts'
import {
  buildContextRefs,
  composerModeSchema,
  contextRefsSchema,
  markedRegionSchema,
  mcpServerIdsSchema,
  RequestValidationError,
} from './request-validation.ts'
import { nonNegativeInt } from './validation-primitives.ts'
import type { ComposerMode } from './requests.ts'

const draftSaveBodySchema = z.strictObject({
  text: z.string().refine(s => s.isWellFormed()),
  expectedRevision: nonNegativeInt,
  attachmentIds: z
    .array(z.string())
    .refine(items => new Set(items).size === items.length)
    .optional(),
  markedRegions: z.array(markedRegionSchema).max(20).optional(),
  contextRefs: contextRefsSchema.optional(),
  publicResearch: z.boolean().optional(),
  mode: composerModeSchema.optional(),
  mcpServerIds: mcpServerIdsSchema.optional(),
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
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
}

export function decodeDraftSaveBody(value: unknown): DraftSaveBody {
  const parsed = draftSaveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { text, expectedRevision, attachmentIds, markedRegions, contextRefs, publicResearch, mode, mcpServerIds } =
    parsed.data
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
    ...(contextRefs === undefined ? {} : { contextRefs: buildContextRefs(contextRefs) }),
    ...(publicResearch === undefined ? {} : { publicResearch }),
    ...(mode === undefined ? {} : { mode }),
    ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
  }
}

export function decodeAttachmentRemoveBody(value: unknown): { readonly expectedRevision: number } {
  const parsed = attachmentRemoveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

/**
 * Decodes the optional `expectedRevision` field of an attachment upload. The multipart form sends it as a digit
 * string; JSON callers send a number. An absent value means the Host serializes the upload behind its per-chat lock.
 */
export function decodeAttachmentUploadExpectedRevision(value: unknown): number | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'number') {
    if (Number.isSafeInteger(value) && value >= 0) return value
    invalidBody()
  }
  if (typeof value === 'string' && /^\d{1,15}$/.test(value)) return Number(value)
  invalidBody()
}
