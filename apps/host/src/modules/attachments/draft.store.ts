import { composerModes, type ComposerMode, type ContextRef, type MarkedSlideRegion } from '@deckagent/host-contracts'
import { DatabaseError, type ChatDatabase } from '../../db/index.ts'
import { AttachmentError } from './attachments.errors.ts'

export interface DraftSnapshot {
  readonly text: string
  readonly attachmentIds: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
  readonly revision: number
}

export interface DraftValue {
  readonly text: string
  readonly attachmentIds: readonly string[]
  readonly markedRegions?: readonly MarkedSlideRegion[]
  readonly contextRefs?: readonly ContextRef[]
  readonly publicResearch?: boolean
  readonly mode?: ComposerMode
  readonly mcpServerIds?: readonly string[]
}

/** The two-counter draft contract shared by the volatile and the SQLite-backed stores. */
export interface DraftStore {
  get(chatId: string): string
  hasDraft(chatId: string): boolean
  version(chatId: string): number
  touch(chatId: string): number
  set(chatId: string, text: string): string
  snapshot(chatId: string): DraftSnapshot
  save(chatId: string, value: DraftValue, expectedRevision: number): DraftSnapshot
  appendAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot
  removeAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot
  clear(chatId: string, expectedRevision: number): boolean
  delete(chatId: string): void
  pruneExpired(cutoffIso: string): number
  /** Runs several draft and session writes in one transaction when the store has a durable connection. */
  transaction?<T>(operation: () => T): T
}

const draftLimit = 16_000
const markedRegionLimit = 20
const contextRefLimit = 20
const urlContextRefLimit = 5
const mcpServerIdLimit = 20
const attachmentIdPattern = /^att-[a-f0-9-]{36}$/
const wordPattern = /^[\w-]{1,100}$/
const subPathPattern = /^[\w.-]{1,100}$/
const mcpServerIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i

type Fail = (message: string) => never

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function validLabel(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.isWellFormed() && value.length <= 200
}

