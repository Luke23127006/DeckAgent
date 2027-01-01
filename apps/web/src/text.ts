import type { ProviderTestKind, ReasoningEffort, RunUsageView } from '@deckagent/host-contracts'
import type { ClientErrorCode } from './api/client.ts'

/** Shell copy of the React app. Every user-visible string of new React code lives here. */
export const appText = {
  appName: 'DeckAgent',
  loadingWorkspace: 'Opening the workspace…',
  missingChat: 'This chat does not exist. The main screen is open now.',
} as const

/** Shared text of the global shell dialogs, toasts, connection banner and notifications. */
export const shellText = {
  confirm: {
    cancel: 'Cancel',
    defaultConfirm: 'Confirm',
  },
  toast: {
    dismiss: 'Dismiss',
    viewport: 'Notifications',
  },
  connection: {
    reconnecting: (attempt: number) =>
      attempt > 0 ? `Reconnecting to DeckAgent (attempt ${attempt})…` : 'Reconnecting to DeckAgent…',
    reconnect: 'Reconnect',
    authTitle: 'This connection is no longer valid',
    authDetail: 'Open the browser again from the running Host to continue.',
  },
  notifications: {
    appTitle: 'DeckAgent',
    workingTitle: 'Working… · DeckAgent',
    approvalTitle: 'Needs approval · DeckAgent',
    approvalHeading: 'Needs approval',
    approvalBody: (chat: string) => `“${chat}” is waiting for your permission.`,
    finishedHeading: 'Request finished',
    finishedBody: (chat: string) => `“${chat}” is done.`,
    untitledChat: 'Untitled chat',
  },
  palette: {
    label: 'Command palette',
    placeholder: 'Search chats, workspaces and commands…',
    empty: 'No results.',
    searching: 'Searching…',
    commandsHeading: 'Commands',
    workspacesHeading: 'Workspaces',
    chatsHeading: 'Chats',
    matchesHeading: 'Chat matches',
    close: 'Close',
    commands: {
      newChat: 'New chat',
      openSettings: 'Open Settings',
      keyboardShortcuts: 'Keyboard shortcuts',
      toggleTheme: 'Toggle theme',
      exportDiagnostics: 'Export diagnostics',
    },
    workspaceSwitch: (name: string) => `Switch to ${name}`,
    chatOpen: (title: string) => `Open ${title}`,
    diagnosticsExported: 'The diagnostics file was prepared.',
    diagnosticsFailed: 'The diagnostics file was not prepared.',
    settingsRequired: 'Open Settings to change this option.',
  },
} as const

/** One label for each client error code. A raw Host message never becomes UI copy. */
export const errorText: Readonly<Record<ClientErrorCode, string>> = {
  APPROVAL_CONFLICT: 'This step already has a decision',
  APPROVAL_NOT_FOUND: 'The step that needs permission was not found',
  ATTACHMENT_CONFLICT: 'The file changed',
  ATTACHMENT_COUNT_EXCEEDED: 'Too many files in the draft',
  ATTACHMENT_NOT_FOUND: 'The file is not in this chat',
  ATTACHMENT_NOT_READY: 'The file is not ready yet',
  ATTACHMENT_NOT_SAVED: 'The file was not saved',
  ATTACHMENT_REJECTED: 'The draft has a file that you cannot use',
  ATTACHMENT_TOO_LARGE: 'The file is too large',
  ATTACHMENT_TYPE_UNSUPPORTED: 'This file format is not supported',
  ATTACHMENT_UNREADABLE: 'The file cannot be read',
  AUTH_REQUIRED: 'This connection is no longer valid',
  BRIEF_LOCKED: 'The Brief is locked for the confirmed deck',
  BRIEF_PROPOSAL_REQUIRED: 'The Brief was not saved',
  BRIEF_REPAIR_LIMIT: 'A valid Brief was not prepared',
  BRIEF_STALE: 'The Brief changed',
  CATALOG_UNAVAILABLE: 'The model list cannot be read',
  CHANGES_CONNECTION_LOST: 'The update connection stopped',
  CHANGES_REQUEST_FAILED: 'The update channel did not open',
  CHAT_UNREADABLE: 'This chat cannot be opened',
  CONFIRMATION_CONFLICT: 'The confirmation does not match the current proposal',
  CONNECTION_LOST: 'The connection stopped',
  CONTEXT_LIMIT: 'The conversation is longer than the model context',
  CONTEXT_SUMMARY_FAILED: 'The conversation summary failed',
  CREDENTIAL_NOT_SAVED: 'The key was not saved',
  CREDENTIAL_STORE_UNAVAILABLE: 'The key store did not open',
  DECK_CONFLICT: 'This slide changed on the Host. Reload before editing again',
  DECK_PUBLICATION_CONFLICT: 'This edit conflicts with a previously saved edit',
  DECK_STALE: 'The deck changed on the Host. Reload before editing again',
  DESIGN_LAYOUT_INCOMPATIBLE: 'The content does not fit the layout',
  DRAFT_CONFLICT: 'The draft changed',
  DRAFT_NOT_SAVED: 'The draft was not saved',
  DRAFT_TOO_LARGE: 'The draft is too long',
  EDIT_INVALID: 'The edit is not valid for this slide',
  GENERATION_FAILED: 'Deck generation failed',
  GENERATION_INCOMPLETE: 'The deck is not complete',
  HOST_BUSY: 'DeckAgent is running too many requests',
  HOST_CLOSED: 'DeckAgent stopped',
  HOST_REQUEST_FAILED: 'The request to the Host failed',
  HOST_RESTARTED: 'DeckAgent stopped before the request was complete',
  HOST_STOPPED: 'DeckAgent stopped before the request was complete',
  IMAGE_INPUT_UNAVAILABLE: 'The model or the connection does not accept images',
  IMAGE_PREPARATION_REQUIRED: 'Not all required images are ready',
  INVALID_PROVIDER: 'The provider configuration is not valid',
  INVALID_REQUEST: 'The request is not valid',
  INVALID_RESPONSE: 'The data from the Host cannot be read',
  MCP_AUTH_REQUIRED: 'The MCP server needs sign-in. Connect it in MCP settings, then try again',
  MCP_CONNECTION_FAILED: 'DeckAgent cannot connect to the MCP server. Check the URL or command, then try again',
  MCP_CREDENTIAL_STORE_UNAVAILABLE: 'The key store did not open. DeckAgent did not save the MCP credential',
  MCP_CREDENTIAL_UNAVAILABLE: 'The saved MCP credential cannot be read. Save the credential again in MCP settings',
  MCP_INVALID_CONFIG: 'The MCP server configuration is not valid. Check the URL, command and fields, then try again',
  MCP_OAUTH_FAILED: 'The MCP server sign-in failed. Start sign-in again from MCP settings',
  MCP_OAUTH_INVALID_STATE: 'This MCP sign-in request is no longer valid. Start sign-in again from MCP settings',
  MCP_OAUTH_UNAVAILABLE: 'This MCP server cannot use OAuth sign-in. Check the auth mode and server URL',
  MCP_SERVER_LIMIT_EXCEEDED: 'The MCP server limit is reached. Remove one server before you add another',
  MCP_SERVER_NOT_FOUND: 'This MCP server was not found. Reload MCP settings, then try again',
  MCP_STALE: 'The MCP server list changed. Reload MCP settings, then try again',
  MCP_STORAGE: 'The MCP server configuration was not saved. Check the data folder, then try again',
  MCP_TIMEOUT: 'The MCP server took too long to answer. Check the server, then try again',
  MCP_TOOL_FAILED: 'The MCP tool failed. Check the tool input and server status, then try again',
  MODEL_NOT_SELECTABLE: 'This model is no longer available',
  MODEL_NOT_SELECTED: 'This chat has no selected model',
  NEW_ENDPOINT_REQUIRES_KEY: 'A new endpoint needs a key',
  NO_SELECTABLE_MODEL: 'The chat has no model to run',
  OUTLINE_REPAIR_LIMIT: 'A valid Outline was not prepared',
  OUTLINE_STALE: 'The Outline changed',
  OUTLINE_UNAVAILABLE: 'The Outline did not load',
  PARSING_LIMIT_EXCEEDED: 'The file is larger than the safe read limit',
  PICKER_BUSY: 'A folder picker is already open',
  PICKER_UNAVAILABLE: 'This computer does not provide a folder picker',
  PLAN_MODE_READ_ONLY: 'Plan mode does not change files. Switch the mode before you ask for an edit',
  PREFERENCES_STALE: 'The display settings changed',
  PROTOCOL_IMMUTABLE: 'You cannot change the protocol of a saved provider',
  PROVIDER_AUTH: 'The model provider refused the key or the model',
  PROVIDER_BAD_REQUEST: 'The model provider refused the request',
  PROVIDER_BUSY: 'The provider is busy',
  PROVIDER_CHECK_FAILED: 'The provider check failed',
  PROVIDER_HTTP: 'The model provider sent an error',
  PROVIDER_ID_TAKEN: 'This provider already exists',
  PROVIDER_KEY_REQUIRED: 'The provider needs a key',
  PROVIDER_KEY_REFUSED: 'The provider refused the key',
  PROVIDER_KEY_UNAVAILABLE: 'The saved key cannot be used',
  PROVIDER_MODEL_UNAVAILABLE: 'The provider did not find the model',
  PROVIDER_NAME_EXISTS: 'This provider name is already in use',
  PROVIDER_NETWORK: 'The provider connection failed',
  PROVIDER_NO_ANSWER: 'The provider did not answer',
  PROVIDER_NOT_FOUND: 'The provider was not found',
  PROVIDER_QUOTA: 'The provider account quota is used',
  PROVIDER_RATE_LIMIT: 'The provider usage limit is reached',
  PROVIDER_TIMEOUT: 'The model provider took too long to answer',
  PROVIDER_UNSUPPORTED: 'This provider configuration is not supported',
  PROVIDERS_STALE: 'The provider list changed',
  QUEUE_FULL: 'The queue for this chat is full',
  QUEUED_REQUEST_NOT_FOUND: 'This queued message was not found',
  REQUEST_CLOSED: 'The request is closed',
  REQUEST_EMPTY: 'There is nothing to send',
  REQUEST_FAILED: 'The request did not complete',
  REQUEST_NOT_COMPLETED: 'The request did not complete',
  REQUEST_NOT_FOUND: 'The request was not found',
  REQUEST_NOT_PAUSED: 'This request is not paused',
  REQUEST_NOT_SAVED: 'The work of the request was not saved',
  REQUEST_TEXT_TOO_LONG: 'The request is too long',
  REQUEST_TIMEOUT: 'The request ran for too long',
  REQUESTS_UNAVAILABLE: 'You cannot send requests now',
  RESEARCH_FREE_ONLY: 'Research accepts only the free plan',
  RESEARCH_IMAGE_ARGUMENTS_INVALID: 'The image search or selection command is not valid',
  RESEARCH_IMAGE_CONTEXT_REQUIRED: 'The image search state was not restored',
  RESEARCH_IMAGE_SELECTION_STALE: 'The image position or selection changed',
  RESEARCH_KEY_REJECTED: 'Tavily refused the key',
  RESEARCH_KEY_UNAVAILABLE: 'The research key cannot be read',
  RESEARCH_NOT_SAVED: 'The research key was not saved',
  RESEARCH_QUOTA_EXHAUSTED: 'No free quota is left',
  RESEARCH_UNAVAILABLE: 'Research is not available',
  REVEAL_UNAVAILABLE: 'DeckAgent cannot open the folder in Explorer',
  RUNTIME_CONFIG_UNSAFE: 'OpenCode does not run with a safe configuration',
  RUNTIME_FAILED: 'The request did not complete',
  RUNTIME_INCOMPLETE: 'The model did not complete its answer',
  RUNTIME_PROTOCOL: 'The OpenCode result cannot be read',
  RUNTIME_UNAVAILABLE: 'The bundled OpenCode runtime is not ready',
  RUNTIME_VERSION_UNSUPPORTED: 'This OpenCode CLI version is not supported',
  SESSION_BUSY: 'The chat has an active request',
  SESSION_NOT_FOUND: 'The chat was not found',
  SESSION_UNAVAILABLE: 'This chat is not available',
  SETTINGS_REQUEST_FAILED: 'The settings cannot be read',
  SLIDE_CORRECTION_LIMIT: 'The slide has no corrections left in this request',
  SOURCE_CHANGED: 'The source changed',
  SOURCE_UNAVAILABLE: 'The source cannot be read',
  TOOL_LOOP_HALTED: 'DeckAgent stopped a repeated tool loop',
  TOOL_NAME_CONFLICT: 'A tool name conflicts with another tool. Disable one of the conflicting MCP servers',
  UPLOAD_CANCELLED: 'The file upload stopped',
  URL_BLOCKED: 'DeckAgent blocked this URL for security reasons. Use a public HTTPS URL',
  URL_FETCH_FAILED: 'DeckAgent cannot fetch this URL. Check the address and connection, then try again',
  URL_FETCH_LIMIT_EXCEEDED: 'This request reached its URL fetch limit. Remove a URL or send a new request',
  URL_HTTP_ERROR: 'The website returned an HTTP error. Check the URL, then try again',
  URL_INVALID: 'The URL is not valid. Type a full HTTPS URL, for example https://example.com/page',
  URL_REDIRECT_LIMIT: 'The website redirected too many times. Use the final page URL',
  URL_TIMEOUT: 'The website took too long to answer. Try again or use a different URL',
  URL_TOO_LARGE: 'The page is larger than the safe fetch limit. Use a smaller page',
  URL_UNSUPPORTED_TYPE: 'This URL is not an HTML or text page. Use a public web page',
  WORKSPACES_STALE: 'The workspace list changed',
  WORKSPACE_DEFAULT: 'You cannot remove the default workspace',
  WORKSPACE_FILE_FORBIDDEN: 'The file cannot be opened for security reasons',
  WORKSPACE_FILE_NOT_FOUND: 'The file is not in the workspace',
  WORKSPACE_FILE_UNREADABLE: 'The file cannot be read',
  WORKSPACE_FOLDER_IN_USE: 'Another workspace uses this folder',
  WORKSPACE_FOLDER_INVALID: 'The workspace path is not valid',
  WORKSPACE_FOLDER_REFUSED: 'No permission to read the workspace folder',
  WORKSPACE_FOLDER_REQUIRED: 'No workspace folder is selected',
  WORKSPACE_FOLDER_UNREADABLE: 'The workspace folder cannot be read',
  WORKSPACE_GRANT_NOT_FOUND: 'This saved permission was not found. Reload the permissions, then try again',
  WORKSPACE_LINKED_FOLDER_DUPLICATE: 'This linked folder is already in the workspace. Select a different folder',
  WORKSPACE_LINKED_FOLDER_LIMIT:
    'This workspace has the maximum number of linked folders. Remove one folder, then try again',
  WORKSPACE_LINKED_FOLDER_NOT_FOUND: 'This linked folder was not found. Reload the workspace, then try again',
  WORKSPACE_NAME_EMPTY: 'The workspace name is empty',
  WORKSPACE_NAME_TOO_LONG: 'The workspace name is too long',
  WORKSPACE_NOT_FOUND: 'The workspace was not found',
  WORKSPACE_REQUEST_ACTIVE: 'The workspace has a running request',
  WORKSPACE_TARGET_INVALID: 'The target workspace is not valid',
}

