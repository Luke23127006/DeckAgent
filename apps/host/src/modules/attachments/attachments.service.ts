import type { DeckAttachments } from '../deck/index.ts'
import type { SqliteAttachmentStore } from './attachments.store.ts'
import { AttachmentError, attachmentErrorCode } from './attachments.errors.ts'
import type { AttachmentView, ChatDraft, DraftSaveBody } from '@deckagent/host-contracts'
import type { DraftSnapshot, DraftStore } from './draft.store.ts'
import type { AttachmentRecordView, AttachmentFileStore, ParsedAttachmentData } from './attachment-files.store.ts'

export interface AttachmentChats {
  getInfo(id: string): Promise<unknown>
}

/** The attachment parser. `AttachmentParser` implements it. */
export interface AttachmentParserPort {
  parse(input: {
    readonly name: string
    readonly bytes: Uint8Array
    readonly signal: AbortSignal
  }): Promise<ParsedAttachmentData>
  close(): Promise<void>
}

/** Product limits of one draft. `attachmentLimits` supplies them. */
export interface AttachmentLimits {
  readonly files: number
  readonly bytes: number
}

export interface AttachmentUploadInput {
  readonly sessionId: string
  readonly name: string
  readonly expectedRevision?: number
  readonly bytes: AsyncIterable<Uint8Array>
  readonly signal: AbortSignal
  readonly complete?: Promise<void>
}

/** Read-only prepared content for hybrid inline context injection. */
export interface PreparedAttachmentForInline {
  readonly attachmentId: string
  readonly name: string
  readonly mediaType: string
  readonly parserVersion: string
  readonly capabilities: readonly string[]
  readonly completeness: 'complete' | 'partial'
  readonly omitted: readonly { readonly code: string; readonly entry?: string }[]
  readonly parts: ParsedAttachmentData['parts']
}

export interface AttachmentPreview {
  readonly body: Uint8Array
  readonly contentType: string
}

/** What request admission reads from a draft before it saves a user message. */
export interface DraftAdmitInput {
  readonly sessionId: string
  readonly input: string
  readonly attachmentIds?: readonly string[]
  readonly draftRevision?: number
  /** The text that the user typed, when the request text also holds selected answers. The draft check uses it. */
  readonly draftText?: string
  /** The failed or interrupted request whose ready attachments this request reuses. */
  readonly retryOfRequestId?: string
}

function attachmentView(item: AttachmentRecordView): AttachmentView {
  return {
    attachmentId: item.attachmentId,
    name: item.name,
    state: item.state,
    byteSize: item.byteSize,
    ...(item.detectedType ? { detectedType: item.detectedType } : {}),
    ...(item.rejectionCode ? { rejectionCode: item.rejectionCode } : {}),
    ...(item.source ? { source: item.source } : {}),
    ...(item.preparation ? { preparation: item.preparation } : {}),
  }
}

function knownCode(error: unknown) {
  if (!error || typeof error !== 'object' || !('code' in error) || typeof error.code !== 'string') return undefined
  const code = attachmentErrorCode(error.code)
  return code === 'HOST_CLOSED' || code === 'ATTACHMENT_NOT_SAVED' || code === 'REQUEST_EMPTY' ? undefined : code
}

function safeError(error: unknown): never {
  if (error instanceof AttachmentError) throw error
  if (error instanceof Error && 'code' in error && error.code === 'SESSION_CORRUPT')
    throw new AttachmentError('CHAT_UNREADABLE')
  const code = knownCode(error)
  if (code !== undefined) throw new AttachmentError(code)
  throw new AttachmentError('ATTACHMENT_NOT_SAVED')
}

/** The existing storage owners remain private; every public operation binds the owning Chat. */
export class AttachmentService implements DeckAttachments {
  readonly maxBytes: number
  readonly maxFiles: number

  private readonly preparing = new Map<
    string,
    { readonly sessionId: string; readonly abort: AbortController; readonly work: Promise<void> }
  >()

  private readonly locks = new Map<string, Promise<void>>()
  private readonly removedSessions = new Set<string>()
  private closed = false

