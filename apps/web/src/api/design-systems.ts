import {
  decodeBrandFileList,
  decodeBrandFileView,
  decodeDesignSystemList,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveResult,
  type DesignSystemProposalStart,
  type DesignSystemSaveBody,
} from '@deckagent/host-contracts'
import { apiJson } from './client.ts'

export const designSystemKeys = {
  list: ['design-systems'] as const,
  proposal: (requestId: string) => ['design-systems', 'proposal', requestId] as const,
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
