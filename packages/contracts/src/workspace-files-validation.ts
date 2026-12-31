import { z } from 'zod'
import type {
  WorkspaceFileEntry,
  WorkspaceFileListResponse,
  WorkspaceFilePreviewResponse,
  WorkspaceFileSearchResponse,
} from './management.ts'
import { RequestValidationError } from './request-validation.ts'
import { nonNegativeInt, positiveInt } from './validation-primitives.ts'

const relativePathSchema = z
  .string()
  .max(1024)
  .refine(value => value.isWellFormed() && !value.includes('\0'))

const filePathSchema = z
  .string()
  .max(1024)
  .refine(value => value.trim().length > 0 && value.isWellFormed() && !value.includes('\0'))

const workspaceIdSchema = z.string().regex(/^[\w-]{1,100}$/)
const linkedFolderIdSchema = z.string().regex(/^[\w-]{1,100}$/)

const fileListBodySchema = z.strictObject({
  path: relativePathSchema.optional(),
  linkedFolderId: linkedFolderIdSchema.optional(),
})

const fileSearchBodySchema = z.strictObject({
  query: z
    .string()
    .max(200)
    .refine(value => value.trim().length > 0 && value.isWellFormed()),
  limit: positiveInt.optional(),
  linkedFolderId: linkedFolderIdSchema.optional(),
})

const filePreviewBodySchema = z.strictObject({
  path: filePathSchema,
  linkedFolderId: linkedFolderIdSchema.optional(),
})

const fileEntrySchema = z.object({
  path: filePathSchema,
  name: z
    .string()
    .min(1)
    .max(512)
    .refine(value => value.isWellFormed()),
  kind: z.enum(['file', 'directory']),
  byteSize: nonNegativeInt.optional(),
  modifiedAt: z
    .string()
    .refine(value => Number.isFinite(Date.parse(value)))
    .optional(),
  readByAgent: z.boolean().optional(),
})

const fileListResponseSchema = z.object({
  workspaceId: workspaceIdSchema,
  path: relativePathSchema,
  entries: z.array(fileEntrySchema),
  truncated: z.boolean(),
})

const fileSearchResponseSchema = z.object({
  workspaceId: workspaceIdSchema,
  entries: z.array(fileEntrySchema),
  truncated: z.boolean(),
})

const filePreviewResponseSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    path: filePathSchema,
    kind: z.enum(['text', 'image']),
    contentType: z.string().min(1),
    text: z.string().optional(),
    imageBase64: z.string().optional(),
    truncated: z.boolean(),
    omitted: z.array(z.string()).optional(),
  })
  .superRefine((body, context) => {
    if (body.kind === 'text' && body.text === undefined)
      context.addIssue({ code: 'custom', message: 'text is required for a text preview' })
    if (body.kind === 'image' && body.imageBase64 === undefined)
      context.addIssue({ code: 'custom', message: 'imageBase64 is required for an image preview' })
  })

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
}

function buildEntry(entry: z.infer<typeof fileEntrySchema>): WorkspaceFileEntry {
  return {
    path: entry.path,
    name: entry.name,
    kind: entry.kind,
    ...(entry.byteSize === undefined ? {} : { byteSize: entry.byteSize }),
    ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
    ...(entry.readByAgent === undefined ? {} : { readByAgent: entry.readByAgent }),
  }
}

export function decodeWorkspaceFileListBody(value: unknown): {
  readonly path?: string
  readonly linkedFolderId?: string
} {
  const parsed = fileListBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  const { path, linkedFolderId } = parsed.data
  return {
    ...(path === undefined ? {} : { path }),
    ...(linkedFolderId === undefined ? {} : { linkedFolderId }),
  }
}

export function decodeWorkspaceFileSearchBody(value: unknown): {
  readonly query: string
  readonly limit?: number
  readonly linkedFolderId?: string
} {
  const parsed = fileSearchBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return {
    query: parsed.data.query,
    ...(parsed.data.limit === undefined ? {} : { limit: parsed.data.limit }),
    ...(parsed.data.linkedFolderId === undefined ? {} : { linkedFolderId: parsed.data.linkedFolderId }),
  }
}

export function decodeWorkspaceFilePreviewBody(value: unknown): {
  readonly path: string
  readonly linkedFolderId?: string
} {
  const parsed = filePreviewBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return {
    path: parsed.data.path,
    ...(parsed.data.linkedFolderId === undefined ? {} : { linkedFolderId: parsed.data.linkedFolderId }),
  }
}

export function decodeWorkspaceFileListResponse(value: unknown): WorkspaceFileListResponse {
  const parsed = fileListResponseSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  return {
    workspaceId: parsed.data.workspaceId,
    path: parsed.data.path,
    entries: parsed.data.entries.map(buildEntry),
    truncated: parsed.data.truncated,
  }
}

export function decodeWorkspaceFileSearchResponse(value: unknown): WorkspaceFileSearchResponse {
  const parsed = fileSearchResponseSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  return {
    workspaceId: parsed.data.workspaceId,
    entries: parsed.data.entries.map(buildEntry),
    truncated: parsed.data.truncated,
  }
}

export function decodeWorkspaceFilePreviewResponse(value: unknown): WorkspaceFilePreviewResponse {
  const parsed = filePreviewResponseSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  const data = parsed.data
  return {
    workspaceId: data.workspaceId,
    path: data.path,
    kind: data.kind,
    contentType: data.contentType,
    ...(data.text === undefined ? {} : { text: data.text }),
    ...(data.imageBase64 === undefined ? {} : { imageBase64: data.imageBase64 }),
    truncated: data.truncated,
    ...(data.omitted === undefined ? {} : { omitted: data.omitted }),
  }
}
