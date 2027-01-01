import type { LayoutCoverage } from '@deckagent/host-contracts'
import type { ClientErrorCode } from './api/client.ts'

/** Shell copy of the React app. Every user-visible string of new React code lives here. */
export const appText = {
  appName: 'DeckAgent',
  loadingWorkspace: 'Opening the workspace…',
  missingChat: 'This chat does not exist. The main screen is open now.',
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
  BRAND_FILE_COUNT_EXCEEDED: 'A setup takes up to 10 files. Remove a file first.',
  BRAND_FILE_NOT_FOUND: 'The file is no longer there.',
  BRAND_FILE_USE_INVALID: 'This file cannot have this use.',
  BRAND_ASSET_NOT_FOUND: 'A file of this design system is missing.',
  BRAND_ASSET_TOO_LARGE: 'A logo file can be up to 256 KiB, and a font file up to 2 MiB.',
  DESIGN_RULES_EMPTY: 'Write brand rules or add a file that DeckAgent can read.',
  DESIGN_LOGO_PLACEMENT_MISSING: 'Choose where the logo goes on the slides.',
  DESIGN_START_DECK_NOT_FOUND: 'This deck is no longer available. Choose another start.',
  DESIGN_CHANGE_UNAVAILABLE: 'You can change the design system when all slides are generated.',
  DESIGN_LAYOUT_INCOMPATIBLE: 'The content does not fit the layout',
  DESIGN_PROPOSAL_CONFLICT:
    'The draft still has a conflict, an open question or a failed check. Check the review, then try again.',
  DESIGN_PROPOSAL_MISSING: 'The model gave no design system. Nothing is saved. Try again or choose another model.',
  DESIGN_PROPOSAL_NOT_FOUND: 'The proposal is no longer there. Read the brand rules again.',
  DESIGN_SYSTEM_BUILT_IN: 'A built-in design system never changes and is never deleted.',
  PRICING_DRAFT_FAILED:
    'The agent could not draft three plans. Include names, prices and units, or enter them by hand.',
  DESIGN_SYSTEM_NAME_INVALID: 'Give a name of 1 to 200 characters.',
  DESIGN_SYSTEM_NAME_TAKEN: 'Another design system has this name. Choose another name.',
  DESIGN_SYSTEM_NOT_FOUND: 'This design system is not in the list any more. The list is up to date again.',
  DESIGN_SYSTEM_UNCHANGED: 'The deck already uses this version of the design system.',
  DESIGN_SYSTEMS_STALE: 'The design systems changed. The list is up to date again. Try again.',
  DESIGN_SYSTEMS_UNREADABLE: 'A saved design system cannot be read.',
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
  MODEL_NOT_SELECTABLE: 'This model is no longer available',
  NEW_ENDPOINT_REQUIRES_KEY: 'A new endpoint needs a key',
  NO_SELECTABLE_MODEL: 'The chat has no model to run',
  OUTLINE_REPAIR_LIMIT: 'A valid Outline was not prepared',
  OUTLINE_STALE: 'The Outline changed',
  OUTLINE_UNAVAILABLE: 'The Outline did not load',
  PARSING_LIMIT_EXCEEDED: 'The file is larger than the safe read limit',
  PREFERENCES_STALE: 'The display settings changed',
  PROTOCOL_IMMUTABLE: 'You cannot change the protocol of a saved provider',
  PROVIDER_AUTH: 'The model provider refused the key or the model',
  PROVIDER_BUSY: 'The provider is busy',
  PROVIDER_CHECK_FAILED: 'The provider check failed',
  PROVIDER_HTTP: 'The model provider sent an error',
  PROVIDER_ID_TAKEN: 'This provider already exists',
  PROVIDER_KEY_REQUIRED: 'The provider needs a key',
  PROVIDER_KEY_REFUSED: 'The provider refused the key',
  PROVIDER_KEY_UNAVAILABLE: 'The saved key cannot be used',
  PROVIDER_MODEL_UNAVAILABLE: 'The provider did not find the model',
  PROVIDER_NAME_EXISTS: 'This provider name is already in use',
  PROVIDER_NO_ANSWER: 'The provider did not answer',
  PROVIDER_NOT_FOUND: 'The provider was not found',
  PROVIDER_RATE_LIMIT: 'The provider usage limit is reached',
  PROVIDER_TIMEOUT: 'The model provider took too long to answer',
  PROVIDER_UNSUPPORTED: 'This provider configuration is not supported',
  PROVIDERS_STALE: 'The provider list changed',
  REQUEST_CLOSED: 'The request is closed',
  REQUEST_EMPTY: 'There is nothing to send',
  REQUEST_FAILED: 'The request did not complete',
  REQUEST_NOT_FOUND: 'The request was not found',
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
  UPLOAD_CANCELLED: 'The file upload stopped',
  WORKSPACES_STALE: 'The workspace list changed',
  WORKSPACE_DEFAULT: 'You cannot remove the default workspace',
  WORKSPACE_FOLDER_IN_USE: 'Another workspace uses this folder',
  WORKSPACE_FOLDER_INVALID: 'The workspace path is not valid',
  WORKSPACE_FOLDER_REFUSED: 'No permission to read the workspace folder',
  WORKSPACE_FOLDER_REQUIRED: 'No workspace folder is selected',
  WORKSPACE_FOLDER_UNREADABLE: 'The workspace folder cannot be read',
  WORKSPACE_NAME_EMPTY: 'The workspace name is empty',
  WORKSPACE_NAME_TOO_LONG: 'The workspace name is too long',
  WORKSPACE_NOT_FOUND: 'The workspace was not found',
  WORKSPACE_REQUEST_ACTIVE: 'The workspace has a running request',
}