export function formatClientError(code: ClientErrorCode): string {
  return errorText[code]
}

const savedKeyUnavailable = 'The saved key cannot be used'

const providerDetailReasons: Readonly<Record<string, string>> = {
  'rate-limit': 'The provider rate limit is reached. Wait, then try again.',
  certificate: 'DeckAgent cannot verify the TLS certificate of the provider. Check the Base URL and the certificate.',
  protocol: 'The provider reply does not match the API protocol. Check the API protocol and the Base URL.',
  refused: 'The provider refused the key. Check the key, then try again.',
  'no-answer': 'The provider did not answer. Check the Base URL and the connection.',
  unusable: 'The provider catalog cannot be read. Check the Base URL, the key and the API protocol.',
}

/** The cause text of a Host failure detail, or nothing when the detail has no known reason. */
export function settingsErrorDetailText(detail: Readonly<Record<string, string | boolean>>): string | undefined {
  const reason = detail.reason
  if (typeof reason !== 'string') return undefined
  if (/^http-\d{3}$/.test(reason))
    return `The provider answered with HTTP ${reason.slice(5)}. Check the Base URL, the key and the model.`
  if (reason === 'http-0') return 'The provider did not send an HTTP status. Check the Base URL and the provider.'
  return providerDetailReasons[reason]
}

/** The user-facing text of a settings failure, with the mapped cause when the Host sends a reason. */
export function settingsErrorText(
  code: ClientErrorCode,
  detail: Readonly<Record<string, string | boolean>> = {},
): string {
  const reason = settingsErrorDetailText(detail)
  if (reason) return reason
  if (code === 'PROVIDER_KEY_REFUSED') return `${errorText[code]}. ${settingsText.keyRetry}`
  return errorText[code]
}

/** Outcome text of an inline provider connection test. */
export const providerTestText = {
  connected: (latencyMs: number) => `Connected (${Math.round(latencyMs)} ms)`,
  failed: (guidance: string, latencyMs: number) => `${guidance} (${Math.round(latencyMs)} ms)`,
  detail: (detail: string) => `Provider detail: ${detail}`,
  kinds: {
    ok: 'Connected',
    auth_failed: 'The provider refused the key or the model. Check the API key and the model.',
    forbidden: 'The provider refused access. Check the account permissions and the model.',
    model_not_found: 'The provider did not find the model. Check the model ID.',
    rate_limited: 'The provider rate limit is reached. Wait, then try again.',
    quota_exceeded: 'The provider account quota is used. Check the account quota, then try again.',
    network_error: 'DeckAgent cannot reach the provider. Check the Base URL and the connection.',
    tls_error: 'DeckAgent cannot verify the TLS certificate of the provider. Check the Base URL and the certificate.',
    timeout: 'The provider took too long to answer. Check the connection, then try again.',
    protocol_error: 'The provider reply does not match the API protocol. Check the API protocol and the Base URL.',
    upstream_error: 'The provider sent an HTTP error. Check the Base URL, the key and the model.',
  } satisfies Readonly<Record<ProviderTestKind, string>>,
} as const

export const settingsText = {
  protocols: {
    'chat-completions': 'OpenAI Chat Completions',
    responses: 'OpenAI Responses',
    'anthropic-messages': 'Anthropic Messages',
    gemini: 'Google Gemini',
    azure: 'Azure OpenAI',
  },
  title: 'Model settings',
  /** The label of the close button of the settings dialog. */
  back: 'Back to chat',
  loading: 'Reading the settings…',
  retry: 'Try again',
  custom: 'Custom model API',
  savedProviders: 'Saved providers',
  /** The section of the settings for the search service of public sources. */
  publicSources: 'Public sources',
  tavily: 'Tavily',
  addProvider: 'Add provider',
  providerId: 'Provider ID',
  name: 'Display name',
  protocol: 'API protocol',
  url: 'Base URL',
  key: 'API key',
  removeKey: 'Remove the saved key',
  models: 'Model ID',
  save: 'Save provider',
  remove: 'Delete configuration',
  catalog: 'Get model catalog',
  catalogSearch: 'Search models',
  catalogEmpty: 'No models match the search',
  /** Why Get model catalog is off before the provider has a Base URL. */
  catalogNeedsUrl: 'Type a Base URL first',
  /** Why Get model catalog is off on a provider that is not saved. */
  saveFirst: 'Save the provider first',
  testConnection: 'Test connection',
  /** Why Test connection is off before the provider has a Base URL. */
  testNeedsUrl: 'Type a Base URL first',
  /** The label of the disclosure that holds Provider ID, API protocol and Base URL. */
  connection: 'Connection',
  /** Adds the typed model ID to the list. */
  addModel: 'Add',
  /** The name of the list of the model IDs of a provider, for screen readers. */
  modelList: 'Model IDs of this provider',
  removeModel: (model: string) => `Remove ${model}`,
  /** The lead of the settings when no provider is saved. */
  start: 'Add a provider and a model to send requests.',
  /** After a key that the provider refused. */
  keyRetry: 'Check the key, then try again.',
  saved: 'The configuration is saved. Select a model in the chat to use it.',
  keyHelp: 'Leave this empty to keep the saved key. DeckAgent does not show the key again after you save it.',
  keyAvailable: 'Key available',
  keyUnavailable: savedKeyUnavailable,
  noKey: 'No key',
  noKeyStore: 'This computer has no protected key store. You can use providers that do not need a key.',
  discard: 'Discard the unsaved changes?',
  discardTitle: 'Discard the unsaved changes?',
  discardDescription: 'The changes in the settings are not saved yet.',
  discardConfirm: 'Discard changes',
  confirmRemove: 'Delete this provider? DeckAgent keeps the chat history.',
  confirmRemoveTitle: 'Delete this provider?',
  confirmRemoveDescription: 'DeckAgent keeps the chat history.',
  confirmRemoveLabel: 'Delete provider',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  catalogHelp: 'The catalog does not guarantee access or compatibility. You can type a model ID manually.',
  apiVersion: 'API version',
  apiVersionDefault: '2024-10-21',
  resetDefault: 'Reset default',
  local: 'Local',
  localPresets: 'Local model servers',
  allowedHosts: {
    heading: 'Allowed LAN hosts',
    hint: 'Allow plain HTTP connections to exact LAN host names or IP addresses for model servers, MCP servers, search and URL fetches. A URL scheme or path is not accepted.',
    inputLabel: 'Host name or IP address',
    placeholder: '192.168.1.10',
    add: 'Add host',
    remove: 'Remove',
    removeLabel: (host: string) => `Remove ${host}`,
    limit: 'A maximum of 20 LAN hosts is allowed.',
    duplicate: 'This host is already in the list.',
    invalid: 'Type an exact host name or IP address, without a URL scheme, port or path.',
    saved: 'The allowed LAN hosts are saved.',
    saveFailed: 'The allowed LAN hosts were not saved. Try again.',
    loading: 'Reading allowed LAN hosts…',
  },
} as const

