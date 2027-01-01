import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { FetchLike, Transport, TransportSendOptions } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { JSONRPCMessage, MessageExtraInfo } from '@modelcontextprotocol/sdk/types.js'
import type { McpTransport } from '@deckagent/host-contracts'
import { redactSecrets } from '../../runs/ports.ts'
import { McpError } from './mcp.errors.ts'

const maxToolsPerServer = 100
const maxTextBytes = 65_536
const truncationMarker = '\n[truncated]'
const maxImageBase64Length = 1024 * 1024
const maxToolDescriptionLength = 4096
const maxSchemaDepth = 16
const maxSchemaNodes = 2000

const safeStdioEnvKeys = [
  'SystemRoot',
  'WINDIR',
  'PATH',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'HOME',
  'APPDATA',
  'LOCALAPPDATA',
] as const

export interface McpTransportRequest {
  readonly serverId: string
  readonly transport: McpTransport
  readonly command?: string
  readonly args?: readonly string[]
  /** Complete environment for a stdio child: minimal safe host keys plus configured server values. */
  readonly env?: Readonly<Record<string, string>>
  readonly url?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly timeoutMs: number
  readonly signal: AbortSignal
}

export type McpClientTransportFactory = (request: McpTransportRequest) => Transport | Promise<Transport>

export interface McpClientSessionOptions {
  readonly serverId: string
  readonly transport: McpTransport
  readonly command?: string
  readonly args?: readonly string[]
  readonly env?: Readonly<Record<string, string>>
  readonly url?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly timeoutMs: number
  readonly secrets?: readonly (string | undefined)[]
  readonly signal?: AbortSignal
  readonly createTransport?: McpClientTransportFactory
}

export interface McpClientTool {
  readonly name: string
  readonly description?: string
  readonly readOnlyHint: boolean
  readonly inputSchema?: Readonly<Record<string, unknown>>
}

export type McpClientContent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image'; readonly data: string; readonly mimeType: string }

export interface McpClientCallResult {
  readonly isError: boolean
  readonly content: readonly McpClientContent[]
}

export interface McpClientSession {
  listTools(signal?: AbortSignal): Promise<readonly McpClientTool[]>
  callTool(name: string, args: unknown, signal?: AbortSignal): Promise<McpClientCallResult>
  close(): Promise<void>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function safeStdioEnv(configured: Readonly<Record<string, string>> | undefined): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of safeStdioEnvKeys) {
    const value = process.env[key] ?? (key === 'PATH' ? process.env.Path : undefined)
    if (typeof value === 'string' && value.length > 0) env[key] = value
  }
  if (configured) {
    for (const [key, value] of Object.entries(configured)) env[key] = value
  }
  return env
}

interface TransportSource {
  start(): Promise<void>
  send(message: JSONRPCMessage, options?: TransportSendOptions): Promise<void>
  close(): Promise<void>
  onclose?: (() => void) | undefined
  onerror?: ((error: Error) => void) | undefined
  onmessage?: ((message: JSONRPCMessage, extra?: MessageExtraInfo) => void) | undefined
  sessionId?: string | undefined
  setProtocolVersion?: ((version: string) => void) | undefined
}

/**
 * Adapts SDK transport classes whose optional fields are declared as `string | undefined` to the
 * exact-optional-property Transport interface while forwarding callbacks and protocol hooks.
 */
