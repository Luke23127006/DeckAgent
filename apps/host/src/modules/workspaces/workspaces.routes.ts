import { HttpError, json, param, params, readJson, route } from '../../http/route-helpers.ts'
import {
  RequestValidationError,
  decodeGrantRevokeBody,
  decodeLinkedFolderAddBody,
  decodeLinkedFolderRemoveBody,
  decodeWorkspaceAddBody,
  decodeWorkspaceDeleteBody,
  decodeWorkspaceFileListBody,
  decodeWorkspaceFilePreviewBody,
  decodeWorkspaceFileSearchBody,
  decodeWorkspaceRelinkBody,
  decodeWorkspaceRenameBody,
  decodeWorkspaceSelectBody,
} from '@deckagent/host-contracts'
import { Router } from 'express'
import type { WorkspaceService } from './workspaces.service.ts'
import type { WorkspaceFileService } from './workspace-files.service.ts'

function parseBody<T>(decode: (value: unknown) => T, value: unknown): T {
  try {
    return decode(value)
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

export function createWorkspaceRoutes(workspaces: WorkspaceService, files: WorkspaceFileService): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/workspaces',
    route(async (_req, res) => {
      json(res, 200, await workspaces.list())
    }),
  )

  router.post(
    '/api/workspaces',
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceAddBody, await readJson(req))
      json(res, 200, await workspaces.add(body.folder, body.expectedVersion))
    }),
  )

  router.post(
    '/api/workspaces/pick-folder',
    route(async (_req, res) => {
      json(res, 200, await workspaces.pickFolder())
    }),
  )

  router.put(
    '/api/workspaces/selected',
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceSelectBody, await readJson(req))
      json(res, 200, await workspaces.select(body.id, body.expectedVersion))
    }),
  )

  const notSelected = params({ workspaceId: /^(?!selected$)[\w-]{1,100}$/ })

  router.put(
    '/api/workspaces/:workspaceId',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceRenameBody, await readJson(req))
      json(res, 200, await workspaces.rename(param(req, 'workspaceId'), body.name, body.expectedVersion))
    }),
  )

  router.delete(
    '/api/workspaces/:workspaceId',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceDeleteBody, await readJson(req))
      json(
        res,
        200,
        await workspaces.remove(
          param(req, 'workspaceId'),
          body.expectedVersion,
          body.chatAction,
          body.targetWorkspaceId,
        ),
      )
    }),
  )

  router.put(
    '/api/workspaces/:workspaceId/folder',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceRelinkBody, await readJson(req))
      json(res, 200, await workspaces.relink(param(req, 'workspaceId'), body.folder, body.expectedVersion))
    }),
  )

  router.post(
    '/api/workspaces/:workspaceId/reveal',
    notSelected,
    route(async (req, res) => {
      json(res, 200, await workspaces.revealFolder(param(req, 'workspaceId')))
    }),
  )

  router.post(
    '/api/workspaces/:workspaceId/linked-folders',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeLinkedFolderAddBody, await readJson(req))
      json(res, 201, await workspaces.addLinkedFolder(param(req, 'workspaceId'), body.folder, body.expectedVersion))
    }),
  )

  router.delete(
    '/api/workspaces/:workspaceId/linked-folders/:linkedFolderId',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeLinkedFolderRemoveBody, await readJson(req))
      json(
        res,
        200,
        await workspaces.removeLinkedFolder(
          param(req, 'workspaceId'),
          param(req, 'linkedFolderId'),
          body.expectedVersion,
        ),
      )
    }),
  )

  router.get(
    '/api/workspaces/:workspaceId/grants',
    notSelected,
    route(async (req, res) => {
      json(res, 200, { grants: workspaces.listGrants(param(req, 'workspaceId')) })
    }),
  )

  router.delete(
    '/api/workspaces/:workspaceId/grants/:grantId',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeGrantRevokeBody, await readJson(req))
      const id = param(req, 'grantId')
      workspaces.revokeGrant(param(req, 'workspaceId'), id, body.expectedVersion)
      json(res, 200, { deleted: true, id })
    }),
  )

  router.post(
    '/api/workspaces/:workspaceId/files/list',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceFileListBody, await readJson(req))
      json(res, 200, await files.list(param(req, 'workspaceId'), body.path, undefined, body.linkedFolderId))
    }),
  )

  router.post(
    '/api/workspaces/:workspaceId/files/search',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceFileSearchBody, await readJson(req))
      json(
        res,
        200,
        await files.search(param(req, 'workspaceId'), body.query, body.limit, undefined, body.linkedFolderId),
      )
    }),
  )

  router.post(
    '/api/workspaces/:workspaceId/files/preview',
    notSelected,
    route(async (req, res) => {
      const body = parseBody(decodeWorkspaceFilePreviewBody, await readJson(req))
      json(res, 200, await files.preview(param(req, 'workspaceId'), body.path, undefined, body.linkedFolderId))
    }),
  )

  return router
}
