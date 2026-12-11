import type { ThemeValues } from './brief.ts'
import type { ModelSelection } from './requests.ts'

export type DesignSystemOrigin = 'built-in' | 'custom'

export interface DesignSystemView {
  readonly id: string
  readonly version: number
  readonly name: string
  readonly origin: DesignSystemOrigin
  readonly theme: ThemeValues
  readonly rules: readonly string[]
  readonly brandAssets: readonly BrandAssetView[]
  /** The slide frame, drawn on the sample slide of the card (FR-144.d). Empty when there is no frame. */
  readonly frame: readonly DesignSystemFrameShape[]
  /** The kind of deck of the design system (BR-017.V11). */
  readonly deckKind?: DesignSystemDeckKind
  readonly savedAt: string | null
}

export type DesignSystemDeckKind = 'pitch' | 'lecture' | 'student' | 'business'

export interface DesignSystemList {
  readonly version: number
  readonly designSystems: readonly DesignSystemView[]
}

export interface DesignSystemDeleteBody {
  readonly expectedVersion: number
}

export interface DesignSystemRef {
  readonly id: string
  readonly version: number
}

export interface DesignSystemProposalStart {
  readonly setupId: string
  readonly selection: ModelSelection
  readonly words: string
  readonly from: DesignSystemRef
  readonly change: boolean
  /** The session ID of a deck to start from, in place of `from` (UC-010.A11). */
  readonly deck?: string
  /** The kind of deck that the user selected (FR-096.i). */
  readonly deckKind?: DesignSystemDeckKind
  /** The content that the user wants to present (FR-096.j). */
  readonly content?: string
}

export type DesignSystemThemeRole = keyof ThemeValues

export type BrandFileState = 'ready' | 'rejected'

/** The use that the user gives to a logo or font file. */
export type BrandFileUse = 'logo' | 'font.heading' | 'font.body'

/** The kind of a brand file: read for its text, or kept as an image or a font. */
export type BrandFileKind = 'text' | 'image' | 'font'

export type LogoCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export type LogoSize = 'small' | 'medium' | 'large'

/** Where the logo goes on each slide: a corner and a size (BR-017.V8). */
export interface LogoPlacement {
  readonly corner: LogoCorner
  readonly size: LogoSize
}

/** A logo or font that a design system keeps. The Host keeps the bytes under the ID (`ba-` and the SHA-256 hex). */
export interface BrandAssetView {
  readonly id: string
  readonly kind: 'logo' | 'font'
  readonly name: string
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'
  readonly role: 'font.heading' | 'font.body' | null
  /** Only a logo has a placement. A logo without one is not on the slides. */
  readonly placement?: LogoPlacement
}

/** The look of a cover slide or a section slide (BR-017.V10). */
export interface DesignSystemSlideKindStyle {
  readonly background: string
  readonly text: string
  readonly align: 'left' | 'center'
  readonly frame: boolean | readonly DesignSystemFrameShape[]
  readonly gradient?: string
  readonly numbered?: boolean
}

/** A text that the browser shows in a corner of each slide, except a cover slide (FR-099.l). */
export type DesignSystemChromeRole = 'page-number' | 'deck-title' | 'section-title'

export interface DesignSystemChromeItem {
  readonly role: DesignSystemChromeRole
  readonly corner: LogoCorner
}

/** The slide layout of a design system (BR-017.V10). At least one key is present. */
export interface DesignSystemSlideLayout {
  readonly margin?: number
  readonly titleAlign?: 'left' | 'center'
  readonly cover?: DesignSystemSlideKindStyle
  readonly section?: DesignSystemSlideKindStyle
  readonly chrome?: readonly DesignSystemChromeItem[]
}

/** A filled shape of the slide frame, drawn behind the content (BR-017.V9). The box is in fractions of the slide. */
export interface DesignSystemFrameShape {
  readonly kind: 'rect' | 'roundRect' | 'ellipse'
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly fill: string | null
  readonly opacity?: number
  readonly stroke?: { readonly color: string; readonly width: number }
}

export interface BrandFileUseBody {
  readonly use: BrandFileUse | null
}

export interface BrandFileView {
  readonly fileId: string
  readonly name: string
  readonly byteSize: number
  readonly state: BrandFileState
  readonly rejectionCode: string | null
  readonly read: boolean
  readonly kind: BrandFileKind | null
  readonly use: BrandFileUse | null
}

export interface BrandFileList {
  readonly setupId: string
  readonly files: readonly BrandFileView[]
}

export interface BrandSource {
  readonly file: string
  readonly location: string
}

export type DesignSystemNotUsed =
  | { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string }
  | { readonly kind: 'other'; readonly text: string; readonly reason: string; readonly from: BrandSource | null }

export interface DesignSystemConflict {
  readonly subject: string
  readonly values: readonly string[]
}

export interface DesignSystemProposal {
  readonly from: DesignSystemRef & { readonly name: string }
  readonly target: (DesignSystemRef & { readonly name: string }) | null
  readonly theme: ThemeValues
  readonly sources: Readonly<Record<DesignSystemThemeRole, 'kept' | 'words' | 'file'>>
  readonly fileSources: Readonly<Partial<Record<DesignSystemThemeRole, BrandSource>>>
  readonly ruleSources: readonly (BrandSource | null)[]
  readonly rules: readonly string[]
  readonly notUsed: readonly DesignSystemNotUsed[]
  readonly conflicts: readonly DesignSystemConflict[]
  readonly brandAssets: readonly BrandAssetView[]
  readonly deck: string | null
  readonly logoPlacementFrom: 'kept' | 'words' | 'file' | null
  readonly logoPlacementFile: BrandSource | null
  readonly frame: readonly DesignSystemFrameShape[]
  readonly frameFrom: 'kept' | 'file' | null
  readonly frameFile: BrandSource | null
  readonly slideLayout: DesignSystemSlideLayout | null
  readonly slideLayoutFrom: 'kept' | 'file' | null
  readonly slideLayoutFile: BrandSource | null
  readonly deckKind: DesignSystemDeckKind | null
  /** The layouts that fit the content of the user (FR-096.j). */
  readonly preferredLayouts: readonly string[]
  /** Each part of the content that no layout fits. */
  readonly uncoveredContent: readonly string[]
}

export type DesignSystemProposalStatus = 'reading' | 'proposed' | 'failed' | 'stopped'

export interface DesignSystemProposalView {
  readonly requestId: string
  readonly setupId: string
  readonly status: DesignSystemProposalStatus
  readonly selection: ModelSelection
  readonly errorCode: string | null
  readonly proposal: DesignSystemProposal | null
}

export interface DesignSystemSaveBody {
  readonly requestId: string
  readonly name: string | null
  readonly expectedVersion: number
  readonly logoPlacement?: LogoPlacement | null
}

export interface DesignSystemSaveResult {
  readonly saved: DesignSystemRef
  readonly list: DesignSystemList
}

/** A deck that a setup can start from: its design without its text, images or slides (UC-010.A11, FR-097.h). */
export interface DeckStartView {
  readonly sessionId: string
  readonly title: string | null
  readonly workspaceId: string
  readonly updatedAt: string
  readonly designSystem: DesignSystemRef
  readonly theme: DesignSystemView['theme']
  readonly rules: readonly string[]
  readonly brandAssets: readonly BrandAssetView[]
  readonly frame: readonly DesignSystemFrameShape[]
  readonly slideLayout: DesignSystemSlideLayout | null
}

export interface DeckStartList {
  readonly decks: readonly DeckStartView[]
}
