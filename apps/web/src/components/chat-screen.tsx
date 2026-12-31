import type { ContextRef, MarkedSlideRegion, WebSession, WebSettings } from '@deckagent/host-contracts'
import {
  AlignLeft,
  ArrowUp,
  ChevronUp,
  Cpu,
  Globe,
  History,
  Info,
  Keyboard,
  PanelLeft,
  SlidersHorizontal,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClipboardEvent as ReactClipboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useToast } from '../contexts/toast-context.tsx'
import type { Conversation } from '../hooks/use-conversation.ts'
import { usePanelResizer } from '../hooks/use-panel-resizer.ts'
import type { PanelBounds } from '../hooks/use-panel-resizer.ts'
import {
  contextBudgetWarnRatio,
  longPasteAutoAttachChars,
  requestLimit,
  sendBlocked,
  useConversation,
} from '../hooks/use-conversation.ts'
import { DeckScreens, useDeckScreens } from '../hooks/use-deck-screens.ts'
import { NEW_CHAT_EVENT, STOP_RUN_EVENT, TOGGLE_SIDEBAR_EVENT } from '../hooks/use-global-shortcuts.ts'
import { useMenu } from '../hooks/use-menu.ts'
import { useMotion } from '../hooks/use-motion.ts'
import { usePreferences } from '../hooks/use-preferences.ts'
import { requestNotificationPermissionOnce } from '../hooks/use-run-notifications.ts'
import { maxQueuedRequests, useRunQueue } from '../hooks/use-run-queue.ts'
import { useWorkspaceFileSearch } from '../hooks/use-workspace-files.ts'
import { useWorkspaces } from '../hooks/use-workspaces.ts'
import {
  composerText,
  composerUploadText,
  conversationText,
  deckText,
  mentionText,
  queueText,
  requestsUnavailableText,
  settingsShellText,
  urlRefText,
  workspacePageText,
} from '../text.ts'
import { AttachmentDraft, AttachmentPicker, AttachmentPreviewDialog } from './attachment-draft.tsx'
import { SidebarChatSearch } from './chat-list.tsx'
import { ContextMeter } from './context-meter.tsx'
import { ConversationMessages } from './conversation-messages.tsx'
import { ComposerMenu } from './composer-menu.tsx'
import { DeckWorkflow, ModeChip } from './deck-workflow.tsx'
import { DropOverlay } from './drop-overlay.tsx'
import { KeyboardShortcutsDialog } from './keyboard-shortcuts-dialog.tsx'
import { MentionMenu } from './mention-menu.tsx'
import type { MentionGroup, MentionOption } from './mention-menu.tsx'
import { ModelPicker } from './model-picker.tsx'
import { OutlineDock } from './outline-card.tsx'
import type { OutlineActions } from './outline-card.tsx'
import { PermissionModeControl } from './permission-mode-control.tsx'
import { PublishedDeck } from './published-deck.tsx'
import { QueuedSendStack } from './queued-send-stack.tsx'
import { ReconnectBanner } from './reconnect-banner.tsx'
import { ResearchDialog } from './research-controls.tsx'
import type { ResearchDialogHandle } from './research-controls.tsx'
import { SampleDeck } from './sample-deck.tsx'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { WorkspaceControls } from './workspace-controls.tsx'
import { WorkspaceFilesPanel, WorkspaceRecents, WorkspaceTitle } from './workspace-page.tsx'

/** Opens the chat and reports a failure in the conversation. Resolves to true when the chat is open afterwards. */
async function openChat(conversation: Conversation<DeckScreens>, chat: WebSession): Promise<boolean> {
  const work = conversation.open(chat)
  conversation.run(work)

  try {
    await work
  } catch {
    return false
  }
  return conversation.currentId === chat.sessionId
}

/** Starts a chat in the workspace in use and reports a failure in the conversation. */
async function startChat(conversation: Conversation<DeckScreens>): Promise<void> {
  const work = conversation.newChat()
  conversation.run(work)
  await work.catch(() => undefined)
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem('deckagent-nav') === 'collapsed'
  } catch {
    return false
  }
}

const navigationWidthKey = 'deckagent-nav-width'
const navigationMinimum = 200
const navigationMaximum = 480
const conversationMinimum = 320

/** The width that the user gave the navigation, or nothing for the width of the stylesheet. */
function readNavigationWidth(): number | undefined {
  try {
    const width = Number(localStorage.getItem(navigationWidthKey))
    return Number.isFinite(width) && width > 0 ? width : undefined
  } catch {
    return undefined
  }
}

function saveNavigationWidth(width: number | undefined): void {
  try {
    if (width === undefined) localStorage.removeItem(navigationWidthKey)
    else localStorage.setItem(navigationWidthKey, String(width))
  } catch {
    /* Optional layout preference. */
  }
  // The slide deck beside the conversation fits itself again to the space that is left.
  window.dispatchEvent(new Event('resize'))
}

/** The navigation never leaves the conversation less than 320 pixels, with a slide deck beside it too. */
function navigationBounds(): PanelBounds {
  const deck = [...document.querySelectorAll<HTMLElement>('.deck-sidebar')].reduce(
    (sum, node) => sum + (node.offsetParent ? node.getBoundingClientRect().width : 0),
    0,
  )
  const room = Math.floor(innerWidth - deck - conversationMinimum)
  return { minimum: navigationMinimum, maximum: Math.max(navigationMinimum, Math.min(navigationMaximum, room)) }
}

