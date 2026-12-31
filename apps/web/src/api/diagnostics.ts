import { decodeSettings, decodeSystemInfoResponse } from '@deckagent/host-contracts'
import type { RuntimeStatusView, SystemInfoResponse, WebSettings } from '@deckagent/host-contracts'
import { apiFetch, apiJson, readApiError } from './client.ts'

/** Result of `POST /api/settings/runtime/check`: the default runtime and every runtime status. */
export interface RuntimeCheckResult {
  readonly runtime: WebSettings['runtime']
  readonly runtimes: readonly RuntimeStatusView[]
}

export const diagnosticsKeys = {
  all: ['diagnostics'] as const,
  systemInfo: ['diagnostics', 'system-info'] as const,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeRuntimeDetail(value: unknown): NonNullable<WebSettings['runtime']['detail']> {
  if (!isRecord(value)) throw new Error('INVALID_RESPONSE')

  const detail: {
    executablePath?: string
    version?: string
    searchedLocations?: readonly string[]
    fixHint?: string
  } = {}

  if (value.executablePath !== undefined) {
    if (typeof value.executablePath !== 'string') throw new Error('INVALID_RESPONSE')
    detail.executablePath = value.executablePath
  }
  if (value.version !== undefined) {
    if (typeof value.version !== 'string') throw new Error('INVALID_RESPONSE')
    detail.version = value.version
  }
  if (value.searchedLocations !== undefined) {
    if (!Array.isArray(value.searchedLocations) || !value.searchedLocations.every(item => typeof item === 'string'))
      throw new Error('INVALID_RESPONSE')
    detail.searchedLocations = value.searchedLocations
  }
  if (value.fixHint !== undefined) {
    if (typeof value.fixHint !== 'string') throw new Error('INVALID_RESPONSE')
    detail.fixHint = value.fixHint
  }
  return detail
}

function decodeRuntimeStatus(value: unknown): WebSettings['runtime'] {
  if (!isRecord(value) || typeof value.available !== 'boolean') throw new Error('INVALID_RESPONSE')

  if (value.reason !== undefined && typeof value.reason !== 'string') throw new Error('INVALID_RESPONSE')
  return {
    available: value.available,
    ...(value.reason === undefined ? {} : { reason: value.reason }),
    ...(value.detail === undefined ? {} : { detail: decodeRuntimeDetail(value.detail) }),
  }
}

/** Reads the Host system information for the About & Diagnostics pane. */
export function getSystemInfo(signal?: AbortSignal): Promise<SystemInfoResponse> {
  return apiJson('/api/system/info', decodeSystemInfoResponse, { signal: signal ?? null })
}

function decodeRuntimeCheck(value: unknown): RuntimeCheckResult {
  // Older Hosts returned the single runtime object directly; accept both shapes for tests and older builds.
  if (isRecord(value) && typeof value.available === 'boolean')
    return { runtime: decodeRuntimeStatus(value), runtimes: [] }
  if (!isRecord(value) || !isRecord(value.runtime)) throw new Error('INVALID_RESPONSE')
  const settings = decodeSettings({
    providers: [],
    providersVersion: 0,
    preferencesVersion: 0,
    persistentKeys: false,
    builtIns: [],
    runtime: value.runtime,
    ...(value.runtimes === undefined ? {} : { runtimes: value.runtimes }),
  })
  return { runtime: settings.runtime, runtimes: settings.runtimes ?? [] }
}

/** Rescans all runtimes, or only `runtimeId`, without a cached answer and returns the current status. */
export function checkRuntime(runtimeId?: string): Promise<RuntimeCheckResult> {
  return apiJson('/api/settings/runtime/check', decodeRuntimeCheck, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(runtimeId === undefined ? {} : { runtimeId }),
  })
}

/**
 * Downloads the redacted diagnostics bundle. The temporary link is clicked and its object URL is revoked at once.
 * Environments without object URLs (for example jsdom) skip only the browser download step.
 */
export async function downloadDiagnosticsBundle(signal?: AbortSignal): Promise<void> {
  const response = await apiFetch('/api/diagnostics/export', { signal: signal ?? null })
  if (!response.ok) throw await readApiError(response)
  const bundle = await response.blob()

  if (typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') return
  const url = URL.createObjectURL(bundle)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = 'deckagent-diagnostics.zip'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
  }
}