/** The count and the noun, with the plural form when the count is not 1. */
const counted = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`

const workspaceRefusals: Readonly<Record<string, string>> = {
  'drive-root': 'it is the root folder of a drive',
  system: 'it is a Windows system folder, or it contains one',
  'user-folder': 'it is your user folder',
  'key-folder': 'it contains keys or sign-in data',
  'sensitive-folder': 'it contains sensitive repository or secret files',
  'deckagent-data': 'it contains DeckAgent data, or it is inside DeckAgent data',
}

/** The page of a workspace: the title, the composer of a new chat and the chats of the workspace. */
export const workspacePageText = {
  recents: 'Recents',
  noFolder: 'No project folder',
  noFolderTitle: 'The default workspace has no project folder',
  composer: (name: string) => `New chat in ${name}`,
  /** Under the folder of a workspace whose folder DeckAgent cannot read. */
  missingFolder: 'DeckAgent cannot read this folder. Use Change folder in the menu of the workspace.',
} as const

export const workspaceText = {
  label: 'Workspaces',
  defaultSuffix: ' - default',
  checkFolderSuffix: ' - check the folder',
  checkShort: 'Check folder',
  removeCount: (count: number) => `${count} ${count === 1 ? 'chat moves' : 'chats move'} to the default workspace.`,
  defaultTitle: 'Default workspace, with no project folder',
  defaultPath: 'Default - no folder',
  firstRunHint: 'Add a folder to keep the chats of a project together.',
  add: 'Add workspace',
  expand: 'Show the chats of',
  collapse: 'Hide the chats of',
  addTitle: 'Add a workspace for a folder',
  actions: 'Workspace actions',
  rename: 'Rename',
  relink: 'Change folder',
  remove: 'Remove workspace',
  removeDefaultTitle: 'You cannot remove the default workspace',
  adopt: 'Use this folder',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  renameHeading: 'Rename workspace',
  renameHelp: 'The name can have a maximum of 100 characters. A new name keeps the project folder and the chats.',
  nameLabel: 'Workspace name',
  addHeading: 'Add a workspace for a folder',
  relinkHeading: 'Select a different folder for the workspace',
  folderHelp:
    'Type the full path of a folder on this computer. During setup, DeckAgent does not read files in the folder, does not send data to the model and does not write to the folder.',
  folderLabel: 'Folder path',
  folderPlaceholder: 'C:\\Users\\name\\Documents\\project',
  removeHeading: (name: string) => `Remove workspace “${name}”?`,
  removeHelp:
    'DeckAgent keeps the project folder and all its files. The chats of the workspace move to the default workspace, with their conversations, decks and selected models.',
  /** FR-074 and FR-142: name the workspace and say what the user does next; name no unknown cause. */
  unreadableFolder: (name: string) =>
    `Workspace “${name}”: DeckAgent cannot read the files of the project folder. Put the folder back, give read permission again, or select a different folder. You can still open the chats.`,
  differentFolder: (name: string) =>
    `Workspace “${name}”: a different folder is now at the location of the project folder. DeckAgent does not read files in that folder. You can still open the chats.`,
} as const

/** User-facing text for a refused workspace change: what failed and what to do next. Never a raw message. */
export function workspaceErrorText(code: ClientErrorCode, detail: Readonly<Record<string, string | boolean>>): string {
  switch (code) {
    case 'WORKSPACE_FOLDER_REQUIRED':
      return 'No folder is selected. DeckAgent did not set up a workspace.'
    case 'WORKSPACE_FOLDER_INVALID':
      return 'Type the full path of the folder, for example C:\\Users\\name\\Documents\\project.'
    case 'WORKSPACE_FOLDER_UNREADABLE':
      return 'DeckAgent cannot read this folder. Check the path and the access permission, or select a different folder.'
    case 'WORKSPACE_FOLDER_REFUSED': {
      const why = typeof detail.reason === 'string' ? workspaceRefusals[detail.reason] : undefined
      const inside = detail.allowInside === true ? ' You can select a folder inside it.' : ' Select a different folder.'
      return `This folder cannot be a project folder${why ? `: ${why}` : ''}.${inside}`
    }
    case 'WORKSPACE_FOLDER_IN_USE':
      return typeof detail.workspaceName === 'string'
        ? `Workspace “${detail.workspaceName}” uses this folder. Select that workspace, or select a different folder.`
        : 'A different workspace uses this folder. Select that workspace, or select a different folder.'
    case 'WORKSPACE_DEFAULT':
      return 'The default workspace has no project folder. You cannot remove it.'
    case 'WORKSPACE_NAME_EMPTY':
      return 'The workspace name must have at least one character. DeckAgent keeps the old name.'
    case 'WORKSPACE_NAME_TOO_LONG':
      return 'The workspace name can have a maximum of 100 characters. DeckAgent keeps the old name.'
    case 'WORKSPACE_NOT_FOUND':
      return 'This workspace is no longer set up. DeckAgent refreshed the list.'
    case 'WORKSPACES_STALE':
      return 'The workspace list changed in a different place. DeckAgent refreshed the list. Check it, then try again.'
    default:
      return 'The workspace did not change. Check the connection to DeckAgent, then try again.'
  }
}

export const chatListText = {
  unknownTime: 'Update time unknown',
  unreadable: 'This chat cannot be opened',
  slidesUnknown: 'Slides unknown',
  hasSlides: 'Has slides',
  noSlides: 'No slides',
  unreadableName: 'Unreadable chat',
  newChat: 'New chat',
  none: 'No chats yet.',
  untitled: 'Untitled chat',
  working: ' - Working…',
} as const

/** Label, detail and whether the text sends the user to model settings, for each failure code of a request. */
export const requestFailureText: Readonly<Record<string, readonly [string, string, boolean?]>> = {
  OUTLINE_REPAIR_LIMIT: [
    'A valid Outline was not prepared',
    'The two automatic corrections are used. See the remaining errors in the response. DeckAgent keeps the Outline and the images that it saved before.',
  ],
  DESIGN_LAYOUT_INCOMPATIBLE: [
    'The content does not fit the layout',
    'Before you confirm, change the Outline so that the content fits a layout in the catalog. DeckAgent keeps the saved content and progress.',
  ],
  BRIEF_REPAIR_LIMIT: [
    'A valid Brief was not prepared',
    'The two automatic corrections for this request are used. See the remaining field errors in the response. DeckAgent keeps the saved Brief and Outline.',
  ],
  BRIEF_PROPOSAL_REQUIRED: [
    'The Brief was not saved',
    'The model did not send a valid Brief. The request is closed. DeckAgent keeps the data that it saved before.',
  ],
  IMAGE_PREPARATION_REQUIRED: [
    'Not all required images are ready',
    'Change the Outline to change the image query, select a different image or mark the image as optional. Then review it before you confirm.',
  ],
  RESEARCH_IMAGE_CONTEXT_REQUIRED: [
    'The image search state was not restored',
    'Read the current Outline again, then send a request to continue. DeckAgent keeps the saved progress. This turn did not search for images.',
  ],
  RESEARCH_IMAGE_SELECTION_STALE: [
    'The image position or selection changed',
    'Read the current Outline again, then ask DeckAgent to continue the missing images. DeckAgent keeps the saved results.',
  ],
  RESEARCH_IMAGE_ARGUMENTS_INVALID: [
    'The image search or selection command is not valid',
    'This turn did not complete. DeckAgent keeps the saved progress. Send a new request to continue.',
  ],
  SLIDE_CORRECTION_LIMIT: [
    'The slide has no corrections left in this request',
    'See the check errors and the saved slides. DeckAgent stopped to prevent an endless correction loop.',
  ],
  BRIEF_STALE: [
    'The Brief changed',
    'Open the chat again to read the current Brief before you send again. DeckAgent keeps the draft.',
  ],
  OUTLINE_STALE: ['The Outline changed', 'Read the current proposal before you change or confirm it again.'],
  CONFIRMATION_CONFLICT: [
    'The confirmation does not match the current proposal',
    'Open the chat again to read the Outline and the saved results before you try again.',
  ],
  BRIEF_LOCKED: [
    'The Brief is locked for the confirmed deck',
    'See the saved slides. Make a new chat if you need a different deck.',
  ],
  GENERATION_INCOMPLETE: [
    'The deck is not complete',
    'See the saved slides in Preview and the errors of the request. DeckAgent does not continue automatically.',
  ],
  GENERATION_FAILED: [
    'Deck generation failed',
    'Check the tool activity and the saved slides. DeckAgent does not continue automatically.',
  ],
  RESEARCH_UNAVAILABLE: [
    'Research is not available',
    'Check the Tavily configuration, or clear the public source option, then send again. DeckAgent keeps the draft.',
  ],
  RESEARCH_KEY_UNAVAILABLE: ['The research key cannot be read', 'Set up Tavily in Search settings, then try again.'],
  RESEARCH_KEY_REJECTED: ['Tavily refused the key', 'Check the key in Search settings, then try again.'],
  RESEARCH_FREE_ONLY: [
    'Research accepts only the free plan',
    'Keep Tavily on the Researcher plan and turn off PAYG. DeckAgent does not upgrade the plan.',
  ],
  RESEARCH_QUOTA_EXHAUSTED: [
    'No free quota is left',
    'Wait for new quota or clear the research option. DeckAgent does not change to a paid service.',
  ],
  IMAGE_INPUT_UNAVAILABLE: [
    'The model or the connection does not accept images',
    'DeckAgent keeps the file that you sent. Select a model that accepts images, or give a version with text, then send a new request. DeckAgent does not run OCR or change the model automatically.',
  ],
  DRAFT_CONFLICT: [
    'The draft changed',
    'Keep the text that you are writing. Open the chat again to compare it with the latest version, then send again.',
  ],
  DRAFT_NOT_SAVED: [
    'The draft was not saved',
    'Check the connection. DeckAgent keeps the text that you are writing so that you can try again.',
  ],
  ATTACHMENT_NOT_FOUND: [
    'The file is not in this chat',
    'Open the chat again to read the latest status. Add the file again if necessary.',
  ],
  ATTACHMENT_NOT_READY: [
    'The file is not ready yet',
    'Wait until the file is ready, or remove the file from the draft.',
  ],
  ATTACHMENT_REJECTED: [
    'The draft has a file that you cannot use',
    'See the reason at the file, then remove or replace the file before you send.',
  ],
  ATTACHMENT_COUNT_EXCEEDED: [
    'Too many files in the draft',
    'Each request accepts a maximum of 10 new files. Remove some files, then try again.',
  ],
  ATTACHMENT_TOO_LARGE: [
    'The file is too large',
    'Each file can have a maximum of 20 MiB. Make the file smaller, then add it again.',
  ],
  ATTACHMENT_UNREADABLE: [
    'The file cannot be read',
    'Check the document, or give a version with a text layer. This version does not run OCR.',
  ],
  ATTACHMENT_TYPE_UNSUPPORTED: ['This file format is not supported', 'Use TXT, MD, PDF, DOCX, PNG, JPEG, PPTX or ZIP.'],
  ATTACHMENT_NOT_SAVED: [
    'The file was not saved',
    'Check the data folder and the connection. DeckAgent keeps the other parts of the draft.',
  ],
  PARSING_LIMIT_EXCEEDED: [
    'The file is larger than the safe read limit',
    'Divide the document into smaller parts, then add them again.',
  ],
  UPLOAD_CANCELLED: ['The file upload stopped', 'Remove the incomplete file, then add it again if necessary.'],
  REQUEST_EMPTY: ['There is nothing to send', 'Type a request or add at least one ready file.'],
  APPROVAL_NOT_FOUND: [
    'The step that needs permission was not found',
    'Open the chat again to read the latest status. DeckAgent did not give a new permission.',
  ],
  APPROVAL_CONFLICT: [
    'This step already has a decision',
    'A different screen possibly answered. Read the request status again before you continue.',
  ],
  REQUEST_CLOSED: [
    'The request is closed',
    'You cannot give more permissions to this request. Send a new request if you still need that work.',
  ],
  SOURCE_CHANGED: [
    'The source changed',
    'The path or the file no longer matches the current permission. Check the source, then send a new request.',
  ],
  SOURCE_UNAVAILABLE: [
    'The source cannot be read',
    'Check the file or the project folder of the workspace. DeckAgent does not use a different file.',
  ],
  CHAT_UNREADABLE: [
    'This chat cannot be opened',
    'The saved data of the chat cannot be read. The chat stays in the list. The chat that you have open does not change.',
  ],
  SESSION_NOT_FOUND: [
    'The chat was not found',
    'This chat is no longer in the DeckAgent data. DeckAgent refreshed the chat list.',
  ],
  REQUESTS_UNAVAILABLE: [
    'You cannot send requests now',
    'DeckAgent is not connected to the runtime. DeckAgent keeps the draft.',
  ],
  RUNTIME_UNAVAILABLE: [
    'The bundled OpenCode runtime is not ready',
    'Install the dependencies again or repair the DeckAgent installation, then start DeckAgent again. If you set a custom runtime, check its path. DeckAgent keeps the draft.',
  ],
  RUNTIME_VERSION_UNSUPPORTED: [
    'This OpenCode CLI version is not supported',
    'Restore the runtime that comes with DeckAgent, then start DeckAgent again. If you set a custom runtime, check its version and make sure that it runs. DeckAgent keeps the draft.',
  ],
  RUNTIME_CONFIG_UNSAFE: [
    'OpenCode does not run with a safe configuration',
    'DeckAgent stopped before it called the model, because a tool or a plugin was not blocked. Check the OpenCode CLI version.',
  ],
  RUNTIME_PROTOCOL: [
    'The OpenCode result cannot be read',
    'DeckAgent keeps the saved part. Check the OpenCode CLI version, then send a new request.',
  ],
  RUNTIME_INCOMPLETE: [
    'The model did not complete its answer',
    'DeckAgent keeps the saved part. Send a new request when you are ready. DeckAgent does not try again automatically.',
  ],
  RUNTIME_FAILED: [
    'The request did not complete',
    'OpenCode stopped before it completed. Check the connection and the model settings, then send a new request.',
    true,
  ],
  REQUEST_TIMEOUT: [
    'The request ran for too long',
    'DeckAgent keeps the saved part. Check the connection, then send a new request.',
  ],
  REQUEST_NOT_SAVED: [
    'The work of the request was not saved',
    'DeckAgent stopped the request to prevent data loss. DeckAgent keeps the last saved state.',
  ],
  HOST_RESTARTED: [
    'DeckAgent stopped before the request was complete',
    'DeckAgent keeps the saved part. DeckAgent does not run the request again. Send a new request.',
  ],
  HOST_STOPPED: [
    'DeckAgent stopped before the request was complete',
    'DeckAgent keeps the saved part. DeckAgent does not run the request again. Send a new request.',
  ],
  CONTEXT_LIMIT: [
    'The conversation is longer than the model context',
    'DeckAgent keeps the full conversation. Open a new chat, or select a model with a larger context.',
  ],
  // FR-079: the summary could not be written; the request does not finish and the conversation stays as it was.
  CONTEXT_SUMMARY_FAILED: [
    'The conversation summary failed',
    'The conversation is longer than the model context, and DeckAgent cannot summarize it. The conversation does not change. Select a model with a larger context for this chat, or open a new chat.',
  ],
  NO_SELECTABLE_MODEL: [
    'The chat has no model to run',
    'Select a model in this chat, or add a provider and a model in Model settings. DeckAgent keeps the draft.',
    true,
  ],
  PROVIDER_KEY_UNAVAILABLE: [
    'The saved key cannot be used',
    'Type the key again in Model settings. DeckAgent keeps the draft.',
    true,
  ],
  PROVIDER_UNSUPPORTED: [
    'This provider configuration is not supported',
    'Check the API protocol and the key in Model settings. DeckAgent does not change the model automatically.',
    true,
  ],
  PROVIDER_MODEL_UNAVAILABLE: [
    'The provider did not find the model',
    'Check the model ID in Model settings. DeckAgent does not change the model automatically.',
    true,
  ],
  REQUEST_TEXT_TOO_LONG: [
    'The request is too long',
    'Make the text shorter before you send it. DeckAgent keeps the draft.',
  ],
  HOST_BUSY: ['DeckAgent is running too many requests', 'Wait until one request is complete, then send again.'],
  REQUEST_FAILED: [
    'The request did not complete',
    'Check the saved part, the connection and the model settings before you send a new request.',
    true,
  ],
  INVALID_RESPONSE: [
    'The data from the Host cannot be read',
    'Reload the screen or connect again to read the saved part. Check the request status before you send again.',
  ],
  OUTLINE_UNAVAILABLE: [
    'The Outline did not load',
    'Connect again to read the saved Outline. Check the request status before you send again.',
  ],
  PROVIDER_HTTP: [
    'The model provider sent an error',
    'Check the connection and the configuration in Model settings, then send again. DeckAgent does not try again automatically.',
    true,
  ],
  PROVIDER_NETWORK: [
    'The provider connection failed',
    'Check the connection and the Base URL in Model settings, then try again.',
    true,
  ],
  PROVIDER_BAD_REQUEST: [
    'The model provider refused the request',
    'Check the model settings and the request, then try again. DeckAgent does not try again automatically.',
    true,
  ],
  TOOL_LOOP_HALTED: [
    'DeckAgent stopped a repeated tool loop',
    'Check the last tool steps and the model response, then send a new request.',
  ],
  REQUEST_NOT_PAUSED: [
    'This request is not paused',
    'Read the request status again. Only a paused request can continue.',
  ],
  REQUEST_NOT_COMPLETED: [
    'The request did not complete',
    'Check the saved part and the connection, then try again. DeckAgent keeps the saved work.',
  ],
  MODEL_NOT_SELECTED: [
    'This chat has no selected model',
    'Select a model in this chat, then send the request again. DeckAgent keeps the draft.',
    true,
  ],
  PROVIDER_TIMEOUT: [
    'The model provider took too long to answer',
    'Check the connection, then send a new request when you are ready.',
  ],
  PROVIDER_AUTH: [
    'The model provider refused the key or the model',
    'Check the API key and the model permission in Model settings.',
    true,
  ],
  PROVIDER_QUOTA: [
    'The provider account quota is used',
    'Check the account quota in Model settings, then try again.',
    true,
  ],
  PROVIDER_RATE_LIMIT: [
    'The provider usage limit is reached',
    'Wait, or check the account limit, before you send a new request. DeckAgent does not change the model.',
  ],
  MODEL_NOT_SELECTABLE: [
    'This model is no longer available',
    'Select a different model in this chat. DeckAgent did not send the request.',
  ],
  AUTH_REQUIRED: ['This connection is no longer valid', 'Open the browser again from the running Host.'],
  SESSION_BUSY: [
    'The chat has an active request',
    'Wait until it is complete, or stop the request, before you send a different request.',
  ],
  WORKSPACE_REQUEST_ACTIVE: [
    'The workspace has a running request',
    'Wait until the request is complete, or stop it first. DeckAgent did not stop a request.',
  ],
}

/** The text of a failure code. Raw provider or error messages never become UI copy; an unknown code uses a fixed text. */
export function failureFeedback(code?: string): {
  readonly label: string
  readonly detail: string
  readonly code: string | undefined
} {
  const known =
    typeof code === 'string' && Object.hasOwn(requestFailureText, code) ? requestFailureText[code] : undefined
  return {
    label: known?.[0] ?? 'The request did not complete',
    detail: known?.[1] ?? 'Check the saved part, the connection and the model settings before you send a new request.',
    code: known ? code : undefined,
  }
}

/** Whether the failure text of `code` sends the user to model settings. An unknown code does. */
export function failureOffersSettings(code?: string): boolean {
  if (typeof code === 'string' && Object.hasOwn(requestFailureText, code)) return requestFailureText[code]?.[2] === true
  return true
}

export const activityText = {
  outcomes: {
    running: 'running',
    completed: 'completed',
    failed: 'failed',
    stopped: 'stopped',
  } as Readonly<Record<string, string>>,
  names: {
    'Model response': 'Model response',
    'Conversation summary': 'Conversation summary',
    list_sources: 'List project sources',
    read_source: 'Read a project source',
    read_external: 'Read a file outside the scope',
    read_attachment: 'Read an attachment',
    research_public: 'Search public sources',
    stage_brief: 'Propose a Brief',
    stage_outline: 'Propose an Outline',
    read_generation_plan: 'Read the confirmed plan',
    begin_slide: 'Prepare a slide',
    read_slide_draft: 'Read the slide draft',
    record_slide_content: 'Record the slide content',
    record_slide_provenance: 'Record the content sources',
    find_slide_image: 'Find an illustration',
    prepare_slide_images: 'Prepare images for the Outline',
    search_slide_images: 'Search images for the slide content',
    select_slide_image: 'Select and check an image',
    recover_slide_images: 'Find and prepare the missing images',
    validate_slide: 'Check the slide draft',
    append_slide: 'Write the slide content',
    attach_slide_image: 'Add the selected image',
    publish_slide: 'Check and save the slide',
    discard_slide: 'Discard the incomplete slide',
  } as Readonly<Record<string, string>>,
  toolSkipped: ' This step did not run. The request continues.',
} as const

export const requestText = {
  waitingApproval: 'Waiting for your permission',
  disconnected: 'The connection stopped',
  waitingModel: 'Waiting for the model to answer',
  working: 'Working',
  disconnectedDetail:
    'The progress does not update live. The request still runs in DeckAgent. DeckAgent is connecting again to read the saved part.',
  activeDetail: 'The request is still active. You can stop the request.',
  done: 'Done',
  doneWithToolErrors: ' - some steps did not run',
  doneDetail: 'The request is done. You can send a new request.',
  doneToolErrorsDetail: 'A tool step failed, but the request is closed. Check the response below.',
  stopped: 'Stopped',
  stoppedDetail: 'You stopped the request. DeckAgent keeps the completed part and does not continue automatically.',
  notFinished: 'Not complete - ',
  notFinishedSuffix: ' DeckAgent keeps the completed part and does not run the request again.',
  number: (value: string) => `Request ${value}`,
  publicResearch: 'The request lets DeckAgent search public sources through Tavily',
  model: (provider: string, model: string) => `Model: ${provider} / ${model}`,
  activities: (count: number) => counted(count, 'activity', 'activities'),
  noActivity: 'No activity recorded.',
  diagnostic: 'Technical details',
  errorCode: (code: string) => `Error code: ${code}`,
  openSettings: 'Open Model settings',
  retry: 'Put the request back in the input box',
  retryAsk: 'The input box has a draft. Click again to replace it with this request.',
  retryDone: 'The request is in the input box. Press Enter to send it.',
  approvalLabel: 'Give permission for a step',
  approvalTitle: 'Waiting for your permission',
  approvalStep: 'Step: read a file',
  allowOnce: 'Allow once',
  refuse: 'Refuse',
  approvalSaving: 'Saving the decision…',
  approvalFailed:
    'The result is not confirmed. Check the connection or the request status, then try again. You can still stop the request.',
  withDuration: (label: string, duration: string) => `${label} · ${duration}`,
  toolLoopWarning: (tool: string, count: number) =>
    `Warning: repeated calls to ${tool} (${count} times). DeckAgent may stop the request if this continues.`,
} as const

/** The label and body text of the collapsible thinking stream. */
/** The standalone failure card of a failed or interrupted request. */
export const runErrorText = {
  interruptedTitle: 'The answer is not complete',
  interruptedDetail: 'The request stopped before the model completed the answer. DeckAgent keeps the saved part.',
  diagnostics: 'Diagnostics',
  copyDetails: 'Copy details',
  copyFailed: 'The details did not copy.',
  retryNow: 'Retry now',
  openSettings: 'Open model settings',
  editPrompt: 'Edit prompt',
  errorCode: (code: string) => `Error code: ${code}`,
  httpStatus: (status: number) => `HTTP status: ${status}`,
  errorType: (type: string) => `Error type: ${type}`,
  requestId: (id: string) => `Request ID: ${id}`,
  stderrTail: 'Stderr tail',
} as const

/** The standalone card of a request that paused at a safety limit. */
export const runPausedText = {
  stepLimitTitle: 'Paused after reaching the step limit',
  stepLimitDetail: 'DeckAgent stopped at the step limit to keep this run bounded. Continue for up to 8 more steps.',
  budgetTitle: 'Paused at the run safety budget',
  budgetDetail: 'DeckAgent stopped at the run safety budget. Check the model settings before you continue.',
  continueSteps: 'Continue (+8 steps)',
  continue: 'Continue',
  openSettings: 'Open model settings',
} as const

/** The connection and provider retry banner of the conversation. */
export const reconnectText = {
  reconnecting: (attempt: number, maxAttempts: number) => `Reconnecting (${attempt}/${maxAttempts})...`,
  exhausted: 'Connection lost',
  reconnect: 'Reconnect',
  providerRetry: (attempt: number, maxRetries: number) => `Provider busy — retrying (${attempt}/${maxRetries})...`,
} as const

export const thinkingText = {
  streaming: (seconds: number) => `Thinking… · ${seconds}s`,
  done: (seconds: number) => `Thought for ${seconds}s`,
  waiting: (seconds: number) => `Still thinking · ${seconds}s`,
} as const

/** The labels of the tool call inspector. */
export const toolText = {
  categories: {
    fileRead: 'File Read',
    webSearch: 'Web Search',
    deck: 'Deck',
    model: 'Model',
    tool: 'Tool',
  },
  statuses: {
    running: 'Running',
    completed: 'Completed',
    failed: 'Failed',
    stopped: 'Stopped',
  },
  input: 'Input',
  output: 'Output',
  error: 'Error',
  noDetails: 'No details recorded.',
  fetchUrl: 'Fetch web page',
  mcpTool: (server: string, tool: string) => `${server}: ${tool}`,
} as const

/** A short duration for a tool step or a request turn, for example 450ms, 1.2s or 1m 12s. */
export function formatDuration(ms: number): string {
  const value = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0
  if (value < 1000) return `${value}ms`
  if (value < 60_000) {
    const seconds = Math.round(value / 100) / 10
    return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`
  }
  const totalSeconds = Math.floor(value / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`
}

export const conversationText = {
  newChat: 'New chat',
  wordmark: 'DeckAgent',
  conversation: 'Conversation',
  working: 'Working',
  sendingState: 'Sending…',
  sending: 'Sending',
  navigationResizer: {
    label: 'Resize the navigation',
    title: 'Drag to resize the navigation; press twice to reset; use Left and Right arrow keys',
    value: (width: number) => `${width} pixels`,
  },
  hideList: 'Hide the chat list',
  showList: 'Show the chat list',
  settings: 'Settings',
  menuLabel: 'Settings and tools',
  menuNote: 'Runs on your computer',
  modelSettings: 'Model settings',
  theme: 'Theme',
  themeStale: 'The theme changed in a different place. DeckAgent applied the latest setting.',
  themeFailed: 'The theme selection was not saved. Try again.',
  background: 'Background',
  backgroundFailed: 'The background selection was not saved. Try again.',
  backgrounds: {
    none: 'Default',
    koi: 'Koi pond',
    rain: 'Night rain',
    forest: 'Firefly forest',
    stars: 'Starry sky',
    sakura: 'Cherry blossom',
  },
  reconnect: 'Connect again / read history',
  openDeck: 'Open deck',
  startGeneration: 'Try to start the deck',
  continueGeneration: 'Continue the deck',
  startGenerationTitle: 'Try to start with the confirmed Outline. This does not make a new confirmation.',
  continueInput: 'Continue and complete the missing slides.',
  skipInput: 'Skip the remaining questions. Keep the selected source limits.',
  inputPlaceholder: 'Type or paste your request…',
  inputLabel: 'Request text',
  send: 'Send request',
  sendTitle: 'Send request (Enter)',
  stop: 'Stop',
  stopLabel: 'Stop the request',
  summaryBoundary:
    'DeckAgent summarized the conversation above because it is longer than the model context. From here, the model reads the summary instead of the messages above. You can still read all of them.',
  unassignedTool: 'Tool result - request unknown',
  assistant: 'DeckAgent',
  user: 'You',
  interrupted: 'The answer is not complete',
  errorCode: (code: string) => `Error code: ${code}`,
  tooLong: 'The request is too long. Make the text shorter before you send it. DeckAgent keeps the draft.',
  sendOrRemoveFiles:
    'Send or remove the draft files before you continue the confirmed deck. DeckAgent keeps the draft.',
  sendBeforeSkip: 'Send your answer or the draft files before you skip the remaining questions.',
  unsentBeforeConfirm:
    'You have text or files that you did not send. Send a change request or delete the draft before you confirm the Outline on the screen.',
  confirmFailed:
    'The deck generation result is not confirmed. Check the connection and the current Outline before you try again. DeckAgent keeps the saved slides.',
  draftChanged:
    'The draft changed on a different screen. Keep the text that you are writing, and open the chat again to compare before you save or send.',
  draftNotSaved: 'DeckAgent did not save the draft. Check the connection. The text is still in the input box.',
  noProviders:
    'There are no providers. Add a provider and a model in Model settings to send requests. DeckAgent keeps the draft.',
  noModels: 'There are no models. Add a model in Model settings to send requests. DeckAgent keeps the draft.',
  removedModel: (model: string) =>
    `Model ${model} was removed, and this chat has no model now. Select a different model to send. DeckAgent does not select a model automatically.`,
  noModel: 'This chat has no selected model. Select a model to send requests. DeckAgent keeps the draft.',
} as const

/**
 * The keyboard shortcuts dialog of the settings menu. `keys` are the key caps that the dialog shows, `separator` joins
 * them (`+` for keys that you press together, `/` for alternative keys), and `keyName` is what a screen reader reads.
 */
export const shortcutsText = {
  open: 'Keyboard shortcuts',
  title: 'Keyboard shortcuts',
  close: 'Close',
  registry: {
    commandPalette: {
      keyName: 'Control or Command plus K',
      action: 'Open the command palette',
      place: 'Anywhere',
    },
    newChat: { keyName: 'Control or Command plus N', action: 'New chat', place: 'Anywhere' },
    toggleSidebar: {
      keyName: 'Control or Command plus B',
      action: 'Toggle the chat list',
      place: 'Chat screen',
    },
    openSettings: {
      keyName: 'Control or Command plus comma',
      action: 'Open Settings',
      place: 'Anywhere',
    },
    keyboardShortcuts: {
      keyName: 'Question mark',
      action: 'Open keyboard shortcuts',
      place: 'Anywhere when not typing',
    },
    escape: {
      keyName: 'Escape',
      action: 'Close a dialog, or stop the active request',
      place: 'Dialogs and chat',
    },
    saveDeck: {
      keyName: 'Control or Command plus S',
      action: 'Save the deck edit',
      place: 'Deck editor',
    },
    send: { keyName: 'Enter', action: 'Send the request', place: 'Composer' },
    newLine: { keyName: 'Shift plus Enter', action: 'Start a new line', place: 'Composer' },
    firstSlide: { keyName: 'R', action: 'Go to the first slide', place: 'Deck panel' },
    slides: {
      keyName: 'Left arrow or Right arrow',
      action: 'Go to the previous slide or the next slide',
      place: 'Deck panel and present mode',
    },
  },
} as const

function compactCount(value: number): string {
  const rounded = Number(value.toFixed(1))
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** The context window as a short badge, for example 200K. */
function contextSizeText(tokens: number): string {
  if (tokens >= 1_000_000) return `${compactCount(tokens / 1_000_000)}M`
  if (tokens >= 1_000) return `${compactCount(tokens / 1_000)}K`
  return String(tokens)
}

/** A token count as a short label, for example 400, 1.2K or 165K. */
export function formatTokenCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${compactCount(value / 1_000_000)}M`
  if (value >= 1_000) return `${compactCount(value / 1_000)}K`
  return String(Math.round(value))
}

