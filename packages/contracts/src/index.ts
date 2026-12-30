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
  ModelCapabilities,
  ModelDescriptor,
  ProviderCatalogRequest,
  ProviderCatalogResponse,
  ProviderProtocol,
  ProviderSettings,
  ProviderTemplate,
  ProviderTestKind,
  ProviderTestRequest,
  ProviderTestResponse,
  WebPreferences,
  WebSession,
  WebSettings,
  WorkspaceFolderStatus,
  WorkspaceList,
  WorkspaceView,
  ChatDraft,
} from './management.ts'

export { backgroundIds, providerProtocols, providerTestKinds } from './management.ts'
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
  ReasoningEffort,
  RequestEvent,
  RequestEventBody,
  RequestSnapshot,
  RequestStatus,
  RunErrorDetail,
  RunStopReason,
  RunUsageView,
  StoredActivity,
  StoredRequest,
  TerminalStatus,
} from './requests.ts'

export { reasoningEfforts, runStopReasons } from './requests.ts'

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

export { decodeBriefView } from './brief-validation.ts'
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
  decodeProviderCatalogBody,
  decodeProviderCatalogResponse,
  decodeProviderRemoveBody,
  decodeProviderSaveBody,
  decodeProviderTestBody,
  decodeProviderTestResponse,
  maxProviderCatalogModels,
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
