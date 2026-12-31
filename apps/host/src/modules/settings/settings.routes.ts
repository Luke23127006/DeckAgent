import { decodePreferencesSaveBody, RequestValidationError } from '@deckagent/host-contracts'
import { Router } from 'express'
import { HttpError, json, readJson, route } from '../../http/route-helpers.ts'
import type { SettingsService } from './settings.service.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function runtimeCheckBody(value: unknown): { readonly runtimeId?: string } {
  if (!isRecord(value)) throw new HttpError(400, 'INVALID_REQUEST')
  if (Object.keys(value).some(key => key !== 'runtimeId')) throw new HttpError(400, 'INVALID_REQUEST')
  const runtimeId = value.runtimeId
  if (runtimeId === undefined) return {}
  if (typeof runtimeId !== 'string' || !/^[\w.-]{1,100}$/.test(runtimeId)) throw new HttpError(400, 'INVALID_REQUEST')
  return { runtimeId }
}

export function createSettingsRoutes(settings: SettingsService): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/settings',
    route(async (_req, res) => {
      json(res, 200, await settings.read())
    }),
  )
  router.post(
    '/api/settings/runtime/check',
    route(async (req, res) => {
      const contentType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()
      const body =
        contentType === 'application/json' && req.headers['content-length'] !== '0'
          ? runtimeCheckBody(await readJson(req))
          : {}
      json(res, 200, await settings.checkRuntime(body.runtimeId))
    }),
  )
  router.get(
    '/api/preferences',
    route(async (_req, res) => {
      json(res, 200, settings.preferences())
    }),
  )
  router.put(
    '/api/preferences',
    route(async (req, res) => {
      let body
      try {
        body = decodePreferencesSaveBody(await readJson(req))
      } catch (error) {
        if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
        throw error
      }
      const { expectedVersion, ...change } = body
      json(res, 200, settings.savePreferences(change, expectedVersion))
    }),
  )
  return router
}
