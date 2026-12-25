import type { DatabaseSync } from 'node:sqlite'
import { DesignSystemError } from './design-systems.errors.ts'

export interface DesignSystemRow {
  readonly id: string
  readonly version: number
  readonly name: string
  readonly payload: string
  readonly savedAt: string
}

/** Durable SQLite store for the custom design systems in `web.sqlite`. It keeps only the latest version of each one. */
export class SqliteDesignSystemStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly onChanged?: (version: number) => void,
  ) {}

  report(id: string) {
    const row = this.db
      .prepare(`SELECT i.report FROM design_systems d
      LEFT JOIN design_system_imports i ON i.design_id=d.id WHERE d.id=?`)
      .get(id)
    if (!row) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
    return row.report === null ? null : String(row.report)
  }

  version(): number {
    const row = this.db
      .prepare("SELECT version FROM change_versions WHERE topic = 'design-systems' AND key = 'host'")
      .get()
    return row ? Number(row.version) : 0
  }

  rows(): readonly DesignSystemRow[] {
    return this.db
      .prepare('SELECT id, version, name, payload, saved_at FROM design_systems ORDER BY name COLLATE NOCASE, id')
      .all()
      .map(row => ({
        id: String(row.id),
        version: Number(row.version),
        name: String(row.name),
        payload: String(row.payload),
        savedAt: String(row.saved_at),
      }))
  }

  /**
   * Saves a new custom design system (`previousVersion: null`, version 1) or the next version of one that exists.
   * Returns the new list version.
   */
  saveDesignSystem(input: {
    readonly id: string
    readonly name: string
    readonly payload: string
    readonly expectedVersion: number
    readonly previousVersion: number | null
    readonly report?: string | null
  }): number {
    this.db.exec('BEGIN IMMEDIATE')
    let version: number
    try {
      if (this.version() !== input.expectedVersion) throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
      const savedAt = new Date().toISOString()
      if (input.previousVersion === null) {
        this.db
          .prepare('INSERT INTO design_systems (id, version, name, payload, saved_at) VALUES (?, 1, ?, ?, ?)')
          .run(input.id, input.name, input.payload, savedAt)
      } else {
        const row = this.db.prepare('SELECT version FROM design_systems WHERE id = ?').get(input.id)
        if (!row) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
        if (Number(row.version) !== input.previousVersion) throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
        this.db
          .prepare('UPDATE design_systems SET version = ?, payload = ?, saved_at = ? WHERE id = ? AND version = ?')
          .run(input.previousVersion + 1, input.payload, savedAt, input.id, input.previousVersion)
      }
      if (input.report) {
        this.db
          .prepare(`INSERT INTO design_system_imports(design_id,report) VALUES(?,?)
          ON CONFLICT(design_id) DO UPDATE SET report=excluded.report`)
          .run(input.id, input.report)
      } else this.db.prepare('DELETE FROM design_system_imports WHERE design_id=?').run(input.id)
      this.db
        .prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'design-systems' AND key = 'host'")
        .run()
      version = this.version()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    this.onChanged?.(version)
    return version
  }

  deleteDesignSystem(id: string, expectedVersion: number): number {
    this.db.exec('BEGIN IMMEDIATE')
    let version: number
    try {
      if (this.version() !== expectedVersion) throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
      if (!this.db.prepare('SELECT 1 FROM design_systems WHERE id = ?').get(id))
        throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
      this.db.prepare('DELETE FROM design_system_imports WHERE design_id=?').run(id)
      this.db.prepare('DELETE FROM design_systems WHERE id = ?').run(id)
      this.db
        .prepare("UPDATE change_versions SET version = version + 1 WHERE topic = 'design-systems' AND key = 'host'")
        .run()
      version = this.version()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    this.onChanged?.(version)
    return version
  }
}
