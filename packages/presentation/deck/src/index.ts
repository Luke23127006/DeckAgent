export { DeckStore } from './deck-store.ts'
export { DeckError, ImagePreparationError, deckFailureMessage } from './errors.ts'
export { briefContractVersion, briefJsonSchema, decodeBriefDraft } from './brief.ts'
export { validateBriefDraft } from './brief-store.ts'
export { interviewState, skipInterview } from './interview.ts'
export { starterNodesForLayout } from './deck-editing.ts'
export { validateBoundOutline } from './bound-outline.ts'
export { validateConfirmation } from './generation-store.ts'
export { outlineImageNeeds } from './image-store.ts'
export type { BriefDraft, BriefSourceRef, InterviewState } from './brief-contracts.ts'
export type { BoundOutlineDraft, OutlineReader } from './outline-contracts.ts'

export type {
  ConfirmationReceipt,
  ContentProvenance,
  GenerationCapability,
  GenerationGrant,
  ImageAttempt,
  ImageCredit,
  ImageNeed,
  ImageSelection,
  ImageSourceCheck,
  OutlineImageReview,
  PreparedResearchImage,
  RenderCheckMode,
  RenderCheckResult,
} from './generation-contracts.ts'

export type {
  ConfirmedDeckPlan,
  DeckChange,
  DeckReader,
  DesignChangeInput,
  DesignChangeResult,
  EditDeckInput,
  EditedDeckResult,
  EditedSlideResult,
  EditSlideInput,
  ReplacedThemeValue,
} from './deck-contracts.ts'