/** The quick settings launcher of the navigation, with menu semantics and arrow-key movement through its items. */
function AccountMenu(props: {
  readonly onOpenSettings: (section: 'general' | 'models' | 'diagnostics') => void
  readonly onReconnect: () => void
}) {
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const menu = useMenu({ width: 280, align: 'start' })
  const choose = (action: () => void) => () => {
    menu.close()
    action()
  }
  // The menu item that opened the dialog is hidden now, so the focus goes back to the menu button.
  const closeShortcuts = () => {
    setShortcutsOpen(false)
    menu.close(true)
  }
  return (
    <>
      <button
        {...menu.triggerProps}
        type="button"
        className="account-trigger group"
        title={conversationText.settings}
        aria-haspopup="menu"
        aria-controls="account-menu"
      >
        <span className="account-avatar">
          <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden />
        </span>
        <span className="account-label">{conversationText.settings}</span>
        <ChevronUp
          size={14}
          strokeWidth={1.75}
          aria-hidden
          className="account-chevron ml-auto shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180"
        />
      </button>
      <div
        {...menu.menuProps}
        id="account-menu"
        className="account-menu"
        role="menu"
        aria-label={conversationText.menuLabel}
      >
        <p className="menu-note">{conversationText.menuNote}</p>
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          className="settings-open"
          title={settingsShellText.accountMenu.general}
          onClick={choose(() => props.onOpenSettings('general'))}
        >
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden />
          {settingsShellText.accountMenu.general}
        </Button>
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          title={settingsShellText.accountMenu.models}
          onClick={choose(() => props.onOpenSettings('models'))}
        >
          <Cpu size={18} strokeWidth={1.75} aria-hidden />
          {settingsShellText.accountMenu.models}
        </Button>
        <Button
          type="button"
          variant="menu"
          role="menuitem"
          title={settingsShellText.accountMenu.diagnostics}
          onClick={choose(() => props.onOpenSettings('diagnostics'))}
        >
          <Info size={18} strokeWidth={1.75} aria-hidden />
          {settingsShellText.accountMenu.diagnostics}
        </Button>
        <Button type="button" variant="menu" role="menuitem" onClick={choose(() => setShortcutsOpen(true))}>
          <Keyboard size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
          {settingsShellText.accountMenu.shortcuts}
        </Button>
        <Button type="button" variant="menu" role="menuitem" id="reconnect" onClick={choose(props.onReconnect)}>
          <History size={18} strokeWidth={1.75} aria-hidden />
          {settingsShellText.accountMenu.reconnect}
        </Button>
      </div>
      <KeyboardShortcutsDialog open={shortcutsOpen} onClose={closeShortcuts} />
    </>
  )
}

interface MentionTrigger {
  readonly at: number
  readonly end: number
  readonly query: string
}

function findMentionTrigger(value: string, caret: number): MentionTrigger | undefined {
  const before = value.slice(0, caret)
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before)
  if (!match) return undefined
  const query = match[1] ?? ''
  return { at: caret - query.length - 1, end: caret, query }
}

function contextRefLabel(reference: ContextRef): string {
  if (reference.kind === 'workspace-file' || reference.kind === 'workspace-folder')
    return reference.label ?? reference.path
  if (reference.kind === 'attachment') return reference.label ?? reference.attachmentId
  if (reference.kind === 'url') return reference.label ?? reference.url
  return reference.label ?? reference.slideId
}

function contextRefKey(reference: ContextRef): string {
  if (reference.kind === 'workspace-file' || reference.kind === 'workspace-folder')
    return `${reference.kind}:${reference.path}`
  if (reference.kind === 'attachment') return `attachment:${reference.attachmentId}`
  if (reference.kind === 'url') return `url:${reference.url}`
  return `slide:${reference.slideId}`
}

function contextBudgetRatio(conversation: Conversation<DeckScreens>, settings: WebSettings): number | undefined {
  const usage = conversation.usage
  const inputTokens = usage?.inputTokens
  if (!usage || typeof inputTokens !== 'number' || !Number.isFinite(inputTokens)) return undefined
  let window = usage.contextWindow
  if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) {
    const selection = conversation.selectedModel ?? conversation.current?.selection
    const provider = selection ? settings.providers.find(item => item.id === selection.provider) : undefined
    const descriptor = selection ? provider?.modelDescriptors?.find(item => item.id === selection.model) : undefined
    const candidate = descriptor?.capabilities?.contextWindow
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) window = candidate
  }
  if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) return undefined
  return inputTokens / window
}

function dragHasFiles(data: DataTransfer | null): boolean {
  if (!data) return false
  const types = data.types ? Array.from(data.types) : []
  if (types.includes('Files')) return true
  if (data.files && data.files.length > 0) return true
  const items = data.items ? Array.from(data.items) : []
  return items.some(item => item.kind === 'file')
}

