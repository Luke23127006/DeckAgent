import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { decodePricingDeck, type PricingDeck, type PricingSave } from '@deckagent/host-contracts'
import { DesignSystemError } from './design-systems.errors.ts'
import { ResourceMembers } from './resource-members.store.ts'
import { pricingPin } from './pricing-layout.ts'

function requestHash(request: PricingSave) {
  return createHash('sha256').update(JSON.stringify(request)).digest('hex')
}

export class SqlitePricingStore {
  private readonly members: ResourceMembers

  constructor(private readonly db: DatabaseSync) {
    this.members = new ResourceMembers(db)
    db.exec(`
 CREATE TABLE IF NOT EXISTS pricing_decks (
   design TEXT PRIMARY KEY REFERENCES design_systems(id) ON DELETE CASCADE,
   deck TEXT NOT NULL,
   last_request TEXT NOT NULL
 ) STRICT;
 CREATE TRIGGER IF NOT EXISTS remove_pricing_design AFTER DELETE ON design_systems BEGIN
   DELETE FROM pricing_decks WHERE design=OLD.id;
   DELETE FROM design_members WHERE design=OLD.id;
   DELETE FROM design_heads WHERE design=OLD.id;
 END;
 `)
  }

  read(design: string, designVersion: number): PricingDeck {
    const row = this.db.prepare('SELECT deck FROM pricing_decks WHERE design=?').get(design)
    if (!row) return { designVersion, version: 0, layout: 'cards', slides: [] }
    try {
      const deck = decodePricingDeck(JSON.parse(String(row.deck)))
      const current = this.members.get(design, this.members.head(design), 'pricing')
      const expected = pricingPin(deck.layout)
      if (
        !current ||
        current.digest !== expected.digest ||
        current.ref.id !== expected.ref.id ||
        current.ref.version !== expected.ref.version ||
        current.ref.origin !== 'local'
      )
        throw new Error('INVALID_PIN')
      return { ...deck, designVersion }
    } catch {
      throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
    }
  }

  save(design: string, request: PricingSave, deck: PricingDeck): PricingDeck {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const current = this.read(design, request.designVersion)
      const row = this.db.prepare('SELECT version FROM design_systems WHERE id=?').get(design)
      if (row?.version !== request.designVersion || current.version !== request.version)
        throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
      this.members.put(design, this.members.head(design), 'pricing', pricingPin(deck.layout))
      this.db
        .prepare(`INSERT INTO pricing_decks(design,deck,last_request) VALUES(?,?,?)
 ON CONFLICT(design) DO UPDATE SET deck=excluded.deck, last_request=excluded.last_request`)
        .run(design, JSON.stringify(deck), requestHash(request))
      this.db.exec('COMMIT')
      return deck
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  isRepeat(design: string, request: PricingSave): boolean {
    const last = this.db.prepare('SELECT last_request FROM pricing_decks WHERE design=?').get(design)?.last_request
    return last === requestHash(request) || last === JSON.stringify(request)
  }
}
