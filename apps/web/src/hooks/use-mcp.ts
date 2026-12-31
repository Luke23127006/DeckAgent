import type { McpOAuthCompleteBody, McpServerSaveBody } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  completeMcpOAuth,
  disconnectMcpOAuth,
  listMcpServers,
  listMcpTemplates,
  mcpKeys,
  removeMcpServer,
  saveMcpServer,
  startMcpOAuth,
  testMcpServer,
} from '../api/mcp.ts'

/** Reads the configured MCP servers. An `mcp` change notice refreshes the list. */
export function useMcpServers() {
  return useQuery({ queryKey: mcpKeys.servers, queryFn: ({ signal }) => listMcpServers(signal), retry: false })
}

/** Reads the built-in MCP server templates. */
export function useMcpTemplates() {
  return useQuery({ queryKey: mcpKeys.templates, queryFn: ({ signal }) => listMcpTemplates(signal), retry: false })
}

function useMcpRefresh() {
  const cache = useQueryClient()
  return async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: mcpKeys.all }),
      cache.invalidateQueries({ queryKey: ['settings'] }),
    ])
  }
}

/** Saves one MCP server configuration and refreshes the MCP settings. */
export function useSaveMcpServer() {
  const refresh = useMcpRefresh()
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly body: McpServerSaveBody }) =>
      saveMcpServer(input.id, input.body),
    onSuccess: refresh,
  })
}

/** Removes one MCP server configuration and refreshes the MCP settings. */
export function useRemoveMcpServer() {
  const refresh = useMcpRefresh()
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly expectedVersion: number }) =>
      removeMcpServer(input.id, input.expectedVersion),
    onSuccess: refresh,
  })
}

/** Tests one saved MCP server and refreshes its tool metadata. */
export function useTestMcpServer() {
  const refresh = useMcpRefresh()
  return useMutation({
    mutationFn: (id: string) => testMcpServer(id),
    onSuccess: refresh,
  })
}

/** Starts the OAuth sign-in of one saved MCP server. */
export function useStartMcpOAuth() {
  return useMutation({ mutationFn: (id: string) => startMcpOAuth(id) })
}

/** Completes the OAuth sign-in of one saved MCP server and refreshes the MCP settings. */
export function useCompleteMcpOAuth() {
  const refresh = useMcpRefresh()
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly body: McpOAuthCompleteBody }) =>
      completeMcpOAuth(input.id, input.body),
    onSuccess: refresh,
  })
}

/** Removes the saved OAuth token of one MCP server and refreshes the MCP settings. */
export function useDisconnectMcpOAuth() {
  const refresh = useMcpRefresh()
  return useMutation({
    mutationFn: (id: string) => disconnectMcpOAuth(id),
    onSuccess: refresh,
  })
}
