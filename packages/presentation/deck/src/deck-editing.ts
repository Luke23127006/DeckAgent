import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { DesignSnapshot } from '@deckagent/design'
import {
  applySlideEditOperations,
  decodeArtifactDescriptor,
  decodeEditableRegions,
  decodeLayoutWarnings,
  decodeSlideDocument,
  documentText,
  FormatError,
} from '@deckagent/presentation-document'
import type {
  ArtifactDescriptor,
  DeckEditOperation,
  EditableRegion,
  FormatAdapter,
  FormatAsset,
  FormatContext,
  LayoutWarning,
  SlideDocument,
  SlideNode,
} from '@deckagent/presentation-document'
import { ArtifactFileStore, parseJsonObject } from './artifact-fs.ts'
import { currentDeckDesign } from './deck-design-change.ts'
import type {
  DeckSnapshot,
  EditDeckInput,
  EditedDeckResult,
  EditedSlideResult,
  EditSlideInput,
  SlideContent,
} from './deck-contracts.ts'
import { DeckError, isRecord, sha256Hex, validId } from './errors.ts'
import type { DeckOptions } from './generation-contracts.ts'
import type { GenerationStorage } from './generation-store.ts'

export interface EditingHost {
  readonly db: DatabaseSync
  readonly files: ArtifactFileStore
  readonly formats: ReadonlyMap<string, FormatAdapter>
  readonly generations: GenerationStorage
  readonly options: DeckOptions
  snapshot(sessionId: string): DeckSnapshot
  content(sessionId: string, slideId: string, revision: number): SlideContent
  access<T>(operation: () => T): T
  asyncAccess<T>(operation: () => Promise<T>): Promise<T>
  transaction<T>(operation: () => T): T
  notify(sessionId: string, version: number): void
}

interface PreparedInsertSlide {
  readonly slideId: string
  readonly title: string
  readonly artifactId: string
  readonly digest: string
  readonly manifest: string
}

export function starterNodesForLayout(layoutIntent: string, title: string): readonly SlideNode[] {
  switch (layoutIntent) {
    case 'agenda':
      return [{ id: 'n1', kind: 'bullets', items: ['First part', 'Second part'] }]
    case 'cards':
    case 'table':
      return [
        {
          id: 'n1',
          kind: 'columns',
          columns: [{ bullets: ['Heading', 'Point', 'Point'] }, { bullets: ['Heading', 'Point', 'Point'] }],
        },
      ]
    case 'big-number':
      return [{ id: 'n1', kind: 'metrics', items: [{ value: '0', label: 'Key number' }] }]
    case 'timeline':
      return [
        {
          id: 'n1',
          kind: 'metrics',
          items: [
            { value: 'Step 1', label: 'Event' },
            { value: 'Step 2', label: 'Event' },
            { value: 'Step 3', label: 'Event' },
          ],
        },
      ]
    case 'quote':
      return [
        { id: 'n1', kind: 'lead', text: title },
        { id: 'n2', kind: 'source-note', text: 'Speaker' },
      ]
    case 'closing':
    case 'cover':
      return [{ id: 'n1', kind: 'subtitle', text: title }]
    case 'section':
      return [{ id: 'n1', kind: 'lead', text: title }]
    case 'two-column':
      return [{ id: 'n1', kind: 'columns', columns: [{ bullets: ['Left point'] }, { bullets: ['Right point'] }] }]
    case 'key-figures':
      return [{ id: 'n1', kind: 'metrics', items: [{ value: '0', label: 'Key metric' }] }]
    default:
      return [{ id: 'n1', kind: 'bullets', items: ['Key point'] }]
  }
}

function buildStarterSlideDocument(slideId: string, title: string, layoutIntent: string): SlideDocument {
  const nodes = starterNodesForLayout(layoutIntent, title)
  const draft: SlideDocument = {
    schemaVersion: 1,
    slideId,
    title,
    layoutIntent,
    nodes,
    provenance: [],
  }
  const provenance = documentText(draft).map(text => ({
    text,
    kind: 'wording' as const,
    origin: 'user' as const,
  }))
  return decodeSlideDocument({ ...draft, provenance })
}