class ClientTransportAdapter implements Transport {
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage, extra?: MessageExtraInfo) => void
  sessionId?: string
  setProtocolVersion?: (version: string) => void

  constructor(private readonly inner: TransportSource) {
    Object.defineProperty(this, 'onclose', {
      configurable: true,
      enumerable: true,
      get: () => inner.onclose,
      set: (value: (() => void) | undefined) => {
        if (value === undefined) delete inner.onclose
        else inner.onclose = value
      },
    })
    Object.defineProperty(this, 'onerror', {
      configurable: true,
      enumerable: true,
      get: () => inner.onerror,
      set: (value: ((error: Error) => void) | undefined) => {
        if (value === undefined) delete inner.onerror
        else inner.onerror = value
      },
    })
    Object.defineProperty(this, 'onmessage', {
      configurable: true,
      enumerable: true,
      get: () => inner.onmessage,
      set: (value: ((message: JSONRPCMessage, extra?: MessageExtraInfo) => void) | undefined) => {
        if (value === undefined) delete inner.onmessage
        else inner.onmessage = value
      },
    })
    Object.defineProperty(this, 'sessionId', {
      configurable: true,
      enumerable: true,
      get: () => inner.sessionId,
      set: (value: string | undefined) => {
        if (value === undefined) delete inner.sessionId
        else inner.sessionId = value
      },
    })
    if (inner.setProtocolVersion) {
      const setProtocolVersion = inner.setProtocolVersion.bind(inner)
      this.setProtocolVersion = (version: string) => setProtocolVersion(version)
    }
  }

  start(): Promise<void> {
    return this.inner.start()
  }

  send(message: JSONRPCMessage, options?: TransportSendOptions): Promise<void> {
    return this.inner.send(message, options)
  }

  close(): Promise<void> {
    return this.inner.close()
  }
}

function defaultTransportFactory(request: McpTransportRequest): Transport {
  if (request.transport === 'stdio') {
    if (!request.command) throw new McpError('MCP_INVALID_CONFIG')
    const args = request.args === undefined ? [] : [...request.args]
    const env = { ...request.env }
    return new ClientTransportAdapter(
      new StdioClientTransport({
        command: request.command,
        args,
        env,
        stderr: 'ignore',
      }),
    )
  }
  if (!request.url) throw new McpError('MCP_INVALID_CONFIG')
  const url = new URL(request.url)
  const fetchWithSignal: FetchLike = (input, init) => {
    const signals: AbortSignal[] = [request.signal]
    if (init?.signal) signals.push(init.signal)
    return fetch(input, { ...init, signal: AbortSignal.any(signals) })
  }
  const headers = { ...request.headers }
  if (request.transport === 'http') {
    return new ClientTransportAdapter(
      new StreamableHTTPClientTransport(url, { requestInit: { headers }, fetch: fetchWithSignal }),
    )
  }
  return new ClientTransportAdapter(
    new SSEClientTransport(url, {
      requestInit: { headers },
      eventSourceInit: { fetch: fetchWithSignal },
      fetch: fetchWithSignal,
    }),
  )
}

function combineSignals(base: AbortSignal | undefined, timeoutMs: number, extra?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (base && extra) return AbortSignal.any([base, extra, timeout])
  if (base) return AbortSignal.any([base, timeout])
  if (extra) return AbortSignal.any([extra, timeout])
  return timeout
}

function signalError(signal: AbortSignal): Error {
  const reason: unknown = signal.reason
  if (reason instanceof Error) return reason
  const name = isRecord(reason) && typeof reason.name === 'string' ? reason.name : 'AbortError'
  const error = new Error(name)
  error.name = name
  return error
}

function raceWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(signalError(signal))
      return
    }
    const onAbort = () => reject(signalError(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      error => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

function errorName(error: unknown): string | undefined {
  return isRecord(error) && typeof error.name === 'string' ? error.name : undefined
}

function isTimeout(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted && signalError(signal).name === 'TimeoutError') return true
  let current: unknown = error
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
    const name = errorName(current)
    if (name === 'TimeoutError') return true
    if (isRecord(current)) {
      const code = current.code
      if (code === -32001 || code === 'RequestTimeout' || code === 'ETIMEDOUT') return true
      if (code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT') return true
      current = 'cause' in current ? current.cause : undefined
    } else return false
  }
  return false
}

function isAuthFailure(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 10 && current && typeof current === 'object'; depth++) {
    const name = errorName(current)
    if (name === 'UnauthorizedError') return true
    if (isRecord(current)) {
      const code = current.code
      if (code === 401 || code === 403) return true
      if (current.status === 401 || current.status === 403) return true
      const message = typeof current.message === 'string' ? current.message : ''
      if (/(?:HTTP|status(?:\s+code)?)\s*(?:401|403)\b/i.test(message)) return true
      current = 'cause' in current ? current.cause : undefined
    } else return false
  }
  return false
}