  constructor(
    private readonly store: AttachmentChats,
    private readonly attachments: SqliteAttachmentStore,
    private readonly drafts: DraftStore,
    private readonly files: AttachmentFileStore,
    private readonly parser: AttachmentParserPort,
    private readonly limits: AttachmentLimits,
  ) {
    this.maxBytes = limits.bytes
    this.maxFiles = limits.files
  }

  private async chat(id: string): Promise<void> {
    if (!(await this.store.getInfo(id)) || this.removedSessions.has(id)) throw new AttachmentError('SESSION_NOT_FOUND')
    if (this.closed) throw new AttachmentError('HOST_CLOSED')
  }

  /** Serializes only the quick reservation step of uploads; streaming and parsing run without the lock. */
  private async withChatLock<T>(chatId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.locks.get(chatId) ?? Promise.resolve()
    let release = () => {}
    const current = new Promise<void>(resolve => {
      release = resolve
    })
    const tail = previous.then(() => current)
    this.locks.set(chatId, tail)
    await previous
    try {
      return await task()
    } finally {
      release()
      if (this.locks.get(chatId) === tail) this.locks.delete(chatId)
    }
  }

  async draft(id: string): Promise<ChatDraft> {
    await this.chat(id)
    try {
      return this.snapshot(id)
    } catch (error) {
      safeError(error)
    }
  }

  /** The draft change notice version of a chat. It changes on background settlement too. */
  draftVersion(id: string): number {
    return this.drafts.version(id)
  }

  sent(id: string): readonly AttachmentRecordView[] {
    return this.attachments.sent(id)
  }

  /** Reads prepared PNG bytes and digests of a sent image attachment for deck slide staging. */
  async preparedImage(sessionId: string, attachmentId: string, signal: AbortSignal) {
    const item = this.attachments.get(sessionId, attachmentId)
    if (
      !item.source ||
      !item.fingerprint ||
      !item.parsedFingerprint ||
      !item.detectedType?.startsWith('image/') ||
      !this.attachments.sent(sessionId).some(a => a.attachmentId === attachmentId)
    )
      throw new AttachmentError('ATTACHMENT_UNREADABLE', 'The selected image is unavailable')

    const parsed = await this.files.prepared(sessionId, attachmentId, signal)
    const part = parsed.parts.find(p => p.type === 'image')
    if (!part || part.type !== 'image')
      throw new AttachmentError('ATTACHMENT_UNREADABLE', 'The selected image has no prepared pixels')

    return {
      bytes: Buffer.from(part.data, 'base64'),
      source: item.source,
      originalDigest: item.fingerprint,
      parsedDigest: item.parsedFingerprint,
    }
  }

  /** Reads saved preparation output for hybrid inline context injection without exposing storage paths. */
  async readPreparedForInline(
    sessionId: string,
    attachmentId: string,
    signal?: AbortSignal,
  ): Promise<PreparedAttachmentForInline> {
    await this.chat(sessionId)
    try {
      const item = this.attachments.get(sessionId, attachmentId)
      const parsed = await this.files.prepared(sessionId, attachmentId, signal ?? new AbortController().signal)
      return {
        attachmentId,
        name: item.name,
        mediaType: parsed.mediaType,
        parserVersion: parsed.parserVersion,
        capabilities: parsed.capabilities,
        completeness: parsed.completeness,
        omitted: parsed.omitted,
        parts: parsed.parts,
      }
    } catch (error) {
      safeError(error)
    }
  }

  private snapshot(id: string): ChatDraft {
    const draft = this.drafts.snapshot(id)
    return {
      sessionId: id,
      ...draft,
      attachments: draft.attachmentIds.map(item => attachmentView(this.attachments.get(id, item))),
    }
  }

