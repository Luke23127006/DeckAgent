import {
  decodeDesignSystemDeleteBody,
  decodeDesignSystemProposalStart,
  decodeDesignSystemSaveBody,
  RequestValidationError,
} from '@deckagent/host-contracts'
import { Router } from 'express'
import { HttpError, json, param, params, readJson, route, WORD_ID } from '../../http/route-helpers.ts'
import type { DesignSystemProposals } from './design-systems.proposals.ts'
import type { DesignSystemService } from './design-systems.service.ts'

/** Reads a JSON body with a contract decoder. A refused body gives 400 with the code of the decoder. */
async function readBody<T>(req: Parameters<typeof readJson>[0], decode: (value: unknown) => T): Promise<T> {
  try {
    return decode(await readJson(req))
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

export function createDesignSystemRoutes(designSystems: DesignSystemService, proposals: DesignSystemProposals): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/design-systems',
    route(async (_req, res) => {
      json(res, 200, designSystems.list())
    }),
  )
  router.post(
    '/api/design-systems',
    route(async (req, res) => {
      const body = await readBody(req, decodeDesignSystemSaveBody)
      const result = designSystems.save(proposals.proposed(body.requestId), body.name, body.expectedVersion)
      proposals.forget(body.requestId)
      json(res, 200, result)
    }),
  )
  router.delete(
    '/api/design-systems/:designSystemId',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      const body = await readBody(req, decodeDesignSystemDeleteBody)
      json(res, 200, designSystems.deleteDesignSystem(param(req, 'designSystemId'), body.expectedVersion))
    }),
  )
  router.post(
    '/api/design-systems/proposals',
    route(async (req, res) => {
      json(res, 202, await proposals.start(await readBody(req, decodeDesignSystemProposalStart)))
    }),
  )
  router.get(
    '/api/design-systems/proposals/:requestId',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.view(param(req, 'requestId')))
    }),
  )
  router.post(
    '/api/design-systems/proposals/:requestId/stop',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.stop(param(req, 'requestId')))
    }),
  )
  return router
}