/** The compact context and token meter of the composer. */
export const contextMeterText = {
  label: 'Context and token usage',
  tokens: (input: number | undefined, output: number | undefined) => {
    const parts: string[] = []
    if (input !== undefined) parts.push(`${formatTokenCount(input)} in`)
    if (output !== undefined) parts.push(`${formatTokenCount(output)} out`)
    return parts.join(' · ')
  },
  usageTitle: (usage: RunUsageView) => {
    const tokenPhrase = (value: number, kind: 'input' | 'output') => {
      const rounded = Math.max(0, Math.round(value))
      const formatted = rounded.toLocaleString('en-US')
      return `${formatted} ${kind} ${rounded === 1 ? 'token' : 'tokens'}`
    }
    return [
      counted(usage.modelCalls, 'model call', 'model calls'),
      ...(usage.inputTokens === undefined ? [] : [tokenPhrase(usage.inputTokens, 'input')]),
      ...(usage.outputTokens === undefined ? [] : [tokenPhrase(usage.outputTokens, 'output')]),
    ].join(' · ')
  },
  percent: (value: number) => `${value}%`,
  nearLimit: 'Near limit',
  compact: 'Compact conversation',
  compacting: 'Compacting…',
} as const

/** The runtime cards of Models & Runtimes, the About & Diagnostics list and the onboarding checklist. */
export const runtimesText = {
  heading: 'Runtimes',
  listLabel: 'Agent runtimes',
  rescan: 'Rescan',
  rescanning: 'Rescanning…',
  rescanAll: 'Rescan all',
  rescanFailed: 'The runtime check failed. Try again.',
  version: 'Version',
  executablePath: 'Executable path',
  authHint: 'Sign-in help',
  fixHint: 'How to fix',
  subscription: 'Subscription',
  statuses: {
    ready: 'Ready',
    signInRequired: 'Sign-in required',
    notInstalled: 'Not installed',
    unknown: 'Unknown',
  },
  authMissingBlock: (label: string, hint?: string) =>
    `${label} needs sign-in. ${hint ? `${hint} ` : 'Sign in in a terminal, then click Rescan in Models & Runtimes.'} DeckAgent keeps the draft.`,
  unavailableBlock: (label: string, fixHint?: string) =>
    `${label} is not available. ${fixHint ? `${fixHint} ` : 'Install it or check its path, then click Rescan in Models & Runtimes.'} DeckAgent keeps the draft.`,
} as const

