import { isProviderBaseUrl } from '@deckagent/host-contracts'
import type {
  McpAuthMode,
  McpOAuthCompleteBody,
  McpOAuthStartResponse,
  McpOAuthStatus,
  McpServerSaveBody,
  McpServerView,
  McpTestResponse,
  McpToolView,
  McpTransport,
} from '@deckagent/host-contracts'
import { CredentialError } from '../../storage/index.ts'
import type { CredentialStore } from '../../storage/index.ts'
import type { ToolResult } from '../../runs/ports.ts'
import { createMcpClientSession } from './mcp-client.ts'
import type { McpClientTransportFactory } from './mcp-client.ts'
import { McpError } from './mcp.errors.ts'
import { PendingAuthCache, beginMcpOAuth, exchangeCodeForToken, refreshAccessToken } from './mcp-oauth.ts'
import type { McpPendingAuthorization, McpTokenSet } from './mcp-oauth.ts'
import type { SqliteMcpStore } from './mcp.store.ts'

const maxConfiguredServers = 20
const defaultTimeoutMs = 60_000
const minTimeoutMs = 5_000
const maxTimeoutMs = 300_000
const refreshLeadMs = 60_000
const serverIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i
const envKeyPattern = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
const headerKeyPattern = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/

export interface McpServerRecord {
  readonly id: string
  readonly label: string
  readonly templateId?: string
  readonly transport: McpTransport
  readonly enabled: boolean
  readonly authMode: McpAuthMode
  readonly oauthStatus: McpOAuthStatus
  readonly command?: string
  readonly args?: readonly string[]
  readonly env?: Readonly<Record<string, string>>
  readonly secretEnvRefs?: Readonly<Record<string, string>>
  readonly url?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly secretHeaderRefs?: Readonly<Record<string, string>>
  readonly timeoutMs: number
  readonly lastTestedAt?: string
  readonly toolCount?: number
  readonly oauthTokenRef?: string
  readonly oauthClientCacheKey?: string
}

export interface McpResolvedServer {
  readonly id: string
  readonly label: string
  readonly transport: McpTransport
  readonly authMode: McpAuthMode
  readonly oauthStatus: McpOAuthStatus
  readonly timeoutMs: number
}

export interface McpOAuthCallbackOutcome {
  readonly ok: boolean
  readonly code?: string
  readonly serverId?: string
  readonly message?: string
  readonly detail?: string
}

export interface McpOAuthServiceOptions {
  readonly origin?: () => string
  readonly pending?: PendingAuthCache
  readonly ttlMs?: number
  readonly fetch?: typeof fetch
}

export interface McpServiceOptions {
  readonly publish?: (notice: { readonly topic: 'mcp'; readonly key: 'host'; readonly version: number }) => void
  readonly onMcpChanged?: (version: number) => void
  readonly createTransport?: McpClientTransportFactory
  readonly fetch?: typeof fetch
  readonly now?: () => number
  readonly allowedLocalHosts?: readonly string[]
  readonly oauth?: McpOAuthServiceOptions
}

interface StoredTokenBundle {
  readonly accessToken: string
  readonly refreshToken?: string
  readonly expiresAt?: number
  readonly scope?: string
  readonly tokenEndpoint?: string
  readonly clientId?: string
  readonly clientSecretRef?: string
  readonly resource?: string
}

interface SecretPlan {
  readonly nonSecret: Readonly<Record<string, string>>
  readonly refs: Readonly<Record<string, string>>
  readonly newSecrets: readonly { readonly key: string; readonly value: string }[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function storageError(): McpError {
  return new McpError('MCP_STORAGE')
}

function mapCredentialError(error: unknown): McpError {
  if (error instanceof McpError) return error
  if (error instanceof CredentialError) {
    return new McpError(
      error.code === 'CREDENTIAL_STORE_UNAVAILABLE' ? 'MCP_CREDENTIAL_STORE_UNAVAILABLE' : 'MCP_CREDENTIAL_UNAVAILABLE',
    )
  }
  return new McpError('MCP_CREDENTIAL_UNAVAILABLE')
}

function optionalStringMap(value: unknown): Readonly<Record<string, string>> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw storageError()
  const map: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw storageError()
    map[key] = entry
  }
  return Object.keys(map).length > 0 ? map : undefined
}

function requireTransport(value: unknown): McpTransport {
  if (value === 'stdio' || value === 'http' || value === 'sse') return value
  throw storageError()
}

function requireAuthMode(value: unknown): McpAuthMode {
  if (value === 'none' || value === 'oauth') return value
  throw storageError()
}

function requireOAuthStatus(value: unknown, authMode: McpAuthMode): McpOAuthStatus {
  if (value === undefined) return authMode === 'oauth' ? 'disconnected' : 'not-required'
  if (
    value === 'not-required' ||
    value === 'disconnected' ||
    value === 'connected' ||
    value === 'expired' ||
    value === 'error'
  )
    return value
  throw storageError()
}