function classifyError(
  error: unknown,
  signal: AbortSignal,
  fallback: 'MCP_CONNECTION_FAILED' | 'MCP_TOOL_FAILED',
): McpError {
  if (error instanceof McpError) return error
  if (isTimeout(error, signal)) return new McpError('MCP_TIMEOUT')
  if (isAuthFailure(error)) return new McpError('MCP_AUTH_REQUIRED')
  return new McpError(fallback)
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value
  const bytes = Buffer.from(value, 'utf8')
  let end = maxBytes
  while (end > 0) {
    const byte = bytes[end]
    if (byte === undefined || (byte & 0xc0) !== 0x80) break
    end--
  }
  return bytes.subarray(0, end).toString('utf8')
}

function boundText(value: string): string {
  if (Buffer.byteLength(value, 'utf8') <= maxTextBytes) return value
  const bodyBudget = maxTextBytes - Buffer.byteLength(truncationMarker, 'utf8')
  return `${truncateUtf8(value, bodyBudget)}${truncationMarker}`
}

function mapContent(items: readonly unknown[], secrets: readonly (string | undefined)[]): readonly McpClientContent[] {
  const content: McpClientContent[] = []
  for (const item of items) {
    if (!isRecord(item) || typeof item.type !== 'string') continue
    if (item.type === 'text' && typeof item.text === 'string') {
      content.push({ type: 'text', text: boundText(redactSecrets(item.text, secrets)) })
      continue
    }
    if (item.type === 'image' && typeof item.data === 'string' && item.data.length > 0) {
      if (item.data.length > maxImageBase64Length) continue
      const mimeType =
        typeof item.mimeType === 'string' && item.mimeType.length > 0 ? item.mimeType : 'application/octet-stream'
      content.push({ type: 'image', data: item.data, mimeType })
    }
  }
  return content
}

function sanitizeSchema(value: unknown, secrets: readonly (string | undefined)[]): unknown {
  let nodes = 0
  const active = new WeakSet<object>()
  const visit = (current: unknown, depth: number): unknown => {
    nodes += 1
    if (nodes > maxSchemaNodes) return undefined
    if (typeof current === 'string') return redactSecrets(current, secrets)
    if (current === null || typeof current !== 'object') return current
    if (depth >= maxSchemaDepth || active.has(current)) return undefined
    active.add(current)
    let result: unknown
    if (Array.isArray(current)) {
      const list: unknown[] = []
      for (const item of current) {
        const next = visit(item, depth + 1)
        if (next !== undefined) list.push(next)
      }
      result = list
    } else {
      const object: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(current)) {
        const safeKey = redactSecrets(key, secrets)
        const next = visit(entry, depth + 1)
        if (next !== undefined) object[safeKey] = next
      }
      result = object
    }
    active.delete(current)
    return result
  }
  return visit(value, 0)
}

function toolFromSdk(value: unknown, secrets: readonly (string | undefined)[]): McpClientTool | undefined {
  if (!isRecord(value) || typeof value.name !== 'string') return undefined
  const name = redactSecrets(value.name, secrets)
  if (name.length === 0 || name.length > 200 || !name.isWellFormed()) return undefined
  const description =
    typeof value.description === 'string' && value.description.length > 0
      ? redactSecrets(value.description, secrets).slice(0, maxToolDescriptionLength)
      : undefined
  const annotations = isRecord(value.annotations) ? value.annotations : undefined
  const sanitizedSchema = isRecord(value.inputSchema) ? sanitizeSchema(value.inputSchema, secrets) : undefined
  const inputSchema = isRecord(sanitizedSchema) ? sanitizedSchema : undefined
  return {
    name,
    ...(description === undefined ? {} : { description }),
    readOnlyHint: annotations?.readOnlyHint === true,
    ...(inputSchema === undefined ? {} : { inputSchema }),
  }
}