function normalizeMarkedRegions(value: unknown, fail: Fail): readonly MarkedSlideRegion[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) fail('Invalid draft marked regions')
  const seen = new Set<string>()
  const regions: MarkedSlideRegion[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.slideId !== 'string' ||
      !wordPattern.test(item.slideId) ||
      typeof item.nodeId !== 'string' ||
      !wordPattern.test(item.nodeId) ||
      !validLabel(item.label) ||
      (item.subPath !== undefined && (typeof item.subPath !== 'string' || !subPathPattern.test(item.subPath)))
    )
      fail('Invalid draft marked regions')
    const label = String(item.label)
    const subPath = item.subPath === undefined ? undefined : String(item.subPath)
    const key = `${item.slideId}\u0000${item.nodeId}\u0000${subPath ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    regions.push({
      slideId: item.slideId,
      nodeId: item.nodeId,
      label,
      ...(subPath === undefined ? {} : { subPath }),
    })
    if (regions.length >= markedRegionLimit) break
  }
  return regions.length ? regions : undefined
}

function validContextUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false
  if (
    value.trim() !== value ||
    /\s/.test(value) ||
    value.includes('\\') ||
    value.includes('\0') ||
    !value.isWellFormed()
  )
    return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.length > 0
  } catch {
    return false
  }
}

function isComposerMode(value: unknown): value is ComposerMode {
  return typeof value === 'string' && composerModes.some(mode => mode === value)
}

function normalizeMcpServerIds(value: unknown, fail: Fail): readonly string[] | undefined {
  if (value === undefined) return undefined
  if (
    !Array.isArray(value) ||
    value.length > mcpServerIdLimit ||
    value.some(item => typeof item !== 'string' || !mcpServerIdPattern.test(item))
  )
    fail('Invalid draft MCP server references')
  const seen = new Set<string>()
  const ids: string[] = []
  for (const item of value) {
    if (seen.has(item)) continue
    seen.add(item)
    ids.push(item)
  }
  return ids
}

function normalizeContextRefs(value: unknown, fail: Fail): readonly ContextRef[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > contextRefLimit) fail('Invalid draft context references')
  const seen = new Set<string>()
  const refs: ContextRef[] = []
  let urlCount = 0
  for (const item of value) {
    if (!isRecord(item) || typeof item.kind !== 'string') fail('Invalid draft context references')
    const label = item.label
    if (label !== undefined && !validLabel(label)) fail('Invalid draft context references')
    if (item.kind === 'workspace-file' || item.kind === 'workspace-folder') {
      if (
        typeof item.path !== 'string' ||
        item.path.length > 1024 ||
        !item.path.trim() ||
        !item.path.isWellFormed() ||
        item.path.includes('\0')
      )
        fail('Invalid draft context references')
      const key = `${item.kind}:${item.path}`
      if (seen.has(key)) continue
      seen.add(key)
      refs.push({
        kind: item.kind,
        path: item.path,
        ...(label === undefined ? {} : { label }),
      })
      continue
    }
    if (item.kind === 'attachment') {
      if (typeof item.attachmentId !== 'string' || !attachmentIdPattern.test(item.attachmentId))
        fail('Invalid draft context references')
      const key = `attachment:${item.attachmentId}`
      if (seen.has(key)) continue
      seen.add(key)
      refs.push({
        kind: 'attachment',
        attachmentId: item.attachmentId,
        ...(label === undefined ? {} : { label }),
      })
      continue
    }
    if (item.kind === 'slide') {
      if (typeof item.slideId !== 'string' || !wordPattern.test(item.slideId)) fail('Invalid draft context references')
      const key = `slide:${item.slideId}`
      if (seen.has(key)) continue
      seen.add(key)
      refs.push({
        kind: 'slide',
        slideId: item.slideId,
        ...(label === undefined ? {} : { label }),
      })
      continue
    }
    if (item.kind === 'url') {
      if (!validContextUrl(item.url)) fail('Invalid draft context references')
      const key = `url:${item.url}`
      if (seen.has(key)) continue
      urlCount += 1
      if (urlCount > urlContextRefLimit) fail('Invalid draft context references')
      seen.add(key)
      refs.push({
        kind: 'url',
        url: item.url,
        ...(label === undefined ? {} : { label }),
      })
      continue
    }
    fail('Invalid draft context references')
  }
  return refs.length ? refs : undefined
}

function validateValue(value: DraftValue, fail: Fail, tooLarge: Fail): DraftValue {
  if (typeof value.text !== 'string' || [...value.text].length > draftLimit)
    tooLarge('Draft is longer than the supported limit')
  if (
    !Array.isArray(value.attachmentIds) ||
    new Set(value.attachmentIds).size !== value.attachmentIds.length ||
    value.attachmentIds.some(id => typeof id !== 'string' || !attachmentIdPattern.test(id))
  )
    fail('Invalid draft attachment references')
  if (value.publicResearch !== undefined && typeof value.publicResearch !== 'boolean')
    fail('Invalid draft public research flag')
  if (value.mode !== undefined && !isComposerMode(value.mode)) fail('Invalid draft mode')
  const markedRegions = normalizeMarkedRegions(value.markedRegions, fail)
  const contextRefs = normalizeContextRefs(value.contextRefs, fail)
  const mcpServerIds = normalizeMcpServerIds(value.mcpServerIds, fail)
  return {
    text: value.text,
    attachmentIds: [...value.attachmentIds],
    ...(markedRegions === undefined ? {} : { markedRegions }),
    ...(contextRefs === undefined ? {} : { contextRefs }),
    ...(value.publicResearch === true ? { publicResearch: true } : {}),
    ...(value.mode === undefined ? {} : { mode: value.mode }),
    ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
  }
}

function parseAttachmentIds(raw: unknown, fail: Fail): readonly string[] {
  if (typeof raw !== 'string') fail('Draft attachment references are unreadable')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    fail('Draft attachment references are unreadable')
  }
  if (
    !Array.isArray(parsed) ||
    parsed.some(id => typeof id !== 'string' || !attachmentIdPattern.test(id)) ||
    new Set(parsed).size !== parsed.length
  )
    fail('Draft attachment references are unreadable')
  const ids: string[] = []
  for (const id of parsed) ids.push(String(id))
  return ids
}

function parseJsonColumn(raw: unknown, fail: Fail): unknown {
  if (raw === null || raw === undefined) return undefined
  if (typeof raw !== 'string') fail('Draft column is unreadable')
  try {
    return JSON.parse(raw)
  } catch {
    fail('Draft column is unreadable')
  }
}

function hasDraftContent(draft: DraftSnapshot): boolean {
  return (
    draft.text.trim() !== '' ||
    draft.attachmentIds.length > 0 ||
    (draft.markedRegions?.length ?? 0) > 0 ||
    (draft.contextRefs?.length ?? 0) > 0
  )
}

/** The volatile shape, kept for callers that do not use SQLite and for isolated tests. */
export class MemoryDraftStore implements DraftStore {
  private readonly drafts = new Map<string, DraftSnapshot>()
  private readonly updatedAt = new Map<string, string>()
  private readonly notices = new Map<string, number>()

  constructor(
    private readonly onChanged?: (sessionId: string, version: number) => void,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  private invalid(message: string): never {
    throw new AttachmentError('INVALID_REQUEST', message)
  }

  private tooLarge(message: string): never {
    throw new AttachmentError('DRAFT_TOO_LARGE', message)
  }

  private conflict(message: string): never {
    throw new AttachmentError('DRAFT_CONFLICT', message)
  }

  transaction<T>(operation: () => T): T {
    return operation()
  }

  get(chatId: string): string {
    return this.snapshot(chatId).text
  }

  hasDraft(chatId: string): boolean {
    return hasDraftContent(this.snapshot(chatId))
  }

  version(chatId: string): number {
    return this.notices.get(chatId) ?? 0
  }

  touch(chatId: string): number {
    const next = this.version(chatId) + 1
    this.notices.set(chatId, next)
    this.onChanged?.(chatId, next)
    return next
  }

  set(chatId: string, text: string): string {
    if (typeof text !== 'string' || [...text].length > draftLimit)
      this.tooLarge('Draft is longer than the supported limit')
    const current = this.snapshot(chatId)
    this.save(
      chatId,
      {
        ...current,
        text,
      },
      current.revision,
    )
    return text
  }

  snapshot(chatId: string): DraftSnapshot {
    return structuredClone(this.drafts.get(chatId) ?? { text: '', attachmentIds: [], revision: 0 })
  }

  private store(chatId: string, value: DraftValue, revision: number): DraftSnapshot {
    const next: DraftSnapshot = {
      text: value.text,
      attachmentIds: [...value.attachmentIds],
      ...(value.markedRegions === undefined ? {} : { markedRegions: value.markedRegions }),
      ...(value.contextRefs === undefined ? {} : { contextRefs: value.contextRefs }),
      ...(value.publicResearch === true ? { publicResearch: true } : {}),
      ...(value.mode === undefined ? {} : { mode: value.mode }),
      ...(value.mcpServerIds === undefined ? {} : { mcpServerIds: value.mcpServerIds }),
      revision,
    }
    this.drafts.set(chatId, next)
    this.updatedAt.set(chatId, this.now())
    return structuredClone(next)
  }

  save(chatId: string, value: DraftValue, expectedRevision: number): DraftSnapshot {
    const current = this.snapshot(chatId)
    if (expectedRevision !== current.revision) this.conflict('The draft changed. Reload it before saving')
    const normalized = validateValue(
      value,
      message => this.invalid(message),
      message => this.tooLarge(message),
    )
    const next = this.store(chatId, normalized, current.revision + 1)
    this.touch(chatId)
    return next
  }

  appendAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot {
    if (!attachmentIdPattern.test(attachmentId)) this.invalid('Invalid draft attachment references')
    const current = this.snapshot(chatId)
    if (expectedRevision !== undefined && expectedRevision !== current.revision)
      this.conflict('Reload the draft before adding a file')
    if (current.attachmentIds.includes(attachmentId)) this.conflict('The file is already in this draft')
    const next = this.store(
      chatId,
      { ...current, attachmentIds: [...current.attachmentIds, attachmentId] },
      current.revision + 1,
    )
    this.touch(chatId)
    return next
  }

  removeAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot {
    if (!attachmentIdPattern.test(attachmentId)) this.invalid('Invalid draft attachment references')
    const current = this.snapshot(chatId)
    if (expectedRevision !== undefined && expectedRevision !== current.revision)
      this.conflict('Reload the draft before removing a file')
    if (!current.attachmentIds.includes(attachmentId)) this.conflict('The file is not in this draft')
    const next = this.store(
      chatId,
      { ...current, attachmentIds: current.attachmentIds.filter(id => id !== attachmentId) },
      current.revision + 1,
    )
    this.touch(chatId)
    return next
  }

  clear(chatId: string, expectedRevision: number): boolean {
    if (this.snapshot(chatId).revision !== expectedRevision) return false
    this.save(chatId, { text: '', attachmentIds: [] }, expectedRevision)
    return true
  }

  delete(chatId: string): void {
    this.drafts.delete(chatId)
    this.updatedAt.delete(chatId)
    this.notices.delete(chatId)
  }

  pruneExpired(cutoffIso: string): number {
    let removed = 0
    for (const [chatId, updatedAt] of this.updatedAt) {
      if (updatedAt >= cutoffIso) continue
      this.delete(chatId)
      removed++
    }
    return removed
  }
}

/** Durable per-chat drafts in `sessions.sqlite`; user mutations bump `revision`, notices bump `version`. */
export class SqliteDraftStore implements DraftStore {
  private readonly db
  private readonly notices = new Map<string, number>()

  constructor(
    private readonly sessionDb: ChatDatabase,
    private readonly onChanged?: (sessionId: string, version: number) => void,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {
    this.db = sessionDb.db
  }

  private invalid(message: string): never {
    throw new DatabaseError('INVALID_REQUEST', message)
  }

  private tooLarge(message: string): never {
    throw new DatabaseError('DRAFT_TOO_LARGE', message)
  }

  private conflict(message: string): never {
    throw new DatabaseError('DRAFT_CONFLICT', message)
  }

  private corrupt(): never {
    throw new DatabaseError('SESSION_CORRUPT', 'Draft state is unreadable')
  }

  transaction<T>(operation: () => T): T {
    return this.sessionDb.transaction(operation)
  }

  get(chatId: string): string {
    return this.snapshot(chatId).text
  }

  hasDraft(chatId: string): boolean {
    return hasDraftContent(this.snapshot(chatId))
  }

  version(chatId: string): number {
    return this.notices.get(chatId) ?? 0
  }

  touch(chatId: string): number {
    const next = this.version(chatId) + 1
    this.notices.set(chatId, next)
    this.onChanged?.(chatId, next)
    return next
  }

  set(chatId: string, text: string): string {
    if (typeof text !== 'string' || [...text].length > draftLimit)
      this.tooLarge('Draft is longer than the supported limit')
    const current = this.snapshot(chatId)
    this.save(
      chatId,
      {
        text,
        attachmentIds: current.attachmentIds,
        ...(current.markedRegions === undefined ? {} : { markedRegions: current.markedRegions }),
        ...(current.contextRefs === undefined ? {} : { contextRefs: current.contextRefs }),
        ...(current.publicResearch === undefined ? {} : { publicResearch: current.publicResearch }),
        ...(current.mode === undefined ? {} : { mode: current.mode }),
        ...(current.mcpServerIds === undefined ? {} : { mcpServerIds: current.mcpServerIds }),
      },
      current.revision,
    )
    return text
  }

  snapshot(chatId: string): DraftSnapshot {
    return this.sessionDb.run(() => {
      const row = this.db
        .prepare(
          'SELECT text, attachment_ids, marked_regions, context_refs, public_research, mode, mcp_server_ids, revision FROM drafts WHERE session_id = ?',
        )
        .get(chatId)
      if (!row) return { text: '', attachmentIds: [], revision: 0 }
      if (typeof row.text !== 'string') this.corrupt()
      const revision = Number(row.revision)
      if (!Number.isSafeInteger(revision) || revision < 0) this.corrupt()
      const attachmentIds = parseAttachmentIds(row.attachment_ids, () => this.corrupt())
      const markedRegions = normalizeMarkedRegions(
        parseJsonColumn(row.marked_regions, () => this.corrupt()),
        () => this.corrupt(),
      )
      const contextRefs = normalizeContextRefs(
        parseJsonColumn(row.context_refs, () => this.corrupt()),
        () => this.corrupt(),
      )
      const publicResearch = Number(row.public_research)
      if (publicResearch !== 0 && publicResearch !== 1) this.corrupt()
      const mode =
        row.mode === null || row.mode === undefined ? undefined : isComposerMode(row.mode) ? row.mode : this.corrupt()
      const mcpServerIds = normalizeMcpServerIds(
        parseJsonColumn(row.mcp_server_ids, () => this.corrupt()),
        () => this.corrupt(),
      )
      return {
        text: row.text,
        attachmentIds,
        ...(markedRegions === undefined ? {} : { markedRegions }),
        ...(contextRefs === undefined ? {} : { contextRefs }),
        ...(publicResearch === 1 ? { publicResearch: true } : {}),
        ...(mode === undefined ? {} : { mode }),
        ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
        revision,
      }
    })
  }

  private write(chatId: string, value: DraftValue, revision: number, updatedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO drafts (session_id, text, attachment_ids, marked_regions, context_refs, public_research, mode, mcp_server_ids, revision, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           text = excluded.text,
           attachment_ids = excluded.attachment_ids,
           marked_regions = excluded.marked_regions,
           context_refs = excluded.context_refs,
           public_research = excluded.public_research,
           mode = excluded.mode,
           mcp_server_ids = excluded.mcp_server_ids,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
      )
      .run(
        chatId,
        value.text,
        JSON.stringify(value.attachmentIds),
        value.markedRegions === undefined ? null : JSON.stringify(value.markedRegions),
        value.contextRefs === undefined ? null : JSON.stringify(value.contextRefs),
        value.publicResearch === true ? 1 : 0,
        value.mode ?? null,
        value.mcpServerIds === undefined ? null : JSON.stringify(value.mcpServerIds),
        revision,
        updatedAt,
      )
  }

  save(chatId: string, value: DraftValue, expectedRevision: number): DraftSnapshot {
    const normalized = validateValue(
      value,
      message => this.invalid(message),
      message => this.tooLarge(message),
    )
    const saved = this.sessionDb.transaction(() => {
      const current = this.snapshot(chatId)
      if (expectedRevision !== current.revision) this.conflict('The draft changed. Reload it before saving')
      const revision = current.revision + 1
      this.write(chatId, normalized, revision, this.now())
      return {
        text: normalized.text,
        attachmentIds: [...normalized.attachmentIds],
        ...(normalized.markedRegions === undefined ? {} : { markedRegions: normalized.markedRegions }),
        ...(normalized.contextRefs === undefined ? {} : { contextRefs: normalized.contextRefs }),
        ...(normalized.publicResearch === true ? { publicResearch: true } : {}),
        ...(normalized.mode === undefined ? {} : { mode: normalized.mode }),
        ...(normalized.mcpServerIds === undefined ? {} : { mcpServerIds: normalized.mcpServerIds }),
        revision,
      }
    })
    this.touch(chatId)
    return structuredClone(saved)
  }

  appendAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot {
    if (!attachmentIdPattern.test(attachmentId)) this.invalid('Invalid draft attachment references')
    const saved = this.sessionDb.transaction(() => {
      const current = this.snapshot(chatId)
      if (expectedRevision !== undefined && expectedRevision !== current.revision)
        this.conflict('Reload the draft before adding a file')
      if (current.attachmentIds.includes(attachmentId)) this.conflict('The file is already in this draft')
      const value: DraftValue = {
        ...current,
        attachmentIds: [...current.attachmentIds, attachmentId],
      }
      const revision = current.revision + 1
      this.write(chatId, value, revision, this.now())
      return {
        ...value,
        revision,
      }
    })
    this.touch(chatId)
    return structuredClone(saved)
  }

  removeAttachment(chatId: string, attachmentId: string, expectedRevision?: number): DraftSnapshot {
    if (!attachmentIdPattern.test(attachmentId)) this.invalid('Invalid draft attachment references')
    const saved = this.sessionDb.transaction(() => {
      const current = this.snapshot(chatId)
      if (expectedRevision !== undefined && expectedRevision !== current.revision)
        this.conflict('Reload the draft before removing a file')
      if (!current.attachmentIds.includes(attachmentId)) this.conflict('The file is not in this draft')
      const value: DraftValue = {
        ...current,
        attachmentIds: current.attachmentIds.filter(id => id !== attachmentId),
      }
      const revision = current.revision + 1
      this.write(chatId, value, revision, this.now())
      return {
        ...value,
        revision,
      }
    })
    this.touch(chatId)
    return structuredClone(saved)
  }

  clear(chatId: string, expectedRevision: number): boolean {
    const cleared = this.sessionDb.transaction(() => {
      const current = this.snapshot(chatId)
      if (current.revision !== expectedRevision) return false
      this.write(chatId, { text: '', attachmentIds: [] }, current.revision + 1, this.now())
      return true
    })
    if (cleared) this.touch(chatId)
    return cleared
  }

  delete(chatId: string): void {
    this.sessionDb.run(() => this.db.prepare('DELETE FROM drafts WHERE session_id = ?').run(chatId))
    this.notices.delete(chatId)
  }

  pruneExpired(cutoffIso: string): number {
    if (typeof cutoffIso !== 'string' || !cutoffIso) this.invalid('A cutoff timestamp is required')
    const removed = this.sessionDb.transaction(() => {
      const rows = this.db
        .prepare('SELECT session_id FROM drafts WHERE updated_at < ?')
        .all(cutoffIso)
        .map(row => String(row.session_id))
      const statement = this.db.prepare('DELETE FROM drafts WHERE session_id = ?')
      for (const sessionId of rows) statement.run(sessionId)
      return rows
    })
    for (const sessionId of removed) this.notices.delete(sessionId)
    return removed.length
  }
}