function readManifestAssets(files: ArtifactFileStore, rawAssets: unknown): FormatAsset[] {
  if (!Array.isArray(rawAssets)) throw new DeckError('ARTIFACT_CORRUPT')
  const items: readonly unknown[] = rawAssets
  return items.map(asset => {
    if (!isRecord(asset) || !validId(asset.assetId) || typeof asset.digest !== 'string') {
      throw new DeckError('ARTIFACT_CORRUPT')
    }
    const bytes = files.read(`${asset.assetId}.png`, asset.digest, 256 * 1024)
    return { assetId: asset.assetId, bytes, byteSize: bytes.length }
  })
}

function readOptionalRegions(value: unknown): readonly EditableRegion[] | undefined {
  if (value === undefined) return undefined
  try {
    return decodeEditableRegions(value)
  } catch {
    throw new DeckError('ARTIFACT_CORRUPT')
  }
}

function readOptionalWarnings(value: unknown): readonly LayoutWarning[] | undefined {
  if (value === undefined) return undefined
  try {
    return decodeLayoutWarnings(value)
  } catch {
    throw new DeckError('ARTIFACT_CORRUPT')
  }
}

function resolveSlideDesign(manifest: Record<string, unknown>): DesignSnapshot {
  if (!isRecord(manifest.design)) throw new DeckError('ARTIFACT_CORRUPT')
  return manifest.design as unknown as DesignSnapshot
}

function resolveSlideDescriptor(manifest: Record<string, unknown>, formatFallback: string): ArtifactDescriptor {
  if (manifest.artifact !== undefined) return decodeArtifactDescriptor(manifest.artifact)
  const design = resolveSlideDesign(manifest)
  return decodeArtifactDescriptor({
    format: formatFallback,
    mediaType: 'text/html',
    extension: 'html',
    policyVersion: typeof manifest.policyVersion === 'string' ? manifest.policyVersion : 'b04-artifact-v1',
    template: design.template,
  })
}

export function loadSlideArtifact(host: EditingHost, sessionId: string, slideId: string, revision: number) {
  const artifactRow = host.db
    .prepare('SELECT * FROM artifact_revisions WHERE session_id=? AND slide_id=? AND revision=?')
    .get(sessionId, slideId, revision)
  if (!artifactRow) throw new DeckError('DECK_CONTENT_NOT_FOUND')

  const prevManifest = parseJsonObject(artifactRow.manifest)
  if (!prevManifest.document) throw new DeckError('EDIT_INVALID')
  const document = decodeSlideDocument(prevManifest.document)
  const design = resolveSlideDesign(prevManifest)
  const generation = host.generations.get(sessionId)
  const descriptor = resolveSlideDescriptor(prevManifest, generation?.format ?? 'html')
  const adapter = host.formats.get(descriptor.format)
  if (!adapter) throw new DeckError('FORMAT_UNAVAILABLE')

  return {
    artifactRow,
    prevManifest,
    document,
    design,
    descriptor,
    adapter,
  }
}

export async function rebuildSlideArtifact(
  host: EditingHost,
  loaded: ReturnType<typeof loadSlideArtifact>,
  nextDoc: SlideDocument,
  design: DesignSnapshot,
  signal: AbortSignal,
): Promise<{
  readonly artifactId: string
  readonly digest: string
  readonly manifest: string
  readonly layoutWarnings: readonly LayoutWarning[]
}> {
  const assets = readManifestAssets(host.files, loaded.prevManifest.assets)
  const context: FormatContext = {
    design,
    layoutId: nextDoc.layoutIntent,
    assets,
    document: nextDoc,
    editMode: 'user-edit',
    allowUserStyleOverrides: true,
    allowUserBoxOverrides: true,
  }

  const previousSource =
    typeof loaded.prevManifest.nativeSource === 'string'
      ? loaded.prevManifest.nativeSource
      : loaded.adapter.context(context).starter
  const nextSource = loaded.adapter.patch
    ? await loaded.adapter.patch(previousSource, context)
    : loaded.adapter.context(context).starter

  const built = await loaded.adapter.build(nextSource, context)
  const descriptor = decodeArtifactDescriptor(built.descriptor)
  const bytes = Buffer.from(built.bytes)
  signal.throwIfAborted()

  let regions: readonly EditableRegion[] = built.regions !== undefined ? decodeEditableRegions(built.regions) : []
  let layoutWarnings: readonly LayoutWarning[] =
    built.layoutWarnings !== undefined ? decodeLayoutWarnings(built.layoutWarnings) : []
  if (built.preview !== undefined) {
    if (!host.options.renderCheck) throw new DeckError('ARTIFACT_RENDERER_UNAVAILABLE')
    const check = await host.options.renderCheck(built.preview, documentText(nextDoc), signal, 'user-edit')
    if (check) {
      regions = decodeEditableRegions(check.regions)
      layoutWarnings = decodeLayoutWarnings(check.warnings)
    }
  }
  signal.throwIfAborted()

  const artifactId = `artifact-${randomUUID()}`
  host.files.write(`${artifactId}.${descriptor.extension}`, bytes)

  const { notes: _oldNotes, ...manifestBase } = loaded.prevManifest
  const nextManifest = JSON.stringify({
    ...manifestBase,
    design,
    policyVersion: descriptor.policyVersion,
    artifact: descriptor,
    document: nextDoc,
    nativeSource: nextSource,
    sourceDigest: sha256Hex(nextSource),
    layoutId: nextDoc.layoutIntent,
    provenance: nextDoc.provenance,
    regions,
    layoutWarnings,
    ...(nextDoc.notes !== undefined ? { notes: nextDoc.notes } : {}),
  })

  return {
    artifactId,
    digest: sha256Hex(bytes),
    manifest: nextManifest,
    layoutWarnings,
  }
}