export async function createMcpClientSession(options: McpClientSessionOptions): Promise<McpClientSession> {
  const timeoutMs = Math.max(1, Math.trunc(options.timeoutMs))
  const baseSignal = combineSignals(options.signal, timeoutMs)
  const secrets = options.secrets ?? []
  const factory = options.createTransport ?? defaultTransportFactory
  const client = new Client({ name: 'deckagent', version: '0.0.0' })
  let transport: Transport | undefined
  let closePromise: Promise<void> | undefined

  const close = (): Promise<void> => {
    closePromise ??= (async () => {
      try {
        await client.close()
      } catch {
        // The connection may already be closed by a failed start.
      }
      if (transport) {
        try {
          await transport.close()
        } catch {
          // A second close is harmless; the process/transport cleanup already ran.
        }
      }
    })()
    return closePromise
  }

  try {
    const transportEnv = options.transport === 'stdio' ? safeStdioEnv(options.env) : options.env
    transport = await factory({
      serverId: options.serverId,
      transport: options.transport,
      ...(options.command === undefined ? {} : { command: options.command }),
      ...(options.args === undefined ? {} : { args: [...options.args] }),
      ...(transportEnv === undefined ? {} : { env: { ...transportEnv } }),
      ...(options.url === undefined ? {} : { url: options.url }),
      ...(options.headers === undefined ? {} : { headers: { ...options.headers } }),
      timeoutMs,
      signal: baseSignal,
    })
    await raceWithSignal(client.connect(transport, { signal: baseSignal, timeout: timeoutMs }), baseSignal)
  } catch (error) {
    await close()
    throw classifyError(error, baseSignal, 'MCP_CONNECTION_FAILED')
  }

  return {
    async listTools(signal?: AbortSignal): Promise<readonly McpClientTool[]> {
      const requestSignal = signal ? AbortSignal.any([baseSignal, signal]) : baseSignal
      const tools: McpClientTool[] = []
      const seenCursors = new Set<string>()
      let cursor: string | undefined
      try {
        for (let page = 0; page < 20 && tools.length < maxToolsPerServer; page++) {
          const response: unknown = await client.listTools(cursor === undefined ? undefined : { cursor }, {
            signal: requestSignal,
            timeout: timeoutMs,
          })
          if (!isRecord(response) || !Array.isArray(response.tools)) break
          for (const entry of response.tools) {
            if (tools.length >= maxToolsPerServer) break
            const tool = toolFromSdk(entry, secrets)
            if (tool) tools.push(tool)
          }
          const next = response.nextCursor
          if (typeof next !== 'string' || next.length === 0 || seenCursors.has(next)) break
          seenCursors.add(next)
          cursor = next
        }
      } catch (error) {
        throw classifyError(error, requestSignal, 'MCP_TOOL_FAILED')
      }
      return tools
    },

    async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<McpClientCallResult> {
      const requestSignal = combineSignals(baseSignal, timeoutMs, signal)
      const safeArgs = args === undefined || args === null ? {} : args
      if (!isRecord(safeArgs)) throw new McpError('MCP_TOOL_FAILED')
      try {
        const raw: unknown = await client.callTool({ name, arguments: safeArgs }, undefined, {
          signal: requestSignal,
          timeout: timeoutMs,
        })
        if (!isRecord(raw)) throw new McpError('MCP_TOOL_FAILED')
        const items = Array.isArray(raw.content) ? raw.content : []
        return { isError: raw.isError === true, content: mapContent(items, secrets) }
      } catch (error) {
        throw classifyError(error, requestSignal, 'MCP_TOOL_FAILED')
      }
    },

    close,
  }
}
