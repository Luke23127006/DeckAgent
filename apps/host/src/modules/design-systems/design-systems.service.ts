import { randomUUID } from 'node:crypto'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  DesignError,
  normalizeDesignSystemName,
  sameDesignSystemName,
  type DesignCatalog,
} from '@deckagent/design'
import type {
  DesignSystemList,
  DesignSystemProposal,
  DesignSystemSaveResult,
  DesignSystemView,
  LogoPlacement,
} from '@deckagent/host-contracts'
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
    // A view names its fields: the slide layout of a design system is not in the view (BR-017.V10).
    const designSystems: DesignSystemView[] = this.catalog().designSystems.map(item => ({
      id: item.id,
      version: item.version,
      name: item.name,
      theme: item.theme,
      rules: item.rules,
      brandAssets: item.brandAssets,
      frame: item.frame ?? [],
      ...(item.deckKind !== undefined ? { deckKind: item.deckKind } : {}),
      origin: isBuiltIn(item.id) ? 'built-in' : 'custom',
      savedAt: isBuiltIn(item.id) ? null : (savedAt.get(item.id) ?? null),
    }))
    return { version: this.store.version(), designSystems }
  }

  /** Saves a proposal as a new custom design system, or as the next version of the custom design system it changes. */
  save(
    proposal: DesignSystemProposal,
    name: string | null,
    expectedVersion: number,
    logoPlacement: LogoPlacement | null,
  ): DesignSystemSaveResult {
    if (proposal.conflicts.length > 0) throw new DesignSystemError('DESIGN_PROPOSAL_CONFLICT')
    const brandAssets = proposal.brandAssets.map(asset =>
      asset.kind === 'logo' && logoPlacement ? { ...asset, placement: logoPlacement } : asset,
    )
    if (brandAssets.some(asset => asset.kind === 'logo' && !asset.placement))
      throw new DesignSystemError('DESIGN_LOGO_PLACEMENT_MISSING')
    const payload = JSON.stringify({
      theme: proposal.theme,
      rules: proposal.rules,
      brandAssets,
      ...(proposal.frame.length > 0 ? { frame: proposal.frame } : {}),
      ...(proposal.slideLayout ? { slideLayout: proposal.slideLayout } : {}),
      ...(proposal.deckKind !== null ? { deckKind: proposal.deckKind } : {}),
      ...(proposal.preferredLayouts.length > 0 ? { preferredLayouts: proposal.preferredLayouts } : {}),
    })
    if (proposal.target) {
      if (name !== null) throw new DesignSystemError('DESIGN_SYSTEM_NAME_INVALID')
      const { id, version } = proposal.target
      this.store.saveDesignSystem({
        id,
        name: proposal.target.name,
        payload,
        expectedVersion,
        previousVersion: version,
      })
      return { saved: { id, version: version + 1 }, list: this.list() }
    }
    const savedName = savedNameOf(name)
    const holder = this.catalog().designSystems.find(item => sameDesignSystemName(item.name, savedName))
    if (holder) throw new DesignSystemError('DESIGN_SYSTEM_NAME_TAKEN', { designSystemId: holder.id })
    const id = `ds-${randomUUID()}`
    this.store.saveDesignSystem({ id, name: savedName, payload, expectedVersion, previousVersion: null })
    return { saved: { id, version: 1 }, list: this.list() }
  }

  deleteDesignSystem(id: string, expectedVersion: number): DesignSystemList {
    if (isBuiltIn(id)) throw new DesignSystemError('DESIGN_SYSTEM_BUILT_IN')
    this.store.deleteDesignSystem(id, expectedVersion)
    return this.list()
  }
}

function savedNameOf(name: string | null): string {
  try {
    return normalizeDesignSystemName(name)
  } catch (error) {
    if (error instanceof DesignError) throw new DesignSystemError('DESIGN_SYSTEM_NAME_INVALID')
    throw error
  }
}

function isBuiltIn(id: string): boolean {
  return builtInDesignCatalog.designSystems.some(item => item.id === id)
}