function parseRecord(id: string, payload: string): McpServerRecord {
  let value: unknown
  try {
    value = JSON.parse(payload)
  } catch {
    throw storageError()
  }
  if (!isRecord(value)) throw storageError()
  if (typeof value.label !== 'string' || value.label.trim().length === 0 || value.label.length > 200)
    throw storageError()
  if (typeof value.enabled !== 'boolean') throw storageError()
  if (
    typeof value.timeoutMs !== 'number' ||
    !Number.isSafeInteger(value.timeoutMs) ||
    value.timeoutMs < minTimeoutMs ||
    value.timeoutMs > maxTimeoutMs
  )
    throw storageError()
  const transport = requireTransport(value.transport)
  const authMode = requireAuthMode(value.authMode)
  const oauthStatus = requireOAuthStatus(value.oauthStatus, authMode)
  const args =
    value.args === undefined
      ? undefined
      : Array.isArray(value.args) && value.args.every(item => typeof item === 'string')
        ? value.args.map(item => String(item))
        : (() => {
            throw storageError()
          })()
  const stringField = (field: unknown): string | undefined => {
    if (field === undefined) return undefined
    if (typeof field !== 'string') throw storageError()
    return field
  }
  const command = stringField(value.command)
  const url = stringField(value.url)
  const oauthTokenRef = stringField(value.oauthTokenRef)
  const oauthClientCacheKey = stringField(value.oauthClientCacheKey)
  const env = optionalStringMap(value.env)
  const secretEnvRefs = optionalStringMap(value.secretEnvRefs)
  const headers = optionalStringMap(value.headers)
  const secretHeaderRefs = optionalStringMap(value.secretHeaderRefs)
  if (value.lastTestedAt !== undefined && typeof value.lastTestedAt !== 'string') throw storageError()
  if (
    value.toolCount !== undefined &&
    (typeof value.toolCount !== 'number' || !Number.isSafeInteger(value.toolCount) || value.toolCount < 0)
  )
    throw storageError()

  return {
    id,
    label: value.label,
    ...(typeof value.templateId === 'string' ? { templateId: value.templateId } : {}),
    transport,
    enabled: value.enabled,
    authMode,
    oauthStatus,
    ...(command === undefined ? {} : { command }),
    ...(args === undefined ? {} : { args }),
    ...(env === undefined ? {} : { env }),
    ...(secretEnvRefs === undefined ? {} : { secretEnvRefs }),
    ...(url === undefined ? {} : { url }),
    ...(headers === undefined ? {} : { headers }),
    ...(secretHeaderRefs === undefined ? {} : { secretHeaderRefs }),
    timeoutMs: value.timeoutMs,
    ...(typeof value.lastTestedAt === 'string' ? { lastTestedAt: value.lastTestedAt } : {}),
    ...(typeof value.toolCount === 'number' ? { toolCount: value.toolCount } : {}),
    ...(oauthTokenRef === undefined ? {} : { oauthTokenRef }),
    ...(oauthClientCacheKey === undefined ? {} : { oauthClientCacheKey }),
  }
}

function recordRefs(record: McpServerRecord): readonly string[] {
  const refs = new Set<string>()
  for (const ref of Object.values(record.secretEnvRefs ?? {})) refs.add(ref)
  for (const ref of Object.values(record.secretHeaderRefs ?? {})) refs.add(ref)
  if (record.oauthTokenRef) refs.add(record.oauthTokenRef)
  return [...refs]
}

function toView(record: McpServerRecord): McpServerView {
  const envKeys = Object.keys(record.env ?? {})
  const secretEnvKeys = Object.keys(record.secretEnvRefs ?? {})
  const headerKeys = Object.keys(record.headers ?? {})
  const secretHeaderKeys = Object.keys(record.secretHeaderRefs ?? {})
  return {
    id: record.id,
    label: record.label,
    ...(record.templateId === undefined ? {} : { templateId: record.templateId }),
    transport: record.transport,
    enabled: record.enabled,
    authMode: record.authMode,
    oauthStatus: record.oauthStatus,
    ...(record.command === undefined ? {} : { command: record.command }),
    ...(record.args === undefined ? {} : { args: [...record.args] }),
    ...(envKeys.length === 0 ? {} : { envKeys }),
    ...(secretEnvKeys.length === 0 ? {} : { secretEnvKeys }),
    ...(record.url === undefined ? {} : { url: record.url }),
    ...(headerKeys.length === 0 ? {} : { headerKeys }),
    ...(secretHeaderKeys.length === 0 ? {} : { secretHeaderKeys }),
    timeoutMs: record.timeoutMs,
    ...(record.lastTestedAt === undefined ? {} : { lastTestedAt: record.lastTestedAt }),
    ...(record.toolCount === undefined ? {} : { toolCount: record.toolCount }),
  }
}

function compactMap(map: Readonly<Record<string, string>>): Record<string, string> | undefined {
  return Object.keys(map).length > 0 ? { ...map } : undefined
}

function planValues(
  previousNonSecret: Readonly<Record<string, string>> | undefined,
  previousRefs: Readonly<Record<string, string>> | undefined,
  inputValues: Readonly<Record<string, string>> | undefined,
  secretKeysInput: readonly string[] | undefined,
): SecretPlan {
  const prevNon: Record<string, string> = { ...previousNonSecret }
  const prevRefs: Record<string, string> = { ...previousRefs }
  if (inputValues === undefined && secretKeysInput === undefined) {
    return { nonSecret: prevNon, refs: prevRefs, newSecrets: [] }
  }
  const values = inputValues ?? {}

  const secretKeys = new Set<string>()
  if (secretKeysInput === undefined) {
    for (const key of Object.keys(prevRefs)) secretKeys.add(key)
  } else {
    for (const key of secretKeysInput) secretKeys.add(key)
    for (const key of Object.keys(prevRefs)) {
      const supplied = values[key]
      if (!secretKeys.has(key) && supplied !== undefined && supplied.trim().length > 0) secretKeys.add(key)
    }
  }

  const nonSecret: Record<string, string> = {}
  for (const [key, value] of Object.entries(values)) {
    if (secretKeys.has(key)) continue
    if (value === '' && Object.hasOwn(prevNon, key)) nonSecret[key] = prevNon[key] ?? ''
    else nonSecret[key] = value
  }
  const refs: Record<string, string> = {}
  const newSecrets: { readonly key: string; readonly value: string }[] = []
  for (const key of secretKeys) {
    const supplied = values[key]
    if (supplied !== undefined && supplied.trim().length > 0) newSecrets.push({ key, value: supplied })
    else if (prevRefs[key]) refs[key] = prevRefs[key]
  }
  return { nonSecret, refs, newSecrets }
}

