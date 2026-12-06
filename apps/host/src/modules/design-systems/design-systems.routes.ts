import { decodeDesignSystemDeleteBody, RequestValidationError } from '@deckagent/host-contracts'
import { Router } from 'express'
import { HttpError, json, param, params, readJson, route, WORD_ID } from '../../http/route-helpers.ts'
import type { DesignSystemService } from './design-systems.service.ts'

export function createDesignSystemRoutes(designSystems: DesignSystemService): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/design-systems',
    route(async (_req, res) => {
      json(res, 200, designSystems.list())
    }),
  )
  router.delete(
    '/api/design-systems/:designSystemId',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      let body
      try {
        body = decodeDesignSystemDeleteBody(await readJson(req))
      } catch (error) {
        if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
        throw error
      }
      json(res, 200, designSystems.deleteDesignSystem(param(req, 'designSystemId'), body.expectedVersion))
    }),
  )
  return router
}
