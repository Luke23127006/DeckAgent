import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  decodeAgentRequest,
  decodeApprovalDecisionBody,
  decodeQueueReorderBody,
  decodeQueueUpdateBody,
  RequestValidationError,
} from '@deckagent/host-contracts'
import type { AgentRequest, RequestEvent } from '@deckagent/host-contracts'
import { Router } from 'express'
import type { ChatRequestService } from './chat-requests.service.ts'
import {
  HttpError,
  json,
  parseCursor,
  readAgentRequest,
  readJson,
  param,
  params,
  route,
  WORD_ID,
  openSseStream,
} from '../../http/route-helpers.ts'

const activeStatuses = new Set(['active', 'waiting_approval'])

function decodeDecision(value: unknown): 'allow-once' | 'refuse' {
  try {
    const { decision } = decodeApprovalDecisionBody(value)
    if (decision !== 'allow-once' && decision !== 'refuse') throw new HttpError(400, 'INVALID_REQUEST')
    return decision
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

function parseBody<T>(decode: (value: unknown) => T, value: unknown): T {
  try {
    return decode(value)
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

function parseQueuedRequest(value: unknown, sessionId: string, maxFiles: number): AgentRequest {
  try {
    const body = value !== null && typeof value === 'object' && !Array.isArray(value) ? { ...value, sessionId } : value
    return decodeAgentRequest(body, maxFiles)
  } catch (error) {
    if (error instanceof RequestValidationError)
      throw new HttpError(error.code === 'REQUEST_TEXT_TOO_LONG' ? 413 : 400, error.code)
    throw error
  }
}

function streamRequestEvents(
  req: IncomingMessage,
  res: ServerResponse,
  id: string,
  controller: ChatRequestService,
  streams: Set<ServerResponse>,
): void {
  const after = parseCursor(req)
  let last = after
  let ended = false
  const queued: RequestEvent[] = []
  let replaying = true
  const write = (event: RequestEvent) => {
    if (ended || event.sequence <= last || res.destroyed || res.writableEnded) return
    last = event.sequence
    res.write(`id: ${event.sequence}\nevent: request\ndata: ${JSON.stringify(event)}\n\n`)
    if (event.kind === 'status' && !activeStatuses.has(event.status)) {
      ended = true
      res.end()
    }
  }
  const unsubscribe = controller.subscribe(event => {
    if (event.requestId !== id) return
    if (replaying) queued.push(event)
    else write(event)
  })

  try {
    openSseStream(res, streams, unsubscribe)
  } catch (error) {
    unsubscribe()
    throw error
  }

  try {
    for (const event of controller.events(id, after)) write(event)
  } finally {
    replaying = false
    for (const event of queued.splice(0)) write(event)
  }

  if (!ended && !activeStatuses.has(controller.get(id).status) && last >= controller.get(id).sequence) {
    ended = true
    res.end()
  }
}

export function createChatRequestRoutes(
  requests: ChatRequestService,
  maxFiles: number,
  streams: Set<ServerResponse>,
): Router {
  const router = Router({ caseSensitive: true, strict: true })
  const request = params({ requestId: WORD_ID })

  router.post(
    '/api/requests',
    route(async (req, res) => {
      if (!requests) throw new HttpError(503, 'REQUESTS_UNAVAILABLE')
      json(res, 202, await requests.submit(await readAgentRequest(req, maxFiles)))
    }),
  )

  router.post(
    '/api/requests/:requestId/approvals/:approvalId/decision',
    params({ requestId: WORD_ID, approvalId: WORD_ID }),
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'APPROVAL_NOT_FOUND')
      const decision = decodeDecision(await readJson(req))
      json(res, 200, requests.decide(param(req, 'requestId'), param(req, 'approvalId'), decision))
    }),
  )

  router.post(
    '/api/requests/:requestId/stop',
    request,
    route((req, res) => {
      if (!requests) throw new HttpError(404, 'REQUEST_NOT_FOUND')
      json(res, 200, requests.stop(param(req, 'requestId')))
    }),
  )

  router.post(
    '/api/requests/:requestId/continue',
    request,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'REQUEST_NOT_FOUND')
      json(res, 202, await requests.continue(param(req, 'requestId')))
    }),
  )

  router.post(
    '/api/sessions/:sessionId/compact',
    params({ sessionId: WORD_ID }),
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'SESSION_NOT_FOUND')
      json(res, 200, await requests.compact(param(req, 'sessionId')))
    }),
  )

  const session = params({ sessionId: WORD_ID })
  const queued = params({ sessionId: WORD_ID, requestId: WORD_ID })

  router.get(
    '/api/sessions/:sessionId/queue',
    session,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'SESSION_NOT_FOUND')
      json(res, 200, await requests.listQueue(param(req, 'sessionId')))
    }),
  )

  router.post(
    '/api/sessions/:sessionId/queue',
    session,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'SESSION_NOT_FOUND')
      const sessionId = param(req, 'sessionId')
      const body = parseQueuedRequest(await readJson(req), sessionId, maxFiles)
      json(res, 201, await requests.enqueue(sessionId, body))
    }),
  )

  router.put(
    '/api/sessions/:sessionId/queue/order',
    session,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'SESSION_NOT_FOUND')
      const body = parseBody(decodeQueueReorderBody, await readJson(req))
      json(res, 200, await requests.reorderQueue(param(req, 'sessionId'), body.requestIds))
    }),
  )

  router.patch(
    '/api/sessions/:sessionId/queue/:requestId',
    queued,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'QUEUED_REQUEST_NOT_FOUND')
      const body = parseBody(decodeQueueUpdateBody, await readJson(req))
      json(res, 200, await requests.updateQueued(param(req, 'sessionId'), param(req, 'requestId'), body.input))
    }),
  )

  router.delete(
    '/api/sessions/:sessionId/queue/:requestId',
    queued,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'QUEUED_REQUEST_NOT_FOUND')
      json(res, 200, await requests.removeQueued(param(req, 'sessionId'), param(req, 'requestId')))
    }),
  )

  router.post(
    '/api/sessions/:sessionId/queue/:requestId/send-now',
    queued,
    route(async (req, res) => {
      if (!requests) throw new HttpError(404, 'QUEUED_REQUEST_NOT_FOUND')
      json(res, 202, await requests.sendQueuedNow(param(req, 'sessionId'), param(req, 'requestId')))
    }),
  )

  router.get(
    '/api/requests/:requestId',
    request,
    route((req, res) => {
      if (!requests) throw new HttpError(404, 'REQUEST_NOT_FOUND')
      json(res, 200, requests.get(param(req, 'requestId')))
    }),
  )

  router.get(
    '/api/requests/:requestId/events',
    request,
    route((req, res) => {
      if (!requests) throw new HttpError(404, 'REQUEST_NOT_FOUND')
      const requestId = param(req, 'requestId')
      requests.get(requestId)
      streamRequestEvents(req, res, requestId, requests, streams)
    }),
  )

  return router
}