function validateEnvInput(values: Readonly<Record<string, string>> | undefined): void {
  if (!values) return
  const entries = Object.entries(values)
  if (entries.length > 100) throw new McpError('MCP_INVALID_CONFIG')
  for (const [key, value] of entries) {
    if (!envKeyPattern.test(key) || typeof value !== 'string' || value.length > 8192 || !value.isWellFormed())
      throw new McpError('MCP_INVALID_CONFIG')
  }
}

function validateHeaderInput(values: Readonly<Record<string, string>> | undefined): void {
  if (!values) return
  const entries = Object.entries(values)
  if (entries.length > 100) throw new McpError('MCP_INVALID_CONFIG')
  for (const [key, value] of entries) {
    if (
      !headerKeyPattern.test(key) ||
      typeof value !== 'string' ||
      value.length > 8192 ||
      !value.isWellFormed() ||
      /[\r\n]/.test(value)
    )
      throw new McpError('MCP_INVALID_CONFIG')
  }
}

function validateSecretKeys(keys: readonly string[] | undefined, pattern: RegExp): void {
  if (!keys) return
  if (keys.length > 100 || keys.some(key => typeof key !== 'string' || !pattern.test(key)))
    throw new McpError('MCP_INVALID_CONFIG')
}

function parseTokenBundle(payload: string): StoredTokenBundle {
  let value: unknown
  try {
    value = JSON.parse(payload)
  } catch {
    throw new Error('INVALID_TOKEN_BUNDLE')
  }
  if (!isRecord(value) || typeof value.accessToken !== 'string' || value.accessToken.length === 0)
    throw new Error('INVALID_TOKEN_BUNDLE')
  const optionalString = (field: unknown): string | undefined =>
    typeof field === 'string' && field.length > 0 ? field : undefined
  const refreshToken = optionalString(value.refreshToken)
  const scope = optionalString(value.scope)
  const tokenEndpoint = optionalString(value.tokenEndpoint)
  const clientId = optionalString(value.clientId)
  const clientSecretRef = optionalString(value.clientSecretRef)
  const resource = optionalString(value.resource)
  const expiresAt =
    typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) ? value.expiresAt : undefined
  return {
    accessToken: value.accessToken,
    ...(refreshToken === undefined ? {} : { refreshToken }),
    ...(expiresAt === undefined ? {} : { expiresAt }),
    ...(scope === undefined ? {} : { scope }),
    ...(tokenEndpoint === undefined ? {} : { tokenEndpoint }),
    ...(clientId === undefined ? {} : { clientId }),
    ...(clientSecretRef === undefined ? {} : { clientSecretRef }),
    ...(resource === undefined ? {} : { resource }),
  }
}

export class McpService {
  private readonly options: McpServiceOptions
  private readonly now: () => number
  private readonly fetcher: typeof fetch
  private readonly pending: PendingAuthCache
  readonly allowedLocalHosts: readonly string[]
  private readonly refreshLocks = new Map<string, Promise<string>>()
  private readonly oauthClientKeys = new Map<string, string>()
  private mutation: Promise<void> = Promise.resolve()

  constructor(
    private readonly store: SqliteMcpStore,
    private readonly credentials: CredentialStore,
    options: McpServiceOptions = {},
  ) {
    this.options = options
    this.now = options.now ?? Date.now
    this.fetcher = options.fetch ?? options.oauth?.fetch ?? fetch
    this.allowedLocalHosts = options.allowedLocalHosts ?? []
    this.pending =
      options.oauth?.pending ??
      new PendingAuthCache({
        ...(options.oauth?.ttlMs === undefined ? {} : { ttlMs: options.oauth.ttlMs }),
        ...(options.now === undefined ? {} : { now: options.now }),
      })
  }

  version(): number {
    try {
      return this.store.version()
    } catch {
      throw storageError()
    }
  }

  list(): readonly McpServerView[] {
    let rows
    try {
      rows = this.store.list()
    } catch {
      throw storageError()
    }
    return rows.map(row => toView(parseRecord(row.id, row.payload)))
  }

  summary(): {
    readonly version: number
    readonly servers: number
    readonly enabled: number
    readonly persistentKeys: boolean
  } {
    const servers = this.list()
    return {
      version: this.version(),
      servers: servers.length,
      enabled: servers.filter(server => server.enabled).length,
      persistentKeys: this.credentials.persistent,
    }
  }

