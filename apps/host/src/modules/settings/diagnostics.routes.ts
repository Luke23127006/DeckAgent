import { Router } from 'express'
import { json, route } from '../../http/route-helpers.ts'
import type { DiagnosticsService } from './diagnostics.service.ts'

export function createDiagnosticsRoutes(diagnostics: DiagnosticsService): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/system/info',
    route(async (_req, res) => {
      json(res, 200, await diagnostics.systemInfo())
    }),
  )
  router.get(
    '/api/diagnostics/export',
    route(async (_req, res) => {
      const bytes = await diagnostics.exportBundle()
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="deckagent-diagnostics.zip"',
        'cache-control': 'no-store',
      })
      res.end(Buffer.from(bytes))
    }),
  )
  return router
}
