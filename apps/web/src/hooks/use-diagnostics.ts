import type { SystemInfoResponse, WebSettings } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { checkRuntime, diagnosticsKeys, downloadDiagnosticsBundle, getSystemInfo } from '../api/diagnostics.ts'
import { providersKeys } from '../api/providers.ts'
import { useToast } from '../contexts/toast-context.tsx'
import { diagnosticsSettingsText } from '../text.ts'

/** Reads `GET /api/system/info` for the About & Diagnostics pane. */
export function useSystemInfo() {
  return useQuery({
    queryKey: diagnosticsKeys.systemInfo,
    queryFn: ({ signal }) => getSystemInfo(signal),
    retry: false,
  })
}

/** Runs `POST /api/settings/runtime/check` and stores the new runtime status for every screen. */
export function useRuntimeCheck() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (runtimeId?: string) => checkRuntime(runtimeId),
    onSuccess: result => {
      cache.setQueryData<WebSettings>(providersKeys.settings, previous =>
        previous
          ? {
              ...previous,
              runtime: result.runtime,
              ...(result.runtimes.length > 0 ? { runtimes: result.runtimes } : {}),
            }
          : previous,
      )
      cache.setQueryData<SystemInfoResponse>(diagnosticsKeys.systemInfo, previous =>
        previous ? { ...previous, runtime: result.runtime } : previous,
      )
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: providersKeys.settings }),
        cache.invalidateQueries({ queryKey: diagnosticsKeys.all }),
      ])
    },
  })
}

/** Exports the diagnostics `.zip` and reports the outcome with a toast. */
export function useExportDiagnostics() {
  const toast = useToast()
  return useMutation({
    mutationFn: () => downloadDiagnosticsBundle(),
    onSuccess: () => {
      toast.push({ kind: 'success', title: diagnosticsSettingsText.export.success })
    },
    onError: () => {
      toast.push({ kind: 'error', title: diagnosticsSettingsText.export.failed })
    },
  })
}
