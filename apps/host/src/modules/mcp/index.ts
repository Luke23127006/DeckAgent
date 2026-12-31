export { SqliteMcpStore } from './mcp.store.ts'
export type { McpServerRow, McpRuntimeMetadataPatch, McpRuntimeMetadataUpdate } from './mcp.store.ts'
export { McpService } from './mcp.service.ts'

export type {
  McpServerRecord,
  McpResolvedServer,
  McpOAuthCallbackOutcome,
  McpOAuthServiceOptions,
  McpServiceOptions,
} from './mcp.service.ts'

export { mcpTemplates } from './mcp-templates.ts'
export { createMcpRoutes } from './mcp.routes.ts'
export { McpError, mapMcpError } from './mcp.errors.ts'
export type { McpErrorCode } from './mcp.errors.ts'
export { createMcpContribution } from './mcp.run-contribution.ts'
export type { McpRunPort, McpRunServer } from './mcp.run-contribution.ts'
export { createMcpClientSession } from './mcp-client.ts'

export type {
  McpClientCallResult,
  McpClientContent,
  McpClientSession,
  McpClientSessionOptions,
  McpClientTool,
  McpClientTransportFactory,
  McpTransportRequest,
} from './mcp-client.ts'

export {
  PendingAuthCache,
  beginMcpOAuth,
  discoverAuthServer,
  discoverProtectedResource,
  exchangeCodeForToken,
  getOrRegisterClient,
  refreshAccessToken,
  renderOAuthCallbackHtml,
} from './mcp-oauth.ts'

export type {
  McpAuthorizationServerMetadata,
  McpOAuthBeginInput,
  McpOAuthBeginResult,
  McpOAuthCallbackView,
  McpOAuthClientRegistration,
  McpPendingAuthorization,
  McpPendingAuthorizationInput,
  McpProtectedResourceMetadata,
  McpTokenExchangeInput,
  McpTokenRefreshInput,
  McpTokenSet,
  PendingAuthCacheOptions,
} from './mcp-oauth.ts'
