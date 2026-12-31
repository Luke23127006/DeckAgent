import type { HttpFailureResponse } from '../../http/route-helpers.ts'

export type McpErrorCode =
  | 'MCP_INVALID_CONFIG'
  | 'MCP_SERVER_NOT_FOUND'
  | 'MCP_SERVER_LIMIT_EXCEEDED'
  | 'MCP_STALE'
  | 'MCP_STORAGE'
  | 'MCP_CREDENTIAL_UNAVAILABLE'
  | 'MCP_CREDENTIAL_STORE_UNAVAILABLE'
  | 'MCP_CONNECTION_FAILED'
  | 'MCP_AUTH_REQUIRED'
  | 'MCP_TIMEOUT'
  | 'MCP_TOOL_FAILED'
  | 'MCP_OAUTH_UNAVAILABLE'
  | 'MCP_OAUTH_INVALID_STATE'
  | 'MCP_OAUTH_FAILED'

export class McpError extends Error {
  constructor(
    readonly code: McpErrorCode,
    readonly detail?: Readonly<Record<string, string | boolean>>,
  ) {
    super(code)
    this.name = 'McpError'
  }
}

const mcpStatus: Readonly<Record<McpErrorCode, number>> = {
  MCP_INVALID_CONFIG: 400,
  MCP_SERVER_NOT_FOUND: 404,
  MCP_SERVER_LIMIT_EXCEEDED: 400,
  MCP_STALE: 409,
  MCP_STORAGE: 500,
  MCP_CREDENTIAL_UNAVAILABLE: 500,
  MCP_CREDENTIAL_STORE_UNAVAILABLE: 503,
  MCP_CONNECTION_FAILED: 502,
  MCP_AUTH_REQUIRED: 401,
  MCP_TIMEOUT: 504,
  MCP_TOOL_FAILED: 502,
  MCP_OAUTH_UNAVAILABLE: 400,
  MCP_OAUTH_INVALID_STATE: 400,
  MCP_OAUTH_FAILED: 502,
}

export function mapMcpError(error: unknown): HttpFailureResponse | undefined {
  if (!(error instanceof McpError)) return undefined
  return {
    status: mcpStatus[error.code],
    code: error.code,
    ...(error.detail ? { detail: error.detail } : {}),
  }
}
