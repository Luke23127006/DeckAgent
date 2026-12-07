import type { DatabaseSync } from 'node:sqlite'
import {
  builtInDesignCatalog,
  type DesignSnapshot,
  DesignError,
  decodeDesignSnapshot,
  resolveDesign,
  type ThemeValues,
} from '@deckagent/design'
import type { BriefRecord } from './brief-contracts.ts'
import type { DesignChangeInput, DesignChangeResult, ReplacedThemeValue } from './deck-contracts.ts'
import { type EditingHost, loadSlideArtifact, rebuildSlideArtifact } from './deck-editing.ts'
import { DeckError, isRecord, sha256Hex, validId } from './errors.ts'
import type { GenerationSnapshot } from './generation-contracts.ts'

type DesignCheck = DesignChangeResult['checked']

interface RebuiltSlide {
  readonly slideId: string
  readonly revision: number
  readonly artifactId: string
  readonly digest: string
  readonly manifest: string
}

const themeRoles = new Set(Object.keys(builtInDesignCatalog.designSystems[0]?.theme ?? {}))

function isThemeRole(value: unknown): value is keyof ThemeValues {
  return typeof value === 'string' && themeRoles.has(value)
}

function isThemeValue(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

export function currentDeckDesign(
  db: DatabaseSync,
  generation: GenerationSnapshot | null,
  sessionId: string,
): DesignSnapshot | undefined {
  const row = db.prepare('SELECT design FROM deck_designs WHERE session_id=?').get(sessionId)
  if (!row) return generation?.design
  try {
    return decodeDesignSnapshot(JSON.parse(String(row.design)))
  } catch {
    throw new DeckError('DECK_CORRUPT')
  }
}

function decodeReceipt(value: unknown): Omit<DesignChangeResult, 'deck'> {
  if (!isRecord(value) || !Array.isArray(value.replaced) || !isRecord(value.checked))
    throw new DeckError('DECK_CORRUPT')
  const replaced: ReplacedThemeValue[] = []
  for (const item of value.replaced) {
    if (!isRecord(item) || !isThemeRole(item.role) || !isThemeValue(item.from) || !isThemeValue(item.to))
      throw new DeckError('DECK_CORRUPT')
    replaced.push({ role: item.role, from: item.from, to: item.to })
  }
  const { slides, warnings } = value.checked
  if (!Number.isSafeInteger(slides) || !Array.isArray(warnings)) throw new DeckError('DECK_CORRUPT')
  const checkedWarnings: { slideId: string; codes: string[] }[] = []
  for (const item of warnings) {
    if (
      !isRecord(item) ||
      typeof item.slideId !== 'string' ||
      !Array.isArray(item.codes) ||
      !item.codes.every(code => typeof code === 'string')
    )
      throw new DeckError('DECK_CORRUPT')
    checkedWarnings.push({ slideId: item.slideId, codes: item.codes.map(String) })
  }
  return { replaced, checked: { slides: Number(slides), warnings: checkedWarnings } }
}

export class DeckDesignChanges {
  constructor(
    private readonly host: EditingHost,
    private readonly readBrief: (sessionId: string, briefId: string, version: number) => BriefRecord,
  ) {}

  changeDesignSystem(
    sessionId: string,
    input: DesignChangeInput,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<DesignChangeResult> {
    return this.host.asyncAccess(async () => {
      signal.throwIfAborted()
      this.validate(sessionId, input)
      const fingerprint = sha256Hex(JSON.stringify(['design-change', input.expectedVersion, input.designSystem]))
      const saved = this.host.access(() => this.readReceipt(sessionId, input.changeId, fingerprint))
      if (saved) return saved

      const state = this.host.access(() => this.loadState(sessionId, input))
      const replaced = this.host.access(() => this.replacedValues(sessionId, state.generation, state.saved, state.next))

      const rebuilt: RebuiltSlide[] = []
      const warnings: { slideId: string; codes: string[] }[] = []
      for (const slide of state.slides) {
        const loaded = this.host.access(() => loadSlideArtifact(this.host, sessionId, slide.slideId, slide.revision))
        if (loaded.descriptor.format !== 'html') throw new DeckError('DESIGN_CHANGE_UNAVAILABLE')
        const prepared = await rebuildSlideArtifact(this.host, loaded, loaded.document, state.next, signal)
        rebuilt.push({ slideId: slide.slideId, revision: slide.revision, ...prepared })
        const codes = [...new Set(prepared.layoutWarnings.map(warning => warning.code))]
        if (codes.length) warnings.push({ slideId: slide.slideId, codes })
      }
      const checked: DesignCheck = { slides: rebuilt.length, warnings }

      let fresh = false
      let committedVersion = input.expectedVersion
      this.host.access(() =>
        this.host.transaction(() => {
          signal.throwIfAborted()
          const again = this.host.db
            .prepare('SELECT fingerprint FROM publications WHERE session_id=? AND publication_id=?')
            .get(sessionId, input.changeId)
          if (again) {
            if (again.fingerprint !== fingerprint) throw new DeckError('DECK_PUBLICATION_CONFLICT')
            return
          }

          const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
          if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
          if (Number(deck.version) !== input.expectedVersion) throw new DeckError('DECK_STALE')

          for (const slide of rebuilt) {
            const row = this.host.db
              .prepare('SELECT revision FROM slides WHERE session_id=? AND slide_id=?')
              .get(sessionId, slide.slideId)
            if (!row || Number(row.revision) !== slide.revision) throw new DeckError('DECK_CONFLICT')
            const nextRevision = slide.revision + 1
            this.host.db
              .prepare('INSERT INTO revisions VALUES(?,?,?,?)')
              .run(sessionId, slide.slideId, nextRevision, '')
            this.host.db
              .prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)')
              .run(sessionId, slide.slideId, nextRevision, slide.artifactId, slide.digest, slide.manifest)
            this.host.db
              .prepare('UPDATE slides SET revision=? WHERE session_id=? AND slide_id=?')
              .run(nextRevision, sessionId, slide.slideId)
          }

          this.host.db
            .prepare(
              'INSERT INTO deck_designs VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET design=excluded.design',
            )
            .run(sessionId, JSON.stringify(state.next))
          const nextVersion = input.expectedVersion + 1
          this.host.db.prepare('UPDATE decks SET version=? WHERE session_id=?').run(nextVersion, sessionId)
          this.host.db
            .prepare('INSERT INTO publications VALUES(?,?,?,?)')
            .run(sessionId, input.changeId, fingerprint, JSON.stringify({ version: nextVersion, replaced, checked }))
          fresh = true
          committedVersion = nextVersion
        }),
      )

      if (!fresh) {
        const concurrent = this.host.access(() => this.readReceipt(sessionId, input.changeId, fingerprint))
        if (concurrent) return concurrent
      }
      this.host.notify(sessionId, committedVersion)
      return { deck: this.host.snapshot(sessionId), replaced, checked }
    })
  }

  private validate(sessionId: string, input: DesignChangeInput): void {
    if (!validId(sessionId)) throw new DeckError('DECK_INVALID_ID')
    if (
      !input ||
      !validId(input.changeId) ||
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 1 ||
      !isRecord(input.designSystem) ||
      typeof input.designSystem.id !== 'string' ||
      !/^[a-z0-9-]{1,100}$/.test(input.designSystem.id) ||
      !Number.isSafeInteger(input.designSystem.version) ||
      input.designSystem.version < 1
    )
      throw new DeckError('EDIT_INVALID')
  }

  private readReceipt(sessionId: string, changeId: string, fingerprint: string): DesignChangeResult | null {
    const row = this.host.db
      .prepare('SELECT fingerprint,receipt FROM publications WHERE session_id=? AND publication_id=?')
      .get(sessionId, changeId)
    if (!row) return null
    if (row.fingerprint !== fingerprint) throw new DeckError('DECK_PUBLICATION_CONFLICT')
    return { deck: this.host.snapshot(sessionId), ...decodeReceipt(JSON.parse(String(row.receipt))) }
  }

  private loadState(sessionId: string, input: DesignChangeInput) {
    const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
    if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
    if (Number(deck.version) !== input.expectedVersion) throw new DeckError('DECK_STALE')

    const generation = this.host.generations.get(sessionId)
    if (!generation || generation.state !== 'generated') throw new DeckError('DESIGN_CHANGE_UNAVAILABLE')
    const slides = this.host.db
      .prepare('SELECT slide_id,revision FROM slides WHERE session_id=? ORDER BY position')
      .all(sessionId)
      .map(row => ({ slideId: String(row.slide_id), revision: Number(row.revision) }))
    if (slides.some(slide => slide.revision === 0)) throw new DeckError('DESIGN_CHANGE_UNAVAILABLE')

    const current = currentDeckDesign(this.host.db, generation, sessionId)
    if (!current) throw new DeckError('DESIGN_CHANGE_UNAVAILABLE')
    if (
      current.designSystem.id === input.designSystem.id &&
      current.designSystem.version === input.designSystem.version
    )
      throw new DeckError('DESIGN_SYSTEM_UNCHANGED')

    let next: DesignSnapshot
    try {
      next = resolveDesign(
        { designSystem: input.designSystem, template: current.template },
        this.host.options.designCatalog?.() ?? builtInDesignCatalog,
      )
    } catch (error) {
      if (error instanceof DesignError)
        throw new DeckError(
          error.code === 'DESIGN_SYSTEM_NOT_FOUND' ? 'DESIGN_SYSTEM_NOT_FOUND' : 'DESIGN_CHANGE_UNAVAILABLE',
        )
      throw error
    }
    const saved = !!this.host.db.prepare('SELECT 1 FROM deck_designs WHERE session_id=?').get(sessionId)
    return { generation, slides, next, saved }
  }

  private replacedValues(
    sessionId: string,
    generation: GenerationSnapshot,
    saved: boolean,
    next: DesignSnapshot,
  ): readonly ReplacedThemeValue[] {
    if (saved) return []
    const overrides = this.readBrief(sessionId, generation.receipt.briefId, generation.receipt.briefVersion).draft
      .themeOverrides
    if (!overrides) return []
    const replaced: ReplacedThemeValue[] = []
    for (const role of Object.keys(next.theme).filter(isThemeRole)) {
      const from = overrides[role]
      if (from !== undefined && from !== next.theme[role]) replaced.push({ role, from, to: next.theme[role] })
    }
    return replaced
  }
}
