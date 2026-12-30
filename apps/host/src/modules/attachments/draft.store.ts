import type { MarkedSlideRegion } from '@deckagent/host-contracts'
import { AttachmentError } from './attachments.errors.ts'

export interface DraftSnapshot {
  readonly text: string
  readonly attachmentIds: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly revision: number
}

const draftLimit = 16_000
const markedRegionLimit = 20

function normalizeMarkedRegions(
  value: readonly MarkedSlideRegion[] | undefined,
): readonly MarkedSlideRegion[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new AttachmentError('INVALID_REQUEST', 'Invalid draft marked regions')
  const seen = new Set<string>()
  const regions: MarkedSlideRegion[] = []
  for (const item of value) {
    if (
      item === null ||
      typeof item !== 'object' ||
      typeof item.slideId !== 'string' ||
      !/^[\w-]{1,100}$/.test(item.slideId) ||
      typeof item.nodeId !== 'string' ||
      !/^[\w-]{1,100}$/.test(item.nodeId) ||
      typeof item.label !== 'string' ||
      !item.label.trim() ||
      !item.label.isWellFormed() ||
      item.label.length > 200 ||
      (item.subPath !== undefined && (typeof item.subPath !== 'string' || !/^[\w.-]{1,100}$/.test(item.subPath)))
    )
      throw new AttachmentError('INVALID_REQUEST', 'Invalid draft marked regions')
    const key = `${item.slideId}\u0000${item.nodeId}\u0000${item.subPath ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    regions.push({
      slideId: item.slideId,
      nodeId: item.nodeId,
      label: item.label,
      ...(item.subPath === undefined ? {} : { subPath: item.subPath }),
    })
    if (regions.length >= markedRegionLimit) break
  }
  return regions.length ? regions : undefined
}

/**
 * The draft of each chat while DeckAgent runs (FR-038): every open interface reads the same draft,
 * a reload keeps it, and it is not kept after DeckAgent stops. Each chat has its own entry.
 */
export class MemoryDraftStore {
  private readonly drafts = new Map<string, DraftSnapshot>()
  private readonly notices = new Map<string, number>()

  constructor(private readonly onChanged?: (sessionId: string, version: number) => void) {}

  get(chatId: string): string {
    return this.snapshot(chatId).text
  }

  hasDraft(chatId: string): boolean {
    const draft = this.snapshot(chatId)
    return draft.text.trim() !== '' || draft.attachmentIds.length > 0 || (draft.markedRegions?.length ?? 0) > 0
  }

  /** Notice version, apart from `revision`: background settlement changes it without breaking user edits. */
  version(chatId: string): number {
    return this.notices.get(chatId) ?? 0
  }

  /** Publishes that the chat draft view changed. It leaves `revision` untouched. */
  touch(chatId: string): number {
    const next = this.version(chatId) + 1
    this.notices.set(chatId, next)
    this.onChanged?.(chatId, next)
    return next
  }

  set(chatId: string, text: string): string {
    if (typeof text !== 'string' || [...text].length > draftLimit)
      throw new AttachmentError('DRAFT_TOO_LARGE', 'Draft is longer than the supported limit')
    const current = this.snapshot(chatId)
    this.save(chatId, { ...current, text }, current.revision)
    return text
  }

  snapshot(chatId: string): DraftSnapshot {
    return structuredClone(this.drafts.get(chatId) ?? { text: '', attachmentIds: [], revision: 0 })
  }

  save(
    chatId: string,
    value: {
      readonly text: string
      readonly attachmentIds: readonly string[]
      readonly markedRegions?: readonly MarkedSlideRegion[]
    },
    expectedRevision: number,
  ): DraftSnapshot {
    const current = this.snapshot(chatId)
    if (expectedRevision !== current.revision)
      throw new AttachmentError('DRAFT_CONFLICT', 'The draft changed. Reload it before saving')
    if (typeof value.text !== 'string' || [...value.text].length > draftLimit)
      throw new AttachmentError('DRAFT_TOO_LARGE', 'Draft is longer than the supported limit')
    if (
      !Array.isArray(value.attachmentIds) ||
      new Set(value.attachmentIds).size !== value.attachmentIds.length ||
      value.attachmentIds.some(id => typeof id !== 'string' || !/^att-[a-f0-9-]{36}$/.test(id))
    )
      throw new AttachmentError('INVALID_REQUEST', 'Invalid draft attachment references')
    const markedRegions = normalizeMarkedRegions(value.markedRegions)

    const next: DraftSnapshot = {
      text: value.text,
      attachmentIds: [...value.attachmentIds],
      ...(markedRegions === undefined ? {} : { markedRegions }),
      revision: current.revision + 1,
    }
    this.drafts.set(chatId, next)
    this.touch(chatId)

    return structuredClone(next)
  }

  /** Only the exact submitted draft may be cleared; a newer draft is left intact. */
  clear(chatId: string, expectedRevision: number): boolean {
    if (this.snapshot(chatId).revision !== expectedRevision) return false
    this.save(chatId, { text: '', attachmentIds: [], markedRegions: [] }, expectedRevision)
    return true
  }
}