function droppedFiles(data: DataTransfer | null): { readonly files: readonly File[]; readonly hasDirectory: boolean } {
  const files: File[] = []
  let hasDirectory = false
  const items = data?.items ? Array.from(data.items) : []
  for (const item of items) {
    if (item.kind !== 'file') continue
    const candidate = item as DataTransferItem & {
      webkitGetAsEntry?: () => { readonly isDirectory?: boolean } | null
    }
    const entry = typeof candidate.webkitGetAsEntry === 'function' ? candidate.webkitGetAsEntry() : null
    if (entry?.isDirectory === true) {
      hasDirectory = true
      continue
    }
    const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
    if (file) files.push(file)
  }
  if (items.length === 0 && data?.files) files.push(...Array.from(data.files))
  return { files, hasDirectory }
}

function clipboardImageFiles(items: readonly DataTransferItem[]): readonly File[] {
  const files: File[] = []
  for (const item of items) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
    const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
    if (file) files.push(file)
  }
  return files
}

/** The composer: the draft text, its files, the research choice, the model and Send or Stop. */
function Composer(props: {
  readonly conversation: Conversation<DeckScreens>
  readonly deck: DeckScreens
  readonly markedRegions: readonly MarkedSlideRegion[]
  readonly onRemoveMarkedRegion: (region: MarkedSlideRegion) => void
  readonly onResearchInfo: () => void
  readonly onResearchSources: () => void
  /** The workspace of the page that shows this composer. A new chat says in its placeholder where it starts. */
  readonly workspaceName?: string | undefined
  /** The number of queued turns that the Browser read for the open chat. */
  readonly queueCount: number
}) {
  const { conversation, deck } = props
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const preferences = usePreferences()
  const sendKey = preferences.data?.sendKey === 'mod-enter' ? 'mod-enter' : 'enter'
  const input = useRef<HTMLTextAreaElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const [mention, setMention] = useState<MentionTrigger>()
  const [mentionDismissed, setMentionDismissed] = useState(false)
  const [debouncedMentionQuery, setDebouncedMentionQuery] = useState('')
  const current = conversation.current
  const settings = conversation.settings
  const blocked = sendBlocked(current, settings, conversation.selectedModel)
  const draft = conversation.draft()
  const activeId = conversation.activeRequestId
  const queueFull = !!activeId && props.queueCount >= maxQueuedRequests
  const disabled = conversation.submitDisabled() || queueFull
  const text = conversation.text
  const contextRefs = conversation.contextRefs()
  const localUploads = conversation.localUploads()
  const thumbnails = conversation.uploadThumbnails()
  const workspaceId = conversation.workspaceId ?? ''
  const workspace = conversation.workspaces?.workspaces.find(item => item.id === workspaceId)
  const workspaceAvailable = !!workspace && workspace.folderStatus === 'available' && workspace.folder !== null
  const mentionOpen = mention !== undefined && !mentionDismissed
  const mentionQuery = mention?.query ?? ''
  const activeMentionQuery = mentionOpen && mentionQuery.trim() ? debouncedMentionQuery : ''
  const workspaceSearch = useWorkspaceFileSearch(
    workspaceId,
    activeMentionQuery,
    mentionOpen && workspaceAvailable && activeMentionQuery.trim().length > 0,
  )
  // Selected interview answers can be sent without typed text.
  const ariaDisabled =
    disabled || (!text.trim() && !draft?.attachments?.length && !deck.hasAnswers()) || [...text].length > requestLimit
  const pickerId = 'composer-files'
  const hint = deck.inputHint(conversation.currentProposal())
  const charCount = [...text].length
  const usageRatio = contextBudgetRatio(conversation, settings)
  const overBudget =
    charCount >= requestLimit * contextBudgetWarnRatio ||
    (usageRatio !== undefined && usageRatio >= contextBudgetWarnRatio)

  const fitInput = useCallback(() => {
    const node = input.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(180, Math.max(44, node.scrollHeight))}px`
  }, [])

  useEffect(() => {
    if (!mentionOpen || !mentionQuery.trim()) return
    const timer = setTimeout(() => setDebouncedMentionQuery(mentionQuery), 150)
    return () => clearTimeout(timer)
  }, [mentionOpen, mentionQuery])

  // A native listener also gets an `input` event that does not bubble, as a script sends it.
  useEffect(() => {
    const node = input.current
    if (!node) return

    conversation.attachInput(node)
    const onInput = () => {
      const caret = node.selectionStart ?? node.value.length
      const next = findMentionTrigger(node.value, caret)
      setMention(next)
      if (next) setMentionDismissed(false)
      conversation.saveDraft()
      conversation.changed()
      fitInput()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return
      if (mentionOpen) return
      if (event.key !== 'Enter') return
      const modifier = event.ctrlKey || event.metaKey
      const sends =
        sendKey === 'mod-enter'
          ? modifier && !event.shiftKey && !event.altKey
          : !modifier && !event.shiftKey && !event.altKey
      if (!sends) return
      if (event.repeat) {
        event.preventDefault()
        return
      }
      event.preventDefault()
      if (
        !conversation.submitDisabled() &&
        (node.value.trim() || conversation.draft()?.attachments?.length || conversation.deck.hasAnswers())
      )
        form.current?.requestSubmit()
    }
    node.addEventListener('input', onInput)
    node.addEventListener('keydown', onKey)
    fitInput()

    return () => {
      node.removeEventListener('input', onInput)
      node.removeEventListener('keydown', onKey)
      conversation.detachInput(node)
    }
  }, [conversation, mentionOpen, sendKey, fitInput])

  const selectMention = (option: MentionOption) => {
    const node = input.current
    const trigger = mention
    if (node && trigger) {
      const value = node.value
      const next = value.slice(0, trigger.at) + value.slice(trigger.end)
      node.value = next
      node.focus()
      node.setSelectionRange(trigger.at, trigger.at)
      conversation.saveDraft(next)
      conversation.changed()
      fitInput()
    }
    setMention(undefined)
    setMentionDismissed(false)
    conversation.addContextRef(option.ref)
  }

  const readClipboard = async () => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (!clipboard || typeof clipboard.read !== 'function') return
    try {
      const clipboardItems = Array.from(await clipboard.read())
      const files: File[] = []
      for (const item of clipboardItems) {
        const type = item.types.find(value => value.startsWith('image/'))
        if (!type) continue
        const blob = await item.getType(type)
        const subtype = type.slice('image/'.length).replace('jpeg', 'jpg') || 'png'
        files.push(new File([blob], `pasted-image.${subtype}`, { type }))
      }
      if (files.length === 0) return
      toast.push({ kind: 'info', title: composerUploadText.pasteImageTitle })
      conversation.run(conversation.uploadAttachments(files))
    } catch {
      /* Clipboard read is optional; the browser can refuse it. */
    }
  }

  const handlePaste = (event: ReactClipboardEvent<HTMLFormElement>) => {
    const data = event.clipboardData
    const items = data?.items ? Array.from(data.items) : []
    const images = clipboardImageFiles(items)
    if (images.length > 0) {
      event.preventDefault()
      conversation.run(conversation.uploadAttachments(images))
      return
    }
    const pasted = data?.getData('text/plain') ?? ''
    if (pasted) {
      const pastedLength = [...pasted].length
      if (pastedLength > longPasteAutoAttachChars) {
        event.preventDefault()
        const name = 'pasted-text.txt'
        const file = new File([pasted], name, { type: 'text/plain' })
        toast.push({
          kind: 'info',
          title: composerUploadText.longPasteTitle,
          description: composerUploadText.longPaste(pastedLength.toLocaleString('en-US'), name),
        })
        conversation.run(conversation.uploadAttachments([file]))
      }
      return
    }
    if (items.some(item => item.kind === 'file')) return
    event.preventDefault()
    void readClipboard()
  }

  const query = mentionQuery.trim().toLowerCase()
  const workspaceOptions: MentionOption[] = []
  if (
    mentionOpen &&
    workspaceAvailable &&
    query.length > 0 &&
    activeMentionQuery === mentionQuery &&
    workspaceSearch.data
  ) {
    for (const entry of workspaceSearch.data.entries) {
      const kind = entry.kind === 'directory' ? ('workspace-folder' as const) : ('workspace-file' as const)
      workspaceOptions.push({
        id: `workspace:${entry.kind}:${entry.path}`,
        kind,
        label: entry.name,
        detail: entry.path,
        ref:
          kind === 'workspace-folder'
            ? { kind, path: entry.path, label: entry.name }
            : { kind, path: entry.path, label: entry.name },
      })
    }
  }
  const attachmentOptions: MentionOption[] = (draft?.attachments ?? [])
    .filter(item => item.state !== 'rejected' && item.name.toLowerCase().includes(query))
    .map(item => ({
      id: `attachment:${item.attachmentId}`,
      kind: 'attachment' as const,
      label: item.name,
      ref: { kind: 'attachment' as const, attachmentId: item.attachmentId, label: item.name },
    }))
  const slideTitles = new Map<string, string>()
  if (deck.deck && deck.deck.sessionId === conversation.currentId) {
    for (const slide of deck.deck.slides) slideTitles.set(slide.slideId, slide.title || slide.slideId)
  }
  for (const slide of conversation.currentProposal()?.slides ?? []) {
    if (!slideTitles.has(slide.slideId)) slideTitles.set(slide.slideId, slide.title || slide.slideId)
  }
  const slideOptions: MentionOption[] = [...slideTitles.entries()]
    .filter(([slideId, title]) => slideId.toLowerCase().includes(query) || title.toLowerCase().includes(query))
    .map(([slideId, title]) => ({
      id: `slide:${slideId}`,
      kind: 'slide' as const,
      label: title,
      ref: { kind: 'slide' as const, slideId, label: title },
    }))
  const mentionGroups: MentionGroup[] = mentionOpen
    ? [
        ...(workspaceOptions.length
          ? [{ id: 'workspace', label: mentionText.workspace, options: workspaceOptions }]
          : []),
        ...(attachmentOptions.length
          ? [{ id: 'attachments', label: mentionText.attachments, options: attachmentOptions }]
          : []),
        ...(slideOptions.length ? [{ id: 'slides', label: mentionText.slides, options: slideOptions }] : []),
      ]
    : []
  const mentionSearching =
    mentionOpen &&
    workspaceAvailable &&
    mentionQuery.trim().length > 0 &&
    (activeMentionQuery !== mentionQuery || workspaceSearch.isPending || workspaceSearch.isFetching)

  const busy = conversation.working() || conversation.busy
  const unsent = conversation.isUnsent()
  const researchDisabled =
    (!current && !unsent) || !!activeId || (settings.research?.configured !== true && !conversation.researchEnabled())
  return (
    <form
      ref={form}
      className="composer relative"
      noValidate
      data-slot="request"
      onPaste={handlePaste}
      onSubmit={event => {
        event.preventDefault()
        requestNotificationPermissionOnce()
        conversation.run(conversation.submit(conversation.text))
      }}
    >
      <p className="requests-unavailable" role="note" hidden={!blocked || !!activeId}>
        <TriangleAlert size={16} strokeWidth={1.75} aria-hidden className="inline shrink-0 align-text-bottom mr-1.5" />
        {blocked ?? ''}
        {blocked && !activeId && (
          <Button
            type="button"
            variant="link"
            size="compact"
            className="ml-1.5 align-baseline"
            onClick={() => {
              const pathname = settings.runtime.available ? '/settings/models' : '/settings/diagnostics'
              const background = /^\/(chats\/[^/?#]+)?$/.test(location.pathname) ? location.pathname : '/'
              navigate({ pathname, hash: location.hash }, { state: { background } })
            }}
          >
            {settings.runtime.available ? requestsUnavailableText.openModels : requestsUnavailableText.checkRuntime}
          </Button>
        )}
      </p>
      <p className="requests-unavailable" role="note" hidden={!queueFull}>
        <TriangleAlert size={16} strokeWidth={1.75} aria-hidden className="inline shrink-0 align-text-bottom mr-1.5" />
        {queueText.full}
      </p>
      {props.markedRegions.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5 px-2 pt-2 text-xs"
          aria-label={deckText.editor.markedRegionsLabel}
        >
          {props.markedRegions.map(region => {
            const key = `${region.slideId}:${region.nodeId}:${region.subPath ?? ''}`
            return (
              <span
                key={key}
                className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-accent-foreground"
              >
                <span>{region.label}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label={deckText.editor.removeMarkedRegion}
                  onClick={() => props.onRemoveMarkedRegion(region)}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              </span>
            )
          })}
        </div>
      )}
      {contextRefs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pt-2 text-xs" aria-label={mentionText.label}>
          {contextRefs.map(reference => (
            <span
              key={contextRefKey(reference)}
              data-context-kind={reference.kind}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-accent-foreground"
            >
              {reference.kind === 'url' && <Globe size={12} strokeWidth={1.75} aria-hidden className="shrink-0" />}
              <span>{contextRefLabel(reference)}</span>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label={reference.kind === 'url' ? urlRefText.remove : mentionText.remove}
                onClick={() => conversation.removeContextRef(reference)}
              >
                <X size={14} strokeWidth={1.75} aria-hidden />
              </Button>
            </span>
          ))}
        </div>
      )}
      <AttachmentDraft
        draft={draft}
        busy={conversation.attachmentsBusy()}
        uploads={localUploads}
        thumbnails={thumbnails}
        onRetryUpload={id => conversation.retryUpload(id)}
        onRemoveUpload={id => conversation.removeUpload(id)}
        onRetryAttachment={id => conversation.run(conversation.retryAttachment(id))}
        onPreview={item => conversation.run(conversation.previewAttachment(item))}
        onRemove={id => conversation.run(conversation.removeAttachment(id))}
      />
      <AttachmentPicker id={pickerId} onFiles={files => conversation.run(conversation.uploadAttachments(files))} />
      <MentionMenu
        key={mentionOpen ? `${mention?.at ?? 0}:${mention?.query ?? ''}` : 'closed'}
        open={mentionOpen}
        groups={mentionGroups}
        searching={mentionSearching}
        onSelect={selectMention}
        onDismiss={() => setMentionDismissed(true)}
      />
      <textarea
        ref={input}
        name="input"
        required
        placeholder={
          props.workspaceName && hint === 'chat'
            ? workspacePageText.composer(props.workspaceName)
            : deckText.inputHints[hint]
        }
        aria-label={conversationText.inputLabel}
        aria-expanded={mentionOpen}
        aria-controls={mentionOpen ? 'composer-mention-menu' : undefined}
        aria-activedescendant={
          mentionOpen && mentionGroups.some(group => group.options.length > 0) ? 'composer-mention-option-0' : undefined
        }
      />
      <div className="composer-actions">
        <div className="composer-controls">
          <ComposerMenu
            deck={deck}
            proposal={conversation.currentProposal()}
            busy={busy}
            files={{
              disabled: (!current && !unsent) || conversation.attachmentsBusy() || conversation.creating,
              onAdd: () => document.getElementById(pickerId)?.click(),
            }}
            research={{
              configured: settings.research?.configured === true,
              checked: conversation.researchEnabled(),
              disabled: researchDisabled,
              sourcesDisabled: !current,
              onChange: checked => conversation.setResearch(checked),
              onSettings: props.onResearchInfo,
              onSources: props.onResearchSources,
            }}
            mcpServerIds={conversation.mcpServerIds}
            onToggleMcpServer={serverId => conversation.toggleMcpServer(serverId)}
            onAddUrlRef={(url, label) => conversation.addUrlRef(url, label)}
            urlCount={contextRefs.filter(reference => reference.kind === 'url').length}
            onConfigureMcp={() =>
              navigate(
                { pathname: '/settings/mcp', hash: location.hash },
                {
                  state: {
                    background: /^\/(chats\/[^/?#]+)?$/.test(location.pathname) ? location.pathname : '/',
                  },
                },
              )
            }
          >
            <ModeChip
              mode={conversation.mode}
              onModeChange={next => {
                conversation.setMode(next)
                deck.setMode(next === 'deck')
              }}
              busy={busy}
            />
          </ComposerMenu>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span
            data-slot="composer-counter"
            className="tabular-nums"
            aria-label={composerText.counterLabel(charCount, requestLimit)}
          >
            {composerText.counter(charCount, requestLimit)}
          </span>
          {overBudget && (
            <span
              data-slot="context-budget-warning"
              role="status"
              title={composerText.budgetWarningTitle}
              className="inline-flex items-center gap-1 text-destructive"
            >
              <TriangleAlert size={12} strokeWidth={1.75} aria-hidden className="shrink-0" />
              {composerText.budgetWarning}
            </span>
          )}
        </div>
        <div className="composer-primary">
          <ModelPicker
            settings={settings}
            selection={conversation.selectedModel}
            disabled={
              (!current && !unsent) ||
              (!!current && conversation.selecting.has(current.sessionId)) ||
              conversation.opening !== undefined ||
              conversation.creating
            }
            running={!!activeId}
            chatId={current?.sessionId}
            onChoose={selection => conversation.run(conversation.chooseModel(selection))}
            onManage={() => conversation.run(conversation.openSettings())}
            onAdd={() => conversation.run(conversation.openSettings('add'))}
          />
          <button
            type="submit"
            className="send-action"
            aria-label={conversationText.send}
            title={activeId ? queueText.sendQueuedTitle : composerText.sendTitle(sendKey)}
            disabled={disabled}
            aria-disabled={ariaDisabled ? 'true' : 'false'}
          >
            <ArrowUp size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="stop-action"
            aria-label={conversationText.stopLabel}
            title={conversationText.stopLabel}
            hidden={!activeId}
            disabled={!!activeId && conversation.stopping.has(activeId)}
            onClick={() => conversation.stop()}
          >
            <Square size={14} strokeWidth={1.75} aria-hidden />
            {conversationText.stop}
          </button>
        </div>
      </div>
    </form>
  )
}

/**
 * The chat screen: the navigation with the workspace controls and the chat list, the conversation with its composer,
 * the Brief workflow and the Outline proposals, and the published deck beside the conversation.
 */
export function ChatScreen(props: { readonly initialSessionId?: string; readonly onMissingChat?: () => void }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { push: pushToast } = useToast()
  // The conversation keeps the options of its first render; the settings read the place of this screen now.
  const place = useRef(location)
  useEffect(() => {
    place.current = location
  }, [location])
  const root = useRef<HTMLElement>(null)
  const research = useRef<ResearchDialogHandle>(null)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [navigationWidth] = useState(readNavigationWidth)
  const [chatSearch, setChatSearch] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const { container: navigation, divider } = usePanelResizer({
    initial: navigationWidth,
    save: saveNavigationWidth,
    reset: () => saveNavigationWidth(undefined),
    valueText: conversationText.navigationResizer.value,
    side: 'end',
    bounds: navigationBounds,
    disabled: collapsed,
  })
  const conversation = useConversation<DeckScreens>(owner => new DeckScreens(() => owner.changed()), {
    ...(props.initialSessionId === undefined ? {} : { initialSessionId: props.initialSessionId }),
    // The settings open as a dialog over this screen, which stays mounted behind it (see AppRoutes).
    openSettings: (_sessionId, section) =>
      navigate(
        {
          pathname: section === 'research' ? '/settings/search' : '/settings/models',
          hash: place.current.hash,
        },
        {
          state: {
            background: place.current.pathname,
            ...(section === 'add' ? { section: 'add' } : {}),
          },
        },
      ),
    missingChat: () => props.onMissingChat?.(),
    navigateToChat: sessionId =>
      navigate({ pathname: `/chats/${encodeURIComponent(sessionId)}`, hash: place.current.hash }, { replace: true }),
  })
  const deck = useDeckScreens(conversation.deck)

  useMotion(root)

  const setNavigation = useCallback((value: boolean) => {
    setCollapsed(value)
    try {
      localStorage.setItem('deckagent-nav', value ? 'collapsed' : 'open')
    } catch {
      /* Optional layout preference. */
    }
  }, [])

  // Global shortcuts forward the actions that the open screen owns.
  useEffect(() => {
    const newChat = () => {
      void startChat(conversation)
    }
    const toggleSidebar = () => setNavigation(!collapsed)
    const stopRun = () => {
      if (conversation.activeRequestId) conversation.stop()
    }
    window.addEventListener(NEW_CHAT_EVENT, newChat)
    window.addEventListener(TOGGLE_SIDEBAR_EVENT, toggleSidebar)
    window.addEventListener(STOP_RUN_EVENT, stopRun)
    return () => {
      window.removeEventListener(NEW_CHAT_EVENT, newChat)
      window.removeEventListener(TOGGLE_SIDEBAR_EVENT, toggleSidebar)
      window.removeEventListener(STOP_RUN_EVENT, stopRun)
    }
  }, [collapsed, conversation, setNavigation])

  // The narrow layout puts the navigation above the chat; the chat takes the height that is left.
  useEffect(() => {
    const size = new ResizeObserver(() => {
      const box = navigation.current?.getBoundingClientRect()
      if (box) root.current?.style.setProperty('--navigation-height', `${box.height}px`)
    })
    if (navigation.current) size.observe(navigation.current)

    return () => size.disconnect()
  }, [navigation])

  // A file drag on the window shows the drop target and never navigates the tab to the file.
  useEffect(() => {
    let depth = 0
    const onDragEnter = (event: DragEvent) => {
      if (!dragHasFiles(event.dataTransfer)) return
      event.preventDefault()
      depth += 1
      setDragActive(true)
    }
    const onDragOver = (event: DragEvent) => {
      if (!dragHasFiles(event.dataTransfer)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const onDragLeave = (event: DragEvent) => {
      if (!dragHasFiles(event.dataTransfer)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragActive(false)
    }
    const onDrop = (event: DragEvent) => {
      const data = event.dataTransfer
      if (!dragHasFiles(data)) return
      event.preventDefault()
      depth = 0
      setDragActive(false)
      const { files, hasDirectory } = droppedFiles(data)
      if (hasDirectory) {
        pushToast({
          kind: 'error',
          title: composerUploadText.folderBlockedTitle,
          description: composerUploadText.folderBlocked,
        })
      }
      if (files.length > 0) conversation.run(conversation.uploadAttachments(files))
    }
    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [conversation, pushToast])

  const current = conversation.current
  const currentId = conversation.currentId
  const activeId = conversation.activeRequestId
  const queueEnabled = !!currentId && (!!activeId || (current?.queuedCount ?? 0) > 0)
  const queue = useRunQueue(currentId, {
    enabled: queueEnabled,
    onSendNow: value => conversation.adoptQueuedStart(value),
  })
  const queueCount = activeId ? queue.items.length : 0
  const working = conversation.working()
  const opening = conversation.opening !== undefined
  const unsent = conversation.isUnsent()
  const welcomeHidden = conversation.historyPresent || working || opening || (!current && !unsent)
  const workspaces = useWorkspaces()
  const workspace = workspaces.data?.workspaces.find(item => item.id === conversation.workspaceId)
  // A new chat with nothing in it shows the page of its workspace, like a project of Claude Desktop.
  const onPage = !welcomeHidden && !!workspace
  const openState = {
    currentSessionId: conversation.currentId,
    locked: conversation.locked,
    draftIds: conversation.draftIds(),
    onPage,
  }
  const saved = deck.deck
  const ownDeck = !!current && saved?.sessionId === current.sessionId
  const markedRegions = conversation.markedRegions()
  const openDeckHidden = (!conversation.outlines?.confirmedId && !(ownDeck && saved?.outlineId)) || deck.publishedOpen
  const outlineActions: OutlineActions = {
    busy: working,
    confirm: proposal => conversation.run(conversation.confirmOutline(proposal)),
    revise: request => conversation.revise(request),
  }
  const generation = ownDeck ? saved?.generation : undefined
  const continueHidden = !generation || !['pending', 'incomplete'].includes(generation.state)
  const status = conversation.status
  // The interview card sits above the composer in a chat, and below it on the page of a workspace, so the composer
  // does not move when the deck mode turns on.
  const interviewCard = (
    <DeckWorkflow
      deck={deck}
      proposal={conversation.currentProposal()}
      busy={working || conversation.busy}
      onPage={onPage}
      researchAvailable={conversation.settings.research?.configured === true}
      onWrite={() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()}
      onSkip={() => conversation.skipQuestions()}
    />
  )
  const label = collapsed ? conversationText.showList : conversationText.hideList
  return (
    <main id="app" ref={root} data-nav={collapsed ? 'collapsed' : undefined}>
      <aside ref={navigation} className="chat-navigation">
        <div className="nav-top">
          <div className="wordmark">
            <span
              aria-hidden
              className="grid size-[26px] shrink-0 place-items-center rounded-[7px] bg-primary text-primary-foreground shadow-lift"
            >
              <AlignLeft size={15} strokeWidth={1.75} />
            </span>
            {conversationText.wordmark}
          </div>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={collapsed ? 'false' : 'true'}
            aria-label={label}
            title={label}
            onClick={() => setNavigation(!collapsed)}
          >
            <PanelLeft size={17} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        <SidebarChatSearch
          query={chatSearch}
          onQueryChange={setChatSearch}
          locked={conversation.locked}
          onOpen={chat => {
            setChatSearch('')
            void openChat(conversation, chat)
          }}
        />
        {chatSearch.trim() === '' && (
          <>
            <WorkspaceControls
              busy={conversation.busy}
              chats={{
                open: openState,
                onOpen: chat => openChat(conversation, chat),
                onNewChat: () => startChat(conversation),
              }}
            />
            {workspace && <WorkspaceFilesPanel workspace={workspace} />}
          </>
        )}
        <AccountMenu
          onOpenSettings={section =>
            navigate(
              { pathname: `/settings/${section}`, hash: place.current.hash },
              { state: { background: place.current.pathname } },
            )
          }
          onReconnect={() => conversation.run(conversation.reconnect())}
        />
      </aside>
      <div
        ref={divider}
        role="separator"
        aria-orientation="vertical"
        aria-label={conversationText.navigationResizer.label}
        title={conversationText.navigationResizer.title}
        className="group relative z-20 w-0 shrink-0 cursor-col-resize touch-none outline-none narrow:hidden rail:hidden"
      >
        <span aria-hidden className="absolute inset-y-0 -left-1 w-2" />
        <span
          aria-hidden
          className="absolute top-1/2 -left-px h-8 w-[3px] -translate-y-1/2 rounded-sm bg-(--line-strong) opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      </div>
      <section className="conversation" data-page={onPage ? 'true' : undefined}>
        <header className="conversation-header" hidden={onPage}>
          <div className="chat-heading">
            <h1 title={conversation.chatTitle}>{conversation.chatTitle}</h1>
            <small className="chat-state" aria-live="polite" data-waiting="false">
              {activeId ? conversationText.working : working ? conversationText.sendingState : ''}
            </small>
          </div>
          <div className="chat-heading-actions">
            <PermissionModeControl
              key={current?.sessionId ?? 'unsent'}
              sessionId={current?.sessionId}
              workspaceId={conversation.workspaceId}
              mode={conversation.mode}
              permissionMode={conversation.permissionMode}
              onPermissionModeChange={mode => conversation.setPermissionMode(mode)}
            />
            <button type="button" hidden={openDeckHidden} onClick={() => deck.showPublishedDeck()}>
              {conversationText.openDeck}
            </button>
            <button
              type="button"
              title={conversationText.startGenerationTitle}
              hidden={continueHidden}
              disabled={working}
              onClick={() => conversation.continueDeck()}
            >
              {generation?.state === 'incomplete'
                ? conversationText.continueGeneration
                : conversationText.startGeneration}
            </button>
          </div>
        </header>
        <p
          className="request-status"
          role="status"
          hidden={!status}
          data-kind={status?.kind}
          title={status?.title ?? ''}
        >
          {status?.text ?? ''}
        </p>
        <ReconnectBanner
          status={conversation.streamStatus}
          attempt={conversation.streamAttempt}
          maxAttempts={conversation.streamMaxAttempts}
          providerRetry={conversation.providerRetry}
          onReconnect={() => conversation.reconnectStream()}
        />
        {onPage && workspace && (
          <WorkspaceTitle workspace={workspace} onStarterPrompt={prompt => conversation.retry(prompt)} />
        )}
        <ConversationMessages
          records={conversation}
          hidden={!welcomeHidden}
          busy={working}
          preview={item => conversation.run(conversation.previewAttachment(item))}
          outlineActions={outlineActions}
          onApprove={(requestId, approvalId, body) =>
            conversation.run(conversation.approve(requestId, approvalId, body))
          }
          actions={{
            retry: text => conversation.retry(text),
            settings: () => conversation.run(conversation.openSettings()),
            draft: () => conversation.text,
            retryNow: requestId => conversation.run(conversation.retryNow(requestId)),
            continueRequest: requestId => conversation.run(conversation.continuePausedRequest(requestId)),
          }}
        />
        <div className={cn('composer-dock', onPage && 'order-2 max-h-none!')}>
          <OutlineDock proposal={conversation.currentProposal()} actions={outlineActions} />
          {!onPage && interviewCard}
          {!onPage && (
            <div className="flex justify-end px-3 pb-1.5">
              <ContextMeter
                usage={conversation.usage}
                hasHistory={conversation.historyPresent}
                busy={working}
                compacting={conversation.isCompacting()}
                onCompact={() => conversation.run(conversation.compactConversation())}
              />
            </div>
          )}
          {currentId && queueEnabled && <QueuedSendStack queue={queue} />}
          <Composer
            conversation={conversation}
            deck={deck}
            onResearchInfo={() => conversation.run(conversation.openSettings('research'))}
            markedRegions={markedRegions}
            onRemoveMarkedRegion={region => conversation.removeMarkedRegion(region)}
            onResearchSources={() => research.current?.openSources()}
            workspaceName={onPage ? workspace?.name : undefined}
            queueCount={queueCount}
          />
        </div>
        {onPage && interviewCard}
        {onPage && workspace && !deck.active && (
          <WorkspaceRecents
            workspace={workspace}
            open={openState}
            locked={conversation.locked}
            onOpen={chat => openChat(conversation, chat)}
          />
        )}
      </section>
      <SampleDeck open={deck.sampleOpen} onOpenChange={open => deck.setSampleOpen(open)} />
      <PublishedDeck
        model={deck.model}
        open={deck.publishedOpen}
        onClose={() => deck.setPublishedOpen(false)}
        markedRegions={markedRegions}
        onToggleMark={region => conversation.toggleMarkedRegion(region)}
      />
      <ResearchDialog ref={research} chatId={conversation.currentId} />
      {conversation.preview && (
        <AttachmentPreviewDialog
          key={conversation.preview.name}
          preview={conversation.preview}
          onClose={() => conversation.closePreview()}
        />
      )}
      <DropOverlay active={dragActive} />
    </main>
  )
}
