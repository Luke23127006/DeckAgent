import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  reasoningEfforts,
  type ChatSearchResponse,
  type MarkedSlideRegion,
  type PermissionMode,
  type ReasoningEffort,
  type TitleSource,
} from '@deckagent/host-contracts'
import { DatabaseError, defaultWorkspaceId } from '../../db/index.ts'
import type { AttachmentRecord, ModelSelection, ChatDatabase, SessionInfo } from '../../db/index.ts'
import { chatMatches, chatTitle, deriveAutoTitle, searchWords } from './chat-text.ts'
import { decodeMessage, type Message } from './message-validation.ts'

export interface ChatPatchInput {
  readonly title?: string
  readonly pinned?: boolean
  readonly archived?: boolean
  readonly workspaceId?: string
  readonly permissionMode?: PermissionMode
}

export interface ChatSessionInfo extends SessionInfo {
  readonly permissionMode: PermissionMode
}

export interface ChatSearchQuery {
  readonly words: string
  readonly workspaceId?: string
  readonly includeArchived?: boolean
}

interface StoredChatRecord extends ChatSessionInfo {
  readonly title: string
  readonly titleSource?: TitleSource
  readonly pinnedAt: string | null
  readonly archivedAt: string | null
  readonly readable: boolean
}

const ftsTokenPattern = /[\p{L}\p{N}_]+/gu

function readTitleSource(value: unknown): TitleSource | undefined {
  if (value === null || value === undefined) return undefined
  if (value !== 'auto' && value !== 'manual')
    throw new DatabaseError('SESSION_CORRUPT', 'Stored chat has an unknown title source')
  return value
}

export interface ChatStoreOptions {
  /** Called after a committed write that changed the chat list, with the new chats version. */
  readonly onChatsChanged?: (version: number) => void
}

function validateMessage(value: unknown): Message {
  try {
    return decodeMessage(value)
  } catch {
    throw new DatabaseError('SESSION_MESSAGE', 'Message does not match the supported Session format')
  }
}

function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === 'string' && reasoningEfforts.some(effort => effort === value)
}

function readReasoningEffort(value: unknown): ReasoningEffort | undefined {
  if (value === null || value === undefined) return undefined
  if (!isReasoningEffort(value))
    throw new DatabaseError('SESSION_CORRUPT', 'Stored chat has an unknown reasoning effort')
  return value
}

function readPermissionMode(value: unknown): PermissionMode {
  if (value === 'ask' || value === 'auto-read') return value
  throw new DatabaseError('SESSION_CORRUPT', 'Stored chat has an unknown permission mode')
}

/** Durable SQLite store owning `sessions`, `messages` and `change_versions` for the chats module. */
export class SqliteChatStore {
  private readonly db: DatabaseSync
  private readonly onChatsChanged: ((version: number) => void) | undefined

  constructor(
    private readonly sessionDb: ChatDatabase,
    options: ChatStoreOptions = {},
  ) {
    this.db = sessionDb.db
    this.onChatsChanged = options.onChatsChanged
  }

  /** Create an empty chat if absent; otherwise open its existing history. New chats join the default workspace. */
  async open(sessionId: string): Promise<void> {
    this.sessionDb.transaction(() => {
      if (this.ensure(sessionId, defaultWorkspaceId)) this.changedChats()
    })
  }

  /** The version of the chat list. Each committed write that changes the list increases it by one. */
  chatsVersion(): number {
    return this.sessionDb.run(() => this.readChatsVersion())
  }

  /** A new chat: its own ID, no conversation, in the given workspace. Takes nothing from another chat. */
  async create(workspaceId: string, selection?: ModelSelection): Promise<SessionInfo> {
    return this.sessionDb.transaction(() => {
      if (!workspaceId.trim()) throw new DatabaseError('SESSION_CONFIG', 'Workspace ID must not be empty')

      if (selection) this.validateSelection(selection)
      const sessionId = `chat-${randomUUID()}`
      this.ensure(sessionId, workspaceId)

      if (selection)
        this.db
          .prepare('UPDATE sessions SET provider = ?, model = ?, runtime_id = ?, reasoning_effort = ? WHERE id = ?')
          .run(
            selection.provider,
            selection.model,
            selection.runtimeId ?? null,
            selection.reasoningEffort ?? null,
            sessionId,
          )

      this.changedChats()
      return this.info(sessionId)!
    })
  }