export function formatClientError(code: ClientErrorCode): string {
  return errorText[code]
}

export const settingsText = {
  protocols: {
    'chat-completions': 'OpenAI Chat Completions',
    responses: 'OpenAI Responses',
    'anthropic-messages': 'Anthropic Messages',
    gemini: 'Google Gemini',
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
  /** Why Get model catalog is off on a provider that is not saved. */
  saveFirst: 'Save the provider first',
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
  keyUnavailable: 'The saved key cannot be used',
  noKey: 'No key',
  noKeyStore: 'This computer has no protected key store. You can use providers that do not need a key.',
  discard: 'Discard the unsaved changes?',
  confirmRemove: 'Delete this provider? DeckAgent keeps the chat history.',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  catalogHelp: 'The catalog does not guarantee access or compatibility. You can type a model ID manually.',
} as const

/** The count and the noun, with the plural form when the count is not 1. */
const counted = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`

const workspaceRefusals: Readonly<Record<string, string>> = {
  'drive-root': 'it is the root folder of a drive',
  system: 'it is a Windows system folder, or it contains one',
  'user-folder': 'it is your user folder',
  'key-folder': 'it contains keys or sign-in data',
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
  PROVIDER_TIMEOUT: [
    'The model provider took too long to answer',
    'Check the connection, then send a new request when you are ready.',
  ],
  PROVIDER_AUTH: [
    'The model provider refused the key or the model',
    'Check the API key and the model permission in Model settings.',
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
  working: 'Working…',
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
} as const

export const conversationText = {
  newChat: 'New chat',
  designSystems: 'Design systems',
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
  shortcuts: [
    { keys: ['Enter'], separator: '+', keyName: 'Enter', action: 'Send the request', place: 'Composer' },
    {
      keys: ['Shift', 'Enter'],
      separator: '+',
      keyName: 'Shift plus Enter',
      action: 'Start a new line',
      place: 'Composer',
    },
    { keys: ['R'], separator: '+', keyName: 'R', action: 'Go to the first slide', place: 'Deck panel' },
    {
      keys: ['←', '→'],
      separator: '/',
      keyName: 'Left arrow or Right arrow',
      action: 'Go to the previous slide or the next slide',
      place: 'Deck panel and present mode',
    },
    {
      keys: ['Esc'],
      separator: '+',
      keyName: 'Escape',
      action: 'Close a dialog or leave present mode',
      place: 'Dialogs and present mode',
    },
  ],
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
  running: 'The running request keeps the old model. The new selection applies to the next request.',
  noModelForProvider: 'This provider has no models. Open Settings to add a model ID.',
  noProvider: 'There are no providers. Click + to add a configuration.',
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
} as const

export const researchText = {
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
  setUp: 'Set up public sources',
  setUpShort: 'Set up',
  back: 'Back',
  /** The name of a pill for a choice that is on: a press turns it off. */
  turnOff: (name: string) => `${name} is on. Press to turn it off`,
  /** The name of a pill for a list choice that is not the default one: a press opens its list. */
  change: (name: string, value: string) => `${name}: ${value}. Press to change it`,
} as const

/** The text of the deck screens: the Brief workflow, the Outline proposals, the published deck and the sample deck. */
export const designSystemsText = {
  details: 'View design',
  createFromThis: 'Create from this',
  startFromDesign: 'Use as a starting point',
  backToLibrary: 'Back to library',
  searchLabel: 'Search design systems',
  searchPlaceholder: 'Search styles',
  noMatches: 'No matching styles',
  clearSearch: 'Clear search',
  emptyHeading: 'Your designs will appear here',
  emptyBody: 'Describe a style or start from a presentation you already have.',
  createDesignSystem: 'Create a design system',
  noReport: 'This design system has no import report.',
  original: (name: string, version: number) => `Started from ${name} · v${version}`,
  layoutLibrary: 'Detected layouts',
  settingLabel: (key: string) => key.replace(/([A-Z])/g, ' $1').toLowerCase(),
  pixels: (value: number) => `${value} px`,
  style: 'Surface and grid settings',
  components: 'Component styles',
  visual: 'Visual guidance',
  excludeLayout: (name: string) => `Remove ${name}`,
  roles: { required: 'Required', preferred: 'Preferred', forbidden: 'Forbidden' },
  origins: { sample: 'Sample', agent: 'Agent', deck: 'Deck', user: 'Your selection' },
  sampleTitle: 'Quarterly review',
  sampleBody: 'Results and next steps',
  title: 'Design systems',
  intro: 'Create a reusable style for your slides, or start from a design below.',
  builtIn: 'Built-in',
  yours: 'Yours',
  defaultBadge: 'Default',
  builtInMeta: 'Built-in design system',
  builtInNote: 'Built-in design systems never change. To change one, start a new design system from it.',
  empty: 'Your saved designs will appear here.',
  saved: (date: string) => 'Saved ' + date,
  actions: (name: string) => 'Actions: ' + name,
  newDesignSystem: 'New design system',
  newFrom: (name: string) => 'New design system from ' + name,
  edit: 'Edit',
  delete: 'Delete',
  cancel: 'Cancel',
  close: 'Close design systems',
  deleteTitle: (name: string) => 'Delete ' + name + '?',
  deleteBody: (name: string) => 'Each deck that uses ' + name + ' keeps its theme. You cannot undo this.',
  confirmDelete: (name: string) => 'Delete ' + name,
  loading: 'Loading the design systems…',
  retry: 'Try again',
} as const

export const designSystemSetupText = {
  basePreview: 'Starting style',
  draftPreview: 'Draft preview',
  savedPreview: 'Saved style',
  previewMode: 'Slide preview',
  enlarge: 'Enlarge slide',
  closePreview: 'Close slide preview',
  coverPreview: 'Cover',
  coverStyle: 'Cover style',
  contentPreview: 'Content',
  cardsPreview: 'Cards',
  figuresPreview: 'Key figures',
  tablePreview: 'Table',
  quotePreview: 'Quote',
  previousSample: 'Previous sample',
  nextSample: 'Next sample',
  sampleSlidesLabel: 'Sample slides',
  sampleSlideCount: (current: number, total: number) => `Sample content only · ${current} / ${total}`,
  sampleCaptions: {
    cover: 'Cover style and logo placement · Sample content only',
    content: 'Headings, body text and spacing · Sample content only',
    cards: 'Card fills, borders and headings · Sample content only',
    figures: 'Key figures and labels · Sample data only',
    table: 'Table rows and headings · Sample data only',
    quote: 'Quote and attribution · Sample content only',
  },
  samplePointsTitle: 'Audience overview',
  samplePoints: [
    'Most readers open the report on a phone.',
    'They look for the result first and for the method later.',
    'One idea on each slide keeps their attention.',
  ] as const,
  sampleCardsTitle: 'How we work',
  sampleCards: [
    ['Explore', 'Understand the needs of the people involved.'],
    ['Design', 'Turn ideas into a working prototype.'],
    ['Test', 'Learn from real feedback.'],
  ] as const,
  sampleFiguresTitle: 'Results of the quarter',
  sampleFigures: [
    ['72%', 'Reach'],
    ['48%', 'Engagement'],
    ['61%', 'Retention'],
  ] as const,
  sampleFiguresNote: 'Sample data only',
  sampleTableTitle: 'Sample project plan',
  sampleTableRows: [
    ['Phase', 'Duration', 'Team'],
    ['Discovery', '2 weeks', 'Research'],
    ['Prototype', '3 weeks', 'Design'],
    ['Evaluation', '1 week', 'Product'],
  ] as const,
  sampleQuoteTitle: 'What guides us',
  sampleQuote: '“A good presentation gives every idea room to breathe.”',
  sampleQuoteBy: 'Design team / Field notes',
  steps: ['Describe', 'Preview', 'Save'] as const,
  setupHeading: 'What should your slides look like?',
  setupSubtitle: 'Describe a style, pick an example or add a file.',
  startingStyleLabel: 'Starting style',
  changeStartingStyle: 'Change starting style',
  livePreviewNote: 'Live preview · Apply to keep these changes in your draft.',
  saveNote: 'Existing presentations stay unchanged.',
  defaultFont: 'System font',
  filesIntro: 'Drop a file here or choose one below. A single logo or an old slide deck is enough.',
  logoHint: 'A logo appears on your slides. Describe any colors you want to use.',
  chooseImageUse: 'Choose Logo to place the image on slides. Choose Style reference to use its colors.',
  largeImageUse: 'Choose Style reference to use its colors. For a logo, choose a file up to 256 KiB.',
  chooseFontUse: 'Choose Heading font or Body font to use this font on slides.',
  imageHint: 'To use this image for style, allow the model to see it below.',
  previewPending: 'The sample will update when your draft is ready.',
  revisionPending: 'Your current draft stays here while the changes are prepared.',
  editingPreview: 'Live preview',
  newVersion: 'Save changes',
  references: 'Slides or documents',
  assets: 'Logos, images or fonts',
  chooseAssets: 'Choose logos, images or fonts',
  draftLabel: 'Your request',
  latestChange: 'Latest change',
  fontSample: 'Typography',
  headingSample: 'Heading',
  typeSample: 'Aa',
  namePlaceholder: 'Lam Studio',
  bodySample: 'Body text',
  palette: 'Colors',
  startTitle: 'Choose a starting point',
  startIntro: 'Choose a design or a deck to copy its style. The original stays unchanged.',
  continue: 'Continue',
  cancel: 'Cancel',
  back: 'Back',
  decksUnchanged: 'Decks do not change.',
  change: 'Change',
  rulesTitle: 'New design system',
  editTitle: (name: string) => 'Change ' + name,
  rulesIntro: 'Describe the look in your own words or add a file below. You can use color names without codes.',
  examples: 'Try a style',
  styles: [
    { label: 'Calm', words: 'Use soft greens, a light background and plenty of space.' },
    { label: 'Bold', words: 'Use a dark background, bold white headings and bright orange accents.' },
    { label: 'Warm', words: 'Use a cream background, warm brown text and rounded shapes.' },
  ],
  compare: 'Compare with starting style',
  showDraft: 'Show draft',
  baseNote: 'This sample shows the starting style. Create a preview to see your changes.',
  comparing: 'You are viewing the starting style. Your draft stays unchanged.',
  colorRoles: ['Accent', 'Accent 2', 'Accent 3', 'Text', 'Background'],
  originalColor: 'Starting style',
  contextLabel: 'Add purpose, audience or style',
  backToRequest: 'Back to request',
  backToPreview: 'Back to preview',
  draftWaits:
    'Your draft is still here. A change on this page needs a new preview, and that preview replaces the draft.',
  keepStyle: 'Preview this deck’s style or describe what you want to change.',
  startsFrom: (name: string) => 'Starts from ' + name,
  rulesLabel: 'Brand and style',
  reference: 'Style reference',
  visualConsent:
    'Send reference images, slide images and the first four PDF pages per file to the selected model. Leave this off for text and local analysis only.',
  purpose: 'What will this design be used for?',
  audience: 'Who will see it?',
  direction: 'Design direction',
  purposeHint: 'Investor update, classroom, product demo…',
  audienceHint: 'Investors, students, customers…',
  directionHint: 'Describe the look or explore options at review.',
  rulesHint: 'I want a calm look for my class slides. Use soft greens and large titles.',
  readWith: 'Model',
  readWithNote: 'DeckAgent sends your rules to the provider of this model, and to no other service.',
  modelOption: (provider: string, model: string) => provider + ' · ' + model,
  noModel: 'Add a model in Settings to create a preview.',
  read: 'Create preview',
  readingTitle: 'Creating your preview',
  running: (model: string) => 'Running · ' + model,
  reviewTitle: 'Preview your design',
  stop: 'Stop',
  stopped: 'The reading stopped. Nothing is saved.',
  draftKept: (cause: string) => cause.replace(/\.$/, '') + '. Your last draft is still available.',
  conflict: (subject: string, values: readonly string[]) =>
    'Choose one value for ' + subject + '. The options are ' + values.join(' and ') + '.',
  optionLabel: (value: string) => 'Use ' + value,
  answer: 'Edit request',
  sampleCaption: 'Sample slide',
  themeValues: 'Colors, fonts and spacing',
  role: 'Role',
  value: 'Value',
  from: 'From',
  yourRules: 'Your rules',
  keptFrom: (name: string) => 'Kept from ' + name,
  rulesInWords: 'Style rules',
  ruleBelow: (line: string) => 'Below \u201c' + line + '\u201d',
  ruleKind: (rule: string) => 'Priority of the rule: ' + rule,
  removeRule: (rule: string) => 'Remove the rule: ' + rule,
  readFiles: 'Text files',
  readFile: (file: string, kind: 'guideline' | 'document') =>
    file + ' \u00b7 ' + (kind === 'guideline' ? 'Brand guideline' : 'Document, not used for design rules'),
  notUsed: 'Not used',
  unusedParts: (count: number) =>
    (count === 1
      ? '1 part of your request or your files is not used.'
      : count + ' parts of your request or your files are not used.') + ' See why',
  notUsedOther: (text: string, reason: string, from: { readonly file: string; readonly location: string } | null) =>
    from === null ? text + ' · ' + reason : text + ' · ' + reason + ' · ' + from.file + ', ' + from.location,
  fromFile: (file: string, location: string) => file + ', ' + location,
  notUsedFont: (role: string, value: string) =>
    value + ' for ' + role + ' · DeckAgent uses the system font in this version.',
  continueToSave: 'Continue to save',
  saveBlocked: 'You can save when no rules disagree.',
  saveQuestions: 'To save, answer each question and select Update preview.',
  saveTitle: 'Name and save',
  name: 'Name',
  keepsName: (name: string, version: number) =>
    'The design system keeps its name ' + name + ' and gets version ' + version + '.',
  reviewBack: 'Review',
  save: 'Save design system',
  nameTaken: (name: string) => 'The design system ' + name + ' has this name. Choose another name.',
  startOptionTitle: 'Saved designs',
  deckStartTitle: 'Or start from a deck',
  deckStartNote:
    'DeckAgent takes the theme, the rules and the logo and fonts of the deck. It takes no text, image or slide, and the deck does not change.',
  decksLabel: 'Decks',
  noDecks: 'No deck has slides yet.',
  untitledDeck: 'Untitled chat',
  deckChanged: (date: string) => 'Changed ' + date,
  logoPlacementTitle: 'Logo on slides',
  logoPlacementNote:
    'The logo sits in the margin of each new slide, so it does not cover or move the content. On the small slide, the dashed boxes are the places that the logo can take.',
  logoCornerLabel: 'Logo corner',
  logoSizeLabel: 'Logo size',
  choosePlacement: 'Choose…',
  logoCorners: {
    'top-left': 'Top left',
    'top-right': 'Top right',
    'bottom-left': 'Bottom left',
    'bottom-right': 'Bottom right',
  },
  logoSizes: { small: 'Small', medium: 'Medium', large: 'Large' },
  placementNeeded: 'Choose where the logo goes on the slides.',
  placementFromRules: 'From your rules',
  placementChosen: 'Your choice',
  removeAsset: (name: string) => 'Remove ' + name,
  brandFiles: 'Design references',
  optional: '(optional)',
  brandFilesNote:
    'Add up to 10 files. Each file can be up to 20 MiB, including reference images. Logos can be up to 256 KiB. Fonts can be up to 2 MiB.',
  chooseFiles: 'Choose brand files',
  filesLabel: 'Brand files that you added',
  fileAdding: 'Adding',
  fileReady: 'Ready',
  fileUseLabel: (name: string) => 'Use of ' + name,
  noUse: 'Not used',
  automaticUse: 'Automatic',
  logoRole: 'Logo',
  headingFontRole: 'Heading font',
  bodyFontRole: 'Body font',
  assetsTitle: 'Logo and fonts',
  frameTitle: 'Slide frame',
  frameFromFile: (count: number, file: string, location: string) =>
    `${count} ${count === 1 ? 'shape' : 'shapes'} from ${file} (${location})`,
  frameKept: (count: number, name: string) => `${count} ${count === 1 ? 'shape' : 'shapes'} kept from ${name}`,
  removeFrame: 'Remove the slide frame',
  slideLayoutTitle: 'Slide layout',
  slideLayoutFromFile: (file: string, location: string) => `From ${file} (${location})`,
  slideLayoutKept: (name: string) => `Kept from ${name}`,
  marginLine: (px: number) => `Margin ${px} px`,
  titleAlignLine: (align: 'left' | 'center') => (align === 'center' ? 'Titles in the centre' : 'Titles on the left'),
  coverLine: 'Cover slide',
  sectionLine: 'Section slide',
  chromeLine: (role: 'page-number' | 'deck-title' | 'section-title', corner: string) =>
    `${role === 'page-number' ? 'Page number' : role === 'deck-title' ? 'Deck title' : 'Section title'} in the ${corner.replace('-', ' ')} corner`,
  removeSlideLayout: 'Remove the slide layout',
  assetLine: (use: string, name: string) => use + ' · ' + name,
  removeFile: (name: string) => 'Remove ' + name,
  missedNote: 'DeckAgent may not have found every rule in your text.',
} as const

export const deckDesignText = {
  button: (name: string) => 'Design system of the deck: ' + name,
  newerVersion: (version: number) => 'Version ' + version + ' available',
  changed: (name: string) => 'The deck now uses ' + name + '.',
  kept: 'Content, slide order and the design changes on single slides stay as they were.',
  replaced: 'Replaced in the deck theme:',
  values: (from: string, to: string) => from + ' → ' + to,
  checked: (slides: number, titles: readonly string[]) => {
    const checked = 'Checked ' + slides + ' ' + (slides === 1 ? 'slide' : 'slides') + ' again'
    if (!titles.length) return checked + ': all passed.'
    const one = titles.length === 1
    return (
      checked +
      '. ' +
      titles.length +
      (one ? ' slide has' : ' slides have') +
      ' a layout warning: ' +
      titles.join(', ') +
      '.'
    )
  },
  dismiss: 'Dismiss',
} as const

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
      ['html', 'HTML - HTML Basic'],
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
    /** Beside the preselected choice: the words of the user that name this design system. */
    matches: (quote: string) => 'Matches “' + quote + '”',
    manageDesignSystems: 'Manage design systems',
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
      agenda: 'Agenda',
      cards: 'Cards',
      'big-number': 'Big Number',
      timeline: 'Timeline',
      quote: 'Quote',
      table: 'Table',
      closing: 'Closing',
    } as Readonly<Record<string, string>>,
  },
} as const

export const pricingText = {
  open: 'Pricing slides',
  quick: 'Pricing slides demo',
  quickTitle: 'Try a pricing slide',
  quickNote: 'Start with DeckAgent Neutral. Your layouts and pricing slides will stay in this design system.',
  name: 'Design system name',
  create: 'Create & open pricing',
  quickPlaceholder: 'Studio A',
  cancel: 'Cancel',
  loading: 'Loading pricing slides…',
  title: 'Slide title',
  save: 'Save slide',
  saving: 'Saving…',
  newSlide: 'New slide',
  slideLabel: (index: number, title: string) => 'Slide ' + index + ' · ' + title,
  saved: (name: string) => 'Saved to ' + name,
  defaultLayout: (layout: string) => 'New slides use ' + layout,
  cards: 'Cards',
  table: 'Table',
  plan: (index: number) => 'Plan ' + index,
  price: (index: number) => 'Price ' + index,
  unit: (index: number) => 'Unit ' + index,
  plans: 'Plan',
  amount: 'Price',
  unitTitle: 'Unit',
  featured: 'Highlight',
  none: 'None',
  preview: 'Slide preview',
  export: 'Download HTML',
  gallery: 'Saved slides',
  changeNote: 'Saving sets this layout for future pricing slides. Other slides keep their layouts.',
  editNote: 'Changes stay in this preview until you save.',
  reload: 'Reload saved slides',
  stale: 'This design changed in another window. Reload to see the latest slides.',
  invalid: 'Enter a title and three plans with names, prices and units. Use up to two decimal places.',
  discard: 'Discard the changes to this preview?',
  ask: 'Ask agent',
  model: 'Model',
  loadingModels: 'Loading models…',
  instructions: 'Describe three plans',
  noModel: 'Add a model in Settings to draft with the agent. You can also enter prices below.',
  example: 'Create three plans for a launch. Trial is free, Pro is 79 USD, Team is 199 USD. Highlight Pro.',
  notice: 'The selected model receives your prompt. Review the result before saving.',
  stop: 'Stop drafting',
  generate: 'Draft slide',
  sample: {
    title: 'Plans',
    featured: 1,
    plans: [
      { label: 'Trial', value: 0, unit: 'USD' },
      { label: 'Pro', value: 49, unit: 'USD' },
      { label: 'Team', value: 199, unit: 'USD' },
    ],
  },
  deleteNote: 'Deleting this design system also removes its local pricing slides.',
}

/** The slides of a deck have one accent color. The other two stay in the design system as guidance. */
const GUIDANCE_COLOR = 'Guidance, not on slides'

export const designReviewText = {
  keepBase: 'Use the starting design',
  edit: 'Edit design',
  apply: 'Apply to draft',
  cancel: 'Discard edits',
  adjust: 'What would you like to change?',
  send: 'Update preview',
  purpose: 'Purpose',
  audience: 'Audience',
  direction: 'Design direction',
  details: 'Design details and sources',
  backToOverview: 'Back to overview',
  sections: {
    colors: 'Colors',
    typography: 'Typography',
    layout: 'Layout & spacing',
    components: 'Components',
    visual: 'Images & icons',
    logo: 'Logo',
    rules: 'Design rules',
    sources: 'Details and sources',
  },
  paletteGroups: {
    slide: 'Slide colors',
    supporting: 'Supporting colors',
  },
  paletteRoles: {
    'color.accent': 'Primary accent',
    'color.accent2': 'Second accent · ' + GUIDANCE_COLOR,
    'color.accent3': 'Third accent · ' + GUIDANCE_COLOR,
    'color.background': 'Slide background',
    'color.surface': 'Cards',
    'color.text': 'Headings and text',
    'color.muted': 'Muted text',
    'color.border': 'Borders and lines',
    'color.onAccent': 'Text on accent',
    'cover.background': 'Cover background',
    'cover.text': 'Cover text',
    'cover.gradient': 'Cover gradient',
    'section.background': 'Section background',
    'section.text': 'Section text',
  } as Readonly<Record<string, string>>,
  searchColorsLabel: 'Search colors by name or use',
  searchColorsPlaceholder: (count: number) => `Search ${count} colors`,
  noMatchingColors: 'No matching colors',
  colorsCount: (count: number) => `${count} colors`,
  noLogo: 'No logo',
  noRules: 'No rules',
  rulesCount: (count: number) => `${count} ${count === 1 ? 'rule' : 'rules'}`,
  standardSummary: 'Standard',
  noVisualGuidance: 'No image or icon guidance set.',
  noComponentStyles: 'Uses default component styles.',
  restoreColor: (label: string) => `Restore ${label}`,
  hue: 'Hue',
  saturation: 'Saturation',
  lightness: 'Lightness',
  adjustColors: 'Adjust colors',
  layoutSummary: 'Layouts',
  layoutName: (id: string) =>
    id === 'two-column' ? 'Two columns' : id.charAt(0).toUpperCase() + id.slice(1).replaceAll('-', ' '),
  sampleLayouts: 'Sample layouts',
  coverageLine: (row: LayoutCoverage[number]): string => {
    const unit = { layout: 'Layout', slide: 'Slide', page: 'Page' }[row.unit] + ' ' + row.index
    const slides =
      row.read.length === 0 ? 'No slides' : (row.read.length === 1 ? 'Slide ' : 'Slides ') + row.read.join(', ')
    const target =
      row.status === 'unmapped'
        ? 'Unmapped'
        : (row.status === 'mapped' ? 'Mapped to ' : 'Approximated by ') + designReviewText.layoutName(row.target)
    return `${row.sample}. ` + [row.file, unit, ...(row.unit === 'layout' ? [slides] : []), target].join(' / ')
  },
  textContrast: (colors: readonly string[]) =>
    'The text is hard to read: Text color is too close to ' + colors.join(' and ') + '. Change one of these colors.',
  frameContrast: 'The text is hard to read on the slide frame. Change Text color, or remove the slide frame.',
  typography: 'Text sizes, spacing and grid',
  layoutRules: 'Layouts and style rules',
  nameDesign: 'Give this design a name you’ll recognize in your library.',
  titleFont: 'Heading font',
  bodyFont: 'Body font',
  changeChoice: (role: string, options: readonly string[]) =>
    'Choose one ' + role.toLowerCase() + '. The options are ' + options.join(' and ') + '.',
  suggested: 'Model suggestion',
  inherited: 'Inherited',
  edited: 'Your edit',
  references: 'Visual references',
  questions: 'Questions for you',
  answerHint: 'Type your answer',
  longRevision: 'Shorten your answers or your request to 16,000 characters in total.',
  noLayout: 'No preferred layout. You can still use this design.',
  notes: 'Review notes',
  slideColors: 'Your slides use these colors in similar amounts. Choosing between them is optional.',
  logoNeeded: 'Choose a logo corner and size before you save.',
  checkNeeded: 'Resolve the issues in the draft before you save.',
  presets: 'Explore a direction',
  guidanceOnly: 'The design system keeps these settings as guidance. The slides of a deck do not use them.',
  guidanceColors: { 'color.accent2': GUIDANCE_COLOR, 'color.accent3': GUIDANCE_COLOR } as Readonly<
    Record<string, string>
  >,
  current: 'Original',
  minimal: 'Minimal',
  editorial: 'Editorial',
  modular: 'Modular',
  group: 'Component',
  layout: 'Add a layout',
  keep: 'No change',
  rule: 'Add a rule',
  kind: 'Rule priority',
  tokens: { radius: 'Corner radius', gap: 'Spacing', border: 'Border', gridColumns: 'Grid columns' },
  colors: {
    'color.accent': 'Accent color',
    'color.accent2': 'Second accent',
    'color.accent3': 'Third accent',
    'color.onAccent': 'Text on accent',
    'color.text': 'Text color',
    'color.muted': 'Muted text',
    'color.background': 'Background',
    'color.surface': 'Surface',
    'color.border': 'Border color',
  },
  type: {
    'type.display': 'Display size',
    'type.heading': 'Heading size',
    'type.body': 'Body size',
    'type.caption': 'Caption size',
    'type.lineHeight': 'Line height',
    'space.unit': 'Spacing unit',
  },
  surface: 'Component styles',
  componentGap: 'Component gap',
  componentRadius: 'Component radius',
  componentBorder: 'Component border',
  visual: 'Visual guidance',
  visualNote: 'Guidance for the selected element',
  invalid: 'Check the values and try again.',
  invalidSizes: (limits: {
    readonly 'type.body': number
    readonly 'space.unit': number
    readonly 'type.lineHeight': number
  }) =>
    `Use up to ${limits['type.body']} px for a text size, up to ${limits['space.unit']} px for the spacing unit and up to ${limits['type.lineHeight']} for the line height. Each value must be above 0.`,
  invalidSurface: (limits: { readonly radius: number; readonly border: number; readonly gridColumns: number }) =>
    `Use whole numbers: up to ${limits.radius} px for a radius or a spacing, up to ${limits.border} px for a border and up to ${limits.gridColumns} grid columns.`,
  guidance: 'For example, make headings larger and use fewer colors.',
} as const

const themeNames: Readonly<Record<string, string>> = {
  ...designReviewText.colors,
  ...designReviewText.type,
  'font.heading': designReviewText.titleFont,
  'font.body': designReviewText.bodyFont,
}

export function themeName(role: string): string {
  return Object.hasOwn(themeNames, role) ? (themeNames[role] ?? role) : role
}

const observedRoles: Readonly<Record<string, string>> = {
  background: 'Background',
  surface: 'Surface',
  accent: 'Accent',
  heading: 'Heading text',
  body: 'Body text',
}

export function slideColorNote(message: string) {
  const match =
    /^Observed (\w+) colors are close\. Review (#[\da-fA-F]{6}(?:, #[\da-fA-F]{6})* and #[\da-fA-F]{6})\.$/.exec(
      message,
    )
  const role = match?.[1]
  if (!role || !Object.hasOwn(observedRoles, role) || !match?.[2]) return undefined
  return { label: observedRoles[role], colors: match[2].split(/, | and /) }
}

export function reviewMessage(message: string) {
  if (message === 'No preferred layout was identified.') return designReviewText.noLayout
  return message.replace(/\b(?:color|type|space|font)\.\w+/g, key => themeName(key).toLowerCase())
}

const LOW_CONTRAST = 'Increase contrast between color.text and '
const FRAME = 'the frame'

/** The problems that block the save. One problem names each color that is too close to the text color. */
export function blockingIssues(messages: readonly string[]) {
  const behind = messages.flatMap(message =>
    message.startsWith(LOW_CONTRAST) ? [message.slice(LOW_CONTRAST.length, -1)] : [],
  )
  const colors = behind.filter(item => item !== FRAME).map(themeName)
  return [
    ...(colors.length > 0 ? [{ text: designReviewText.textContrast(colors), isColor: true }] : []),
    ...(behind.includes(FRAME) ? [{ text: designReviewText.frameContrast, isColor: true }] : []),
    ...messages
      .filter(message => !message.startsWith(LOW_CONTRAST))
      .map(message => ({ text: reviewMessage(message), isColor: false })),
  ]
}