/** The MCP server section of Settings. */
export const mcpSettingsText = {
  heading: 'MCP servers',
  listLabel: 'MCP servers',
  add: 'Add MCP server',
  custom: 'Custom MCP server',
  templates: 'Templates',
  templateCategories: {
    docs: 'Docs',
    design: 'Design',
    issues: 'Issues',
    code: 'Code',
    web: 'Web',
    local: 'Local',
  } as Readonly<Record<string, string>>,
  transports: {
    stdio: 'Local command (stdio)',
    http: 'Remote HTTP',
    sse: 'Remote SSE',
  } as Readonly<Record<string, string>>,
  authModes: {
    none: 'No authentication',
    oauth: 'OAuth sign-in',
  } as Readonly<Record<string, string>>,
  oauthStatuses: {
    'not-required': 'No sign-in needed',
    disconnected: 'Not signed in',
    connected: 'Signed in',
    expired: 'Sign-in expired',
    error: 'Sign-in failed',
  } as Readonly<Record<string, string>>,
  labels: {
    serverId: 'Server ID',
    name: 'Display name',
    transport: 'Transport',
    command: 'Command',
    args: 'Arguments',
    url: 'Server URL',
    authMode: 'Authentication',
    headers: 'Headers',
    enabled: 'Enabled',
    timeoutMs: 'Timeout (ms)',
    timeoutSeconds: 'Timeout (seconds)',
    env: 'Environment variables',
    secret: 'Secret',
  },
  enabledState: (enabled: boolean) => (enabled ? 'Enabled' : 'Disabled'),
  templatesHeading: 'Add from template',
  transportPills: { stdio: 'stdio', http: 'http', sse: 'sse' } as Readonly<Record<string, string>>,
  authModeLabels: { none: 'None', oauth: 'OAuth 2.1' } as Readonly<Record<string, string>>,
  oauthBadges: {
    'not-required': 'No auth',
    disconnected: 'Not connected',
    connected: 'Connected',
    expired: 'Expired',
    error: 'Sign-in failed',
  } as Readonly<Record<string, string>>,
  actions: {
    save: 'Save server',
    test: 'Test & List Tools',
    testing: 'Testing…',
    remove: 'Delete',
    connect: 'Connect',
    disconnect: 'Disconnect',
    complete: 'Complete sign-in',
    cancel: 'Cancel',
    add: 'Add server',
    addRow: 'Add row',
    removeRow: 'Remove row',
  },
  savedSecretPlaceholder: 'Saved (leave blank to keep)',
  timeoutHint: 'Between 5 and 300 seconds. Default 60.',
  invalidTimeout: 'Type a timeout from 5 to 300 seconds.',
  manualCode: 'Manual code paste-back',
  connectFailed: 'The sign-in could not start. Try again.',
  completeFailed: 'The sign-in did not complete. Check the code and try again.',
  testNeedsSave: 'Save the server first.',
  readOnly: 'Read-only',
  argsHelp: 'One argument for each line.',
  testOk: (latencyMs: number, toolCount: number) =>
    `Connected (${Math.round(latencyMs)} ms, ${toolCount} ${toolCount === 1 ? 'tool' : 'tools'})`,
  testFailed: (latencyMs: number, message: string) => `${message} (${Math.round(latencyMs)} ms)`,
  testFailedFallback: 'The MCP server did not answer.',
  authRequired: 'This server needs sign-in before DeckAgent can use its tools.',
  oauthIntro: 'Open the sign-in page, then paste the code from the callback page here.',
  oauthAuthorize: 'Open sign-in page',
  oauthCode: 'Authorization code',
  oauthState: 'State',
  noServers: 'No MCP servers are configured.',
  loading: 'Reading MCP servers…',
  loadFailed: 'The MCP servers could not be read.',
  removeConfirmTitle: 'Remove this MCP server?',
  removeConfirmDescription:
    'DeckAgent removes the server configuration and its saved credentials. Chats keep their history.',
  removeConfirmLabel: 'Remove server',
  saved: 'The MCP server configuration is saved.',
  savedFailed: 'The MCP server was not saved. Check the configuration and try again.',
  toolCount: (count: number) => `${count} ${count === 1 ? 'tool' : 'tools'}`,
  lastTested: (when: string) => `Last tested: ${when}`,
} as const

/** The approval scope choices and refusal guidance of a step that waits for permission. */
export const approvalScopeText = {
  heading: 'Give permission',
  answerLabel: 'Decision',
  allowOnce: 'Allow once',
  allowChat: 'Allow in chat',
  allowWorkspace: 'Allow in workspace',
  linkFolder: 'Link folder',
  refuse: 'Refuse',
  operations: {
    'read-file': 'Read external file',
    'mcp-tool-call': 'External MCP tool',
    'web-fetch': 'Fetch web page',
  } as Readonly<Record<string, string>>,
  readOnly: 'Read-only',
  mayModify: 'May modify data',
  serverTool: (server: string, tool: string) => `${server} / ${tool}`,
  host: (host: string) => `Host: ${host}`,
  folderPath: 'Folder',
  guidanceLabel: 'Message for the agent (optional)',
  guidancePlaceholder: 'Say what to do instead…',
  guidanceHelp: 'The message goes to the model with the refusal. Maximum 500 characters.',
  guidanceTooLong: 'The message can have a maximum of 500 characters.',
  saving: 'Saving the decision…',
  scopes: {
    'allow-once': 'Use this permission for this step only.',
    'allow-chat': 'Use this permission for the same target in this chat.',
    'allow-workspace': 'Use this permission for the same target in this workspace.',
    'link-folder': 'Add this folder as a linked folder of the workspace, then allow it.',
    refuse: 'Do not run this step. You can give the agent a message.',
  } as Readonly<Record<string, string>>,
} as const

/** The permission mode chips of a chat. */
export const permissionModeText = {
  label: 'Permission mode',
  short: { ask: 'Ask', 'auto-read': 'Auto-read' } as Readonly<Record<string, string>>,
  modes: {
    ask: {
      label: 'Ask first',
      hint: 'DeckAgent asks before it reads files outside the workspace, calls MCP tools or fetches URLs.',
    },
    'auto-read': {
      label: 'Auto-approve reads',
      hint: 'DeckAgent runs read-only file, MCP and URL steps without a question. Other steps still ask.',
    },
  } as const,
  planBadge: 'Plan · Read-only',
  planHint: 'Plan mode blocks tools that modify data.',
  grants: 'Grants',
  chatGrants: 'Chat grants',
  workspaceGrants: 'Workspace grants',
  noGrants: 'No saved permissions.',
  loadingGrants: 'Reading permissions…',
  revoke: 'Revoke',
  saveFailed: 'The permission mode was not saved. Try again.',
} as const

/** The conversation mode selector of the composer. */
export const composerModeText = {
  label: 'Conversation mode',
  modes: {
    chat: { label: 'Chat', hint: 'Ask, write and discuss' },
    deck: { label: 'Deck', hint: 'Answer questions, review the outline, build slides' },
    plan: { label: 'Plan', hint: 'Read-only planning' },
    research: { label: 'Research', hint: 'Web search & URL fetch' },
  } as const,
  readOnlyPlan: 'Plan mode does not change files.',
} as const

/** The linked folders section of a workspace. */
export const linkedFoldersText = {
  heading: 'Linked folders',
  label: 'Linked folders of this workspace',
  add: 'Link folder',
  addHeading: 'Link another folder to this workspace',
  folderLabel: 'Folder path',
  folderPlaceholder: 'C:\\Users\\name\\Documents\\shared',
  browse: 'Browse...',
  primary: 'Primary folder',
  rootsLabel: 'File folders',
  statuses: {
    none: 'No folder',
    available: 'Available',
    unreadable: 'Unreadable',
    'different-folder': 'Different folder',
  } as Readonly<Record<string, string>>,
  remove: 'Remove link',
  removeLabel: (name: string) => `Remove linked folder ${name}`,
  limit: 'A workspace can have a maximum of 10 linked folders.',
  duplicate: 'This folder is already linked to the workspace.',
  notFound: 'This linked folder was not found. Reload the workspace, then try again.',
  unreadable: (name: string) =>
    `DeckAgent cannot read the linked folder “${name}”. Check the folder path and access permission.`,
  differentFolder: (name: string) =>
    `A different folder is now at the location of the linked folder “${name}”. DeckAgent does not read files in that folder.`,
  added: 'The folder is linked to the workspace.',
  removed: 'The link is removed. The files on disk stay.',
  loading: 'Reading linked folders…',
  empty: 'This workspace has no linked folders.',
} as const

/** Search provider names, fields and test results in Search & Sources. */
export const searchProviderText = {
  heading: 'Search & Sources',
  providerLabel: 'Search provider',
  providers: {
    tavily: 'Tavily',
    brave: 'Brave Search',
    exa: 'Exa',
    searxng: 'SearXNG',
  } as Readonly<Record<string, string>>,
  keyLabels: {
    tavily: 'Tavily API key',
    brave: 'Brave Search API key',
    exa: 'Exa API key',
    searxng: 'SearXNG API key (optional)',
  } as Readonly<Record<string, string>>,
  baseUrl: 'Base URL',
  baseUrlPlaceholder: 'http://127.0.0.1:8888',
  freeOnly: 'Restrict to free Researcher plan only',
  freeOnlyHelp: 'DeckAgent uses only the free Researcher quota. Turn off PAYG in the Tavily dashboard.',
  searxngHelp: 'Type the Base URL of your SearXNG instance. The API key is optional.',
  test: 'Test search',
  testing: 'Testing…',
  save: 'Save search settings',
  remove: 'Remove search provider',
  saved: (provider: string) => `DeckAgent saved the ${provider} configuration.`,
  testOk: (latencyMs: number) => `Search connection works (${Math.round(latencyMs)} ms)`,
  testFailed: (latencyMs: number, message: string) => `${message} (${Math.round(latencyMs)} ms)`,
  testFailedFallback: 'The search connection failed. Check the provider settings and the network.',
  testRequiresConfig: 'Type the key or Base URL before you test the search connection.',
  loadFailed:
    'DeckAgent cannot connect to the search provider. Check the network, then try again. DeckAgent keeps the old configuration.',
} as const

