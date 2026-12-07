import { builtInDesignCatalog, createDesignCatalog, DesignError, type DesignCatalog } from '@deckagent/design'
import type { DesignSystemList, DesignSystemView } from '@deckagent/host-contracts'
import { DesignSystemError } from './design-systems.errors.ts'
import type { SqliteDesignSystemStore } from './design-systems.store.ts'

/** Owns the catalog of built-in and custom design systems. Each call reads the store again, because the user can change it at any time. */
export class DesignSystemService {
  constructor(private readonly store: SqliteDesignSystemStore) {}

  version(): number {
    return this.store.version()
  }

  catalog(): DesignCatalog {
    try {
      return createDesignCatalog(
        this.store.rows().map(row => {
          const payload: unknown = JSON.parse(row.payload)
          if (typeof payload !== 'object' || payload === null || Array.isArray(payload))
            throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
          return { ...payload, id: row.id, version: row.version, name: row.name }
        }),
      )
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof DesignError)
        throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
      throw error
    }
  }

  list(): DesignSystemList {
    const savedAt = new Map(this.store.rows().map(row => [row.id, row.savedAt]))
    const designSystems: DesignSystemView[] = this.catalog().designSystems.map(item => ({
      ...item,
      origin: isBuiltIn(item.id) ? 'built-in' : 'custom',
      savedAt: isBuiltIn(item.id) ? null : (savedAt.get(item.id) ?? null),
    }))
    return { version: this.store.version(), designSystems }
  }

  deleteDesignSystem(id: string, expectedVersion: number): DesignSystemList {
    if (isBuiltIn(id)) throw new DesignSystemError('DESIGN_SYSTEM_BUILT_IN')
    this.store.deleteDesignSystem(id, expectedVersion)
    return this.list()
  }
}

function isBuiltIn(id: string): boolean {
  return builtInDesignCatalog.designSystems.some(item => item.id === id)
}