  /** Bind the app's model choice once; existing conversations cannot silently change it. */
  async bind(sessionId: string, selection: ModelSelection): Promise<SessionInfo> {
    return this.sessionDb.transaction(() => {
      this.validateSelection(selection)
      this.ensure(sessionId, defaultWorkspaceId)
      const current = this.info(sessionId)!
      if (
        current.selection &&
        (current.selection.provider !== selection.provider || current.selection.model !== selection.model)
      ) {
        throw new DatabaseError(
          'SESSION_CONFLICT',
          'Session uses a different provider or model. Choose another session ID',
        )
      }

      this.db
        .prepare('UPDATE sessions SET provider = ?, model = ?, runtime_id = ?, reasoning_effort = ? WHERE id = ?')
        .run(
          selection.provider,
          selection.model,
          selection.runtimeId ?? null,
          selection.reasoningEffort ?? null,
          sessionId,
        )

      this.changedChats()
      return this.info(sessionId)!
    })
  }

  async getInfo(sessionId: string): Promise<ChatSessionInfo | undefined> {
    return this.sessionDb.run(() => {
      this.validateId(sessionId)
      return this.info(sessionId)
    })
  }

  /** Web selection affects future requests only; callers capture it at request admission. */
  async select(sessionId: string, selection: ModelSelection): Promise<SessionInfo> {
    return this.sessionDb.transaction(() => {
      this.requireSession(sessionId)
      this.validateSelection(selection)
      this.db
        .prepare(
          `UPDATE sessions SET provider = ?, model = ?, runtime_id = ?, reasoning_effort = ?,
            removed_provider = NULL, removed_model = NULL, removed_runtime_id = NULL, removed_reasoning_effort = NULL
            WHERE id = ?`,
        )
        .run(
          selection.provider,
          selection.model,
          selection.runtimeId ?? null,
          selection.reasoningEffort ?? null,
          sessionId,
        )
      this.changedChats()
      return this.info(sessionId)!
    })
  }

  async list(): Promise<readonly SessionInfo[]> {
    return this.sessionDb.run(() =>
      this.db
        .prepare('SELECT id FROM sessions ORDER BY updated_at DESC, id')
        .all()
        .map(row => this.info(String(row.id))!),
    )
  }

  /** Every chat with its name and ordering. A chat whose saved work cannot be read stays listed as unreadable. */
  async chats(): Promise<readonly StoredChatRecord[]> {
    return this.sessionDb.run(() =>
      this.db
        .prepare('SELECT id FROM sessions ORDER BY (pinned_at IS NULL), pinned_at DESC, updated_at DESC, id')
        .all()
        .map(row => this.record(String(row.id)))
        .filter((item): item is StoredChatRecord => item !== undefined),
    )
  }

  /**
   * Chats among `chatIds` whose name or own conversation holds every word.
   * Each chat is matched against its own history only; unreadable chats never match.
   */
  async search(words: string, chatIds: readonly string[]): Promise<readonly string[]> {
    return this.sessionDb.run(() => {
      const terms = searchWords(words)
      return chatIds.filter(id => {
        this.validateId(id)
        if (!this.info(id)) return false
        try {
          const history = this.messages(id)
          return chatMatches(chatTitle(history), history, terms)
        } catch (error) {
          if (error instanceof DatabaseError && error.code === 'SESSION_CORRUPT') return false
          throw error
        }
      })
    })
  }

  /** Chats of a removed workspace move to the default workspace, with their conversations and selected models (BR-004.V3). */
  async moveToDefault(workspaceId: string): Promise<void> {
    await this.moveToWorkspace(workspaceId, defaultWorkspaceId)
  }

