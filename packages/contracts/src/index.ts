export type {
  BriefDraft,
  BriefRecord,
  BriefSnapshot,
  BriefSourceRef,
  BriefView,
  DeckFormat,
  InterviewState,
} from './brief.ts'

export type {
  ConfirmationReceipt,
  ConfirmationTarget,
  DeckChange,
  DeckEditRequest,
  DeckEditResult,
  DeckSnapshot,
  DesignChangeRequest,
  DesignChangeResult,
  ImageCredit,
  OutlineProposal,
  OutlineSnapshot,
  SlideContent,
  SlideEditRequest,
  SlideEditResult,
} from './deck.ts'

export {
  BOX_MIN_HEIGHT,
  BOX_MIN_WIDTH,
  BOX_STAGE_HEIGHT,
  BOX_STAGE_WIDTH,
  STYLE_FONT_FAMILIES,
} from '@deckagent/presentation-document'

export type {
  DeckEditOperation,
  EditableRegion,
  EditableRegionStyle,
  FormatEditCapabilities,
  LayoutWarning,
  LayoutWarningCode,
  MarkedSlideRegion,
  NodeBoxOverride,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
  SlideNode,
  SlidePreviewPayload,
  StyleFontStyle,
  StyleFontWeight,
  StyleTextAlign,
} from '@deckagent/presentation-document'

export {
  decodeDeckEditRequest,
  decodeDeckEditResult,
  decodeSlideEditRequest,
  decodeSlideEditResult,
} from './direct-edit-validation.ts'

export type {
  BackgroundId,
  ProviderProtocol,
  ProviderSettings,
  ProviderTemplate,
  WebPreferences,
  WebSession,
  WebSettings,
  WorkspaceFolderStatus,
  WorkspaceList,
  WorkspaceView,
  ChatDraft,
} from './management.ts'

export { backgroundIds, providerProtocols } from './management.ts'
export { decodeSettings, decodePreferences, decodeCatalog, decodeSettingsSaved } from './settings-validation.ts'
export { decodeChat, decodeChatList, decodeWorkspaceList } from './chat-list-validation.ts'

export {
  decodeAttachmentUpload,
  decodeChatDraft,
  decodeHistory,
  decodePreviewText,
  decodeRequestSnapshot,
  decodeResearchSources,
  decodeStoredActivities,
  decodeStoredRequests,
  type ResearchSource,
} from './conversation-validation.ts'

export type {
  ActivityStatus,
  AgentRequest,
  AnswerTopic,
  ApprovalView,
  AttachmentView,
  ConfirmationResult,
  DeckRequest,
  HistoryMessage,
  InterviewAnswer,
  ModelSelection,
  RequestEvent,
  RequestEventBody,
  RequestSnapshot,
  RequestStatus,
  StoredActivity,
  StoredRequest,
  TerminalStatus,
} from './requests.ts'

export {
  answerTopics,
  composeAnswerInput,
  decodeAgentRequest,
  decodeApprovalDecisionBody,
  decodeApprovalView,
  decodeAttachment,
  requestEvent,
  RequestValidationError,
  type RequestValidationCode,
} from './request-validation.ts'

export { decodeChatCreateBody, decodeChatSearchBody, decodeModelSelection } from './chat-validation.ts'

export {
  decodeAttachmentRemoveBody,
  decodeDraftSaveBody,
  type DraftSaveBody,
} from './attachment-validation.ts'

export { decodeBriefView, isDesignSnapshot } from './brief-validation.ts'
export { decodeDesignChangeRequest, decodeDesignChangeResult } from './deck-design-validation.ts'
export { decodeBoundProposal } from './outline-validation.ts'
export { decodeGeneration } from './generation-validation.ts'

export {
  decodeConfirmationResult,
  decodeDeckChange,
  decodeDeckSnapshot,
  decodeInterview,
  decodeOutlineSnapshot,
  decodeSlideContent,
  type InterviewView,
} from './deck-validation.ts'

export { decodeChangeNotice, type ChangeNotice, type ChangeTopic, type PublishChange } from './changes.ts'

export {
  decodeProviderRemoveBody,
  decodeProviderSaveBody,
} from './provider-validation.ts'

export {
  decodeWorkspaceAddBody,
  decodeWorkspaceRelinkBody,
  decodeWorkspaceRemoveBody,
  decodeWorkspaceRenameBody,
  decodeWorkspaceSelectBody,
} from './workspace-validation.ts'

export {
  decodePreferencesSaveBody,
  decodeResearchSaveBody,
  decodeResearchRemoveBody,
  type ResearchSaveBody,
  type PreferencesSaveBody,
} from './preferences-validation.ts'

export type {
  BrandAssetView,
  BrandFileKind,
  BrandFileList,
  BrandFileState,
  BrandFileUse,
  BrandFileUseBody,
  BrandFileView,
  BrandSource,
  DesignSystemConflict,
  DesignSystemDeleteBody,
  DesignSystemChromeItem,
  DesignSystemChromeRole,
  DesignSystemFrameShape,
  DesignSystemList,
  DesignSystemNotUsed,
  DesignSystemOrigin,
  DesignSystemProposal,
  DesignSystemProposalStart,
  DesignSystemProposalStatus,
  DesignSystemProposalView,
  DesignSystemRef,
  DesignSystemSaveBody,
  DesignSystemSaveResult,
  DesignSystemSlideKindStyle,
  DesignSystemSlideLayout,
  DesignSystemThemeRole,
  DesignSystemView,
  DeckStartList,
  DeckStartView,
  LogoCorner,
  LogoPlacement,
  LogoSize,
} from './design-systems.ts'

export {
  decodeDeckStartList,
  decodeBrandFileList,
  decodeBrandFileUseBody,
  decodeBrandFileView,
  decodeDesignSystemDeleteBody,
  decodeDesignSystemList,
  decodeDesignSystemProposalStart,
  decodeDesignSystemProposalView,
  decodeDesignSystemSaveBody,
  decodeDesignSystemSaveResult,
} from './design-system-validation.ts'

export {
  decodeQuickStart,
  decodePricingDeck,
  type PricingContent,
  type PricingDeck,
  type PricingLayout,
  type PricingSlide,
} from './pricing-validation.ts'

export { decodePricingSave, type PricingSave } from './pricing-validation.ts'

export { decodePricingContent, decodePricingDraftRequest, type PricingDraftRequest } from './pricing-validation.ts'

export type {
  DesignDraftPreview,
  DesignImportReport,
  DesignProfile,
  DesignSlidePreview,
} from './design-systems.ts'

export { decodeDesignReport } from './design-system-validation.ts'

export {
  readDesignGuidance,
  readDesignInsights,
  type DesignGuidance,
  type RemovedPart,
  type DesignInsights,
  type DesignReview,
  type DesignLayoutId,
  type LayoutCoverage,
} from './design-system-validation.ts'

export {
  decodeDesignReviewPatch,
  editedSizeLimits,
  surfaceLimits,
  type DesignReviewPatch,
} from './design-system-validation.ts'

export { designLayoutIds, questionLimit } from './design-system-validation.ts'