  save(id: string, body: McpServerSaveBody): Promise<McpServerView> {
    return this.serialize(async () => {
      if (!serverIdPattern.test(id)) throw new McpError('MCP_INVALID_CONFIG')
      if (!isRecord(body)) throw new McpError('MCP_INVALID_CONFIG')
      if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0)
        throw new McpError('MCP_INVALID_CONFIG')
      if (typeof body.label !== 'string' || body.label.trim().length === 0 || body.label.length > 200)
        throw new McpError('MCP_INVALID_CONFIG')
      if (!body.label.isWellFormed()) throw new McpError('MCP_INVALID_CONFIG')
      if (typeof body.enabled !== 'boolean') throw new McpError('MCP_INVALID_CONFIG')
      if (body.templateId !== undefined && !serverIdPattern.test(body.templateId))
        throw new McpError('MCP_INVALID_CONFIG')
      if (
        body.timeoutMs !== undefined &&
        (!Number.isSafeInteger(body.timeoutMs) || body.timeoutMs < minTimeoutMs || body.timeoutMs > maxTimeoutMs)
      )
        throw new McpError('MCP_INVALID_CONFIG')

      if (this.version() !== body.expectedVersion) throw new McpError('MCP_STALE')
      const previous = this.readOptional(id)
      if (!previous) {
        let rows
        try {
          rows = this.store.list()
        } catch {
          throw storageError()
        }
        if (rows.length >= maxConfiguredServers) throw new McpError('MCP_SERVER_LIMIT_EXCEEDED')
      }

      const timeoutMs = body.timeoutMs ?? previous?.timeoutMs ?? defaultTimeoutMs
      const label = body.label.trim()
      const templateId = body.templateId ?? previous?.templateId
      let record: McpServerRecord

      if (body.transport === 'stdio') {
        validateEnvInput(body.env)
        validateSecretKeys(body.secretEnvKeys, envKeyPattern)
        if (
          typeof body.command !== 'string' ||
          body.command.trim().length === 0 ||
          body.command.length > 1024 ||
          !body.command.isWellFormed()
        )
          throw new McpError('MCP_INVALID_CONFIG')
        if (body.args !== undefined) {
          if (
            !Array.isArray(body.args) ||
            body.args.length > 200 ||
            body.args.some(arg => typeof arg !== 'string' || arg.length > 4096 || !arg.isWellFormed())
          )
            throw new McpError('MCP_INVALID_CONFIG')
        }
        const envPlan = planValues(previous?.env, previous?.secretEnvRefs, body.env, body.secretEnvKeys)
        const secretRefs = await this.saveSecrets(envPlan.newSecrets)
        const secretEnvRefs = compactMap({ ...envPlan.refs, ...secretRefs })
        const env = compactMap(envPlan.nonSecret)
        const args =
          body.args !== undefined ? [...body.args] : previous?.args === undefined ? undefined : [...previous.args]
        record = {
          id,
          label,
          ...(templateId === undefined ? {} : { templateId }),
          transport: 'stdio',
          enabled: body.enabled,
          authMode: 'none',
          oauthStatus: 'not-required',
          command: body.command.trim(),
          ...(args === undefined ? {} : { args }),
          ...(env === undefined ? {} : { env }),
          ...(secretEnvRefs === undefined ? {} : { secretEnvRefs }),
          timeoutMs,
          ...(previous?.lastTestedAt === undefined ? {} : { lastTestedAt: previous.lastTestedAt }),
          ...(previous?.toolCount === undefined ? {} : { toolCount: previous.toolCount }),
        }
      } else {
        if (body.transport !== 'http' && body.transport !== 'sse') throw new McpError('MCP_INVALID_CONFIG')
        validateHeaderInput(body.headers)
        validateSecretKeys(body.secretHeaderKeys, headerKeyPattern)
        if (
          typeof body.url !== 'string' ||
          body.url.length === 0 ||
          body.url.length > 2048 ||
          !isProviderBaseUrl(body.url, this.allowedLocalHosts)
        )
          throw new McpError('MCP_INVALID_CONFIG')
        const authMode = body.authMode ?? previous?.authMode ?? 'none'
        if (authMode !== 'none' && authMode !== 'oauth') throw new McpError('MCP_INVALID_CONFIG')
        const headerPlan = planValues(
          previous?.headers,
          previous?.secretHeaderRefs,
          body.headers,
          body.secretHeaderKeys,
        )
        const secretRefs = await this.saveSecrets(headerPlan.newSecrets)
        const secretHeaderRefs = compactMap({ ...headerPlan.refs, ...secretRefs })
        const headers = compactMap(headerPlan.nonSecret)
        const sameEndpoint =
          previous !== undefined &&
          previous.transport === body.transport &&
          previous.url === body.url &&
          previous.authMode === authMode
        let oauthStatus: McpOAuthStatus
        let oauthTokenRef: string | undefined
        let oauthClientCacheKey: string | undefined
        if (authMode === 'oauth') {
          if (previous && sameEndpoint && previous.authMode === 'oauth') {
            oauthStatus = previous.oauthStatus === 'not-required' ? 'disconnected' : previous.oauthStatus
            oauthTokenRef = previous.oauthTokenRef
            oauthClientCacheKey = previous.oauthClientCacheKey
          } else {
            oauthStatus = 'disconnected'
          }
        } else {
          oauthStatus = 'not-required'
        }
        record = {
          id,
          label,
          ...(templateId === undefined ? {} : { templateId }),
          transport: body.transport,
          enabled: body.enabled,
          authMode,
          oauthStatus,
          url: body.url,
          ...(headers === undefined ? {} : { headers }),
          ...(secretHeaderRefs === undefined ? {} : { secretHeaderRefs }),
          ...(oauthTokenRef === undefined ? {} : { oauthTokenRef }),
          ...(oauthClientCacheKey === undefined ? {} : { oauthClientCacheKey }),
          timeoutMs,
          ...(previous?.lastTestedAt === undefined ? {} : { lastTestedAt: previous.lastTestedAt }),
          ...(previous?.toolCount === undefined ? {} : { toolCount: previous.toolCount }),
        }
      }

      let version: number | undefined
      try {
        version = this.store.put({ id, payload: JSON.stringify(record) }, body.expectedVersion)
      } catch {
        await this.removeRefs(this.createdSecrets)
        this.createdSecrets = []
        throw storageError()
      }
      if (version === undefined) {
        await this.removeRefs(this.createdSecrets)
        this.createdSecrets = []
        throw new McpError('MCP_STALE')
      }
      this.createdSecrets = []
      const previousRefs = previous ? new Set(recordRefs(previous)) : new Set<string>()
      for (const ref of recordRefs(record)) previousRefs.delete(ref)
      await this.removeRefs([...previousRefs])
      this.publishNotice(version)
      return toView(record)
    })
  }

  private createdSecrets: string[] = []

  private async saveSecrets(
    entries: readonly { readonly key: string; readonly value: string }[],
  ): Promise<Readonly<Record<string, string>>> {
    const refs: Record<string, string> = {}
    if (entries.length === 0) return refs
    if (!this.credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
    for (const entry of entries) {
      let ref: string
      try {
        ref = await this.credentials.save(entry.value)
      } catch (error) {
        await this.removeRefs(this.createdSecrets)
        this.createdSecrets = []
        throw mapCredentialError(error)
      }
      this.createdSecrets.push(ref)
      refs[entry.key] = ref
    }
    return refs
  }

  private async removeRefs(refs: readonly string[]): Promise<void> {
    for (const ref of new Set(refs)) await this.credentials.remove(ref).catch(() => {})
  }

  remove(id: string, expectedVersion: number): Promise<void> {
    return this.serialize(async () => {
      if (!serverIdPattern.test(id)) throw new McpError('MCP_INVALID_CONFIG')
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) throw new McpError('MCP_INVALID_CONFIG')
      if (this.version() !== expectedVersion) throw new McpError('MCP_STALE')
      const record = this.readOptional(id)
      if (!record) throw new McpError('MCP_SERVER_NOT_FOUND')
      let version: number | undefined
      try {
        version = this.store.remove(id, expectedVersion)
      } catch {
        throw storageError()
      }
      if (version === undefined) throw new McpError('MCP_STALE')
      await this.removeRefs(recordRefs(record))
      const cacheKey = record.oauthClientCacheKey ?? this.oauthClientKeys.get(id)
      this.oauthClientKeys.delete(id)
      if (cacheKey) await this.removeOAuthClientIfUnused(cacheKey)
      this.publishNotice(version)
    })
  }

  private async removeOAuthClientIfUnused(cacheKey: string): Promise<void> {
    try {
      const rows = this.store.list()
      for (const row of rows) {
        try {
          if (parseRecord(row.id, row.payload).oauthClientCacheKey === cacheKey) return
        } catch {
          // A damaged row cannot keep a cache entry alive.
        }
      }
      const payload = this.store.readOAuthClient(cacheKey)
      this.store.removeOAuthClient(cacheKey)
      if (payload === undefined) return
      try {
        const value: unknown = JSON.parse(payload)
        if (isRecord(value) && typeof value.clientSecretRef === 'string')
          await this.credentials.remove(value.clientSecretRef).catch(() => {})
      } catch {
        // A damaged cache row has no reference to remove.
      }
    } catch {
      // Cache cleanup is best effort after the server row is already deleted.
    }
  }

  async test(id: string, signal?: AbortSignal): Promise<McpTestResponse> {
    if (!serverIdPattern.test(id)) throw new McpError('MCP_INVALID_CONFIG')
    const record = this.requireRecord(id)
    const started = performance.now()
    try {
      const tools = await this.listToolsForRecord(record, signal)
      const latencyMs = Math.max(0, performance.now() - started)
      const before = this.version()
      try {
        const updated = this.store.updateRuntimeMetadata(id, {
          lastTestedAt: new Date(this.now()).toISOString(),
          toolCount: tools.length,
        })
        if (updated && updated.version !== before) this.publishNotice(updated.version)
      } catch {
        // The connection result is still valid even when runtime metadata cannot be written.
      }
      return { ok: true, latencyMs, tools }
    } catch (error) {
      const latencyMs = Math.max(0, performance.now() - started)
      const mcpError = error instanceof McpError ? error : new McpError('MCP_CONNECTION_FAILED')
      return {
        ok: false,
        latencyMs,
        tools: [],
        ...(mcpError.code === 'MCP_AUTH_REQUIRED' ? { authRequired: true } : {}),
        errorCode: mcpError.code,
      }
    }
  }

  resolveEnabledServers(selectedIds?: readonly string[]): readonly McpResolvedServer[] {
    let rows
    try {
      rows = this.store.list()
    } catch {
      throw storageError()
    }
    const selected = selectedIds === undefined ? undefined : new Set(selectedIds)
    const servers: McpResolvedServer[] = []
    for (const row of rows) {
      const record = parseRecord(row.id, row.payload)
      if (!record.enabled) continue
      if (selected !== undefined && !selected.has(record.id)) continue
      servers.push({
        id: record.id,
        label: record.label,
        transport: record.transport,
        authMode: record.authMode,
        oauthStatus: record.oauthStatus,
        timeoutMs: record.timeoutMs,
      })
    }
    return servers
  }

  async listServerTools(serverId: string, signal?: AbortSignal): Promise<readonly McpToolView[]> {
    if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
    const record = this.requireRecord(serverId)
    return this.listToolsForRecord(record, signal)
  }

  async callTool(serverId: string, toolName: string, args: unknown, signal?: AbortSignal): Promise<ToolResult> {
    if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
    if (typeof toolName !== 'string' || toolName.length === 0 || !toolName.isWellFormed())
      throw new McpError('MCP_INVALID_CONFIG')
    const record = this.requireRecord(serverId)
    const target = await this.resolveTarget(record, signal)
    const session = await createMcpClientSession({
      serverId: record.id,
      transport: record.transport,
      ...(record.command === undefined ? {} : { command: record.command }),
      ...(record.args === undefined ? {} : { args: record.args }),
      ...(target.env === undefined ? {} : { env: target.env }),
      ...(record.url === undefined ? {} : { url: record.url }),
      ...(target.headers === undefined ? {} : { headers: target.headers }),
      timeoutMs: record.timeoutMs,
      secrets: target.secrets,
      ...(signal === undefined ? {} : { signal }),
      ...(this.options.createTransport === undefined ? {} : { createTransport: this.options.createTransport }),
    })
    try {
      const result = await session.callTool(toolName, args, signal)
      return { isError: result.isError, content: result.content }
    } finally {
      await session.close().catch(() => {})
    }
  }

  liveSecretRefs(): readonly string[] {
    const refs = new Set<string>()
    let rows: readonly { readonly id: string; readonly payload: string }[] = []
    try {
      rows = this.store.list()
    } catch {
      return []
    }
    for (const row of rows) {
      try {
        for (const ref of recordRefs(parseRecord(row.id, row.payload))) refs.add(ref)
      } catch {
        // A damaged row contributes no live reference.
      }
    }
    try {
      for (const payload of this.store.oauthClientPayloads()) {
        try {
          const value: unknown = JSON.parse(payload)
          if (isRecord(value) && typeof value.clientSecretRef === 'string') refs.add(value.clientSecretRef)
        } catch {
          // A damaged cache row contributes no live reference.
        }
      }
    } catch {
      // Cache read failure does not invalidate server references.
    }
    return [...refs].toSorted()
  }

  async close(): Promise<void> {
    this.pending.stop()
    this.oauthClientKeys.clear()
    await this.mutation
  }

  async startOAuth(serverId: string, originOverride?: string): Promise<McpOAuthStartResponse> {
    if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
    const record = this.requireRecord(serverId)
    if (record.transport === 'stdio' || record.authMode !== 'oauth' || !record.url)
      throw new McpError('MCP_OAUTH_UNAVAILABLE')
    if (!this.credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
    const origin = originOverride ?? this.options.oauth?.origin?.()
    if (!origin) throw new McpError('MCP_OAUTH_UNAVAILABLE')
    const redirectUri = `${origin.replace(/\/+$/, '')}/api/mcp/oauth/callback`
    const result = await beginMcpOAuth({
      serverId,
      serverUrl: record.url,
      redirectUri,
      store: this.store,
      credentials: this.credentials,
      pending: this.pending,
      fetcher: this.fetcher,
    })
    this.oauthClientKeys.set(serverId, result.cacheKey)
    return { authorizeUrl: result.authorizeUrl, state: result.state, redirectUri: result.redirectUri }
  }

  async completeOAuthCallback(query: {
    readonly code?: string
    readonly state?: string
    readonly error?: string
    readonly errorDescription?: string
  }): Promise<McpOAuthCallbackOutcome> {
    if (!query.state) {
      return {
        ok: false,
        code: 'MCP_OAUTH_INVALID_STATE',
        message: 'The authorization state is missing or expired.',
      }
    }
    const pending = this.pending.consume(query.state)
    if (!pending) {
      return {
        ok: false,
        code: 'MCP_OAUTH_INVALID_STATE',
        message: 'The authorization state is invalid or expired.',
      }
    }
    if (query.error !== undefined && query.error.length > 0) {
      const detail =
        query.errorDescription && query.errorDescription.length > 0
          ? `${query.error}: ${query.errorDescription}`.slice(0, 300)
          : query.error.slice(0, 300)
      return {
        ok: false,
        code: 'MCP_OAUTH_FAILED',
        serverId: pending.serverId,
        message: 'The authorization was not completed.',
        detail,
      }
    }
    if (!query.code) {
      return {
        ok: false,
        code: 'MCP_OAUTH_FAILED',
        serverId: pending.serverId,
        message: 'The authorization code is missing.',
      }
    }
    let token: McpTokenSet
    try {
      token = await this.exchangePending(pending, query.code)
    } catch {
      await this.markOAuthStatus(pending.serverId, 'error')
      return {
        ok: false,
        code: 'MCP_OAUTH_FAILED',
        serverId: pending.serverId,
        message: 'The authorization code could not be exchanged for a token.',
      }
    }
    try {
      await this.persistOAuthToken(pending, token)
      return { ok: true, serverId: pending.serverId }
    } catch (error) {
      const code = error instanceof McpError ? error.code : 'MCP_OAUTH_FAILED'
      return {
        ok: false,
        code,
        serverId: pending.serverId,
        message: 'The MCP server connection could not be saved.',
      }
    }
  }

  async completeOAuthManual(serverId: string, body: McpOAuthCompleteBody): Promise<McpServerView> {
    if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
    this.requireRecord(serverId)
    const pending = this.pending.consume(body.state)
    if (!pending || pending.serverId !== serverId) throw new McpError('MCP_OAUTH_INVALID_STATE')
    let token: McpTokenSet
    try {
      token = await this.exchangePending(pending, body.code)
    } catch (error) {
      await this.markOAuthStatus(serverId, 'error')
      throw error instanceof McpError ? error : new McpError('MCP_OAUTH_FAILED')
    }
    const record = await this.persistOAuthToken(pending, token)
    return toView(record)
  }

  disconnectOAuth(serverId: string): Promise<McpServerView> {
    return this.serialize(async () => {
      if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
      const record = this.readOptional(serverId)
      if (!record) throw new McpError('MCP_SERVER_NOT_FOUND')
      const before = this.version()
      const status: McpOAuthStatus = record.authMode === 'oauth' ? 'disconnected' : 'not-required'
      let updated
      try {
        updated = this.store.updateRuntimeMetadata(serverId, { oauthStatus: status, oauthTokenRef: null })
      } catch {
        throw storageError()
      }
      if (!updated) throw new McpError('MCP_SERVER_NOT_FOUND')
      if (record.oauthTokenRef) await this.credentials.remove(record.oauthTokenRef).catch(() => {})
      if (updated.version !== before) this.publishNotice(updated.version)
      return toView(parseRecord(serverId, updated.payload))
    })
  }

  async resolveBearerToken(serverId: string, signal?: AbortSignal): Promise<string> {
    if (!serverIdPattern.test(serverId)) throw new McpError('MCP_INVALID_CONFIG')
    const record = this.requireRecord(serverId)
    const ref = record.oauthTokenRef
    if (!ref) throw new McpError('MCP_AUTH_REQUIRED')
    let bundle: StoredTokenBundle
    try {
      bundle = parseTokenBundle(await this.readSecret(ref))
    } catch (error) {
      const current = this.readOptional(serverId)
      if (current?.oauthTokenRef && current.oauthTokenRef !== ref)
        return await this.resolveBearerToken(serverId, signal)
      if (error instanceof McpError && error.code === 'MCP_SERVER_NOT_FOUND') throw error
      await this.markExpired(serverId, ref)
      throw new McpError('MCP_AUTH_REQUIRED')
    }
    if (bundle.expiresAt !== undefined && bundle.expiresAt - refreshLeadMs > this.now()) return bundle.accessToken
    const existing = this.refreshLocks.get(serverId)
    if (existing) return await existing
    if (!bundle.refreshToken || !bundle.tokenEndpoint || !bundle.clientId) {
      await this.markExpired(serverId, ref)
      throw new McpError('MCP_AUTH_REQUIRED')
    }
    let shared: Promise<string>
    const task = this.refreshToken(serverId, ref, bundle, bundle.refreshToken)
    shared = task.finally(() => {
      if (this.refreshLocks.get(serverId) === shared) this.refreshLocks.delete(serverId)
    })
    this.refreshLocks.set(serverId, shared)
    return await shared
  }

  private async refreshToken(
    serverId: string,
    sourceRef: string,
    bundle: StoredTokenBundle,
    refreshToken: string,
  ): Promise<string> {
    try {
      const tokenEndpoint = bundle.tokenEndpoint
      const clientId = bundle.clientId
      if (!tokenEndpoint || !clientId) throw new McpError('MCP_AUTH_REQUIRED')
      const clientSecret = bundle.clientSecretRef ? await this.readSecret(bundle.clientSecretRef) : undefined
      const refreshed = await refreshAccessToken({
        tokenEndpoint,
        clientId,
        refreshToken,
        ...(clientSecret === undefined ? {} : { clientSecret }),
        ...(bundle.resource === undefined ? {} : { resource: bundle.resource }),
        fetcher: this.fetcher,
        now: this.now,
      })
      const { accessToken: _a, refreshToken: _r, expiresAt: _e, scope: _s, ...metadata } = bundle
      const nextBundle: StoredTokenBundle = {
        ...metadata,
        accessToken: refreshed.accessToken,
        ...(refreshed.refreshToken === undefined ? {} : { refreshToken: refreshed.refreshToken }),
        ...(refreshed.expiresAt === undefined ? {} : { expiresAt: refreshed.expiresAt }),
        ...(refreshed.scope === undefined ? {} : { scope: refreshed.scope }),
      }
      return await this.serialize(async () => {
        const current = this.readOptional(serverId)
        if (!current) throw new McpError('MCP_SERVER_NOT_FOUND')
        if (current.oauthTokenRef !== sourceRef) throw new McpError('MCP_AUTH_REQUIRED')
        if (!this.credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
        let newRef: string
        try {
          newRef = await this.credentials.save(JSON.stringify(nextBundle))
        } catch (error) {
          throw mapCredentialError(error)
        }
        let updated
        try {
          updated = this.store.updateRuntimeMetadata(serverId, { oauthTokenRef: newRef, oauthStatus: 'connected' })
        } catch {
          await this.credentials.remove(newRef).catch(() => {})
          throw storageError()
        }
        if (!updated) {
          await this.credentials.remove(newRef).catch(() => {})
          throw new McpError('MCP_SERVER_NOT_FOUND')
        }
        if (newRef !== sourceRef) await this.credentials.remove(sourceRef).catch(() => {})
        this.publishNotice(updated.version)
        return nextBundle.accessToken
      })
    } catch {
      await this.markExpired(serverId, sourceRef)
      throw new McpError('MCP_AUTH_REQUIRED')
    }
  }

  private async markExpired(serverId: string, ref: string): Promise<void> {
    try {
      await this.serialize(async () => {
        const current = this.readOptional(serverId)
        if (!current || current.oauthTokenRef !== ref || current.oauthStatus === 'expired') return
        const before = this.version()
        const updated = this.store.updateRuntimeMetadata(serverId, { oauthStatus: 'expired' })
        if (updated && updated.version !== before) this.publishNotice(updated.version)
      })
    } catch {
      // Best-effort status update on a failed refresh.
    }
  }

  private async markOAuthStatus(serverId: string, status: McpOAuthStatus): Promise<void> {
    try {
      await this.serialize(async () => {
        const current = this.readOptional(serverId)
        if (!current || current.oauthStatus === status) return
        const updated = this.store.updateRuntimeMetadata(serverId, { oauthStatus: status })
        if (updated) this.publishNotice(updated.version)
      })
    } catch {
      // Best-effort status update on a failed authorization.
    }
  }

  private async exchangePending(pending: McpPendingAuthorization, code: string): Promise<McpTokenSet> {
    const clientSecret = pending.clientSecretRef ? await this.readSecret(pending.clientSecretRef) : undefined
    return exchangeCodeForToken({
      tokenEndpoint: pending.tokenEndpoint,
      code,
      redirectUri: pending.redirectUri,
      clientId: pending.clientId,
      codeVerifier: pending.codeVerifier,
      ...(clientSecret === undefined ? {} : { clientSecret }),
      resource: pending.resource,
      fetcher: this.fetcher,
      now: this.now,
    })
  }

  private persistOAuthToken(pending: McpPendingAuthorization, token: McpTokenSet): Promise<McpServerRecord> {
    return this.serialize(async () => {
      const current = this.readOptional(pending.serverId)
      if (!current) throw new McpError('MCP_SERVER_NOT_FOUND')
      if (current.authMode !== 'oauth' || current.url !== pending.serverUrl)
        throw new McpError('MCP_OAUTH_INVALID_STATE')
      if (!this.credentials.persistent) throw new McpError('MCP_CREDENTIAL_STORE_UNAVAILABLE')
      const bundle: StoredTokenBundle = {
        accessToken: token.accessToken,
        ...(token.refreshToken === undefined ? {} : { refreshToken: token.refreshToken }),
        ...(token.expiresAt === undefined ? {} : { expiresAt: token.expiresAt }),
        ...(token.scope === undefined ? {} : { scope: token.scope }),
        tokenEndpoint: pending.tokenEndpoint,
        clientId: pending.clientId,
        ...(pending.clientSecretRef === undefined ? {} : { clientSecretRef: pending.clientSecretRef }),
        ...(pending.resource === undefined ? {} : { resource: pending.resource }),
      }
      let newRef: string
      try {
        newRef = await this.credentials.save(JSON.stringify(bundle))
      } catch (error) {
        throw mapCredentialError(error)
      }
      let updated
      try {
        updated = this.store.updateRuntimeMetadata(pending.serverId, {
          oauthTokenRef: newRef,
          oauthStatus: 'connected',
          oauthClientCacheKey: pending.cacheKey,
        })
      } catch {
        await this.credentials.remove(newRef).catch(() => {})
        throw storageError()
      }
      if (!updated) {
        await this.credentials.remove(newRef).catch(() => {})
        throw new McpError('MCP_SERVER_NOT_FOUND')
      }
      this.oauthClientKeys.set(pending.serverId, pending.cacheKey)
      if (current.oauthTokenRef && current.oauthTokenRef !== newRef)
        await this.credentials.remove(current.oauthTokenRef).catch(() => {})
      this.publishNotice(updated.version)
      return parseRecord(pending.serverId, updated.payload)
    })
  }

  private async listToolsForRecord(record: McpServerRecord, signal?: AbortSignal): Promise<readonly McpToolView[]> {
    const target = await this.resolveTarget(record, signal)
    const session = await createMcpClientSession({
      serverId: record.id,
      transport: record.transport,
      ...(record.command === undefined ? {} : { command: record.command }),
      ...(record.args === undefined ? {} : { args: record.args }),
      ...(target.env === undefined ? {} : { env: target.env }),
      ...(record.url === undefined ? {} : { url: record.url }),
      ...(target.headers === undefined ? {} : { headers: target.headers }),
      timeoutMs: record.timeoutMs,
      secrets: target.secrets,
      ...(signal === undefined ? {} : { signal }),
      ...(this.options.createTransport === undefined ? {} : { createTransport: this.options.createTransport }),
    })
    try {
      const tools = await session.listTools(signal)
      return tools.map(tool => ({
        name: tool.name,
        ...(tool.description === undefined ? {} : { description: tool.description }),
        readOnlyHint: tool.readOnlyHint === true,
        ...(tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema }),
      }))
    } finally {
      await session.close().catch(() => {})
    }
  }

  private async resolveTarget(
    record: McpServerRecord,
    signal?: AbortSignal,
  ): Promise<{
    readonly env?: Readonly<Record<string, string>>
    readonly headers?: Readonly<Record<string, string>>
    readonly secrets: readonly string[]
  }> {
    const secrets: string[] = []
    const env: Record<string, string> = { ...record.env }
    for (const [key, ref] of Object.entries(record.secretEnvRefs ?? {})) {
      const value = await this.readSecret(ref)
      secrets.push(value)
      env[key] = value
    }
    const headers: Record<string, string> = { ...record.headers }
    for (const [key, ref] of Object.entries(record.secretHeaderRefs ?? {})) {
      const value = await this.readSecret(ref)
      secrets.push(value)
      headers[key] = value
    }
    if (record.authMode === 'oauth') {
      const authorizationKey = Object.keys(headers).find(key => key.toLowerCase() === 'authorization')
      const pinnedValue = authorizationKey === undefined ? undefined : headers[authorizationKey]
      const pinned = pinnedValue !== undefined && pinnedValue.trim().length > 0
      if (!pinned) {
        const token = await this.resolveBearerToken(record.id, signal)
        if (authorizationKey !== undefined) delete headers[authorizationKey]
        headers.Authorization = `Bearer ${token}`
        secrets.push(token)
      }
    }
    const compactEnv = compactMap(env)
    const compactHeaders = compactMap(headers)
    return {
      ...(compactEnv === undefined ? {} : { env: compactEnv }),
      ...(compactHeaders === undefined ? {} : { headers: compactHeaders }),
      secrets,
    }
  }

  private async readSecret(ref: string): Promise<string> {
    try {
      return await this.credentials.read(ref)
    } catch (error) {
      throw mapCredentialError(error)
    }
  }

  private readOptional(id: string): McpServerRecord | undefined {
    let row
    try {
      row = this.store.get(id)
    } catch {
      throw storageError()
    }
    return row ? parseRecord(row.id, row.payload) : undefined
  }

  private requireRecord(id: string): McpServerRecord {
    const record = this.readOptional(id)
    if (!record) throw new McpError('MCP_SERVER_NOT_FOUND')
    return record
  }

  private publishNotice(version: number): void {
    const notice: { readonly topic: 'mcp'; readonly key: 'host'; readonly version: number } = {
      topic: 'mcp',
      key: 'host',
      version,
    }
    try {
      this.options.publish?.(notice)
    } catch {
      // A listener failure must not turn a committed write into an error.
    }
    try {
      this.options.onMcpChanged?.(version)
    } catch {
      // A listener failure must not turn a committed write into an error.
    }
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const work = this.mutation.then(operation)
    this.mutation = work.then(
      () => undefined,
      () => undefined,
    )
    return work
  }
}
