import type { DesignSnapshot } from '@deckagent/design'

export interface SourceReference {
  readonly sourceId: string
  readonly version: number
  readonly kind: 'attachment' | 'project-file' | 'approved-file' | 'research'
}

export interface ContentOrigin {
  readonly text: string
  readonly kind: 'fact' | 'wording' | 'placeholder'
  readonly origin: 'material' | 'research' | 'general-knowledge' | 'unknown' | 'user'
  readonly source?: SourceReference
  readonly label?: string
  readonly location?: string
  readonly quote?: string
}

export type StyleFontWeight = 'normal' | 'medium' | 'semibold' | 'bold'
export type StyleFontStyle = 'normal' | 'italic'
export type StyleTextAlign = 'left' | 'center' | 'right'

export interface NodeStyleOverrides {
  readonly color?: string
  readonly backgroundColor?: string
  readonly fontFamily?: string
  readonly fontSizePx?: number
  readonly fontWeight?: StyleFontWeight
  readonly fontStyle?: StyleFontStyle
  readonly textAlign?: StyleTextAlign
}

export interface NodeBoxOverride {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface SlideNodeMetadata {
  readonly id: string
  readonly styleOverrides?: NodeStyleOverrides
  readonly boxOverride?: NodeBoxOverride
}

export type SlideNode = SlideNodeMetadata &
  (
    | { readonly kind: 'subtitle' | 'lead' | 'text' | 'source-note'; readonly text: string }
    | { readonly kind: 'bullets'; readonly items: readonly string[] }
    | { readonly kind: 'columns'; readonly columns: readonly { readonly bullets: readonly string[] }[] }
    | { readonly kind: 'metrics'; readonly items: readonly { readonly value: string; readonly label: string }[] }
    | { readonly kind: 'image'; readonly assetId: string; readonly caption?: string }
  )

export interface SlideDocument {
  readonly schemaVersion: 1
  readonly slideId: string
  readonly title: string
  readonly titleStyleOverrides?: NodeStyleOverrides
  readonly titleBoxOverride?: NodeBoxOverride
  readonly layoutIntent: string
  readonly nodes: readonly SlideNode[]
  readonly provenance: readonly ContentOrigin[]
  readonly notes?: string
}

export interface ValidationIssue {
  readonly code: string
  readonly path: string
  readonly message: string
  readonly expected?: string
}

export class FormatError extends Error {
  constructor(
    readonly code: string,
    readonly issues: readonly ValidationIssue[] = [],
  ) {
    super(code)
    this.name = 'FormatError'
  }
}

export interface FormatAsset {
  readonly assetId: string
  readonly byteSize: number
  readonly bytes: Uint8Array
}

export interface ArtifactDescriptor {
  readonly format: string
  readonly mediaType: string
  readonly extension: string
  readonly policyVersion: string
  readonly documentVersion?: 1
  readonly template: { readonly id: string; readonly version: number }
}

export interface FormatContext {
  readonly design: DesignSnapshot
  readonly layoutId: string
  readonly assets: readonly FormatAsset[]
  readonly document?: SlideDocument
  readonly editMode?: 'strict' | 'user-edit'
  readonly allowUserStyleOverrides?: boolean
  readonly allowUserBoxOverrides?: boolean
}

export interface BuiltArtifact {
  readonly bytes: Uint8Array
  readonly descriptor: ArtifactDescriptor
  readonly preview?: string
  readonly previewPayload?: SlidePreviewPayload
  readonly regions?: readonly EditableRegion[]
  readonly layoutWarnings?: readonly LayoutWarning[]
}

export interface FormatEditCapabilities {
  readonly text: boolean
  readonly notes: boolean
  readonly layoutSwitch: boolean
  readonly nodeStyleOverrides: boolean
  readonly freeformGeometry: boolean
}

export interface EditableRegionStyle {
  readonly fontFamily?: string
  readonly fontSizePx?: number
  readonly fontWeight?: string
  readonly lineHeightPx?: number
  readonly textAlign?: 'left' | 'center' | 'right'
  readonly color?: string
  readonly backgroundColor?: string
}

export interface EditableRegion {
  readonly nodeId: string
  readonly subPath?: string
  readonly bounds: NodeBoxOverride
  readonly style?: EditableRegionStyle
}

export type LayoutWarningCode = 'ARTIFACT_OVERFLOW' | 'ARTIFACT_LAYOUT_GEOMETRY'

export interface LayoutWarning {
  readonly code: LayoutWarningCode
  readonly path: string
  readonly message: string
  readonly expected?: string
}

export type SlidePreviewPayload =
  | { readonly kind: 'html'; readonly html: string }
  | { readonly kind: 'image'; readonly mediaType: 'image/svg+xml' | 'image/png'; readonly dataUrl: string }

export interface MarkedSlideRegion {
  readonly slideId: string
  readonly nodeId: string
  readonly subPath?: string
  readonly label: string
}

export type SlideEditOperation =
  | { readonly kind: 'update-title'; readonly title: string }
  | { readonly kind: 'update-node-text'; readonly nodeId: string; readonly text: string }
  | { readonly kind: 'update-bullets'; readonly nodeId: string; readonly items: readonly string[] }
  | {
      readonly kind: 'update-columns'
      readonly nodeId: string
      readonly columns: readonly { readonly bullets: readonly string[] }[]
    }
  | {
      readonly kind: 'update-metrics'
      readonly nodeId: string
      readonly items: readonly { readonly value: string; readonly label: string }[]
    }
  | { readonly kind: 'update-image-caption'; readonly nodeId: string; readonly caption?: string }
  | { readonly kind: 'replace-image'; readonly nodeId: string; readonly assetId: string }
  | { readonly kind: 'insert-node'; readonly node: SlideNode; readonly index?: number }
  | { readonly kind: 'remove-node'; readonly nodeId: string }
  | { readonly kind: 'reorder-nodes'; readonly nodeIds: readonly string[] }
  | { readonly kind: 'change-layout'; readonly layoutIntent: string }
  | { readonly kind: 'update-notes'; readonly notes?: string }
  | {
      readonly kind: 'update-node-style'
      readonly nodeId: string
      readonly styleOverrides?: NodeStyleOverrides
    }
  | {
      readonly kind: 'update-node-box'
      readonly nodeId: string
      readonly boxOverride?: NodeBoxOverride
    }

export type DeckEditOperation =
  | {
      readonly kind: 'insert-slide'
      readonly slideId: string
      readonly title: string
      readonly layoutIntent: string
      readonly index?: number
    }
  | { readonly kind: 'delete-slide'; readonly slideId: string }
  | { readonly kind: 'reorder-slides'; readonly slideIds: readonly string[] }

export interface FormatReadPreviewInput {
  readonly bytes: Uint8Array
  readonly assets: readonly FormatAsset[]
  readonly design: DesignSnapshot
  readonly document?: SlideDocument
}

/** Native adapters have no request grant, publication pointer or filesystem authority. */
export interface FormatAdapter {
  readonly id: string
  capabilities?(design: DesignSnapshot): FormatEditCapabilities
  context(input: FormatContext): { readonly starter: string; readonly rules: readonly string[] }
  patch?(previousSource: string, input: FormatContext): string | Promise<string>
  build(source: string, input: FormatContext): BuiltArtifact | Promise<BuiltArtifact>
  read(bytes: Uint8Array, assets: readonly FormatAsset[]): string | Uint8Array
  readPreview?(input: FormatReadPreviewInput): SlidePreviewPayload
}