/** Shared direct-editing revision pipeline for single-slide and deck-structure edits. */
export class DeckEditing {
  constructor(private readonly host: EditingHost) {}

  async editSlide(
    sessionId: string,
    slideId: string,
    input: EditSlideInput,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<EditedSlideResult> {
    return this.host.asyncAccess(async () => {
      signal.throwIfAborted()
      this.validateSlideEditInput(sessionId, slideId, input)

      const fingerprint = sha256Hex(
        JSON.stringify(['slide-edit', slideId, input.expectedVersion, input.expectedRevision, input.operations]),
      )

      const saved = this.readSlideEditReceipt(sessionId, slideId, input.editId, fingerprint)
      if (saved) return saved

      const loaded = this.host.access(() => this.loadSlideState(sessionId, slideId, input))
      const nextDoc = this.applySlideOperations(loaded.document, input.operations)

      const notesOnly = loaded.descriptor.format === 'html' && input.operations.every(op => op.kind === 'update-notes')
      const prepared = notesOnly
        ? this.prepareNotesOnlyArtifact(loaded, nextDoc)
        : await this.prepareRebuiltArtifact(loaded, nextDoc, signal)

      let fresh = false
      const committed = this.host.access(() =>
        this.host.transaction(() => {
          signal.throwIfAborted()
          const concurrent = this.readSlideEditReceipt(sessionId, slideId, input.editId, fingerprint)
          if (concurrent) return concurrent

          const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
          if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
          if (Number(deck.version) !== input.expectedVersion) throw new DeckError('DECK_STALE')

          const slide = this.host.db
            .prepare('SELECT revision FROM slides WHERE session_id=? AND slide_id=?')
            .get(sessionId, slideId)
          if (!slide) throw new DeckError('DECK_SLIDE_NOT_FOUND')
          if (Number(slide.revision) !== input.expectedRevision) throw new DeckError('DECK_CONFLICT')

          const nextVersion = input.expectedVersion + 1
          const nextRevision = input.expectedRevision + 1

          this.host.db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(sessionId, slideId, nextRevision, '')
          this.host.db
            .prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)')
            .run(sessionId, slideId, nextRevision, prepared.artifactId, prepared.digest, prepared.manifest)
          this.host.db
            .prepare('UPDATE slides SET revision=?, title=? WHERE session_id=? AND slide_id=?')
            .run(nextRevision, nextDoc.title, sessionId, slideId)
          this.host.db.prepare('UPDATE decks SET version=? WHERE session_id=?').run(nextVersion, sessionId)
          this.host.db
            .prepare('INSERT INTO publications VALUES(?,?,?,?)')
            .run(
              sessionId,
              input.editId,
              fingerprint,
              JSON.stringify({ version: nextVersion, slideId, revision: nextRevision }),
            )

          fresh = true
          return { version: nextVersion, slide: this.host.content(sessionId, slideId, nextRevision) }
        }),
      )

      if (fresh) this.host.notify(sessionId, committed.version)
      return committed
    })
  }

