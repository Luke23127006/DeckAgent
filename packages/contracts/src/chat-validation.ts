import { z } from 'zod'
import type { ChatDeleteResult, ChatSearchMatch, ChatSearchResponse } from './management.ts'
import { permissionModes, reasoningEfforts, type ModelSelection } from './requests.ts'
import { RequestValidationError } from './request-validation.ts'
import { entityId, nonNegativeInt, positiveInt } from './validation-primitives.ts'

const modelSelectionSchema = z.strictObject({
  runtimeId: z
    .string()
    .regex(/^[\w.-]{1,100}$/)
    .optional(),
  provider: z.string().regex(/^[\w.-]{1,100}$/),
  model: z
    .string()
    .max(200)
    .refine(value => value.trim().length > 0),
  reasoningEffort: z.enum(reasoningEfforts).optional(),
})

const workspaceIdSchema = z.string().regex(/^[\w-]{1,100}$/)

const chatCreateBodySchema = z.strictObject({
  selection: z.unknown().optional(),
})

const chatSearchBodySchema = z.strictObject({
  words: z.string().max(500),
  workspaceId: workspaceIdSchema.optional(),
  includeArchived: z.boolean().optional(),
})

const chatTitleSchema = z
  .string()
  .refine(value => value.isWellFormed())
  .transform(value => value.trim())
  .refine(value => value.length > 0 && [...value].length <= 100)

const chatPatchBodySchema = z
  .strictObject({
    title: chatTitleSchema.optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    workspaceId: workspaceIdSchema.optional(),
    permissionMode: z.enum(permissionModes).optional(),
  })
  .refine(
    body =>
      body.title !== undefined ||
      body.pinned !== undefined ||
      body.archived !== undefined ||
      body.workspaceId !== undefined ||
      body.permissionMode !== undefined,
  )

const chatDeleteResultSchema = z.strictObject({
  deleted: z.literal(true),
  sessionId: entityId,
})

const searchSnippetSchema = z.object({
  messageSequence: positiveInt.optional(),
  text: z.string(),
})

const chatSearchResponseSchema = z.object({
  matches: z.array(
    z.object({
      sessionId: entityId,
      title: z.string(),
      workspaceId: workspaceIdSchema,
      updatedAt: z.string(),
      snippets: z.array(searchSnippetSchema),
    }),
  ),
  total: nonNegativeInt,
})

export function decodeModelSelection(value: unknown): ModelSelection {
  const parsed = modelSelectionSchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_SELECTION', 'Model selection payload is invalid')
  }
  const { runtimeId, provider, model, reasoningEffort } = parsed.data
  return {
    ...(runtimeId !== undefined ? { runtimeId } : {}),
    provider,
    model,
    ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
  }
}

export function decodeChatCreateBody(value: unknown): { readonly selection?: ModelSelection } {
  const parsed = chatCreateBodySchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_SESSION', 'Chat create payload is invalid')
  }
  return parsed.data.selection === undefined ? {} : { selection: decodeModelSelection(parsed.data.selection) }
}

export function decodeChatSearchBody(value: unknown): {
  readonly words: string
  readonly workspaceId?: string
  readonly includeArchived?: boolean
} {
  const parsed = chatSearchBodySchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
  }
  const { words, workspaceId, includeArchived } = parsed.data
  return {
    words,
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(includeArchived === undefined ? {} : { includeArchived }),
  }
}

export function decodeChatPatchBody(value: unknown): {
  readonly title?: string
  readonly pinned?: boolean
  readonly archived?: boolean
  readonly workspaceId?: string
  readonly permissionMode?: 'ask' | 'auto-read'
} {
  const parsed = chatPatchBodySchema.safeParse(value)
  if (!parsed.success) {
    throw new RequestValidationError('INVALID_REQUEST', 'Chat patch payload is invalid')
  }
  const { title, pinned, archived, workspaceId, permissionMode } = parsed.data
  return {
    ...(title === undefined ? {} : { title }),
    ...(pinned === undefined ? {} : { pinned }),
    ...(archived === undefined ? {} : { archived }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(permissionMode === undefined ? {} : { permissionMode }),
  }
}

export function decodeChatDeleteResult(value: unknown): ChatDeleteResult {
  const parsed = chatDeleteResultSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  return { deleted: true, sessionId: parsed.data.sessionId }
}

export function decodeChatSearchResponse(value: unknown): ChatSearchResponse {
  const parsed = chatSearchResponseSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  return {
    matches: parsed.data.matches.map(
      (match): ChatSearchMatch => ({
        sessionId: match.sessionId,
        title: match.title,
        workspaceId: match.workspaceId,
        updatedAt: match.updatedAt,
        snippets: match.snippets.map(snippet => ({
          text: snippet.text,
          ...(snippet.messageSequence === undefined ? {} : { messageSequence: snippet.messageSequence }),
        })),
      }),
    ),
    total: parsed.data.total,
  }
}
