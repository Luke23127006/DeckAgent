import {
  RequestValidationError,
  decodeMcpOAuthCompleteBody,
  decodeMcpServerDeleteBody,
  decodeMcpServerId,
  decodeMcpServerSaveBody,
} from '@deckagent/host-contracts'
import { Router } from 'express'
import { HttpError, json, param, readJson, route } from '../../http/route-helpers.ts'
import { McpError } from './mcp.errors.ts'
import { renderOAuthCallbackHtml } from './mcp-oauth.ts'
import type { McpOAuthCallbackOutcome, McpService } from './mcp.service.ts'
import { mcpTemplates } from './mcp-templates.ts'

function parseBody<T>(decode: (value: unknown) => T, value: unknown): T {
  try {
    return decode(value)
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

function queryText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function createMcpRoutes(
  service: McpService,
  allowedLocalHosts: readonly string[] = service.allowedLocalHosts,
): Router {
  const router = Router({ caseSensitive: true, strict: true })

  router.get(
    '/api/mcp/servers',
    route(async (_req, res) => {
      json(res, 200, { servers: service.list(), version: service.version() })
    }),
  )

  router.get(
    '/api/mcp/templates',
    route(async (_req, res) => {
      json(res, 200, { templates: mcpTemplates })
    }),
  )

  router.put(
    '/api/mcp/servers/:serverId',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      const body = parseBody(value => decodeMcpServerSaveBody(value, allowedLocalHosts), await readJson(req))
      json(res, 200, await service.save(id, body))
    }),
  )

  router.delete(
    '/api/mcp/servers/:serverId',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      const body = parseBody(decodeMcpServerDeleteBody, await readJson(req))
      await service.remove(id, body.expectedVersion)
      json(res, 200, { deleted: true, id })
    }),
  )

  router.post(
    '/api/mcp/servers/:serverId/test',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      json(res, 200, await service.test(id))
    }),
  )

  router.post(
    '/api/mcp/servers/:serverId/oauth/start',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      json(res, 200, await service.startOAuth(id))
    }),
  )

  router.post(
    '/api/mcp/servers/:serverId/oauth/complete',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      const body = parseBody(decodeMcpOAuthCompleteBody, await readJson(req))
      json(res, 200, await service.completeOAuthManual(id, body))
    }),
  )

  router.post(
    '/api/mcp/servers/:serverId/oauth/disconnect',
    route(async (req, res) => {
      const id = parseBody(decodeMcpServerId, param(req, 'serverId'))
      json(res, 200, await service.disconnectOAuth(id))
    }),
  )

  router.get(
    '/api/mcp/oauth/callback',
    route(async (req, res) => {
      let outcome: McpOAuthCallbackOutcome
      const code = queryText(req.query.code)
      const state = queryText(req.query.state)
      const error = queryText(req.query.error)
      const errorDescription = queryText(req.query.error_description)
      try {
        outcome = await service.completeOAuthCallback({
          ...(code === undefined ? {} : { code }),
          ...(state === undefined ? {} : { state }),
          ...(error === undefined ? {} : { error }),
          ...(errorDescription === undefined ? {} : { errorDescription }),
        })
      } catch (error) {
        outcome = {
          ok: false,
          code: error instanceof McpError ? error.code : 'MCP_OAUTH_FAILED',
          message: 'DeckAgent could not connect the MCP server.',
        }
      }
      const html = renderOAuthCallbackHtml({
        ok: outcome.ok,
        ...(outcome.ok ? {} : { title: 'DeckAgent connection failed' }),
        ...(outcome.message === undefined ? {} : { message: outcome.message }),
        ...(outcome.code === undefined ? {} : { code: outcome.code }),
        ...(outcome.detail === undefined ? {} : { detail: outcome.detail }),
      })
      res.writeHead(outcome.ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' })
      res.end(html)
    }),
  )

  return router
}
