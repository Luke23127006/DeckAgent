import {
  decodeMcpOAuthStartResponse,
  decodeMcpServerListResponse,
  decodeMcpTestResponse,
  decodeMcpTemplatesResponse,
} from '@deckagent/host-contracts'
import type {
  McpOAuthCompleteBody,
  McpOAuthStartResponse,
  McpServerListResponse,
  McpServerSaveBody,
  McpServerView,
  McpTemplatesResponse,
  McpTestResponse,
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

/** Keys of the MCP configuration queries. Each key starts with `mcp`. */
export const mcpKeys = {
  all: ['mcp'] as const,
  servers: ['mcp', 'servers'] as const,
  templates: ['mcp', 'templates'] as const,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeMcpServerView(value: unknown): McpServerView {
  const decoded = decodeMcpServerListResponse({ servers: [value], version: 0 })
  const server = decoded.servers[0]
  if (!server) throw new Error('INVALID_RESPONSE')
  return server
}

function decodeDeleted(value: unknown, id: string): { readonly deleted: true; readonly id: string } {
  if (!isRecord(value) || value.deleted !== true || value.id !== id) throw new Error('INVALID_RESPONSE')
  return { deleted: true, id }
}

function serverPath(id: string, part = ''): string {
  return `/api/mcp/servers/${encodeURIComponent(id)}${part}`
}

/** Reads the configured MCP servers and their configuration version. */
export function listMcpServers(signal?: AbortSignal): Promise<McpServerListResponse> {
  return apiJson('/api/mcp/servers', decodeMcpServerListResponse, { signal: signal ?? null })
}

/** Reads the built-in MCP server templates. */
export function listMcpTemplates(signal?: AbortSignal): Promise<McpTemplatesResponse> {
  return apiJson('/api/mcp/templates', decodeMcpTemplatesResponse, { signal: signal ?? null })
}

/** Saves one MCP server configuration. */
export function saveMcpServer(id: string, body: McpServerSaveBody): Promise<McpServerView> {
  return apiJson(serverPath(id), decodeMcpServerView, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Removes one MCP server configuration with the expected configuration version. */
export function removeMcpServer(id: string, expectedVersion: number) {
  return apiJson(serverPath(id), value => decodeDeleted(value, id), {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion }),
  })
}

/** Checks one saved MCP server and lists its tools. */
export function testMcpServer(id: string): Promise<McpTestResponse> {
  return apiJson(serverPath(id, '/test'), decodeMcpTestResponse, { method: 'POST' })
}

/** Starts the OAuth sign-in of one saved MCP server. */
export function startMcpOAuth(id: string): Promise<McpOAuthStartResponse> {
  return apiJson(serverPath(id, '/oauth/start'), decodeMcpOAuthStartResponse, { method: 'POST' })
}

/** Completes the OAuth sign-in of one saved MCP server with the code from the callback page. */
export function completeMcpOAuth(id: string, body: McpOAuthCompleteBody): Promise<McpServerView> {
  return apiJson(serverPath(id, '/oauth/complete'), decodeMcpServerView, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Removes the saved OAuth token of one MCP server. */
export function disconnectMcpOAuth(id: string): Promise<McpServerView> {
  return apiJson(serverPath(id, '/oauth/disconnect'), decodeMcpServerView, { method: 'POST' })
}