  async save(id: string, input: DraftSaveBody): Promise<ChatDraft> {
    await this.chat(id)
    const current = this.drafts.snapshot(id)
    if (input.expectedRevision !== current.revision) throw new AttachmentError('DRAFT_CONFLICT')

    const ids = input.attachmentIds ?? current.attachmentIds
    const selected: string[] = []

    for (const item of ids) {
      if (!current.attachmentIds.includes(item)) throw new AttachmentError('ATTACHMENT_NOT_FOUND')
      selected.push(item)
    }

    const removed = current.attachmentIds.filter(item => !selected.includes(item))
    for (const item of removed) await this.cancel(item)

    const markedRegions = input.markedRegions ?? current.markedRegions
    const contextRefs = input.contextRefs ?? current.contextRefs
    const publicResearch = input.publicResearch ?? current.publicResearch
    const mode = input.mode ?? current.mode
    const mcpServerIds = input.mcpServerIds ?? current.mcpServerIds
    try {
      this.drafts.save(
        id,
        {
          text: input.text,
          attachmentIds: selected,
          ...(markedRegions === undefined ? {} : { markedRegions }),
          ...(contextRefs === undefined ? {} : { contextRefs }),
          ...(publicResearch === undefined ? {} : { publicResearch }),
          ...(mode === undefined ? {} : { mode }),
          ...(mcpServerIds === undefined ? {} : { mcpServerIds }),
        },
        current.revision,
      )
      for (const item of removed) await this.files.discardUnsent(id, item)
      return this.snapshot(id)
    } catch (error) {
      safeError(error)
    }
  }

  async upload(
    input: AttachmentUploadInput,
  ): Promise<{ readonly attachment: AttachmentView; readonly draft: ChatDraft }> {
    await this.chat(input.sessionId)
    let reserved: { readonly item: AttachmentRecordView; readonly draft: ChatDraft } | undefined
    let received: AttachmentRecordView | undefined
    try {
      reserved = await this.withChatLock(input.sessionId, () => {
        if (this.closed) throw new AttachmentError('HOST_CLOSED')
        if (this.removedSessions.has(input.sessionId)) throw new AttachmentError('SESSION_NOT_FOUND')
        if (this.drafts.snapshot(input.sessionId).attachmentIds.length >= this.limits.files)
          throw new AttachmentError('ATTACHMENT_COUNT_EXCEEDED')
        const item = this.files.reserve({
          sessionId: input.sessionId,
          name: input.name,
          ...(input.expectedRevision === undefined ? {} : { expectedRevision: input.expectedRevision }),
          bytes: input.bytes,
          maxBytes: this.maxBytes,
          signal: input.signal,
        })
        return { item, draft: this.snapshot(input.sessionId) }
      })
      const item = await this.files.receiveReserved(
        {
          sessionId: input.sessionId,
          name: input.name,
          ...(input.expectedRevision === undefined ? {} : { expectedRevision: input.expectedRevision }),
          bytes: input.bytes,
          maxBytes: this.maxBytes,
          signal: input.signal,
        },
        reserved.item,
      )
      received = item
      await input.complete
      input.signal.throwIfAborted()
      if (!this.drafts.snapshot(input.sessionId).attachmentIds.includes(item.attachmentId))
        throw new AttachmentError('ATTACHMENT_CONFLICT')
      const abort = new AbortController()
      const work = this.prepare(input.sessionId, item.attachmentId, abort.signal)
      const job = { sessionId: input.sessionId, abort, work }
      this.preparing.set(item.attachmentId, job)
      void work.finally(() => {
        if (this.preparing.get(item.attachmentId) === job) this.preparing.delete(item.attachmentId)
      })
      return { attachment: attachmentView(item), draft: reserved.draft }
    } catch (error) {
      if (received) {
        try {
          if (this.attachments.get(input.sessionId, received.attachmentId).state === 'preparing') {
            this.attachments.reject(input.sessionId, received.attachmentId, 'UPLOAD_CANCELLED')
            this.drafts.touch(input.sessionId)
          }
        } catch {
          /* A concurrent explicit removal may already have deleted the unsent record. */
        }
      }
      safeError(error)
    }
  }