/** The URL context reference field of the composer. */
export const urlRefText = {
  title: 'Add web URL',
  label: 'Add URL reference',
  placeholder: 'https://example.com/page',
  labelField: 'Label (optional)',
  labelPlaceholder: 'Reference name',
  add: 'Add URL',
  cancel: 'Cancel',
  invalid: 'Type a full HTTPS URL without a user name or password.',
  max: 'A request can reference a maximum of 5 URLs.',
  remove: 'Remove URL reference',
  hint: 'DeckAgent fetches the page when the model uses this reference. Only public HTTPS URLs are accepted.',
} as const

/** The Utility / Small model section of General settings. */
export const utilityModelText = {
  heading: 'Utility / Small model',
  label: 'Utility / Small model',
  sameAsChat: 'Same as chat model',
  help: 'The OpenCode runtime uses this model for conversation summaries and small helper tasks. It uses a BYOK provider.',
  clear: 'Use the chat model',
} as const

export const modelPickerText = {
  choose: 'Select model',
  none: 'No model',
  selected: 'Selected model',
  manageOption: 'Add or manage models…',
  panel: 'Providers and models',
  providers: 'Providers',
  manage: 'Model settings',
  add: 'Add provider',
  search: 'Search models',
  noMatches: 'No models match the search.',
  reasoningEffort: 'Reasoning effort',
  reasoningEfforts: {
    default: 'Default',
    off: 'Off',
    minimal: 'Minimal',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    xhigh: 'Extra high',
  } as Readonly<Record<ReasoningEffort, string>>,
  capabilities: {
    context: contextSizeText,
    vision: 'Vision',
    reasoning: 'Reasoning',
  },
  keyUnavailable: savedKeyUnavailable,
  fixKey: 'Fix key',
  running: 'The running request keeps the old model. The new selection applies to the next request.',
  noModelForProvider: 'This provider has no models. Open Settings to add a model ID.',
  noProvider: 'There are no providers. Click + to add a configuration.',
  favorites: 'Favorites',
  subscriptionRuntimes: 'Subscription Runtimes',
  apiProviders: 'API Providers (OpenCode)',
  subscription: 'Subscription',
  signInRequired: 'Sign in required',
  notInstalled: 'Not installed',
  openSettings: 'Open settings',
  addFavorite: (model: string) => `Add ${model} to favorites`,
  removeFavorite: (model: string) => `Remove ${model} from favorites`,
  favoriteLimit: 'You can keep a maximum of 50 favorite models.',
  runtimeUnavailable: (label: string) => `${label} is not available.`,
  runtimeSignIn: (label: string, hint?: string) => `${label}: sign in required.${hint ? ` ${hint}` : ''}`,
} as const

export const attachmentText = {
  size: (bytes: number) =>
    bytes < 1024
      ? `${bytes} B`
      : bytes < 1048576
        ? `${(bytes / 1024).toFixed(1)} KiB`
        : `${(bytes / 1048576).toFixed(1)} MiB`,
  reasons: {
    ATTACHMENT_UNREADABLE: 'The file cannot be read. Check the file, or give a version with text.',
    ATTACHMENT_TYPE_UNSUPPORTED: 'This file format is not supported.',
    ATTACHMENT_TOO_LARGE: 'The file is larger than 20 MiB. Make it smaller.',
    PARSING_LIMIT_EXCEEDED: 'The file is larger than the safe read limit. Divide the document into smaller parts.',
    UPLOAD_CANCELLED: 'The preparation stopped. Remove the file, then add it again if necessary.',
    ATTACHMENT_NOT_SAVED: 'The file was not saved. Check the local data, then try again.',
    HOST_BUSY: 'DeckAgent is preparing too many files. Try again later.',
    HOST_REQUEST_FAILED: 'The file was not uploaded. Check the connection, then try again.',
  } as Readonly<Record<string, string>>,
  unusable: 'You cannot use this file. Remove the file, then try again.',
  preparing: 'Preparing',
  ready: 'Ready',
  partial: 'Ready - partly read',
  partialNote:
    'DeckAgent made a part smaller or could not read a part. The model uses only the part that the tool returns.',
  preview: 'Preview',
  remove: 'Remove file',
  saving: 'Saving the file to the draft…',
  picker: 'Select attachments',
  add: 'Attach files',
  addTitle: 'Add files - maximum 10 files, 20 MiB for each file',
  draftFiles: 'Draft files',
  previewNote: 'The preview has a limit. The file status shows the parts that DeckAgent did not read or made smaller.',
  closePreview: 'Close preview',
  uploading: 'Uploading…',
  queued: 'Waiting to upload',
  uploadFailed: 'The file was not uploaded. Try again.',
  retry: 'Retry',
  omittedTitle: 'Parts of this file were not read',
  omittedNote: 'DeckAgent did not give these parts to the model:',
  omittedCode: (code: string, entry?: string) => (entry ? `${code} (${entry})` : code),
  copy: 'Copy text',
  copied: 'Copied',
  copyFailed: 'The preview text was not copied. Check the connection and try again.',
} as const

/** Clipboard, drag-and-drop and @mention text of the composer. */
export const composerUploadText = {
  dropTitle: 'Drop files to attach',
  dropHint: 'Folders are not attached here. Add the folder as a Workspace instead.',
  folderBlockedTitle: 'Folders cannot be attached here',
  folderBlocked: 'Add the folder as a Workspace instead, then drop files from it.',
  longPasteTitle: 'Long paste attached as a file',
  longPaste: (chars: string, name: string) => `The ${chars} characters that you pasted became the attachment ${name}.`,
  pasteImageTitle: 'Image added from the clipboard',
  pasteImageFailed: 'The image in the clipboard was not added.',
  clipboardUnavailable: 'The clipboard could not be read.',
} as const

/** The @mention menu of the composer: workspace files, chat attachments and deck slides. */
export const mentionText = {
  label: 'Mention context',
  remove: 'Remove context reference',
  workspace: 'Workspace files',
  attachments: 'Chat attachments',
  slides: 'Deck slides',
  empty: 'No matching files, attachments or slides.',
  searching: 'Searching the workspace…',
  workspaceFile: 'File',
  workspaceFolder: 'Folder',
  attachment: 'Attachment',
  slide: 'Slide',
  optionLabel: (kind: string, name: string, detail?: string) =>
    detail ? `${kind} ${name} ${detail}` : `${kind} ${name}`,
} as const

/** The character counter and soft context budget warning of the composer. */
export const composerText = {
  counter: (count: number, limit: number) => `${count.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')}`,
  counterLabel: (count: number, limit: number) => `${count} of ${limit} characters`,
  budgetWarning: 'Near limit: more than 75% of the context budget is used.',
  budgetWarningTitle: 'Shorten the text or compact the conversation before the limit is reached.',
  sendTitle: (sendKey: 'enter' | 'mod-enter') =>
    sendKey === 'mod-enter' ? 'Send request (Ctrl/Cmd+Enter)' : 'Send request (Enter)',
} as const

export const researchText = {
  removeTitle: 'Remove the research configuration?',
  removeDescription: 'DeckAgent stops sending public source queries with the saved Tavily key.',
  removeConfirmLabel: 'Remove configuration',
  choice: 'Public sources',
  choiceTitle:
    'DeckAgent sends the search query to Tavily. The query can contain data from documents. Maximum 3 searches for each request, free plan only.',
  info: 'Source search details',
  notConfigured: 'Not set up',
  /** Shown under the chips while the public sources choice is on: the disclosure must not depend on a tooltip. */
  checkedNote: 'DeckAgent sends the query to Tavily. It can contain data from your documents. Free plan only.',
  notConfiguredTitle: 'Public source search is not set up. Open the settings to connect Tavily.',
  settings: 'Search settings',
  sources: 'Found sources',
  heading: 'Public sources - Tavily',
  savedKey: 'Key saved',
  environmentKey: 'Key from .env',
  intro:
    'DeckAgent uses only the free plan. When the quota is used, research stops. DeckAgent sends the query to Tavily. DeckAgent does not send full files or the history. Keep the account on the Free plan, and turn off PAYG in the Tavily dashboard.',
  key: 'Tavily API key',
  save: 'Check and save the key',
  saved: 'DeckAgent checked and saved the key for the free account.',
  environment: 'Check the key from .env',
  environmentSaved:
    'The environment key is valid, and the account is free. DeckAgent does not copy the key to the database.',
  remove: 'Remove the research configuration',
  removed: 'Research is off. A request that started keeps the configuration that it had when you sent it.',
  close: 'Close',
  openNote: 'DeckAgent never shows a saved key again. To use .env, click Check the key from .env.',
  reading: 'Reading the sources of the chat…',
  found:
    'These are the actual passages that DeckAgent received. They are not full pages and do not confirm that the source is correct.',
  sourceProviders: {
    tavily: 'Tavily',
    brave: 'Brave',
    exa: 'Exa',
    searxng: 'SearXNG',
    'web-fetch': 'Web page',
  } as Readonly<Record<string, string>>,
  none: 'This chat has no saved research sources.',
  failed:
    'DeckAgent cannot connect to Tavily. Check the network, then try again. DeckAgent keeps the old configuration.',
  errors: {
    PREFERENCES_STALE:
      'The search settings changed in a different place. DeckAgent loaded the latest status. Check it, then try again.',
    RESEARCH_FREE_ONLY:
      'DeckAgent accepts only a free Tavily Researcher account, with no PAYG. Check the plan at Tavily.',
    RESEARCH_QUOTA_EXHAUSTED:
      'The free quota is used, or DeckAgent cannot verify the limit. Wait for new quota. DeckAgent does not upgrade automatically.',
    RESEARCH_KEY_REJECTED: 'Tavily refused the key. Check the key, then try again.',
    RESEARCH_KEY_UNAVAILABLE:
      'The key cannot be read. Add TAVILY_API_KEY to .env and start DeckAgent again, or save the key here.',
    RESEARCH_NOT_SAVED: 'The key was not saved. Check the credential store, or use an environment variable.',
  } as Readonly<Record<string, string>>,
} as const

/** The text of the menu behind the plus button of the composer: files, sources and the choices of a deck. */
export const composerMenuText = {
  open: 'Add files and options',
  label: 'Files and options',
  files: 'Add files',
  addUrl: 'Add web URL',
  mcpServers: 'MCP servers',
  configureMcp: 'Configure MCP...',
  researchChip: 'Public search',
  mcpToggle: (name: string) => `Use ${name} in this chat`,
  mcpChip: (count: number) => `${count} MCP`,
  mcpPillLabel: (count: number) => `${count} MCP server${count === 1 ? '' : 's'} selected. Press to change`,
  urlChip: (count: number) => `${count} URL${count === 1 ? '' : 's'}`,
  urlPillLabel: (count: number) => `${count} URL reference${count === 1 ? '' : 's'}. Press to add another`,
  setUp: 'Set up public sources',
  setUpShort: 'Set up',
  back: 'Back',
  /** The name of a pill for a choice that is on: a press turns it off. */
  turnOff: (name: string) => `${name} is on. Press to turn it off`,
  /** The name of a pill for a list choice that is not the default one: a press opens its list. */
  change: (name: string, value: string) => `${name}: ${value}. Press to change it`,
} as const

