import { z } from 'zod'
import { workspaceDeleteChatActions, type PickFolderResponse, type WorkspaceDeleteBody } from './management.ts'
import { RequestValidationError } from './request-validation.ts'
import { nonNegativeInt } from './validation-primitives.ts'

const addWorkspaceBodySchema = z.strictObject({
  folder: z.unknown().optional(),
  expectedVersion: nonNegativeInt,
})

const selectWorkspaceBodySchema = z.strictObject({
  id: z.string(),
  expectedVersion: nonNegativeInt,
})

const renameWorkspaceBodySchema = z.strictObject({
  name: z.unknown().optional(),
  expectedVersion: nonNegativeInt,
})

const relinkWorkspaceBodySchema = z.strictObject({
  folder: z.unknown().optional(),
  expectedVersion: nonNegativeInt,
})

const removeWorkspaceBodySchema = z.strictObject({
  expectedVersion: nonNegativeInt,
})

const workspaceIdSchema = z.string().regex(/^[\w-]{1,100}$/)

const linkedFolderPathSchema = z
  .string()
  .max(4096)
  .refine(value => value.trim().length > 0 && value.isWellFormed() && !value.includes('\0'))

const linkedFolderAddBodySchema = z.strictObject({
  folder: linkedFolderPathSchema,
  expectedVersion: nonNegativeInt,
})

const linkedFolderRemoveBodySchema = z.strictObject({
  expectedVersion: nonNegativeInt,
})

const grantRevokeBodySchema = z.strictObject({
  expectedVersion: nonNegativeInt.optional(),
})

const workspaceDeleteBodySchema = z
  .strictObject({
    expectedVersion: nonNegativeInt,
    chatAction: z.enum(workspaceDeleteChatActions).optional(),
    targetWorkspaceId: workspaceIdSchema.optional(),
  })
  .superRefine((body, context) => {
    if (body.chatAction === 'move-workspace') {
      if (body.targetWorkspaceId === undefined)
        context.addIssue({ code: 'custom', message: 'targetWorkspaceId is required for move-workspace' })
    } else if (body.targetWorkspaceId !== undefined) {
      context.addIssue({ code: 'custom', message: 'targetWorkspaceId is only allowed for move-workspace' })
    }
  })

const pickFolderResponseSchema = z.discriminatedUnion('cancelled', [
  z.strictObject({ cancelled: z.literal(true) }),
  z.strictObject({
    cancelled: z.literal(false),
    folder: z
      .string()
      .max(4096)
      .refine(value => value.trim().length > 0 && value.isWellFormed()),
  }),
])

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
}

export function decodeWorkspaceAddBody(value: unknown): {
  readonly folder: unknown
  readonly expectedVersion: number
} {
  const parsed = addWorkspaceBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return { folder: parsed.data.folder, expectedVersion: parsed.data.expectedVersion }
}

export function decodeWorkspaceSelectBody(value: unknown): { readonly id: string; readonly expectedVersion: number } {
  const parsed = selectWorkspaceBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeWorkspaceRenameBody(value: unknown): {
  readonly name: unknown
  readonly expectedVersion: number
} {
  const parsed = renameWorkspaceBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return { name: parsed.data.name, expectedVersion: parsed.data.expectedVersion }
}

export function decodeWorkspaceRelinkBody(value: unknown): {
  readonly folder: unknown
  readonly expectedVersion: number
} {
  const parsed = relinkWorkspaceBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return { folder: parsed.data.folder, expectedVersion: parsed.data.expectedVersion }
}

export function decodeWorkspaceRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = removeWorkspaceBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeLinkedFolderAddBody(value: unknown): {
  readonly folder: string
  readonly expectedVersion: number
} {
  const parsed = linkedFolderAddBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeLinkedFolderRemoveBody(value: unknown): { readonly expectedVersion: number } {
  const parsed = linkedFolderRemoveBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeGrantRevokeBody(value: unknown): { readonly expectedVersion?: number } {
  const parsed = grantRevokeBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data.expectedVersion === undefined ? {} : { expectedVersion: parsed.data.expectedVersion }
}

export function decodeWorkspaceDeleteBody(value: unknown): WorkspaceDeleteBody {
  const parsed = workspaceDeleteBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { expectedVersion, chatAction, targetWorkspaceId } = parsed.data
  return {
    expectedVersion,
    ...(chatAction === undefined ? {} : { chatAction }),
    ...(targetWorkspaceId === undefined ? {} : { targetWorkspaceId }),
  }
}

export function decodePickFolderResponse(value: unknown): PickFolderResponse {
  const parsed = pickFolderResponseSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  return parsed.data.cancelled ? { cancelled: true } : { cancelled: false, folder: parsed.data.folder }
}