  private async prepare(id: string, attachmentId: string, signal: AbortSignal): Promise<void> {
    try {
      const item = this.attachments.get(id, attachmentId)
      const bytes = await this.files.read(id, attachmentId, signal)
      const parsed = await this.parser.parse({ name: item.name, bytes, signal })
      const parsedFingerprint = await this.files.savePrepared(id, attachmentId, parsed, signal)
      signal.throwIfAborted()
      this.attachments.ready(id, attachmentId, parsed.mediaType, {
        parserVersion: parsed.parserVersion,
        capabilities: parsed.capabilities,
        completeness: parsed.completeness,
        omitted: parsed.omitted,
        parsedFingerprint,
      })
      this.drafts.touch(id)
    } catch (error) {
      const code = signal.aborted ? 'UPLOAD_CANCELLED' : (knownCode(error) ?? 'ATTACHMENT_UNREADABLE')
      try {
        if (this.attachments.get(id, attachmentId).state === 'preparing') {
          this.attachments.reject(id, attachmentId, code)
          this.drafts.touch(id)
        }
      } catch {
        /* Removal or shutdown may already have settled the item. */
      }
    }
  }

  async get(id: string, attachmentId: string): Promise<AttachmentView> {
    await this.chat(id)
    try {
      return attachmentView(this.attachments.get(id, attachmentId))
    } catch (error) {
      safeError(error)
    }
  }

  private async cancel(attachmentId: string): Promise<void> {
    const job = this.preparing.get(attachmentId)
    if (job) {
      job.abort.abort()
      await job.work
    }
  }

  async remove(id: string, attachmentId: string, expectedRevision: number): Promise<ChatDraft> {
    await this.chat(id)
    try {
      this.attachments.get(id, attachmentId)
      if (this.drafts.snapshot(id).revision !== expectedRevision) throw new AttachmentError('DRAFT_CONFLICT')
      await this.cancel(attachmentId)
      await this.files.remove(id, attachmentId, expectedRevision)
      return this.snapshot(id)
    } catch (error) {
      safeError(error)
    }
  }

  /** Stops uploads and preparations of a chat before its SQL rows are deleted; files and drafts stay intact. */
  async prepareDeleteChat(sessionId: string): Promise<readonly string[]> {
    this.removedSessions.add(sessionId)
    try {
      return await this.withChatLock(sessionId, async () => {
        const jobs = [...this.preparing.entries()].filter(([, job]) => job.sessionId === sessionId)
        for (const [, job] of jobs) job.abort.abort()
        await Promise.allSettled(jobs.map(([, job]) => job.work))

        await this.files.cancelSession(sessionId)
        const ids = new Set<string>(this.attachments.allIds(sessionId))
        for (const id of this.drafts.snapshot(sessionId).attachmentIds) ids.add(id)
        return [...ids]
      })
    } catch (error) {
      this.removedSessions.delete(sessionId)
      throw error
    }
  }

  /** Allows the chat to keep receiving uploads when the store delete did not commit. */
  restoreDeleteChat(sessionId: string): void {
    this.removedSessions.delete(sessionId)
  }

  /** Erases draft rows and managed files after the chat deletion transaction has committed. */
  async finishDeleteChat(sessionId: string, attachmentIds: readonly string[]): Promise<void> {
    this.drafts.delete(sessionId)
    if (attachmentIds.length) await this.files.eraseAttachments(attachmentIds)
  }

  /** Per-chat bulk cleanup for callers that delete a chat in one step. */
  async deleteChat(sessionId: string, attachmentIds?: readonly string[]): Promise<void> {
    const ids = attachmentIds ?? (await this.prepareDeleteChat(sessionId))
    await this.finishDeleteChat(sessionId, ids)
  }

  /** Deletes unlinked attachment rows, sources and managed files of removed queued turns. */
  async discardUnsentAttachments(sessionId: string, attachmentIds: readonly string[]): Promise<void> {
    if (!attachmentIds.length) return
    await this.chat(sessionId)
    await this.withChatLock(sessionId, async () => {
      const draftIds = new Set(this.drafts.snapshot(sessionId).attachmentIds)
      const ids: string[] = []
      for (const id of attachmentIds) {
        if (draftIds.has(id)) continue
        try {
          this.attachments.get(sessionId, id)
        } catch {
          continue
        }
        await this.cancel(id)
        ids.push(id)
      }
      if (!ids.length) return
      this.attachments.deleteUnsentByIds(ids)
      await this.files.eraseAttachments(ids)
    })
  }

