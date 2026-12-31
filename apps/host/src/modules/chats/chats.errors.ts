import type { HttpFailureResponse } from '../../http/route-helpers.ts'

export type ChatErrorCode =
  | 'SESSION_NOT_FOUND'
  | 'MODEL_NOT_SELECTABLE'
  | 'MODEL_NOT_SELECTED'
  | 'CHAT_UNREADABLE'
  | 'DRAFT_TOO_LARGE'
  | 'SESSION_BUSY'
  | 'NO_SELECTABLE_MODEL'
  | 'SESSION_UNAVAILABLE'
  | 'REQUEST_NOT_PAUSED'
  | 'REQUEST_NOT_COMPLETED'
  | 'RUNTIME_UNAVAILABLE'
  | 'RUNTIME_VERSION_UNSUPPORTED'
  | 'WORKSPACE_NOT_FOUND'
  | 'QUEUE_FULL'
  | 'QUEUED_REQUEST_NOT_FOUND'
  | 'INVALID_REQUEST'
  | 'PLAN_MODE_READ_ONLY'
  | 'SESSION_GRANT_NOT_FOUND'

type ChatErrorDetail = Readonly<Record<string, string | boolean>>

export class ChatError extends Error {
  constructor(
    readonly code: ChatErrorCode,
    readonly detail?: ChatErrorDetail,
  ) {
    super(code)
    this.name = 'ChatError'
  }
}

const chatStatus: Readonly<Record<ChatErrorCode, number>> = {
  SESSION_NOT_FOUND: 404,
  MODEL_NOT_SELECTABLE: 409,
  MODEL_NOT_SELECTED: 400,
  CHAT_UNREADABLE: 409,
  DRAFT_TOO_LARGE: 413,
  SESSION_BUSY: 409,
  NO_SELECTABLE_MODEL: 409,
  SESSION_UNAVAILABLE: 500,
  REQUEST_NOT_PAUSED: 409,
  REQUEST_NOT_COMPLETED: 409,
  RUNTIME_UNAVAILABLE: 503,
  RUNTIME_VERSION_UNSUPPORTED: 503,
  WORKSPACE_NOT_FOUND: 404,
  QUEUE_FULL: 409,
  QUEUED_REQUEST_NOT_FOUND: 404,
  INVALID_REQUEST: 400,
  PLAN_MODE_READ_ONLY: 403,
  SESSION_GRANT_NOT_FOUND: 404,
}

export function mapChatError(error: unknown): HttpFailureResponse | undefined {
  if (!(error instanceof ChatError)) return undefined
  return { status: chatStatus[error.code], code: error.code, ...(error.detail ? { detail: error.detail } : {}) }
}