  /** Moves every chat of one workspace to another and returns the moved chat IDs. */
  async moveToWorkspace(fromWorkspaceId: string, toWorkspaceId: string): Promise<readonly string[]> {
    return this.sessionDb.transaction(() => {
      if (!fromWorkspaceId.trim() || !toWorkspaceId.trim())
        throw new DatabaseError('SESSION_CONFIG', 'Workspace ID must not be empty')
      if (fromWorkspaceId === toWorkspaceId) return []
      const ids = this.db
        .prepare('SELECT id FROM sessions WHERE workspace_id = ? ORDER BY id')
        .all(fromWorkspaceId)
        .map(row => String(row.id))
      if (!ids.length) return []
      this.db.prepare('UPDATE sessions SET workspace_id = ? WHERE workspace_id = ?').run(toWorkspaceId, fromWorkspaceId)
      this.changedChats()
      return ids
    })
  }

  /** Applies PATCH fields to one chat and returns the updated record. */
  async patch(sessionId: string, patch: ChatPatchInput): Promise<StoredChatRecord> {
    return this.sessionDb.transaction(() => {
      this.requireSession(sessionId)
      const assignments: string[] = []
      const values: (string | null)[] = []
      const now = new Date().toISOString()
      if (patch.title !== undefined) {
        const title = patch.title.trim()
        if (!title || [...title].length > 100)
          throw new DatabaseError('INVALID_REQUEST', 'Chat title must be between 1 and 100 characters')
        assignments.push('title = ?', "title_source = 'manual'")
        values.push(title)
      }
      if (patch.pinned !== undefined) {
        assignments.push('pinned_at = ?')
        values.push(patch.pinned ? now : null)
      }
      if (patch.archived !== undefined) {
        assignments.push('archived_at = ?')
        values.push(patch.archived ? now : null)
      }
      if (patch.workspaceId !== undefined) {
        assignments.push('workspace_id = ?')
        values.push(patch.workspaceId)
      }
      if (patch.permissionMode !== undefined) {
        if (patch.permissionMode !== 'ask' && patch.permissionMode !== 'auto-read')
          throw new DatabaseError('INVALID_REQUEST', 'Invalid chat permission mode')
        assignments.push('permission_mode = ?')
        values.push(patch.permissionMode)
      }
      if (!assignments.length) throw new DatabaseError('INVALID_REQUEST', 'Chat patch has no fields')
      this.db.prepare(`UPDATE sessions SET ${assignments.join(', ')} WHERE id = ?`).run(...values, sessionId)
      if (patch.title !== undefined) this.syncSessionFts(sessionId, patch.title.trim())
      this.changedChats()
      return this.record(sessionId)!
    })
  }

  /** Deletes a chat and its rows in bottom-up foreign-key order inside one transaction. */
  async delete(sessionId: string): Promise<void> {
    this.sessionDb.transaction(() => {
      this.deleteInTx(sessionId)
    })
  }

