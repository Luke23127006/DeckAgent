import type {
  ActivityStatus as HostActivityStatus,
  ApprovalDecision as HostApprovalDecision,
  ApprovalMetadata as HostApprovalMetadata,
  ApprovalOperation as HostApprovalOperation,
  ApprovalView as HostApprovalView,
  BriefDraft as HostBriefDraft,
  BriefRecord as HostBriefRecord,
  BriefSnapshot as HostBriefSnapshot,
  BriefSourceRef as HostBriefSourceRef,
  ConfirmationReceipt as HostConfirmationReceipt,
  ConfirmationTarget as HostConfirmationTarget,
  DeckChange as HostDeckChange,
  DeckFormat as HostDeckFormat,
  DeckSnapshot as HostDeckSnapshot,
  ImageCredit as HostImageCredit,
  InterviewState as HostInterviewState,
  ModelSelection as HostModelSelection,
  OutlineProposal as HostOutlineProposal,
  OutlineSnapshot as HostOutlineSnapshot,
  ReasoningEffort as HostReasoningEffort,
  RequestEvent as HostRequestEvent,
  RequestEventBody as HostRequestEventBody,
  RequestStatus as HostRequestStatus,
  ResearchSourceProvider as HostResearchSourceProvider,
  RunErrorDetail as HostRunErrorDetail,
  RunStopReason as HostRunStopReason,
  RunUsageView as HostRunUsageView,
  SlideContent as HostSlideContent,
  StoredActivity,
  StoredRequest,
  TerminalStatus as HostTerminalStatus,
} from '@deckagent/host-contracts'
import type { DeckFormat as DesignDeckFormat } from '@deckagent/design'
import type {
  BriefDraft as DeckBriefDraft,
  BriefSourceRef as DeckBriefSourceRef,
  ConfirmationReceipt as DeckConfirmationReceipt,
  DeckChange as DeckDeckChange,
  DeckReader,
  DeckStore,
  ImageCredit as DeckImageCredit,
  InterviewState as DeckInterviewState,
  OutlineReader,
} from '@deckagent/deck'
import type {
  ActivityRecord as PersistedActivityRecord,
  ActivityStatus as PersistedActivityStatus,
  ApprovalDecision as PersistedApprovalDecision,
  ApprovalMetadata as PersistedApprovalMetadata,
  ApprovalOperation as PersistedApprovalOperation,
  ApprovalView as PersistedApprovalView,
  ModelSelection as PersistedModelSelection,
  ReasoningEffort as PersistedReasoningEffort,
  RequestEvent as PersistedRequestEvent,
  RequestEventBody as PersistedRequestEventBody,
  RequestRecord,
  RequestStatus as PersistedRequestStatus,
  ResearchSourceProvider as PersistedResearchSourceProvider,
  RunErrorDetail as PersistedRunErrorDetail,
  RunStopReason as PersistedRunStopReason,
  RunUsageView as PersistedRunUsageView,
  TerminalStatus as PersistedTerminalStatus,
} from './db/index.ts'

type PersistedStoredRequest = Omit<RequestRecord, 'owner'> & { readonly sessionId: string }

type DeckDeckSnapshot = ReturnType<DeckReader['snapshot']>
type DeckSlideContent = ReturnType<DeckReader['content']>
type DeckOutlineSnapshot = ReturnType<OutlineReader['outlineSnapshot']>
type DeckOutlineProposal = DeckOutlineSnapshot['proposals'][number]
type DeckBriefRecord = NonNullable<DeckOutlineProposal['brief']>
type DeckBriefSnapshot = ReturnType<DeckStore['briefSnapshot']>

type DeckConfirmationTarget = Pick<
  DeckConfirmationReceipt,
  'confirmationId' | 'outlineId' | 'outlineVersion' | 'briefId' | 'briefVersion'
>

type HostContentBlock = NonNullable<HostOutlineProposal['slides'][number]['blocks']>[number]
type DeckContentBlock = NonNullable<DeckOutlineProposal['slides'][number]['blocks']>[number]
type HostWebImageIntent = NonNullable<Extract<HostContentBlock, { kind: 'web-image' }>['intent']>
type DeckWebImageIntent = NonNullable<Extract<DeckContentBlock, { kind: 'web-image' }>['intent']>
type HostLayoutIssue = NonNullable<HostOutlineProposal['layoutIssues']>[number]
type DeckLayoutIssue = NonNullable<DeckOutlineProposal['layoutIssues']>[number]

type AssertEqual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

type QueuedStatusSynced = AssertEqual<Extract<HostRequestStatus, 'queued'>, 'queued'> &
  AssertEqual<Extract<PersistedRequestStatus, 'queued'>, 'queued'> &
  AssertEqual<Extract<HostTerminalStatus, 'queued'>, never> &
  AssertEqual<Extract<PersistedTerminalStatus, 'queued'>, never>

type AllSynced = AssertEqual<HostModelSelection, PersistedModelSelection> &
  AssertEqual<HostReasoningEffort, PersistedReasoningEffort> &
  AssertEqual<HostRequestStatus, PersistedRequestStatus> &
  QueuedStatusSynced &
  AssertEqual<HostActivityStatus, PersistedActivityStatus> &
  AssertEqual<HostTerminalStatus, PersistedTerminalStatus> &
  AssertEqual<HostRunStopReason, PersistedRunStopReason> &
  AssertEqual<HostRunUsageView, PersistedRunUsageView> &
  AssertEqual<HostRunErrorDetail, PersistedRunErrorDetail> &
  AssertEqual<HostRequestEventBody, PersistedRequestEventBody> &
  AssertEqual<HostApprovalOperation, PersistedApprovalOperation> &
  AssertEqual<HostApprovalDecision, PersistedApprovalDecision> &
  AssertEqual<HostApprovalMetadata, PersistedApprovalMetadata> &
  AssertEqual<HostApprovalView, PersistedApprovalView> &
  AssertEqual<HostResearchSourceProvider, PersistedResearchSourceProvider> &
  AssertEqual<HostRequestEvent, PersistedRequestEvent> &
  AssertEqual<StoredRequest, PersistedStoredRequest> &
  AssertEqual<StoredActivity, PersistedActivityRecord> &
  AssertEqual<HostBriefDraft, DeckBriefDraft> &
  AssertEqual<HostBriefRecord, DeckBriefRecord> &
  AssertEqual<HostBriefSnapshot, DeckBriefSnapshot> &
  AssertEqual<HostBriefSourceRef, DeckBriefSourceRef> &
  AssertEqual<HostConfirmationReceipt, DeckConfirmationReceipt> &
  AssertEqual<HostConfirmationTarget, DeckConfirmationTarget> &
  AssertEqual<HostDeckChange, DeckDeckChange> &
  AssertEqual<HostDeckSnapshot, DeckDeckSnapshot> &
  AssertEqual<HostImageCredit, DeckImageCredit> &
  AssertEqual<HostInterviewState, DeckInterviewState> &
  AssertEqual<HostOutlineProposal, DeckOutlineProposal> &
  AssertEqual<HostOutlineSnapshot, DeckOutlineSnapshot> &
  AssertEqual<HostSlideContent, DeckSlideContent> &
  AssertEqual<HostContentBlock, DeckContentBlock> &
  AssertEqual<HostWebImageIntent, DeckWebImageIntent> &
  AssertEqual<HostLayoutIssue, DeckLayoutIssue> &
  AssertEqual<HostDeckFormat, DesignDeckFormat>

export type ContractSyncVerified = [AllSynced] extends [true] ? ([true] extends [AllSynced] ? true : never) : never