  async preview(id: string, attachmentId: string, signal: AbortSignal): Promise<AttachmentPreview> {
    await this.chat(id)
    try {
      const parsed = await this.files.prepared(id, attachmentId, signal)
      const first = parsed.parts[0]
      if (parsed.mediaType.startsWith('image/') && first?.type === 'image')
        return { body: Buffer.from(first.data, 'base64'), contentType: 'image/png' }
      const text = parsed.parts
        .filter(item => item.type === 'text')
        .map(item => item.text)
        .join('\n')
        .slice(0, 64 * 1024)
      return {
        body: Buffer.from(
          JSON.stringify({ text, completeness: parsed.completeness, omitted: parsed.omitted, previewOnly: true }),
        ),
        contentType: 'application/json; charset=utf-8',
      }
    } catch (error) {
      safeError(error)
    }
  }

  /** Runs the draft checks of one admission, saves through `admit`, then clears the exact submitted draft. */
  admitDraft<TInput extends DraftAdmitInput, TResult>(input: TInput, admit: (input: TInput) => TResult): TResult {
    const draft = this.drafts.snapshot(input.sessionId)
    const draftText = input.draftText ?? input.input
    if (input.retryOfRequestId !== undefined) {
      return this.admitRetry(input, draft, draftText, admit)
    }

    if (input.draftRevision !== undefined && (input.draftRevision !== draft.revision || draftText !== draft.text))
      throw new AttachmentError('DRAFT_CONFLICT')
    if (draft.attachmentIds.length > this.limits.files) throw new AttachmentError('ATTACHMENT_COUNT_EXCEEDED')

    for (const id of draft.attachmentIds) {
      const item = this.attachments.get(input.sessionId, id)
      if (item.state !== 'ready')
        throw new AttachmentError(item.state === 'rejected' ? 'ATTACHMENT_REJECTED' : 'ATTACHMENT_NOT_READY')
    }

    const ids = input.attachmentIds ?? []
    if (ids.length !== draft.attachmentIds.length || ids.some(id => !draft.attachmentIds.includes(id)))
      throw new AttachmentError('DRAFT_CONFLICT')
    if (ids.length && input.draftRevision === undefined) throw new AttachmentError('DRAFT_CONFLICT')
    if (!input.input.trim() && !ids.length) throw new AttachmentError('REQUEST_EMPTY')

    return this.inDraftTransaction(() => {
      const admitted = admit(input)
      if (input.draftRevision !== undefined && !this.drafts.clear(input.sessionId, input.draftRevision))
        throw new AttachmentError('DRAFT_CONFLICT')
      return admitted
    })
  }

  private admitRetry<TInput extends DraftAdmitInput, TResult>(
    input: TInput,
    draft: DraftSnapshot,
    draftText: string,
    admit: (input: TInput) => TResult,
  ): TResult {
    if (input.draftRevision !== undefined && (input.draftRevision !== draft.revision || draftText !== draft.text))
      throw new AttachmentError('DRAFT_CONFLICT')
    const ids = input.attachmentIds ?? []
    if (ids.length > this.limits.files) throw new AttachmentError('ATTACHMENT_COUNT_EXCEEDED')
    if (!input.input.trim() && !ids.length) throw new AttachmentError('REQUEST_EMPTY')
    try {
      this.attachments.validateRetryInTx(input.sessionId, input.retryOfRequestId ?? '', ids)
    } catch (error) {
      safeError(error)
    }

    return this.inDraftTransaction(() => {
      const admitted = admit(input)
      if (input.draftRevision !== undefined && !this.drafts.clear(input.sessionId, input.draftRevision))
        throw new AttachmentError('DRAFT_CONFLICT')
      return admitted
    })
  }

  private inDraftTransaction<T>(operation: () => T): T {
    return this.drafts.transaction ? this.drafts.transaction(operation) : operation()
  }

  async close(): Promise<void> {
    this.closed = true
    for (const item of this.preparing.values()) item.abort.abort()
    await this.parser.close()
    await Promise.allSettled([...this.preparing.values()].map(item => item.work))
  }
}
