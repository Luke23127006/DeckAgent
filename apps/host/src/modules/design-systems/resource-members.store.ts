import type { DatabaseSync } from 'node:sqlite'
import type { SavedChange } from './resource-apply.ts'
import type { Pin } from './resource-graph.ts'
import { decodePin } from './resource-index-validation.ts'

export class SqliteResourceMembersStore {
  private readonly db: DatabaseSync

  constructor(db: DatabaseSync) {
    this.db = db
    db.exec(`
      CREATE TABLE IF NOT EXISTS applied_changes (
        id TEXT PRIMARY KEY, body TEXT NOT NULL, revision INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS design_heads (
        design TEXT PRIMARY KEY, revision INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS design_members (
        design TEXT NOT NULL, revision INTEGER NOT NULL, role TEXT NOT NULL, pin TEXT NOT NULL,
        PRIMARY KEY(design,revision,role)
      ) STRICT;
    `)
  }

  head(design: string): number {
    const row = this.db.prepare('SELECT revision FROM design_heads WHERE design=?').get(design)
    return Number(row?.revision ?? 0)
  }

  get(design: string, revision: number, role: string): Pin | null {
    const row = this.db
      .prepare('SELECT pin FROM design_members WHERE design=? AND revision=? AND role=?')
      .get(design, revision, role)
    if (!row) return null
    try {
      return decodePin(JSON.parse(String(row.pin)))
    } catch {
      throw new Error('INVALID_PIN')
    }
  }

  put(design: string, expected: number, role: string, pin: Pin): number {
    return this.transaction(() => this.assign(design, expected, role, decodePin(pin)))
  }

  apply(change: SavedChange): number {
    const { id, sessionId, slideId, revision, design, expected, role, kind } = change
    if (
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      !['use', 'style', 'content'].includes(kind) ||
      [id, sessionId, slideId, design, role].some(value => !value.trim())
    )
      throw new Error('CHANGE_CONFLICT')
    const pin = decodePin(change.pin)
    const { origin, id: resourceId, version } = pin.ref
    const body = JSON.stringify([
      id,
      sessionId,
      slideId,
      revision,
      design,
      expected,
      role,
      kind,
      origin,
      resourceId,
      version,
      pin.digest,
    ])
    return this.transaction(() => {
      const receipt = this.db.prepare('SELECT body,revision FROM applied_changes WHERE id=?').get(id)
      if (receipt) {
        if (receipt.body !== body) throw new Error('CHANGE_CONFLICT')
        return Number(receipt.revision)
      }
      if (kind === 'style' && origin !== 'local') throw new Error('PRIVATE_PIN_REQUIRED')
      const result = kind === 'content' ? this.head(design) : this.assign(design, expected, role, pin)
      if (kind === 'content' && result !== expected) throw new Error('STALE_DESIGN')
      this.db.prepare('INSERT INTO applied_changes(id,body,revision) VALUES(?,?,?)').run(id, body, result)
      return result
    })
  }

  private transaction(write: () => number): number {
    // A pricing slide and its membership share the caller's transaction.
    if (this.db.isTransaction) return write()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private assign(design: string, expected: number, role: string, pin: Pin): number {
    if (this.head(design) !== expected) throw new Error('STALE_DESIGN')
    const body = JSON.stringify(pin)
    if (JSON.stringify(this.get(design, expected, role)) === body) return expected
    const next = expected + 1
    this.db
      .prepare(`INSERT INTO design_members(design,revision,role,pin)
        SELECT design,?,role,pin FROM design_members WHERE design=? AND revision=? AND role<>?`)
      .run(next, design, expected, role)
    this.db
      .prepare('INSERT INTO design_members(design,revision,role,pin) VALUES(?,?,?,?)')
      .run(design, next, role, body)
    this.db
      .prepare(`INSERT INTO design_heads(design,revision) VALUES(?,?)
        ON CONFLICT(design) DO UPDATE SET revision=excluded.revision`)
      .run(design, next)
    return next
  }
}

export { SqliteResourceMembersStore as ResourceMembers }
