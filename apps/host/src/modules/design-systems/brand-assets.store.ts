import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { BrandAsset } from '@deckagent/design'

const ASSET_ID = /^ba-[0-9a-f]{64}$/

/**
 * Keeps the bytes of the logo and font files of the design systems in `web.sqlite`. The ID is the SHA-256 of the
 * bytes, so the same file has one row. At each start the Host deletes the rows that no design system and no deck uses
 * (FR-098.d), so a deck that used a deleted design system keeps its logo and fonts (FR-106).
 */
export class SqliteBrandAssetStore {
  constructor(private readonly db: DatabaseSync) {}

  /** Keeps the bytes and gives their ID: `ba-` and the hex SHA-256. */
  put(bytes: Uint8Array, mediaType: BrandAsset['mediaType']): string {
    const id = `ba-${createHash('sha256').update(bytes).digest('hex')}`
    this.db
      .prepare('INSERT OR IGNORE INTO brand_assets (id, media_type, bytes) VALUES (?, ?, ?)')
      .run(id, mediaType, bytes)
    return id
  }

  read(id: string): { readonly mediaType: string; readonly bytes: Uint8Array } | undefined {
    if (!ASSET_ID.test(id)) return undefined
    const row = this.db.prepare('SELECT media_type, bytes FROM brand_assets WHERE id = ?').get(id)
    if (!row || !(row.bytes instanceof Uint8Array)) return undefined
    return { mediaType: String(row.media_type), bytes: row.bytes }
  }

  /** Deletes each row whose ID is not in `used`, and gives the count of deleted rows. */
  deleteUnused(used: ReadonlySet<string>): number {
    const ids = this.db
      .prepare('SELECT id FROM brand_assets')
      .all()
      .map(row => String(row.id))
    const unused = ids.filter(id => !used.has(id))
    const remove = this.db.prepare('DELETE FROM brand_assets WHERE id = ?')
    for (const id of unused) remove.run(id)
    return unused.length
  }
}
