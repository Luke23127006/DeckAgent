export { ChatService } from './chats.service.ts'

export type {
  ChatAttachmentCleanup,
  ChatCleanupPorts,
  ChatDeckCleanup,
  ChatMarks,
  ChatRecord,
  ChatRuns,
  ChatRuntimeCleanup,
  ChatStore,
} from './chats.service.ts'

export { ChatError, mapChatError } from './chats.errors.ts'
export { ChatRequestService } from './chat-requests.service.ts'
export { createConversationContribution } from './chats.run-contribution.ts'

export {
  attachedWebPageLimit,
  createContextInjectionContribution,
  inlineMaxBytesPerFile,
  inlineMaxImages,
  inlineMaxTotalBytes,
  workspaceFolderEntryLimit,
} from './context-injection.run-contribution.ts'

export type {
  ContextAttachmentPart,
  ContextInjectionOptions,
  ContextInjectionReaders,
  ContextPreparedAttachment,
  FetchedWebPage,
  SlideContextSummary,
} from './context-injection.run-contribution.ts'

export { createChatRoutes } from './chats.routes.ts'
export { createChatRequestRoutes } from './chat-requests.routes.ts'
export { SqliteChatStore } from './chats.store.ts'
export type { ChatStoreOptions } from './chats.store.ts'