  /** Bottom-up delete inside an existing transaction. */
  deleteInTx(sessionId: string): void {
    this.requireSession(sessionId)
    const requestIds = this.db
      .prepare("SELECT id FROM requests WHERE owner_kind = 'chat' AND owner_id = ?")
      .all(sessionId)
      .map(row => String(row.id))
    const deleteRequests = (table: string) => {
      const statement = this.db.prepare(`DELETE FROM ${table} WHERE request_id = ?`)
      for (const requestId of requestIds) statement.run(requestId)
    }
    this.db.prepare('DELETE FROM drafts WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM sources WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM attachments WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM research_sources WHERE session_id = ?').run(sessionId)
    deleteRequests('request_research')
    this.db.prepare('DELETE FROM source_reads WHERE session_id = ?').run(sessionId)
    deleteRequests('request_approvals')
    deleteRequests('request_events')
    this.db.prepare("DELETE FROM requests WHERE owner_kind = 'chat' AND owner_id = ?").run(sessionId)
    this.db.prepare('DELETE FROM runtime_bindings WHERE owner_key = ?').run(`chat:${sessionId}`)
    this.db.prepare('DELETE FROM session_grants WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM messages WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId)
    this.db.prepare('DELETE FROM sessions_fts WHERE session_id = ?').run(sessionId)
    this.db.prepare('DELETE FROM messages_fts WHERE session_id = ?').run(sessionId)
    this.changedChats()
  }

  /** Sets the first automatic title when a manual title does not exist yet. Never overwrites a manual title. */
  setAutoTitleIfAuto(sessionId: string, input: string): void {
    const row = this.db.prepare('SELECT title, title_source FROM sessions WHERE id = ?').get(sessionId)
    if (!row) return
    const titleSource = readTitleSource(row.title_source)
    if (titleSource === 'manual') return
    if (titleSource === 'auto' && row.title !== null && row.title !== undefined) return
    const title = deriveAutoTitle(input)
    this.db.prepare("UPDATE sessions SET title = ?, title_source = 'auto' WHERE id = ?").run(title, sessionId)
    this.syncSessionFts(sessionId, title)
  }

  /** Searches chat titles and conversation text with safe FTS5 prefix terms. */
  async searchFts(query: ChatSearchQuery): Promise<ChatSearchResponse> {
    return this.sessionDb.run(() => {
      const terms = this.ftsTerms(query.words)
      if (!terms.length) return { matches: [], total: 0 }
      const match = terms.join(' ')
      const titleRows = this.db
        .prepare('SELECT session_id, bm25(sessions_fts) AS rank FROM sessions_fts WHERE sessions_fts MATCH ?')
        .all(match)
      const messageRows = this.db
        .prepare(
          `SELECT session_id, sequence, bm25(messages_fts) AS rank FROM messages_fts
           WHERE messages_fts MATCH ? ORDER BY rank ASC, sequence ASC LIMIT 5000`,
        )
        .all(match)
      const ranked = new Map<string, { rank: number; titleMatch: boolean; messageMatch: boolean }>()
      const readRank = (value: unknown) => {
        const rank = Number(value)
        return Number.isFinite(rank) ? rank : 0
      }
      for (const row of titleRows) {
        const id = String(row.session_id)
        const rank = readRank(row.rank)
        const existing = ranked.get(id)
        ranked.set(id, {
          rank: existing ? Math.min(existing.rank, rank) : rank,
          titleMatch: true,
          messageMatch: existing?.messageMatch ?? false,
        })
      }
      for (const row of messageRows) {
        const id = String(row.session_id)
        const rank = readRank(row.rank)
        const existing = ranked.get(id)
        ranked.set(id, {
          rank: existing ? Math.min(existing.rank, rank) : rank,
          titleMatch: existing?.titleMatch ?? false,
          messageMatch: true,
        })
      }
      const sessions = new Map<
        string,
        { title: string; workspaceId: string; updatedAt: string; archivedAt: string | null }
      >()
      for (const id of ranked.keys()) {
        const row = this.db
          .prepare('SELECT id, title, workspace_id, updated_at, archived_at FROM sessions WHERE id = ?')
          .get(id)
        if (!row) continue
        if (
          query.workspaceId !== undefined &&
          (row.workspace_id === null ? defaultWorkspaceId : String(row.workspace_id)) !== query.workspaceId
        )
          continue
        if (query.includeArchived !== true && row.archived_at !== null) continue
        let title = row.title === null || row.title === undefined ? '' : String(row.title)
        if (!title) {
          const ftsRow = this.db.prepare('SELECT title FROM sessions_fts WHERE session_id = ?').get(id)
          title = ftsRow ? String(ftsRow.title) : ''
        }
        sessions.set(id, {
          title: title || 'New chat',
          workspaceId: row.workspace_id === null ? defaultWorkspaceId : String(row.workspace_id),
          updatedAt: String(row.updated_at),
          archivedAt: row.archived_at === null ? null : String(row.archived_at),
        })
      }
      const ordered = [...ranked.entries()]
        .filter(([id]) => sessions.has(id))
        .toSorted((left, right) => {
          if (left[1].rank !== right[1].rank) return left[1].rank - right[1].rank
          const leftAt = sessions.get(left[0])!.updatedAt
          const rightAt = sessions.get(right[0])!.updatedAt
          const byTime = rightAt.localeCompare(leftAt)
          return byTime !== 0 ? byTime : left[0].localeCompare(right[0])
        })
        .slice(0, 50)
      const snippetStatement = this.db.prepare(
        `SELECT sequence, snippet(messages_fts, 2, '', '', '...', 16) AS text FROM messages_fts
         WHERE messages_fts MATCH ? AND session_id = ? ORDER BY bm25(messages_fts) LIMIT 3`,
      )
      const matches = ordered.map(([id, matchInfo]) => {
        const session = sessions.get(id)!
        const snippets: { messageSequence?: number; text: string }[] = (
          snippetStatement.all(match, id) as Record<string, unknown>[]
        ).map(row => ({
          messageSequence: Number(row.sequence),
          text: String(row.text),
        }))
        if (!snippets.length && matchInfo.titleMatch) snippets.push({ text: session.title })
        return {
          sessionId: id,
          title: session.title,
          workspaceId: session.workspaceId,
          updatedAt: session.updatedAt,
          snippets,
        }
      })
      return { matches, total: matches.length }
    })
  }

  private ftsTerms(words: string): readonly string[] {
    const terms: string[] = []
    for (const match of words.normalize('NFC').matchAll(ftsTokenPattern)) {
      const token = match[0]
      terms.push(`"${token.replaceAll('"', '""')}"*`)
    }
    return [...new Set(terms)]
  }

  /**
   * Startup reconciliation, safe to run again: a chat of a workspace that is no longer set up, and a chat of no
   * workspace (a chat saved before every chat had a workspace), move to the default workspace (BR-004.V3, BR-004.V4).
   */
  async moveToDefaultExcept(workspaceIds: readonly string[]): Promise<void> {
    this.sessionDb.transaction(() => {
      const keep = new Set(workspaceIds)
      const update = this.db.prepare('UPDATE sessions SET workspace_id = ? WHERE workspace_id = ?')
      let changed = false
      for (const row of this.db
        .prepare('SELECT DISTINCT workspace_id FROM sessions WHERE workspace_id IS NOT NULL')
        .all()) {
        if (
          !keep.has(String(row.workspace_id)) &&
          Number(update.run(defaultWorkspaceId, String(row.workspace_id)).changes) > 0
        )
          changed = true
      }
      const orphans = this.db
        .prepare('UPDATE sessions SET workspace_id = ? WHERE workspace_id IS NULL')
        .run(defaultWorkspaceId)
      if (Number(orphans.changes) > 0) changed = true
      if (changed) this.changedChats()
    })
  }

  async read(sessionId: string): Promise<readonly Message[]> {
    return this.sessionDb.run(() => {
      this.requireSession(sessionId)
      return this.messages(sessionId)
    })
  }

  async append(sessionId: string, messages: readonly Message[]): Promise<void> {
    this.sessionDb.transaction(() => {
      this.requireSession(sessionId)
      if (messages.some(message => message.role === 'user' && message.attachments !== undefined))
        throw new DatabaseError('INVALID_REQUEST', 'Send attachments through request admission')
      this.insertMessages(sessionId, messages)
    })
  }

  /**
   * Removed models (FR-059, FR-063): each chat that selected one has no selected model afterwards,
   * remembers which one was removed so it can say so (FR-065), and gets no other model by itself.
   * `models` undefined means every model of the provider configuration.
   */
  async clearSelections(provider: string, models?: readonly string[]): Promise<readonly string[]> {
    return this.sessionDb.transaction(() => {
      const rows = this.db
        .prepare('SELECT id, model, runtime_id, reasoning_effort FROM sessions WHERE provider = ?')
        .all(provider)
        .filter(row => !models || models.includes(String(row.model)))
      const update = this.db.prepare(
        `UPDATE sessions SET provider = NULL, model = NULL, runtime_id = NULL, reasoning_effort = NULL,
          removed_provider = ?, removed_model = ?, removed_runtime_id = ?, removed_reasoning_effort = ?
          WHERE id = ?`,
      )
      for (const row of rows)
        update.run(
          provider,
          String(row.model),
          row.runtime_id === null || row.runtime_id === undefined ? null : String(row.runtime_id),
          row.reasoning_effort === null || row.reasoning_effort === undefined ? null : String(row.reasoning_effort),
          String(row.id),
        )
      if (rows.length > 0) this.changedChats()
      return rows.map(row => String(row.id))
    })
  }

  requireSessionInTx(sessionId: string): void {
    this.requireSession(sessionId)
  }

  admitUserMessageInTx(
    sessionId: string,
    input: string,
    attachments: readonly AttachmentRecord[],
    markedRegions: readonly MarkedSlideRegion[] = [],
  ): { readonly historyStart: number; readonly messageSequence: number } {
    this.requireSession(sessionId)
    this.setAutoTitleIfAuto(sessionId, input)
    const historyStart = Number(
      this.db.prepare('SELECT COUNT(*) AS count FROM messages WHERE session_id = ?').get(sessionId)!.count,
    )
    const message = validateMessage({
      role: 'user',
      content: input,
      ...(attachments.length ? { attachments } : {}),
      ...(markedRegions.length ? { markedRegions } : {}),
    })
    const messageSequence = this.insertMessages(sessionId, [message])
    return { historyStart, messageSequence }
  }

  appendAssistantMessageInTx(sessionId: string, text: string, interrupted: boolean): void {
    if (!text.trim()) return
    this.insertMessages(sessionId, [
      interrupted ? { role: 'assistant', content: text, interrupted: true } : { role: 'assistant', content: text },
    ])
  }

  private insertMessages(sessionId: string, messages: readonly Message[]): number {
    const row = this.db
      .prepare('SELECT COALESCE(MAX(sequence), 0) AS last FROM messages WHERE session_id = ?')
      .get(sessionId)!
    let sequence = Number(row.last)
    const insert = this.db.prepare('INSERT INTO messages (session_id, sequence, payload) VALUES (?, ?, ?)')
    const insertFts = this.db.prepare('INSERT INTO messages_fts (session_id, sequence, content) VALUES (?, ?, ?)')

    for (const message of messages) {
      const validated = validateMessage(message)
      insert.run(sessionId, ++sequence, JSON.stringify(validated))
      if (validated.role === 'user' || validated.role === 'assistant')
        insertFts.run(sessionId, sequence, validated.content)
    }

    if (messages.length) {
      this.db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), sessionId)
      this.changedChats()
    }