  async editDeck(
    sessionId: string,
    input: EditDeckInput,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<EditedDeckResult> {
    return this.host.asyncAccess(async () => {
      signal.throwIfAborted()
      this.validateDeckEditInput(sessionId, input)

      const fingerprint = sha256Hex(JSON.stringify(['deck-edit', input.expectedVersion, input.operations]))
      const saved = this.readDeckEditReceipt(sessionId, input.editId, fingerprint)
      if (saved) return saved

      const state = this.host.access(() => this.loadDeckEditState(sessionId, input.expectedVersion))
      const inserts = await this.prepareInsertedSlides(state, input.operations, signal)

      let fresh = false
      let committedVersion = input.expectedVersion
      this.host.access(() =>
        this.host.transaction(() => {
          signal.throwIfAborted()
          const concurrentRow = this.host.db
            .prepare('SELECT fingerprint FROM publications WHERE session_id=? AND publication_id=?')
            .get(sessionId, input.editId)
          if (concurrentRow) {
            if (concurrentRow.fingerprint !== fingerprint) throw new DeckError('DECK_PUBLICATION_CONFLICT')
            return
          }

          const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
          if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
          if (Number(deck.version) !== input.expectedVersion) throw new DeckError('DECK_STALE')

          const rows = this.host.db
            .prepare('SELECT slide_id FROM slides WHERE session_id=? ORDER BY position')
            .all(sessionId)
          const orderedIds = rows.map(row => String(row.slide_id))
          let insertCursor = 0

          for (const op of input.operations) {
            if (op.kind === 'reorder-slides') {
              if (op.slideIds.length !== orderedIds.length || new Set(op.slideIds).size !== orderedIds.length) {
                throw new DeckError('EDIT_INVALID')
              }
              const existing = new Set(orderedIds)
              if (op.slideIds.some(id => !existing.has(id))) throw new DeckError('DECK_SLIDE_NOT_FOUND')
              orderedIds.splice(0, orderedIds.length, ...op.slideIds)
            } else if (op.kind === 'delete-slide') {
              const index = orderedIds.indexOf(op.slideId)
              if (index === -1) throw new DeckError('DECK_SLIDE_NOT_FOUND')
              orderedIds.splice(index, 1)
              this.host.db
                .prepare('DELETE FROM artifact_revisions WHERE session_id=? AND slide_id=?')
                .run(sessionId, op.slideId)
              this.host.db.prepare('DELETE FROM revisions WHERE session_id=? AND slide_id=?').run(sessionId, op.slideId)
              this.host.db.prepare('DELETE FROM slides WHERE session_id=? AND slide_id=?').run(sessionId, op.slideId)
            } else if (op.kind === 'insert-slide') {
              const prepared = inserts[insertCursor++]
              if (!prepared) throw new DeckError('EDIT_INVALID')
              if (orderedIds.includes(prepared.slideId)) throw new DeckError('EDIT_INVALID')
              const index = op.index ?? orderedIds.length
              if (!Number.isSafeInteger(index) || index < 0 || index > orderedIds.length) {
                throw new DeckError('EDIT_INVALID')
              }
              const tempPosition = -(insertCursor + 100000)
              this.host.db
                .prepare('INSERT INTO slides VALUES(?,?,?,?,?)')
                .run(sessionId, prepared.slideId, prepared.title, tempPosition, 1)
              this.host.db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(sessionId, prepared.slideId, 1, '')
              this.host.db
                .prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?)')
                .run(sessionId, prepared.slideId, 1, prepared.artifactId, prepared.digest, prepared.manifest)
              orderedIds.splice(index, 0, prepared.slideId)
            }
          }

          this.host.db.prepare('UPDATE slides SET position=-(position + 10000) WHERE session_id=?').run(sessionId)
          for (const [position, slideId] of orderedIds.entries()) {
            this.host.db
              .prepare('UPDATE slides SET position=? WHERE session_id=? AND slide_id=?')
              .run(position, sessionId, slideId)
          }

          const nextVersion = input.expectedVersion + 1
          this.host.db.prepare('UPDATE decks SET version=? WHERE session_id=?').run(nextVersion, sessionId)
          this.host.db
            .prepare('INSERT INTO publications VALUES(?,?,?,?)')
            .run(sessionId, input.editId, fingerprint, JSON.stringify({ version: nextVersion }))

          fresh = true
          committedVersion = nextVersion
        }),
      )

      if (fresh) this.host.notify(sessionId, committedVersion)
      return { deck: this.host.snapshot(sessionId) }
    })
  }

