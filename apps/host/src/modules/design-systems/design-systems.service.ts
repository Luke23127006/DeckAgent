import { randomUUID } from 'node:crypto'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  DesignError,
  normalizeDesignSystemName,
  sameDesignSystemName,
  type DesignCatalog,
} from '@deckagent/design'
import { decodeDesignReport } from '@deckagent/host-contracts'
import type {
  DesignImportReport,
  DesignSystemList,
  DesignSystemProposal,
  DesignSystemSaveResult,
  DesignSystemView,
  LogoPlacement,
} from '@deckagent/host-contracts'
import { draftDefinition, draftPreview, placeLogo, type DraftFields } from './design-draft.ts'
import { checkFinal } from './design-review.ts'
import { DesignSystemError } from './design-systems.errors.ts'
import type { SqliteDesignSystemStore } from './design-systems.store.ts'

/** Owns the catalog of built-in and custom design systems. Each call reads the store again, because the user can change it at any time. */
export class DesignSystemService {
  constructor(private readonly store: SqliteDesignSystemStore) {}

  version(): number {
    return this.store.version()
  }

  catalog(): DesignCatalog {
    return this.readCatalog().catalog
  }

  list(): DesignSystemList {
    const savedAt = new Map(this.store.rows().map(row => [row.id, row.savedAt]))
    const designSystems: DesignSystemView[] = this.catalog().designSystems.map(item => ({
      id: item.id,
      version: item.version,
      name: item.name,
      theme: item.theme,
      rules: item.rules,
      brandAssets: item.brandAssets,
      frame: item.frame ?? [],
      ...(item.slideLayout ? { slideLayout: item.slideLayout } : {}),
      ...(item.profile ? { profile: item.profile } : {}),
      origin: isBuiltIn(item.id) ? 'built-in' : 'custom',
      savedAt: isBuiltIn(item.id) ? null : (savedAt.get(item.id) ?? null),
      // A custom item passed the checks of the read, so its snapshot is valid. The catalog does not keep the preview.
      ...(isBuiltIn(item.id)
        ? {}
        : {
            preview: draftPreview({
              theme: item.theme,
              rules: item.rules,
              brandAssets: item.brandAssets,
              frame: item.frame ?? [],
              slideLayout: item.slideLayout ?? null,
              ...(item.profile ? { profile: item.profile } : {}),
            }),
          }),
    }))
    return { version: this.store.version(), designSystems }
  }

  report(id: string): DesignImportReport | null {
    const { reports } = this.readCatalog()
    if (!reports.has(id)) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
    return reports.get(id) ?? null
  }

  quickStart(name: string, expectedVersion: number): DesignSystemSaveResult {
    const neutral = builtInDesignCatalog.designSystems.find(item => item.id === 'deckagent-neutral')
    if (!neutral) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
    return this.create(
      this.availableName(name),
      expectedVersion,
      JSON.stringify({ theme: neutral.theme, rules: neutral.rules, brandAssets: [] }),
    )
  }

