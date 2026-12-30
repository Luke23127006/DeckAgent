import { useQuery } from '@tanstack/react-query'
import { listWorkspaceFiles, previewWorkspaceFile, searchWorkspaceFiles, workspacesKeys } from '../api/workspaces.ts'

/** Lists one directory of a workspace folder. Calls without `path` read the root. */
export function useWorkspaceFileList(workspaceId: string, path?: string, enabled = true) {
  return useQuery({
    queryKey: workspacesKeys.fileList(workspaceId, path),
    queryFn: ({ signal }) => listWorkspaceFiles(workspaceId, path === undefined ? {} : { path }, signal),
    enabled: workspaceId.length > 0 && enabled,
    retry: false,
  })
}

/** Searches file and folder names in a workspace folder when the query is not empty. */
export function useWorkspaceFileSearch(workspaceId: string, query: string, enabled = true) {
  const words = query.trim()
  return useQuery({
    queryKey: workspacesKeys.fileSearch(workspaceId, words),
    queryFn: ({ signal }) => searchWorkspaceFiles(workspaceId, { query: words }, signal),
    enabled: workspaceId.length > 0 && enabled && words.length > 0,
    retry: false,
  })
}

/** Reads the bounded preview of one selected workspace file. */
export function useWorkspaceFilePreview(workspaceId: string, path: string | undefined) {
  return useQuery({
    queryKey: workspacesKeys.filePreview(workspaceId, path ?? ''),
    queryFn: ({ signal }) => previewWorkspaceFile(workspaceId, { path: path ?? '' }, signal),
    enabled: workspaceId.length > 0 && path !== undefined && path.length > 0,
    retry: false,
  })
}
