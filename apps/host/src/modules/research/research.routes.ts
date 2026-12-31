import { HttpError, json, param, params, readJson, route } from '../../http/route-helpers.ts'
import { decodeResearchSaveBody, decodeResearchRemoveBody, RequestValidationError } from '@deckagent/host-contracts'
import { Router } from 'express'
import type { ResearchService } from './research.service.ts'

const WORD_ID = /^[\w-]{1,100}$/

function parseResearchBody(research: ResearchService, value: unknown) {
  try {
    return decodeResearchSaveBody(value, research.allowedLocalHosts())
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

export function createResearchRoutes(research: ResearchService): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.put(
    '/api/research',
    route(async (req, res) => {
      const body = parseResearchBody(research, await readJson(req))
      await research.save(body, body.expectedVersion)
      json(res, 200, { ok: true })
    }),
  )
  router.post(
    '/api/research/test',
    route(async (req, res) => {
      const raw = await readJson(req)
      const value =
        raw && typeof raw === 'object' && !Array.isArray(raw) && !('expectedVersion' in raw)
          ? { ...raw, expectedVersion: 0 }
          : raw
      const body = parseResearchBody(research, value)
      json(res, 200, await research.test(body))
    }),
  )
  router.delete(
    '/api/research',
    route(async (req, res) => {
      let body
      try {
        body = decodeResearchRemoveBody(await readJson(req))
      } catch (error) {
        if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
        throw error
      }
      await research.remove(body.expectedVersion)
      json(res, 200, { ok: true })
    }),
  )
  router.get(
    '/api/sessions/:sessionId/research-sources',
    params({ sessionId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, await research.sources(param(req, 'sessionId')))
    }),
  )
  return router
}