  /** Saves a proposal as a new custom design system, or as the next version of the custom design system it changes. */
  save(
    proposal: DesignSystemProposal,
    name: string | null,
    expectedVersion: number,
    logoPlacement: LogoPlacement | null,
  ): DesignSystemSaveResult {
    const newName = proposal.target ? null : this.availableName(name)
    // The final placement comes first, so the checks see the exact data of the write.
    const placed = { ...proposal, ...placeLogo(proposal, logoPlacement) }
    const {
      theme: _theme,
      rules: _rules,
      brandAssets,
      frame: _frame,
      slideLayout: _layout,
      profile: _profile,
      preview: _preview,
      readFiles: _readFiles,
      linesAbove: _linesAbove,
      ...fields
    } = placed
    // The report stays outside the render snapshot.
    const metadata = decodeDesignReport(fields)
    // A blocker, a conflict or an open question of the exact data blocks the save before any write (FR-171).
    if (checkFinal(placed, metadata).length > 0) throw new DesignSystemError('DESIGN_PROPOSAL_CONFLICT')
    if (brandAssets.some(asset => asset.kind === 'logo' && !asset.placement))
      throw new DesignSystemError('DESIGN_LOGO_PLACEMENT_MISSING')
    const report = JSON.stringify(metadata)
    const payload = JSON.stringify(draftDefinition(placed))
    if (proposal.target) {
      if (name !== null) throw new DesignSystemError('DESIGN_SYSTEM_NAME_INVALID')
      const { id, version } = proposal.target
      this.store.saveDesignSystem({
        id,
        name: proposal.target.name,
        payload,
        expectedVersion,
        previousVersion: version,
        report,
      })
      return { saved: { id, version: version + 1 }, list: this.list() }
    }
    if (!newName) throw new DesignSystemError('DESIGN_SYSTEM_NAME_INVALID')
    return this.create(newName, expectedVersion, payload, report)
  }

  /**
   * The catalog and the report of each custom design system, read again from the store (FR-097, FR-168, FR-171).
   * Each saved definition and its report must pass the checks of a save together. The Host does not open the source
   * files and does not change a row. A row without a report is a quick start or an old design, so only its
   * definition is checked.
   */
  private readCatalog(): { catalog: DesignCatalog; reports: Map<string, DesignImportReport | null> } {
    const rows = this.store.rows()
    const raw = new Map<string, string | null>()
    let catalog: DesignCatalog
    try {
      catalog = createDesignCatalog(
        rows.map(row => {
          const payload: unknown = JSON.parse(row.payload)
          if (typeof payload !== 'object' || payload === null || Array.isArray(payload))
            throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
          return { ...payload, id: row.id, version: row.version, name: row.name }
        }),
      )
      for (const row of rows) raw.set(row.id, this.store.report(row.id))
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof DesignError)
        throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
      throw error
    }
    const reports = new Map<string, DesignImportReport | null>()
    for (const item of catalog.designSystems) {
      if (isBuiltIn(item.id)) continue
      const text = raw.get(item.id) ?? null
      let report: DesignImportReport | null
      try {
        report = decodeDesignReport(text === null ? null : JSON.parse(text))
      } catch {
        throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
      }
      const draft: DraftFields = {
        theme: item.theme,
        rules: item.rules,
        brandAssets: item.brandAssets,
        frame: item.frame ?? [],
        slideLayout: item.slideLayout ?? null,
        ...(item.profile ? { profile: item.profile } : {}),
      }
      if (checkFinal(draft, report).length > 0 || (report && !placedLogo(draft, report)))
        throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
      reports.set(item.id, report)
    }
    return { catalog, reports }
  }

  private availableName(name: string | null) {
    const savedName = savedNameOf(name)
    const holder = this.catalog().designSystems.find(item => sameDesignSystemName(item.name, savedName))
    if (holder) throw new DesignSystemError('DESIGN_SYSTEM_NAME_TAKEN', { designSystemId: holder.id })
    return savedName
  }

  private create(
    savedName: string,
    expectedVersion: number,
    payload: string,
    report: string | null = null,
  ): DesignSystemSaveResult {
    const id = `ds-${randomUUID()}`
    this.store.saveDesignSystem({
      id,
      name: savedName,
      payload,
      expectedVersion,
      previousVersion: null,
      report,
    })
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

/**
 * True when each logo of a design with a report has a placement, and the placement source agrees with the assets: a
 * source when a logo is placed, and a file citation exactly for the source `file`.
 */
function placedLogo(draft: DraftFields, report: DesignImportReport) {
  const logos = draft.brandAssets.filter(asset => asset.kind === 'logo')
  return (
    logos.every(asset => asset.placement !== undefined) &&
    (report.logoPlacementFrom !== null) === logos.length > 0 &&
    (report.logoPlacementFile !== null) === (report.logoPlacementFrom === 'file')
  )
}
