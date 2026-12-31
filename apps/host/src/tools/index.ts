export { AttachmentParser } from './sources/attachment-parser.ts'
export { attachmentLimits } from './sources/attachment.types.ts'
export { createWorkspaceFileAccess } from './sources/workspace-files.ts'
export { createWebFetcher, UrlFetchError } from './policy/url-policy.ts'

export type {
  DnsLookup,
  FetchedWebPage,
  UrlFetchErrorCode,
  WebFetcher,
  WebFetcherOptions,
} from './policy/url-policy.ts'

export type { SourceLinkedRoot } from './policy/policy.types.ts'

export {
  SourceToolFailure,
  createSourceToolsContribution,
  mapSourceToolFailure,
  prepareSourceTools,
} from './executors/source-tools.ts'
