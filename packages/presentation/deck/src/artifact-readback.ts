import { existsSync, lstatSync, unlinkSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import type { DesignSnapshot } from '@deckagent/design'
import {
  decodeArtifactDescriptor,
  decodeEditableRegions,
  decodeLayoutWarnings,
  decodeSlideDocument,
  decodeSlidePreviewPayload,
} from '@deckagent/presentation-document'
import type {
  ArtifactDescriptor,
  EditableRegion,
  FormatAdapter,
  FormatEditCapabilities,
  LayoutWarning,
  SlideDocument,
  SlidePreviewPayload,
} from '@deckagent/presentation-document'
import { DeckError, isRecord, validId } from './errors.ts'
import type { ContentProvenance, ImageCredit } from './generation-contracts.ts'
import {
  ArtifactFileStore,
  isManagedArtifactName,
  isValidImageCredit,
  parseJsonObject,
  parsePreparedRecord,
  validateProvenance,
} from './artifact-fs.ts'

/** Reads published artifact metadata and bytes, and removes managed files that no row references. */
export class ArtifactReadback {
  constructor(
    private readonly db: DatabaseSync,
    private readonly files: ArtifactFileStore,
    private readonly formats: ReadonlyMap<string, FormatAdapter>,
  ) {}

  provenance(row: Record<string, unknown>): readonly ContentProvenance[] {
    const manifest = parseJsonObject(row.manifest)
    return manifest.provenance === undefined ? [] : validateProvenance(manifest.provenance)
  }

  notes(row: Record<string, unknown>): string | undefined {
    const manifest = parseJsonObject(row.manifest)
    const notes = manifest.notes
    if (notes === undefined) return undefined
    if (typeof notes !== 'string' || notes.length > 16000) throw new DeckError('ARTIFACT_CORRUPT')
    return notes
  }

  imageMetadata(row: Record<string, unknown>): {
    imageCredits: ImageCredit[]
    imageOmissions: string[]
  } {
    const manifest = parseJsonObject(row.manifest)
    const rawAssets = manifest.assets
    if (!Array.isArray(rawAssets)) throw new DeckError('ARTIFACT_CORRUPT')

    const assets: readonly unknown[] = rawAssets
    const imageCredits: ImageCredit[] = []
    for (const asset of assets) {
      if (!isRecord(asset) || asset.credit === undefined) continue
      if (!isValidImageCredit(asset.credit)) throw new DeckError('ARTIFACT_CORRUPT')
      imageCredits.push(asset.credit)
    }

    return { imageCredits, imageOmissions: this.imageOmissions(manifest.imageOmissions) }
  }

  private imageOmissions(value: unknown): string[] {
    if (value === undefined) return []
    if (!Array.isArray(value)) throw new DeckError('ARTIFACT_CORRUPT')
    const omissions: readonly unknown[] = value
    const result: string[] = []
    for (const omission of omissions) {
      if (typeof omission !== 'string') throw new DeckError('ARTIFACT_CORRUPT')
      result.push(omission)
    }
    return result
  }

  metadata(row: Record<string, unknown>): { document?: SlideDocument; artifact?: ArtifactDescriptor } {
    const manifest = parseJsonObject(row.manifest)
    const document = manifest.document ? decodeSlideDocument(manifest.document) : undefined
    const artifact = manifest.artifact ? decodeArtifactDescriptor(manifest.artifact) : undefined
    if (
      (document &&
        (artifact?.documentVersion !== document.schemaVersion ||
          (row.slide_id !== undefined && document.slideId !== row.slide_id))) ||
      (artifact?.documentVersion && !document)
    )
      throw new DeckError('ARTIFACT_CORRUPT')
    return { ...(document ? { document } : {}), ...(artifact ? { artifact } : {}) }
  }

  editMetadata(row: Record<string, unknown>): {
    regions?: readonly EditableRegion[]
    layoutWarnings?: readonly LayoutWarning[]
    capabilities?: FormatEditCapabilities
  } {
    const manifest = parseJsonObject(row.manifest)
    let regions: readonly EditableRegion[] | undefined
    let layoutWarnings: readonly LayoutWarning[] | undefined
    try {
      if (manifest.regions !== undefined) regions = decodeEditableRegions(manifest.regions)
      if (manifest.layoutWarnings !== undefined) layoutWarnings = decodeLayoutWarnings(manifest.layoutWarnings)
    } catch {
      throw new DeckError('ARTIFACT_CORRUPT')
    }

    const descriptor = this.metadata(row).artifact
    const format = this.formats.get(descriptor?.format ?? 'html')
    const capabilities =
      format?.capabilities && isRecord(manifest.design)
        ? format.capabilities(manifest.design as unknown as DesignSnapshot)
        : undefined

    return {
      ...(regions ? { regions } : {}),
      ...(layoutWarnings ? { layoutWarnings } : {}),
      ...(capabilities ? { capabilities } : {}),
    }
  }

  preview(row: Record<string, unknown>): { readonly html: string; readonly preview: SlidePreviewPayload } {
    const manifest = parseJsonObject(row.manifest)
    const rawAssets = manifest.assets
    if (!Array.isArray(rawAssets)) throw new DeckError('ARTIFACT_CORRUPT')

    const assets: readonly unknown[] = rawAssets
    const files = assets.map(asset => {
      if (!isRecord(asset) || !validId(asset.assetId) || typeof asset.digest !== 'string')
        throw new DeckError('ARTIFACT_CORRUPT')
      return { assetId: asset.assetId, bytes: this.files.read(`${asset.assetId}.png`, asset.digest, 256 * 1024) }
    })
    const formatAssets = files.map(a => ({ ...a, byteSize: a.bytes.length }))
    const metadata = this.metadata(row)
    const descriptor = metadata.artifact
    const bytes = this.files.read(
      `${String(row.artifact_id)}.${descriptor?.extension ?? 'html'}`,
      String(row.digest),
      2 * 1024 * 1024,
    )
    const format = this.formats.get(descriptor?.format ?? 'html')
    if (!format) throw new DeckError('FORMAT_UNAVAILABLE')

    if (format.readPreview) {
      if (!isRecord(manifest.design)) throw new DeckError('ARTIFACT_CORRUPT')
      const payload = decodeSlidePreviewPayload(
        format.readPreview({
          bytes,
          assets: formatAssets,
          design: manifest.design as unknown as DesignSnapshot,
          ...(metadata.document ? { document: metadata.document } : {}),
        }),
      )
      return {
        html: payload.kind === 'html' ? payload.html : '',
        preview: payload,
      }
    }

    const raw = format.read(bytes, formatAssets)
    if (typeof raw !== 'string') throw new DeckError('ARTIFACT_PREVIEW_UNAVAILABLE')

    return {
      html: raw,
      preview: { kind: 'html', html: raw },
    }
  }

  content(row: Record<string, unknown>): string {
    return this.preview(row).html
  }

  native(row: Record<string, unknown>): {
    bytes: Uint8Array
    descriptor: ArtifactDescriptor
    document?: SlideDocument
  } {
    const metadata = this.metadata(row)
    const descriptor = metadata.artifact ?? this.legacyDescriptor(row)
    return {
      bytes: this.files.read(`${String(row.artifact_id)}.${descriptor.extension}`, String(row.digest), 2 * 1024 * 1024),
      descriptor,
      ...(metadata.document ? { document: metadata.document } : {}),
    }
  }

  private legacyDescriptor(row: Record<string, unknown>): ArtifactDescriptor {
    const manifest = parseJsonObject(row.manifest)
    const design = manifest.design
    if (!isRecord(design) || !isRecord(design.template)) throw new DeckError('ARTIFACT_CORRUPT')
    return decodeArtifactDescriptor({
      format: 'html',
      mediaType: 'text/html',
      extension: 'html',
      policyVersion: 'b04-artifact-v1',
      template: design.template,
    })
  }

  recover(): void {
    const root = this.files.root
    if (!root) return

    const keep = new Set<string>()

    for (const row of this.db.prepare('SELECT payload FROM prepared_images').all()) {
      const record = parsePreparedRecord(row.payload)
      if (record.asset) keep.add(`${record.asset.assetId}.png`)
    }

    for (const row of this.db.prepare('SELECT artifact_id,manifest FROM artifact_revisions').all()) {
      keep.add(`${String(row.artifact_id)}.${this.metadata(row).artifact?.extension ?? 'html'}`)
      const manifest = parseJsonObject(row.manifest)
      const rawAssets = manifest.assets
      if (!Array.isArray(rawAssets)) throw new DeckError('ARTIFACT_CORRUPT')
      const assets: readonly unknown[] = rawAssets
      for (const asset of assets) {
        if (!isRecord(asset) || typeof asset.assetId !== 'string') throw new DeckError('ARTIFACT_CORRUPT')
        keep.add(`${asset.assetId}.png`)
      }
    }

    for (const name of this.files.listFiles()) {
      if (keep.has(name) || !isManagedArtifactName(name)) continue
      const path = this.files.path(name)
      if (!lstatSync(path).isSymbolicLink() && existsSync(path)) unlinkSync(path)
    }
  }
}
