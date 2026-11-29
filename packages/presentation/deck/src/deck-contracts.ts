import type {
  ArtifactDescriptor,
  EditableRegion,
  FormatEditCapabilities,
  LayoutWarning,
  SlideDocument,
  SlidePreviewPayload,
} from '@deckagent/presentation-document'
import type { ContentProvenance, GenerationSnapshot, ImageCredit } from './generation-contracts.ts'

/** Trusted Host input. Model tools cannot confirm or replace a plan. */
export interface ConfirmedDeckPlan {
  readonly outlineId: string
  readonly slides: readonly { readonly slideId: string; readonly title: string }[]
}

export interface DeckSlide {
  readonly slideId: string
  readonly title: string
  readonly order: number
  readonly status: 'pending' | 'published'
  readonly revision: number
}

/** Full metadata only: HTML is fetched separately for an immutable revision. */
export interface DeckSnapshot {
  readonly generation?: GenerationSnapshot
  readonly sessionId: string
  readonly deckId: string
  readonly outlineId: string | null
  readonly version: number
  readonly slides: readonly DeckSlide[]
}

export interface DeckChange {
  readonly sessionId: string
  readonly deckId: string
  readonly version: number
}

export interface PublishSlide {
  readonly outlineId: string
  readonly slideId: string
  readonly expectedRevision: number
  /** Stable per attempted publication; retry with identical input returns its receipt. */
  readonly publicationId: string
  readonly html: string
}

export interface PublishedSlide extends DeckChange {
  readonly slideId: string
  readonly revision: number
}

export interface SlideContent {
  readonly document?: SlideDocument
  readonly artifact?: ArtifactDescriptor
  readonly preview?: SlidePreviewPayload
  readonly regions?: readonly EditableRegion[]
  readonly layoutWarnings?: readonly LayoutWarning[]
  readonly capabilities?: FormatEditCapabilities
  readonly imageCredits?: readonly ImageCredit[]
  readonly imageOmissions?: readonly string[]
  readonly notes?: string
  readonly provenance?: readonly ContentProvenance[]
  readonly sessionId: string
  readonly slideId: string
  readonly revision: number
  readonly html: string
}

export interface DeckReader {
  snapshot(sessionId: string): DeckSnapshot
  content(sessionId: string, slideId: string, revision: number): SlideContent
  subscribe(sessionId: string, listener: (change: DeckChange) => void): () => void
}