  private validateSlideEditInput(sessionId: string, slideId: string, input: EditSlideInput): void {
    if (!validId(sessionId) || !validId(slideId)) throw new DeckError('DECK_INVALID_ID')
    if (
      !input ||
      !validId(input.editId) ||
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 1 ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      !Array.isArray(input.operations) ||
      input.operations.length === 0 ||
      input.operations.length > 50
    ) {
      throw new DeckError('EDIT_INVALID')
    }
  }

  private validateDeckEditInput(sessionId: string, input: EditDeckInput): void {
    if (!validId(sessionId)) throw new DeckError('DECK_INVALID_ID')
    if (
      !input ||
      !validId(input.editId) ||
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 1 ||
      !Array.isArray(input.operations) ||
      input.operations.length === 0 ||
      input.operations.length > 50
    ) {
      throw new DeckError('EDIT_INVALID')
    }
  }

  private readSlideEditReceipt(
    sessionId: string,
    slideId: string,
    editId: string,
    fingerprint: string,
  ): EditedSlideResult | null {
    const row = this.host.access(() =>
      this.host.db
        .prepare('SELECT fingerprint,receipt FROM publications WHERE session_id=? AND publication_id=?')
        .get(sessionId, editId),
    )
    if (!row) return null
    if (row.fingerprint !== fingerprint) throw new DeckError('DECK_PUBLICATION_CONFLICT')
    const saved: unknown = JSON.parse(String(row.receipt))
    if (
      !isRecord(saved) ||
      !Number.isSafeInteger(saved.version) ||
      !Number.isSafeInteger(saved.revision) ||
      saved.slideId !== slideId
    ) {
      throw new DeckError('DECK_CORRUPT')
    }
    return {
      version: Number(saved.version),
      slide: this.host.content(sessionId, slideId, Number(saved.revision)),
    }
  }

  private readDeckEditReceipt(sessionId: string, editId: string, fingerprint: string): EditedDeckResult | null {
    const row = this.host.access(() =>
      this.host.db
        .prepare('SELECT fingerprint,receipt FROM publications WHERE session_id=? AND publication_id=?')
        .get(sessionId, editId),
    )
    if (!row) return null
    if (row.fingerprint !== fingerprint) throw new DeckError('DECK_PUBLICATION_CONFLICT')
    return { deck: this.host.snapshot(sessionId) }
  }

  private loadSlideState(sessionId: string, slideId: string, input: EditSlideInput) {
    const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
    if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
    if (Number(deck.version) !== input.expectedVersion) throw new DeckError('DECK_STALE')

    const slide = this.host.db
      .prepare('SELECT revision FROM slides WHERE session_id=? AND slide_id=?')
      .get(sessionId, slideId)
    if (!slide) throw new DeckError('DECK_SLIDE_NOT_FOUND')
    if (Number(slide.revision) !== input.expectedRevision) throw new DeckError('DECK_CONFLICT')

    return loadSlideArtifact(this.host, sessionId, slideId, input.expectedRevision)
  }

  private applySlideOperations(document: SlideDocument, operations: EditSlideInput['operations']): SlideDocument {
    try {
      return applySlideEditOperations(document, operations)
    } catch (error) {
      if (error instanceof FormatError) throw new DeckError('EDIT_INVALID', error.issues)
      throw error
    }
  }

  private prepareNotesOnlyArtifact(
    loaded: ReturnType<typeof loadSlideArtifact>,
    nextDoc: SlideDocument,
  ): { readonly artifactId: string; readonly digest: string; readonly manifest: string } {
    const prevBytes = this.host.files.read(
      `${String(loaded.artifactRow.artifact_id)}.${loaded.descriptor.extension}`,
      String(loaded.artifactRow.digest),
      2 * 1024 * 1024,
    )
    const artifactId = `artifact-${randomUUID()}`
    this.host.files.write(`${artifactId}.${loaded.descriptor.extension}`, prevBytes)

    const regions = readOptionalRegions(loaded.prevManifest.regions)
    const layoutWarnings = readOptionalWarnings(loaded.prevManifest.layoutWarnings)
    const { notes: _oldNotes, ...manifestBase } = loaded.prevManifest
    const nextManifest = JSON.stringify({
      ...manifestBase,
      document: nextDoc,
      provenance: nextDoc.provenance,
      ...(regions ? { regions } : {}),
      ...(layoutWarnings ? { layoutWarnings } : {}),
      ...(nextDoc.notes !== undefined ? { notes: nextDoc.notes } : {}),
    })

    return {
      artifactId,
      digest: sha256Hex(prevBytes),
      manifest: nextManifest,
    }
  }

