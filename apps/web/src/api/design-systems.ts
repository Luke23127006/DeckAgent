import {
  type DesignReviewPatch,
  decodeDeckStartList,
  decodeBrandFileList,
  decodeBrandFileView,
  decodeDesignSystemList,
  decodeDesignReport,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveResult,
  type BrandFileUse,
  type DesignSystemProposalStart,
  type DesignSystemSaveBody,
} from '@deckagent/host-contracts'
import { apiFetch, apiJson, readApiError } from './client.ts'

export const designSystemKeys = {
  list: ['design-systems'] as const,
  proposal: (requestId: string) => ['design-system-proposals', requestId] as const,
  decks: ['design-systems', 'decks'] as const,
  report: (id: string, version: number) => ['design-systems', 'report', id, version] as const,
}

/** Reads the decks that a setup can start from (FR-097.h). */
export function readDeckStarts(signal?: AbortSignal) {
  return apiJson('/api/design-systems/decks', decodeDeckStartList, { signal: signal ?? null })
}

/** Reads the design systems that the user can choose, with the version of the list. */
export function readDesignSystems(signal?: AbortSignal) {
  return apiJson('/api/design-systems', decodeDesignSystemList, { signal: signal ?? null })
}

/** Deletes one custom design system and returns the list after the delete. */
export function deleteDesignSystem(id: string, expectedVersion: number) {
  return apiJson(`/api/design-systems/${encodeURIComponent(id)}`, decodeDesignSystemList, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion }),
  })
}

/** Starts a reading of the brand rules. The Host answers before the reading ends. */
export function startDesignSystemProposal(body: DesignSystemProposalStart) {
  return apiJson('/api/design-systems/proposals', decodeDesignSystemProposalView, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Reads the status of a reading and, at its end, the proposal. */
export function readDesignSystemProposal(requestId: string, signal?: AbortSignal) {
  return apiJson(`/api/design-systems/proposals/${encodeURIComponent(requestId)}`, decodeDesignSystemProposalView, {
    signal: signal ?? null,
  })
}

/** Takes away a logo or a font of a proposal and returns the new view (FR-096.f). */
export function removeProposalAsset(requestId: string, assetId: string) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/assets/${encodeURIComponent(assetId)}`,
    decodeDesignSystemProposalView,
    { method: 'DELETE' },
  )
}

/** Takes away the slide frame of a proposal and returns the view of the proposal (FR-096.g). */
export function removeProposalFrame(requestId: string) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/frame`,
    decodeDesignSystemProposalView,
    { method: 'DELETE' },
  )
}

/** Takes away the slide layout of a proposal and returns the new view (FR-096.h). */
export function removeProposalSlideLayout(requestId: string) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/slide-layout`,
    decodeDesignSystemProposalView,
    { method: 'DELETE' },
  )
}

/** Stops a reading that runs and returns its view. */
export function stopDesignSystemProposal(requestId: string) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/stop`,
    decodeDesignSystemProposalView,
    { method: 'POST' },
  )
}

/** Saves a proposal as a new custom design system, or as the next version of the one that it changes. */
export function saveDesignSystem(body: DesignSystemSaveBody) {
  return apiJson('/api/design-systems', decodeDesignSystemSaveResult, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const setupPath = (setupId: string) => `/api/design-systems/setups/${encodeURIComponent(setupId)}`

/** Adds one brand file to a setup. The Host reads it and answers with its state. */
export function uploadBrandFile(setupId: string, file: File) {
  const body = new FormData()
  body.append('expectedRevision', '0')
  body.append('file', file)
  return apiJson(`${setupPath(setupId)}/files`, decodeBrandFileView, { method: 'POST', body })
}

/** Reads the brand files of a setup with their current uses. */
export function readBrandFiles(setupId: string) {
  return apiJson(`${setupPath(setupId)}/files`, decodeBrandFileList, { method: 'GET' })
}

/** Deletes one brand file of a setup and returns the files that stay. */
export function removeBrandFile(setupId: string, fileId: string) {
  return apiJson(`${setupPath(setupId)}/files/${encodeURIComponent(fileId)}`, decodeBrandFileList, {
    method: 'DELETE',
  })
}

/** Deletes each brand file of a setup. */
export function clearBrandFiles(setupId: string) {
  return apiJson(setupPath(setupId), decodeBrandFileList, { method: 'DELETE' })
}

/** Sets the use of a logo or font file and returns the files with their uses. */
export function setBrandFileUse(setupId: string, fileId: string, use: BrandFileUse | null) {
  return apiJson(`${setupPath(setupId)}/files/${encodeURIComponent(fileId)}/use`, decodeBrandFileList, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ use }),
  })
}

/** Reads the bytes of a logo or font of a design system. */
export async function readBrandAsset(assetId: string): Promise<ArrayBuffer> {
  const response = await apiFetch(`/api/design-systems/assets/${encodeURIComponent(assetId)}`)
  if (!response.ok) throw await readApiError(response)
  return response.arrayBuffer()
}

export function readDesignReport(id: string, signal: AbortSignal) {
  return apiJson(`/api/design-systems/${encodeURIComponent(id)}/report`, decodeDesignReport, { signal })
}

export function removeProposalPreference(requestId: string, layout: string) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/layouts/${encodeURIComponent(layout)}`,
    decodeDesignSystemProposalView,
    { method: 'DELETE' },
  )
}

export function editProposal(requestId: string, patch: DesignReviewPatch) {
  return apiJson(
    `/api/design-systems/proposals/${encodeURIComponent(requestId)}/review`,
    decodeDesignSystemProposalView,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    },
  )
}
