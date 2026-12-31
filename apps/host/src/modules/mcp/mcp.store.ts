import type { McpOAuthStatus } from '@deckagent/host-contracts'
import type { DatabaseSync } from 'node:sqlite'

export interface McpServerRow {
  readonly id: string
  readonly payload: string
}

export interface McpRuntimeMetadataPatch {
  readonly lastTestedAt?: string
  readonly toolCount?: number
  readonly oauthStatus?: McpOAuthStatus
  readonly oauthTokenRef?: string | null
  readonly oauthClientCacheKey?: string | null
}

export interface McpRuntimeMetadataUpdate {
  readonly version: number
  readonly payload: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export class SqliteMcpStore {
  constructor(private readonly db: DatabaseSync) {}

  version(): number {
    const row = this.db.prepare("SELECT version FROM change_versions WHERE topic = 'mcp' AND key = 'host'").get()
    return row ? Number(row.version) : 0
  }

  list(): readonly McpServerRow[] {
    return this.db
      .prepare('SELECT id, payload FROM mcp_servers ORDER BY id')
      .all()
      .map(row => ({ id: String(row.id), payload: String(row.payload) }))
  }

  get(id: string): McpServerRow | undefined {
    const row = this.db.prepare('SELECT id, payload FROM mcp_servers WHERE id = ?').get(id)
    return row ? { id: String(row.id), payload: String(row.payload) } : undefined
  }

  /** Writes a server row and increases the mcp version in one transaction. `undefined` means the version is stale. */
  put(row: McpServerRow, expectedVersion: number): number | undefined {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      if (this.version() !== expectedVersion) {
        this.db.exec('ROLLBACK')
        return undefined
      }
      this.db
        .prepare(
          'INSERT INTO mcp_servers(id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload',
        )
        .run(row.id, row.payload)
      this.db.prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'mcp' AND key = 'host'").run()
      const version = this.version()
      this.db.exec('COMMIT')
      return version
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** Deletes a server row and increases the mcp version in one transaction. `undefined` means stale or missing. */
  remove(id: string, expectedVersion: number): number | undefined {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      if (this.version() !== expectedVersion) {
        this.db.exec('ROLLBACK')
        return undefined
      }
      const result = this.db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(id)
      if (Number(result.changes) === 0) {
        this.db.exec('ROLLBACK')
        return undefined
      }
      this.db.prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'mcp' AND key = 'host'").run()
      const version = this.version()
      this.db.exec('COMMIT')
      return version
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /**
   * Updates runtime metadata after a test, connection check or OAuth flow without requiring the caller's version.
   * The row write and version bump share one transaction so concurrent readers never see a partial update.
   */
  updateRuntimeMetadata(id: string, patch: McpRuntimeMetadataPatch): McpRuntimeMetadataUpdate | undefined {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const row = this.db.prepare('SELECT payload FROM mcp_servers WHERE id = ?').get(id)
      if (!row) {
        this.db.exec('ROLLBACK')
        return undefined
      }
      const parsed: unknown = JSON.parse(String(row.payload))
      if (!isRecord(parsed)) {
        this.db.exec('ROLLBACK')
        throw new Error('MCP_STORAGE')
      }
      const next: Record<string, unknown> = { ...parsed }
      if (patch.lastTestedAt !== undefined) next.lastTestedAt = patch.lastTestedAt
      if (patch.toolCount !== undefined) next.toolCount = patch.toolCount
      if (patch.oauthStatus !== undefined) next.oauthStatus = patch.oauthStatus
      if (patch.oauthTokenRef === null) delete next.oauthTokenRef
      else if (patch.oauthTokenRef !== undefined) next.oauthTokenRef = patch.oauthTokenRef
      if (patch.oauthClientCacheKey === null) delete next.oauthClientCacheKey
      else if (patch.oauthClientCacheKey !== undefined) next.oauthClientCacheKey = patch.oauthClientCacheKey
      const payload = JSON.stringify(next)
      if (payload === String(row.payload)) {
        this.db.exec('ROLLBACK')
        return { version: this.version(), payload }
      }
      const statusChanged =
        next.oauthStatus !== parsed.oauthStatus ||
        next.oauthTokenRef !== parsed.oauthTokenRef ||
        next.oauthClientCacheKey !== parsed.oauthClientCacheKey
      this.db.prepare('UPDATE mcp_servers SET payload = ? WHERE id = ?').run(payload, id)
      if (statusChanged)
        this.db.prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'mcp' AND key = 'host'").run()
      const version = this.version()
      this.db.exec('COMMIT')
      return { version, payload }
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  readOAuthClient(cacheKey: string): string | undefined {
    const row = this.db.prepare('SELECT payload FROM mcp_oauth_clients WHERE cache_key = ?').get(cacheKey)
    return row ? String(row.payload) : undefined
  }

  saveOAuthClient(cacheKey: string, payload: string): void {
    this.db
      .prepare(
        'INSERT INTO mcp_oauth_clients(cache_key, payload) VALUES (?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload',
      )
      .run(cacheKey, payload)
  }

  removeOAuthClient(cacheKey: string): void {
    this.db.prepare('DELETE FROM mcp_oauth_clients WHERE cache_key = ?').run(cacheKey)
  }

  oauthClientPayloads(): readonly string[] {
    return this.db
      .prepare('SELECT payload FROM mcp_oauth_clients')
      .all()
      .map(row => String(row.payload))
  }
}