  private async prepareRebuiltArtifact(
    loaded: ReturnType<typeof loadSlideArtifact>,
    nextDoc: SlideDocument,
    signal: AbortSignal,
  ): Promise<{ readonly artifactId: string; readonly digest: string; readonly manifest: string }> {
    return rebuildSlideArtifact(this.host, loaded, nextDoc, loaded.design, signal)
  }

  private loadDeckEditState(sessionId: string, expectedVersion: number) {
    const deck = this.host.db.prepare('SELECT version FROM decks WHERE session_id=?').get(sessionId)
    if (!deck) throw new DeckError('DECK_NOT_CONFIRMED')
    if (Number(deck.version) !== expectedVersion) throw new DeckError('DECK_STALE')

    const generation = this.host.generations.get(sessionId)
    let design: DesignSnapshot | undefined = currentDeckDesign(this.host.db, generation, sessionId)
    let formatId: string = generation?.format ?? 'html'

    if (!design) {
      const sample = this.host.db
        .prepare('SELECT manifest FROM artifact_revisions WHERE session_id=? LIMIT 1')
        .get(sessionId)
      if (sample) {
        const manifest = parseJsonObject(sample.manifest)
        design = resolveSlideDesign(manifest)
        formatId = resolveSlideDescriptor(manifest, formatId).format
      }
    }

    return { sessionId, design, formatId }
  }

  private async prepareInsertedSlides(
    state: ReturnType<DeckEditing['loadDeckEditState']>,
    operations: readonly DeckEditOperation[],
    signal: AbortSignal,
  ): Promise<PreparedInsertSlide[]> {
    const prepared: PreparedInsertSlide[] = []
    for (const op of operations) {
      if (op.kind !== 'insert-slide') continue
      if (!state.design) throw new DeckError('EDIT_INVALID')
      const adapter = this.host.formats.get(state.formatId)
      if (!adapter) throw new DeckError('FORMAT_UNAVAILABLE')

      const slideId = op.slideId ?? `slide-${randomUUID().slice(0, 8)}`
      if (!validId(slideId)) throw new DeckError('EDIT_INVALID')

      const doc = buildStarterSlideDocument(slideId, op.title, op.layoutIntent)
      const context: FormatContext = {
        design: state.design,
        layoutId: doc.layoutIntent,
        assets: [],
        document: doc,
        editMode: 'user-edit',
      }
      const source = adapter.context(context).starter
      const built = await adapter.build(source, context)
      const descriptor = decodeArtifactDescriptor(built.descriptor)
      const bytes = Buffer.from(built.bytes)
      signal.throwIfAborted()

      let regions: readonly EditableRegion[] = built.regions !== undefined ? decodeEditableRegions(built.regions) : []
      let layoutWarnings: readonly LayoutWarning[] =
        built.layoutWarnings !== undefined ? decodeLayoutWarnings(built.layoutWarnings) : []
      if (built.preview !== undefined) {
        if (!this.host.options.renderCheck) throw new DeckError('ARTIFACT_RENDERER_UNAVAILABLE')
        const check = await this.host.options.renderCheck(built.preview, documentText(doc), signal, 'user-edit')
        if (check) {
          regions = decodeEditableRegions(check.regions)
          layoutWarnings = decodeLayoutWarnings(check.warnings)
        }
      }
      signal.throwIfAborted()

      const artifactId = `artifact-${randomUUID()}`
      this.host.files.write(`${artifactId}.${descriptor.extension}`, bytes)
      const manifest = JSON.stringify({
        policyVersion: descriptor.policyVersion,
        artifact: descriptor,
        document: doc,
        nativeSource: source,
        sourceDigest: sha256Hex(source),
        assets: [],
        design: state.design,
        layoutId: doc.layoutIntent,
        sourceRefs: [],
        provenance: doc.provenance,
        imageOmissions: [],
        regions,
        layoutWarnings,
      })

      prepared.push({
        slideId,
        title: doc.title,
        artifactId,
        digest: sha256Hex(bytes),
        manifest,
      })
    }
    return prepared
  }
}