    return sequence
  }

  private syncSessionFts(sessionId: string, title: string): void {
    this.db.prepare('DELETE FROM sessions_fts WHERE session_id = ?').run(sessionId)
    this.db.prepare('INSERT INTO sessions_fts (session_id, title) VALUES (?, ?)').run(sessionId, title)
  }

  private record(sessionId: string): StoredChatRecord | undefined {
    const row = this.db
      .prepare(`SELECT s.*, (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count
        FROM sessions s WHERE id = ?`)
      .get(sessionId)
    if (!row) return undefined
    const base = this.info(sessionId)
    if (!base) return undefined
    const titleSource = readTitleSource(row.title_source)
    const pinnedAt = row.pinned_at === null || row.pinned_at === undefined ? null : String(row.pinned_at)
    const archivedAt = row.archived_at === null || row.archived_at === undefined ? null : String(row.archived_at)
    try {
      const history = this.messages(sessionId)
      const storedTitle = row.title === null || row.title === undefined ? '' : String(row.title)
      return {
        ...base,
        title: storedTitle || chatTitle(history),
        ...(titleSource === undefined ? {} : { titleSource }),
        pinnedAt,
        archivedAt,
        readable: true,
      }
    } catch (error) {
      if (error instanceof DatabaseError && error.code === 'SESSION_CORRUPT')
        return {
          ...base,
          title: '',
          ...(titleSource === undefined ? {} : { titleSource }),
          pinnedAt,
          archivedAt,
          readable: false,
        }
      throw error
    }
  }

  /** Increases the chats version in the current transaction and schedules the notice after commit. */
  private changedChats(): void {
    this.db.prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'chats' AND key = 'host'").run()
    const version = this.readChatsVersion()
    this.sessionDb.afterCommit(() => this.onChatsChanged?.(version))
  }

  private readChatsVersion(): number {
    const row = this.db.prepare("SELECT version FROM change_versions WHERE topic = 'chats' AND key = 'host'").get()
    if (!row) throw new DatabaseError('SESSION_CORRUPT', 'Session database has no chats version row')
    return Number(row.version)
  }

  private messages(sessionId: string): readonly Message[] {
    return this.db
      .prepare('SELECT payload FROM messages WHERE session_id = ? ORDER BY sequence')
      .all(sessionId)
      .map(row => {
        try {
          return decodeMessage(JSON.parse(String(row.payload)))
        } catch {
          throw new DatabaseError('SESSION_CORRUPT', 'Stored message does not match the supported Session format')
        }
      })
  }

  private validateSelection(selection: ModelSelection): void {
    if (!selection.provider.trim() || !selection.model.trim())
      throw new DatabaseError('SESSION_CONFIG', 'Provider and model are required')
  }

  private validateId(sessionId: string): void {
    if (typeof sessionId !== 'string' || !sessionId.trim())
      throw new DatabaseError('SESSION_CONFIG', 'Session ID must not be empty')
  }

  /** Inserts the chat when it is absent. Returns true when it inserted a row. */
  private ensure(sessionId: string, workspaceId: string): boolean {
    this.validateId(sessionId)
    const now = new Date().toISOString()
    const result = this.db
      .prepare(
        'INSERT INTO sessions (id, created_at, updated_at, workspace_id) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
      )
      .run(sessionId, now, now, workspaceId)
    const inserted = Number(result.changes) > 0
    if (inserted) this.syncSessionFts(sessionId, '')
    return inserted
  }

  private requireSession(sessionId: string): void {
    this.validateId(sessionId)
    if (!this.info(sessionId)) throw new DatabaseError('SESSION_NOT_FOUND', 'Session does not exist')
  }

  private info(sessionId: string): ChatSessionInfo | undefined {
    const row = this.db
      .prepare(`SELECT s.*, (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count
      FROM sessions s WHERE id = ?`)
      .get(sessionId)
    if (!row) return undefined
    return this.toInfo(row)
  }

  private toInfo(row: Record<string, unknown>): ChatSessionInfo {
    const reasoningEffort = readReasoningEffort(row.reasoning_effort)
    const removedReasoningEffort = readReasoningEffort(row.removed_reasoning_effort)
    return {
      sessionId: String(row.id),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      messageCount: Number(row.message_count),
      workspaceId: row.workspace_id === null ? defaultWorkspaceId : String(row.workspace_id),
      permissionMode: readPermissionMode(row.permission_mode),
      ...(row.provider !== null
        ? {
            selection: {
              provider: String(row.provider),
              model: String(row.model),
              ...(row.runtime_id === null || row.runtime_id === undefined ? {} : { runtimeId: String(row.runtime_id) }),
              ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
            },
          }
        : {}),
      ...(row.provider === null && row.removed_provider !== null
        ? {
            removedSelection: {
              provider: String(row.removed_provider),
              model: String(row.removed_model),
              ...(row.removed_runtime_id === null || row.removed_runtime_id === undefined
                ? {}
                : { runtimeId: String(row.removed_runtime_id) }),
              ...(removedReasoningEffort === undefined ? {} : { reasoningEffort: removedReasoningEffort }),
            },
          }
        : {}),
    }
  }
}
