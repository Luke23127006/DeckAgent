import { z } from 'zod'
import { titleSources, type WebSession, type WorkspaceList, type WorkspaceView } from './management.ts'
import { permissionModes, reasoningEfforts } from './requests.ts'
import { nonNegativeInt } from './validation-primitives.ts'

const selectionSchema = z.object({
  runtimeId: z
    .string()
    .regex(/^[\w.-]{1,100}$/)
    .optional(),
  provider: z.string(),
  model: z.string(),
  reasoningEffort: z.enum(reasoningEfforts).optional(),
})

function buildSelection(data: z.infer<typeof selectionSchema>): NonNullable<WebSession['selection']> {
  return {
    ...(data.runtimeId === undefined ? {} : { runtimeId: data.runtimeId }),
    provider: data.provider,
    model: data.model,
    ...(data.reasoningEffort === undefined ? {} : { reasoningEffort: data.reasoningEffort }),
  }
}

const chatSchema = z.object({
  sessionId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messageCount: z.number(),
  selectable: z.boolean(),
  workspaceId: z.string(),
  readable: z.boolean(),
  activeRequestId: z.string().optional(),
  title: z.string().optional(),
  titleSource: z.enum(titleSources).optional(),
  pinnedAt: z.string().nullable().optional(),
  archivedAt: z.string().nullable().optional(),
  activeRequestStatus: z.enum(['active', 'waiting_approval']).optional(),
  queuedCount: nonNegativeInt.optional(),
  hasSlides: z.boolean().optional(),
  hasDraft: z.boolean().optional(),
  selection: selectionSchema.optional(),
  removedSelection: selectionSchema.optional().catch(undefined),
  permissionMode: z.enum(permissionModes).optional(),
})

const linkedFolderSchema = z.object({
  id: z.string(),
  folder: z.string(),
  name: z.string(),
  folderStatus: z.enum(['none', 'available', 'unreadable', 'different-folder']),
  addedAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
})

const workspaceListSchema = z.object({
  selectedId: z.string(),
  version: nonNegativeInt,
  workspaces: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      folder: z.string().nullable(),
      isDefault: z.boolean(),
      folderStatus: z.enum(['none', 'available', 'unreadable', 'different-folder']),
      linkedFolders: z.array(linkedFolderSchema).optional(),
    }),
  ),
  recentFolders: z
    .array(
      z.object({
        folder: z.string(),
        name: z.string(),
        lastUsedAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
      }),
    )
    .optional(),
})

function decode<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) throw new Error('INVALID_RESPONSE')
  return result.data
}

function toChat(chat: z.infer<typeof chatSchema>): WebSession {
  return {
    sessionId: chat.sessionId,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    messageCount: chat.messageCount,
    selectable: chat.selectable,
    workspaceId: chat.workspaceId,
    readable: chat.readable,
    ...(chat.title === undefined ? {} : { title: chat.title }),
    ...(chat.titleSource === undefined ? {} : { titleSource: chat.titleSource }),
    ...(chat.pinnedAt === undefined ? {} : { pinnedAt: chat.pinnedAt }),
    ...(chat.archivedAt === undefined ? {} : { archivedAt: chat.archivedAt }),
    ...(chat.activeRequestStatus === undefined ? {} : { activeRequestStatus: chat.activeRequestStatus }),
    ...(chat.queuedCount === undefined ? {} : { queuedCount: chat.queuedCount }),
    ...(chat.hasSlides === undefined ? {} : { hasSlides: chat.hasSlides }),
    ...(chat.hasDraft === true ? { hasDraft: true } : {}),
    ...(chat.selection ? { selection: buildSelection(chat.selection) } : {}),
    ...(chat.removedSelection ? { removedSelection: buildSelection(chat.removedSelection) } : {}),
    ...(chat.activeRequestId === undefined ? {} : { activeRequestId: chat.activeRequestId }),
    ...(chat.permissionMode === undefined ? {} : { permissionMode: chat.permissionMode }),
  }
}

/** Decodes one chat of `GET /api/sessions` or `POST /api/sessions`. */
export function decodeChat(value: unknown): WebSession {
  return toChat(decode(chatSchema, value))
}

/** Decodes the chat list of `GET /api/sessions` and `POST /api/sessions/search`. */
export function decodeChatList(value: unknown): readonly WebSession[] {
  return decode(z.array(chatSchema), value).map(toChat)
}

/** Decodes the workspace list that each workspace read and write returns. */
export function decodeWorkspaceList(value: unknown): WorkspaceList {
  const data = decode(workspaceListSchema, value)
  const workspaces: WorkspaceView[] = data.workspaces.map(workspace => ({
    id: workspace.id,
    name: workspace.name,
    folder: workspace.folder,
    isDefault: workspace.isDefault,
    folderStatus: workspace.folderStatus,
    ...(workspace.linkedFolders === undefined
      ? {}
      : {
          linkedFolders: workspace.linkedFolders.map(folder => ({
            id: folder.id,
            folder: folder.folder,
            name: folder.name,
            folderStatus: folder.folderStatus,
            addedAt: folder.addedAt,
          })),
        }),
  }))
  return {
    selectedId: data.selectedId,
    version: data.version,
    workspaces,
    ...(data.recentFolders === undefined
      ? {}
      : {
          recentFolders: data.recentFolders.map(folder => ({
            folder: folder.folder,
            name: folder.name,
            lastUsedAt: folder.lastUsedAt,
          })),
        }),
  }
}
