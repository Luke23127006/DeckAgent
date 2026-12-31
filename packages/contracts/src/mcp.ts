export const mcpTransports = ['stdio', 'http', 'sse'] as const

export type McpTransport = (typeof mcpTransports)[number]

export const mcpAuthModes = ['none', 'oauth'] as const

export type McpAuthMode = (typeof mcpAuthModes)[number]

export const mcpOAuthStatuses = ['not-required', 'disconnected', 'connected', 'expired', 'error'] as const

export type McpOAuthStatus = (typeof mcpOAuthStatuses)[number]

/** Server IDs are route parameters and tool namespace segments; the pattern keeps them URL and SQL safe. */
export const mcpServerIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i

export interface McpToolView {
  readonly name: string
  readonly description?: string
  readonly readOnlyHint?: boolean
  readonly inputSchema?: Readonly<Record<string, unknown>>
}

/** Safe server projection: key names only, never secret values. */
export interface McpServerView {
  readonly id: string
  readonly label: string
  readonly templateId?: string
  readonly transport: McpTransport
  readonly enabled: boolean
  readonly authMode: McpAuthMode
  readonly oauthStatus: McpOAuthStatus
  readonly command?: string
  readonly args?: readonly string[]
  readonly envKeys?: readonly string[]
  readonly secretEnvKeys?: readonly string[]
  readonly url?: string
  readonly headerKeys?: readonly string[]
  readonly secretHeaderKeys?: readonly string[]
  readonly timeoutMs: number
  readonly lastTestedAt?: string
  readonly toolCount?: number
}

export interface McpServerListResponse {
  readonly servers: readonly McpServerView[]
  readonly version: number
}

export interface McpStdioServerSaveBody {
  readonly transport: 'stdio'
  readonly label: string
  readonly templateId?: string
  readonly enabled: boolean
  readonly timeoutMs?: number
  readonly expectedVersion: number
  readonly command: string
  readonly args?: readonly string[]
  readonly env?: Readonly<Record<string, string>>
  readonly secretEnvKeys?: readonly string[]
}

export interface McpRemoteServerSaveBody {
  readonly transport: 'http' | 'sse'
  readonly label: string
  readonly templateId?: string
  readonly enabled: boolean
  readonly timeoutMs?: number
  readonly expectedVersion: number
  readonly url: string
  readonly authMode?: McpAuthMode
  readonly headers?: Readonly<Record<string, string>>
  readonly secretHeaderKeys?: readonly string[]
}

export type McpServerSaveBody = McpStdioServerSaveBody | McpRemoteServerSaveBody

export interface McpServerDeleteBody {
  readonly expectedVersion: number
}

export interface McpTestResponse {
  readonly ok: boolean
  readonly latencyMs: number
  readonly tools: readonly McpToolView[]
  readonly authRequired?: boolean
  readonly errorCode?: string
  readonly detail?: string
}

export interface McpTemplateField {
  readonly key: string
  readonly label: string
  readonly secret: boolean
  readonly required?: boolean
  readonly placeholder?: string
}

export const mcpTemplateCategories = ['docs', 'design', 'issues', 'code', 'web', 'local'] as const

export type McpTemplateCategory = (typeof mcpTemplateCategories)[number]

export interface McpTemplate {
  readonly id: string
  readonly label: string
  readonly description: string
  readonly category: McpTemplateCategory
  readonly transport: McpTransport
  readonly authMode: McpAuthMode
  readonly command?: string
  readonly args?: readonly string[]
  readonly url?: string
  readonly envFields?: readonly McpTemplateField[]
  readonly headerFields?: readonly McpTemplateField[]
}

export interface McpTemplatesResponse {
  readonly templates: readonly McpTemplate[]
}

export interface McpOAuthStartResponse {
  readonly authorizeUrl: string
  readonly state: string
  readonly redirectUri: string
}

export interface McpOAuthCompleteBody {
  readonly code: string
  readonly state: string
}