/** The text of the deck screens: the Brief workflow, the Outline proposals, the published deck and the sample deck. */
export const deckText = {
  workflow: {
    label: 'Prepare the deck',
    mode: 'Conversation mode',
    chatMode: 'Chat',
    chatModeHint: 'Ask, write and discuss',
    deckMode: 'Deck',
    deckModeHint: 'Answer questions, review the outline, build slides',
    /** The chips show the short text. The full sentence is the tooltip of the chip. */
    materialChip: 'Chat documents',
    material: 'Use the chat documents',
    knowledgeChip: 'Model knowledge',
    knowledge: 'Use the general knowledge of the model',
    researchChip: 'Public sources',
    research: 'Search public sources (free only)',
    researchTitle:
      'DeckAgent sends the query to Tavily. The query can contain data from documents. DeckAgent uses only free quota.',
    images: 'Image options',
    imagesTitle:
      'DeckAgent sends the image query to the source that you select. Tavily uses the key and the free quota. This option does not turn on text source search.',
    imageOptions: [
      ['', 'Keep the current image request'],
      ['none', 'No images'],
      ['attachments', 'Use the attached images'],
      ['public-research', 'Search web images - Tavily - free only'],
      ['commons', 'Search web images - Wikimedia Commons'],
    ],
    /** The text of an image choice on its chip, when the full text is too long for the chip. */
    imageShort: {
      '': 'Current',
      none: 'No images',
      attachments: 'Attached images',
      'public-research': 'Web images - Tavily',
      commons: 'Web images - Commons',
    } as Readonly<Record<string, string>>,
    format: 'Deck format',
    formatOptions: [
      ['', 'Keep the current format request'],
      ['html', 'HTML - HTML Basic - DeckAgent Neutral'],
    ],
    formatShort: { '': 'Current', html: 'HTML Basic' } as Readonly<Record<string, string>>,
    action: 'Outline request type',
    actionOptions: [
      ['revise', 'Answer / ask for Outline changes'],
      ['question', 'Only ask about the Outline'],
      ['clarify', 'Clarify the request'],
    ],
    actionShort: { revise: 'Revise', question: 'Ask', clarify: 'Clarify' } as Readonly<Record<string, string>>,
    questions: 'Open questions',
    blockers: 'Items to resolve',
    skip: 'Skip the remaining questions',
    /** The mark of a question that the Host sends as required. */
    required: 'Required',
    back: 'Back',
    next: 'Next',
    other: 'Other…',
    typeTopic: 'Type the topic in the box below.',
    sendAnswers: 'Press Send to give the selected answers to DeckAgent.',
    /** The place of the question that shows, for a screen reader and for the eye. */
    progress: (position: number, count: number) => position + ' of ' + count,
    /** The topics of the questions after the one that shows, beside the Next button. */
    later: (topics: readonly string[]) => 'Next: ' + topics.join(', '),
    /** The text of a pill for an answered question: a press shows the question again. */
    answered: (topic: string, value: string) => topic + ': ' + value,
    topics: {
      topic: 'Topic',
      audience: 'Audience',
      duration: 'Duration',
      purpose: 'Purpose',
      sources: 'Sources',
      language: 'Language',
      images: 'Images',
      format: 'Format',
      template: 'Template',
      'design-system': 'Design system',
    } as Readonly<Record<string, string>>,
    lockedSummary: 'The Brief is locked for this deck',
    summary: 'Current Brief and assumptions',
    currentSummary: (version: number) => `Current Brief - v${version} and assumptions`,
  },
  inputHints: {
    chat: 'Type your message…',
    collect: 'Describe the deck or answer the questions…',
    question: 'Type a question about the Outline. The Outline does not change…',
    clarify: 'Clarify the request before you change the Outline…',
    revise: 'Describe the changes that you want for the current Outline…',
  },
  brief: {
    fields: {
      topic: 'Topic',
      audience: 'Audience',
      duration: 'Duration',
      durationMinutes: 'Duration (minutes)',
      purpose: 'Purpose',
      language: 'Language',
      images: 'Images',
      format: 'Format',
      requestedFormat: 'Requested format',
      generationFormat: 'Slide generation format',
      template: 'Template',
      'design-system': 'Design System',
      designSystem: 'Design System',
      proposedSlideCount: 'Planned slide count',
      sources: 'Sources',
      requirements: 'Requirements',
      assumptions: 'Assumptions',
      answers: 'Answers',
      themeOverrides: 'Theme changes',
    } as Readonly<Record<string, string>>,
    sourceKinds: {
      attachment: 'Attachment',
      'project-file': 'Project file',
      'approved-file': 'Approved file',
      research: 'Public source',
    },
    sourceReferences: (count: number) => `Saved source references (${count})`,
    sourceReference: (kind: string, sourceId: string, version: number) => `${kind} - ${sourceId} - v${version}`,
    boundTitle: (version: number) => `Brief of proposal v${version}`,
    presenterNotes: 'Presenter notes: requested.',
    field: (label: string, value: string | number) => `${label}: ${value}`,
    requirement: (value: string) => `Requirement: ${value}`,
    assumption: (value: string) => `Assumption: ${value}`,
    material: 'chat documents',
    modelKnowledge: 'general knowledge of the model',
    publicResearch: 'public source search',
    allowedSources: (sources: string) => `Allowed sources: ${sources || 'None selected'}.`,
    imageModes: {
      none: 'No images',
      attachments: 'Use attached images',
      unavailable: 'Image request not met',
    },
    webImages: (provider: 'commons' | 'tavily') =>
      `Web images from ${provider === 'commons' ? 'Wikimedia Commons' : 'Tavily - free only'}. DeckAgent sends the image query to this service.`,
    webImagesUnknown:
      'Web images. See the source that DeckAgent saved with each image. This Brief version does not record the image search service.',
    images: (text: string) => `Images: ${text}`,
    design: (template: string, designSystem: string) => `Template: ${template} - Design System: ${designSystem}`,
    templateNames: { 'html-basic': 'HTML Basic' } as Readonly<Record<string, string>>,
    designSystemNames: { 'deckagent-neutral': 'DeckAgent Neutral' } as Readonly<Record<string, string>>,
    technical: 'Theme and version details',
    versions: (template: string, templateVersion: string, system: string, systemVersion: string) =>
      `${template}@${templateVersion} - ${system}@${systemVersion}`,
    unmetImage: (need: string) => `Image not met: ${need}`,
  },
  outline: {
    label: 'Proposed Outline',
    heading: 'Outline proposal',
    slideOverview: 'Slide overview',
    content: 'Planned content',
    expand: 'Show details',
    collapse: 'Collapse',
    confirm: 'Confirm the outline and make slides',
    revise: 'Ask for outline changes',
    view: 'See the Outline to confirm',
    cancel: 'Cancel the outline',
    target: (version: number, slides: number, briefVersion?: number) =>
      `Outline v${version} - ${counted(slides, 'slide', 'slides')}${briefVersion === undefined ? '' : ` - Brief v${briefVersion}`}`,
    noSlidesYet: 'DeckAgent makes no slides until you confirm.',
    orType: 'Or type the changes that you want in the box below.',
    confirmed: 'Confirmed - read-only',
    layoutBlocked: 'You cannot confirm yet - change the content to fit the layout',
    imagesBlocked: (count: number) => `You cannot confirm yet - required images not ready: ${count}`,
    waiting: 'Current - waiting for your confirmation',
    cancelled: 'Cancelled',
    superseded: 'Old proposal - no longer current',
    layoutFields: { title: 'Title', caption: 'Image caption', content: 'Content' },
    layoutLimit: (slide: number, field: string, actual: number, limit: number) =>
      `Slide ${slide} - ${field}: ${actual} characters, maximum ${limit}. Ask for outline changes to make the text shorter and keep the main points.`,
    layoutMismatch: (slide: number) =>
      `Slide ${slide} - The content does not fit the layout. Ask for outline changes to arrange the content again and keep the selected requirements.`,
    slideTitle: (index: number, title: string) => `${index}. ${title}`,
    attachedImage: (caption?: string) => `Attached image${caption ? `: ${caption}` : ''}`,
    webImage: (query: string, required: boolean) => `Web image: ${query}${required ? ' (required)' : ' (optional)'}`,
    metric: (value: string, label: string) => `${value}: ${label}`,
    summary: (slides: number, briefVersion: number) => `${counted(slides, 'slide', 'slides')} - Brief v${briefVersion}`,
    suggestion: (text: string) => `Suggested change: ${text}`,
    changes: (added: number, removed: number, changed: number, reordered: boolean, fields: string) =>
      `Changes: ${added} new slides, ${removed} removed slides, ${changed} changed slides. ${reordered ? 'New order.' : ''} Brief: ${fields || 'no change'}.`,
    allChanges: 'All changes of the proposal',
    changeKinds: { added: 'Added', removed: 'Removed', changed: 'Changed' },
    change: (kind: string, title: string) => `${kind}: ${title}`,
    overviewChanges: (overview: boolean, suggestions: boolean) =>
      `Overview: ${overview ? 'changed' : 'no change'} - Suggested changes: ${suggestions ? 'changed' : 'no change'}`,
  },
  images: {
    prepared: 'Prepared images - review them before DeckAgent makes slides',
    requiredNote: ' The image is necessary before you confirm.',
    optionalNote: ' The slide will not show this image.',
    reason: (text: string) => `Reason for selection: ${text}`,
    unverified: 'This check uses the source description. The model did not do a visual check.',
    credit: (author: string, license: string) => `${author} - ${license}`,
    source: 'See the source page',
    license: 'Image usage conditions',
    audit: (count: number) => `Image check history (${counted(count, 'check', 'checks')})`,
    check: (host: string, text: string, status?: number) => `${host}: ${text}${status ? ` (HTTP ${status})` : ''}`,
    unreadable: 'The saved image cannot be read. Change the Outline to select the image again.',
    replace: 'Find a different image',
    replaceRequest: (slide: number, title: string, position: number) =>
      `Replace the image on slide ${slide} “${title}”, image position ${position}. Keep the content and the other positions. Set replace:true for this position and find a different image that fits the role.`,
    failures: {
      RESEARCH_IMAGE_LICENSE_REQUIRED: 'DeckAgent cannot verify a license that permits use of the image.',
      RESEARCH_IMAGE_LICENSE_UNSUPPORTED: 'The image license is not supported for this deck.',
      RESEARCH_IMAGE_AUTHOR_REQUIRED: 'The image requires credit, but the author is unknown.',
      IMAGE_PREPARED: 'The image is ready.',
      RESEARCH_IMAGE_SOURCE_UNRESOLVED: 'DeckAgent did not find the source page of the image.',
      RESEARCH_IMAGE_SOURCE_BLOCKED: 'The website blocked access to the image source check.',
      RESEARCH_IMAGE_SOURCE_HTTP: 'The image source page returned an HTTP error.',
      RESEARCH_IMAGE_NETWORK: 'DeckAgent cannot connect to the image source.',
      RESEARCH_IMAGE_RESPONSE_TOO_LARGE: 'The image source data is larger than the download limit.',
      RESEARCH_IMAGE_CONTENT_TYPE: 'The source returned an unsupported format.',
      RESEARCH_IMAGE_TIMEOUT: 'The image check or download took too long.',
      RESEARCH_IMAGE_NORMALIZATION_LIMIT:
        'The image is larger than the processing limit. Select a smaller version or a different image.',
      RESEARCH_IMAGE_DECODE_FAILED: 'The downloaded image data cannot be read. Select a different image.',
      RESEARCH_IMAGE_SELECTION_BUSY:
        'DeckAgent is selecting an image for this position. Wait until the current turn is complete.',
      RESEARCH_IMAGE_SELECTION_STALE: 'The image request changed. Select from the new search results.',
      RESEARCH_IMAGE_DUPLICATE: 'The image is the same as the image at a different position. Select a different image.',
      RESEARCH_IMAGE_NO_MATCH: 'DeckAgent did not find an image that matches the request.',
      RESEARCH_IMAGE_SELECTION_REQUIRED: 'DeckAgent did not select a suitable image.',
      RESEARCH_IMAGE_BUDGET: 'This request reached its image search or selection limit.',
      RESEARCH_KEY_UNAVAILABLE: 'There is no Tavily API key. Add a key in Settings, or select the Commons source.',
      RESEARCH_QUOTA_EXHAUSTED:
        'The Tavily free quota is used. Change the source, or try again when quota is available.',
      RESEARCH_FREE_ONLY: 'The Tavily configuration does not meet the free-only mode.',
      RESEARCH_KEY_REJECTED: 'Tavily refused the API key. Check the key in Settings.',
      RESEARCH_UNAVAILABLE:
        'DeckAgent cannot connect to Tavily. Check the configuration and the connection, or select the Commons source.',
    } as Readonly<Record<string, string>>,
    failure: 'The image is not ready. Change the query, or give an attached image.',
  },
  canvas: {
    label: 'Slide deck',
    title: 'Slide deck',
    present: 'Present',
    close: 'Close',
    previous: 'Previous',
    next: 'Next',
    restart: 'Go to start',
    restartTitle: 'Go to the first slide (R)',
    restartKey: 'R',
    exit: 'Exit',
    slides: 'Slide list',
    navigation: 'Slide navigation',
    frame: 'Saved slide',
    noDeck: 'This chat has no confirmed deck',
    loading: 'Loading the deck',
    progress: (published: number, total: number, generation: string) =>
      `${published}/${total} slides saved${generation}`,
    generation: {
      pending: ' - Confirmed, not scheduled',
      admitted: ' - Making',
      generating: ' - Making',
      generated: ' - Complete',
      incomplete: ' - Not complete, does not continue automatically',
    },
    design: (template: string, designSystem: string, locked: boolean) =>
      `HTML - ${template} - ${designSystem}${locked ? ' - Locked' : ''}`,
    connection: {
      connecting: 'Connecting',
      live: 'Connected',
      reconnecting: 'Connecting again — showing the last saved version',
      error: 'The deck did not load. Connect again.',
    },
    slideState: (pending: boolean, revision: number) => (pending ? 'Not complete' : `Version ${revision}`),
    slideLabel: (number: number, title: string, state: string) => `${number}. ${title} - ${state}`,
    slideShort: (number: number, pending: boolean) => `${number} - ${pending ? 'pending' : 'done'}`,
    position: (index: number, total: number) => `${index} / ${total}`,
    caption: (number: number, total: number, state: string) => `Slide ${number}/${total} - ${state}`,
    pendingSlide: 'This slide is not complete. The completed content will show here after DeckAgent saves it.',
    loadFailed: 'The saved slide did not load. Connect again.',
    loadingSlide: 'Loading the saved slide…',
    noFullscreen: 'The browser does not support full-screen presentation',
  },
  sample: {
    label: 'Sample deck',
    close: 'Close deck',
    frame: 'Sample slide',
    caption: (number: number) => `Slide ${number}/3 - Sample content`,
    fullscreen: 'Full screen',
    noFullscreen: 'The browser does not support full screen',
  },
  resizer: {
    label: 'Resize the slide deck',
    title: 'Drag to resize presentation; use Left and Right arrow keys',
    value: (width: number) => `${width} pixels`,
  },
  editor: {
    editMode: 'Edit slide',
    viewMode: 'View mode',
    undo: 'Undo',
    redo: 'Redo',
    save: 'Save',
    saveTitle: 'Save changes (Ctrl+S)',
    discard: 'Discard',
    retry: 'Retry save',
    saving: 'Saving…',
    saved: 'Saved',
    unsaved: 'Unsaved',
    notesLabel: 'Speaker notes',
    notesToggle: 'Notes',
    notesPlaceholder: 'Add speaker notes for this slide…',
    titleLabel: 'Slide title',
    layoutLabel: 'Layout',
    addSlide: 'Add slide',
    deleteSlide: 'Delete slide',
    moveUp: 'Move earlier',
    moveDown: 'Move later',
    newSlideTitle: 'New slide',
    markRegion: 'Mark for Agent',
    unmarkRegion: 'Unmark region',
    markedRegionsLabel: 'Marked regions for Agent',
    removeMarkedRegion: 'Remove marked region',
    overflowWarning: 'Content overflows the 1280x720 slide bounds',
    overlayLabel: 'Interactive slide overlay',
    inlineEditorLabel: 'Edit slide text',
    formatBarLabel: 'Text formatting',
    fontFamily: 'Font family',
    themeFont: 'Theme font',
    fontSizeDecrease: 'Decrease font size',
    fontSizeIncrease: 'Increase font size',
    bold: 'Bold',
    italic: 'Italic',
    alignLeft: 'Align left',
    alignCenter: 'Align center',
    alignRight: 'Align right',
    textColor: 'Text color',
    resetFormatting: 'Reset formatting',
    resetPosition: 'Reset position',
    resizeGrip: (grip: string) => `Resize ${grip}`,
    layouts: {
      cover: 'Cover',
      section: 'Section',
      'title-body': 'Title & Body',
      'two-column': 'Two Columns',
      'key-figures': 'Key Figures',
      'image-text': 'Image & Text',
      'image-pair': 'Image Pair',
    } as Readonly<Record<string, string>>,
  },
} as const

