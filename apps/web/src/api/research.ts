import { decodeResearchSources } from '@deckagent/host-contracts'
import type { ResearchSaveBody } from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

/** One research configuration write without the version that the caller read. */
export type ResearchSaveInput = Omit<ResearchSaveBody, 'expectedVersion'>

/** Result of `POST /api/research/test`. */
export interface ResearchTestResult {
  readonly ok: boolean
  readonly latencyMs: number
  readonly errorCode?: string
  readonly detail?: string
}

/** Keys of the research data of one chat. */
export const researchKeys = {
  sources: (sessionId: string) => ['chats', sessionId, 'research-sources'] as const,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeResearchTestResult(value: unknown): ResearchTestResult {
  if (!isRecord(value) || typeof value.ok !== 'boolean') throw new Error('INVALID_RESPONSE')
  const latencyMs = value.latencyMs
  if (typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) throw new Error('INVALID_RESPONSE')
  if (value.errorCode !== undefined && typeof value.errorCode !== 'string') throw new Error('INVALID_RESPONSE')
  if (value.detail !== undefined && typeof value.detail !== 'string') throw new Error('INVALID_RESPONSE')
  return {
    ok: value.ok,
    latencyMs,
    ...(value.errorCode === undefined ? {} : { errorCode: value.errorCode }),
    ...(value.detail === undefined ? {} : { detail: value.detail }),
  }
}

/** Checks the selected search provider configuration and saves it with the version that the client read. */
export function saveResearch(value: ResearchSaveInput, version: number) {
  return apiJson('/api/research', () => undefined, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...value, expectedVersion: version }),
  })
}

/** Checks one search provider configuration without saving it. */
export function testResearch(body: ResearchSaveInput): Promise<ResearchTestResult> {
  return apiJson('/api/research/test', decodeResearchTestResult, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Removes the research configuration. */
export function removeResearch(version: number) {
  return apiJson('/api/research', () => undefined, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion: version }),
  })
}

/** Reads the saved research excerpts of one chat. */
export function listResearchSources(sessionId: string, signal?: AbortSignal) {
  return apiJson(`/api/sessions/${encodeURIComponent(sessionId)}/research-sources`, decodeResearchSources, {
    signal: signal ?? null,
  })
}