/** The unified Settings shell: its section names and dialog controls. */
export const settingsShellText = {
  title: 'Settings',
  sectionsLabel: 'Settings sections',
  closeLabel: settingsText.back,
  fullscreen: 'Fullscreen',
  restore: 'Restore',
  sections: {
    general: 'General',
    models: 'Models & Runtimes',
    search: 'Search & Sources',
    mcp: 'MCP servers',
    shortcuts: 'Shortcuts',
    diagnostics: 'About & Diagnostics',
  } as const,
  accountMenu: {
    general: 'General settings',
    models: 'Models & Runtimes',
    diagnostics: 'About & Diagnostics',
    shortcuts: 'Keyboard shortcuts',
    reconnect: 'Connect again / read history',
  },
} as const

/** The General pane of Settings: appearance, default model, send key and notifications. */
export const generalSettingsText = {
  heading: 'General',
  appearance: 'Appearance',
  theme: 'Theme',
  background: 'Background',
  defaultModel: {
    heading: 'Default model',
    label: 'Default model',
    none: 'No default model',
    clear: 'Clear default',
    help: 'New chats start with this model when it is available.',
    byokGroup: 'API Providers (OpenCode)',
  },
  sendKey: {
    heading: 'Composer',
    label: 'Send key',
    enter: 'Enter',
    modEnter: 'Ctrl/Cmd+Enter',
    help: 'Choose which key sends a message from the composer.',
  },
  notifications: {
    heading: 'Notifications',
    desktop: 'Desktop notifications',
    sound: 'Notification sound',
    help: 'DeckAgent asks this browser for permission the first time that you turn on desktop notifications.',
  },
  saveFailed: 'The preference was not saved. Try again.',
  loading: 'Reading the preferences…',
} as const

/** The About & Diagnostics pane of Settings. */
export const diagnosticsSettingsText = {
  heading: 'About & Diagnostics',
  about: 'About this app',
  appVersion: 'App version',
  nodeVersion: 'Node version',
  platform: 'OS platform',
  dataRoot: 'Data folder',
  copyPath: 'Copy path',
  copySuccess: 'The data folder path was copied.',
  copyFailed: 'The data folder path was not copied.',
  storage: 'Storage',
  storageLabels: {
    databases: 'Databases',
    attachments: 'Attachments',
    decks: 'Decks',
    runtime: 'Runtime',
    total: 'Total',
  } as const,
  runtime: {
    heading: 'Runtime process',
    available: 'Runtime available',
    unavailable: 'Runtime unavailable',
    executablePath: 'Executable path',
    version: 'Version',
    searchedLocations: 'Searched locations',
    fixHint: 'Fix hint',
    rescan: 'Rescan runtime',
    rescanning: 'Rescanning runtime…',
    rescanFailed: 'The runtime check failed. Try again.',
  },
  export: {
    label: 'Export diagnostics (.zip)',
    busy: 'Preparing diagnostics…',
    success: 'The diagnostics bundle was downloaded.',
    failed: 'The diagnostics bundle was not downloaded.',
  },
  loading: 'Reading the diagnostics…',
  loadFailed: 'The diagnostics information could not be read.',
  retry: 'Try again',
} as const

/** The first-run onboarding checklist and workspace zero-state starter prompts. */
export const onboardingText = {
  heading: 'Set up DeckAgent',
  intro: 'Finish these steps to send your first request.',
  steps: {
    runtime: {
      label: 'Agent runtime ready',
      ready: 'Ready',
      pending: 'Not available',
    },
    provider: {
      label: 'Model provider configured',
      ready: 'Configured',
      pending: 'Not configured',
    },
    workspace: {
      label: 'Workspace folder attached (optional)',
      ready: 'Folder attached',
      pending: 'No folder attached',
    },
  } as const,
  checkRuntime: 'Check runtime',
  rescanRuntime: 'Rescan runtime',
  addProvider: 'Add provider',
  chooseFolder: 'Choose folder',
  dismiss: 'Dismiss',
  dismissFailed: 'The onboarding state was not saved. Try again.',
  startersHeading: 'Starter prompts',
  starterPrompts: [
    'Outline a 10-slide pitch deck',
    'Summarize notes from my workspace',
    'Review a draft slide structure',
    'Turn a report into executive takeaways',
  ] as const,
  chooseFolderHeading: 'Add a workspace folder',
  folderLabel: 'Folder path',
  folderPlaceholder: 'C:\\Users\\name\\Documents\\project',
  addFolder: 'Add workspace',
  cancel: 'Cancel',
  close: 'Close',
  folderFailed: 'The workspace was not added. Check the folder path, then try again.',
} as const

/** Actionable buttons inside the `requests-unavailable` banner of the composer. */
export const requestsUnavailableText = {
  openModels: 'Open Models & Runtimes',
  checkRuntime: 'Check Runtime',
} as const

export const codeBlockText = {
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'The code did not copy. Check the connection and try again.',
  expand: (lines: number) => `Expand (${lines} lines)`,
  collapse: 'Collapse',
} as const

/** The labels of the conversation message actions, the rail and the jump-to-latest control. */
export const conversationUxText = {
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'The message did not copy. Check the connection and try again.',
  thinkingOnly: 'Thinking',
  jumpToLatest: 'Jump to latest',
  messageRail: 'Message navigation',
  jumpToMessage: (number: number) => `Jump to message ${number}`,
} as const

/** The labels and failure text of the queued sends above the composer. */
export const queueText = {
  label: 'Queued messages',
  heading: (count: number) => counted(count, 'queued message', 'queued messages'),
  edit: 'Edit',
  save: 'Save',
  cancel: 'Cancel',
  moveUp: 'Move up',
  moveDown: 'Move down',
  delete: 'Delete',
  sendNow: 'Send now',
  inputLabel: 'Queued message text',
  full: 'The queue is full. Wait for a queued message to start, or remove one, before you send another.',
  failedTitle: 'The queue did not change',
  editFailed: 'The queued message was not changed. Check the connection and try again.',
  reorderFailed: 'The queue order was not changed. Check the connection and try again.',
  deleteFailed: 'The queued message was not removed. Check the connection and try again.',
  sendNowFailed: 'The queued message did not start. Check the connection and try again.',
  sendQueuedTitle: 'Send and queue this message (Enter)',
} as const

/** Sidebar FTS5 chat search. */
export const sidebarSearchText = {
  label: 'Search chats',
  placeholder: 'Search chats…',
  searching: 'Searching…',
  empty: 'No chats match the search.',
  results: 'Chat search results',
  snippetLabel: 'Matching message',
} as const

/** Chat row context menu, inline rename and delete confirmation. */
export const chatActionsText = {
  actions: 'Chat actions',
  actionsFor: (name: string) => `Chat actions: ${name}`,
  rename: 'Rename',
  renameLabel: 'Chat name',
  pin: 'Pin',
  unpin: 'Unpin',
  move: 'Move to workspace',
  moveBlocked: 'Stop the active request before moving this chat.',
  moveEmpty: 'No other workspace is available.',
  moveTo: (name: string) => `Move to ${name}`,
  archive: 'Archive',
  unarchive: 'Unarchive',
  delete: 'Delete',
  deleteTitle: (name: string) => `Delete chat “${name}”?`,
  deleteDescription: 'DeckAgent deletes the chat, its deck, its files and its runtime data.',
  deleteConfirm: 'Delete chat',
  deleted: (name: string) => `Chat “${name}” deleted.`,
} as const

/** Status marks, the archived section and labels of chat rows. */
export const chatStatusText = {
  pinned: 'Pinned',
  working: 'Working',
  waitingApproval: 'Waiting for approval',
  queued: (count: number) => `${count} queued`,
  archivedHeading: (count: number) => `Archived (${count})`,
  archivedShow: 'Show archived chats',
  archivedHide: 'Hide archived chats',
} as const

/** Folder actions of a workspace. */
export const workspaceMenuText = {
  openExplorer: 'Open in Explorer',
  openExplorerDisabled: 'The folder is not available.',
  copyPath: 'Copy path',
  copyPathDisabled: 'The workspace has no folder path.',
  pathCopied: 'Path copied',
  pathCopyFailed: 'The path was not copied',
  openedExplorer: 'Opened in Explorer',
} as const

/** Native folder picker, recent folders and workspace delete options. */
export const workspaceDialogText = {
  browse: 'Browse folder…',
  recentLabel: 'Recent folders',
  recentHint: 'Choose a recent folder or type the path.',
  pickerBusy: 'A folder picker is already open',
  deleteHeading: 'What happens to the chats of this workspace?',
  deleteActionDefault: 'Move chats to Default',
  deleteActionMove: 'Move chats to another workspace',
  deleteActionDelete: 'Delete chats permanently',
  deleteTargetLabel: 'Target workspace',
  deleteTargetEmpty: 'No other workspace is available.',
  deleteDiskNote: 'The local folder and its files on disk are NOT deleted.',
  deleteMoveCount: (count: number, name: string) => `${count} ${count === 1 ? 'chat moves' : 'chats move'} to ${name}.`,
  deleteRemoveCount: (count: number) =>
    `${count} ${count === 1 ? 'chat and its deck are' : 'chats and their decks are'} deleted. The files in the project folder stay on disk.`,
  deleteActive: 'A chat in this workspace has an active request. Stop the request, then try again.',
  openActiveChat: 'Open active chat',
} as const

/** Read-only workspace file tree and preview dialog. */
export const workspaceFileText = {
  panelLabel: 'Workspace files',
  show: 'Browse files',
  hide: 'Hide files',
  filterLabel: 'Filter workspace files',
  filterPlaceholder: 'Filter files…',
  loading: 'Reading files…',
  empty: 'No files to show.',
  noMatches: 'No files match the filter.',
  loadFailed: 'The files cannot be read.',
  truncated: 'The folder has more entries than DeckAgent can show.',
  agentRead: 'Agent read',
  directoryExpand: (name: string) => `Show files in ${name}`,
  directoryCollapse: (name: string) => `Hide files in ${name}`,
  previewTitle: (name: string) => `Preview ${name}`,
  readOnly: 'Read-only preview',
  loadingPreview: 'Reading the file…',
  previewFailed: 'The file cannot be read.',
  copy: 'Copy',
  copied: 'File content copied',
  copyFailed: 'The file content was not copied',
  previewTruncated: 'The preview is truncated.',
  previewOmitted: (names: readonly string[]) => `Not shown: ${names.join(', ')}`,
  imageAlt: (name: string) => `Preview of ${name}`,
  close: 'Close',
} as const
