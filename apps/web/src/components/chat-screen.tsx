import type { MarkedSlideRegion, WebSession } from '@deckagent/host-contracts'
import {
  AlignLeft,
  ArrowUp,
  ChevronUp,
  History,
  Keyboard,
  Palette,
  PanelLeft,
  SlidersHorizontal,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Conversation } from '../hooks/use-conversation.ts'
import { usePanelResizer } from '../hooks/use-panel-resizer.ts'
import type { PanelBounds } from '../hooks/use-panel-resizer.ts'
import { requestLimit, sendBlocked, useConversation } from '../hooks/use-conversation.ts'
import { DeckScreens, useDeckScreens } from '../hooks/use-deck-screens.ts'
import { DesignSystemsContext, LibrarySlotContext, useDesignSystems } from '../hooks/use-design-systems.ts'
import { useMotion } from '../hooks/use-motion.ts'
import { useWorkspaces } from '../hooks/use-workspaces.ts'
import { BackgroundControl } from './background-control.tsx'
import { conversationText, deckText, researchText, shortcutsText, workspacePageText } from '../text.ts'
import { AttachmentDraft, AttachmentPicker, AttachmentPreviewDialog } from './attachment-draft.tsx'
import { ConversationMessages } from './conversation-messages.tsx'
import { ComposerMenu } from './composer-menu.tsx'
import { DeckWorkflow, ModeChip } from './deck-workflow.tsx'
import { KeyboardShortcutsDialog } from './keyboard-shortcuts-dialog.tsx'
import { ModelPicker } from './model-picker.tsx'
import { OutlineDock } from './outline-card.tsx'
import type { OutlineActions } from './outline-card.tsx'
import { PublishedDeck } from './published-deck.tsx'
import { ResearchDialog } from './research-controls.tsx'
import type { ResearchDialogHandle } from './research-controls.tsx'
import { SampleDeck } from './sample-deck.tsx'
import { ThemeControl } from './theme-control.tsx'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { WorkspaceControls } from './workspace-controls.tsx'
import { WorkspaceRecents, WorkspaceTitle } from './workspace-page.tsx'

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

/** The settings menu of the navigation. It closes on Escape and on a press outside it. */
function AccountMenu(props: {
  readonly onModelSettings: () => void
  readonly onResearch: () => void
  readonly onReconnect: () => void
}) {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<CSSProperties>({})
  const [side, setSide] = useState('below')
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !menu.current?.contains(target) && !trigger.current?.contains(target))
        setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  const show = () => {
    const box = trigger.current?.getBoundingClientRect()
    if (box) {
      const width = Math.min(280, innerWidth - 16)
      const above = box.top > innerHeight / 2
      setSide(above ? 'above' : 'below')
      setStyle({
        width: `${width}px`,
        left: `${Math.max(8, Math.min(box.left, innerWidth - width - 8))}px`,
        ...(above ? { bottom: `${innerHeight - box.top + 8}px` } : { top: `${box.bottom + 8}px` }),
      })
    }
    setOpen(true)
  }
  const choose = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  // The menu item that opened the dialog is hidden now, so the focus goes back to the menu button.
  const closeShortcuts = () => {
    setShortcutsOpen(false)
    trigger.current?.focus()
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="account-trigger group"
        title={conversationText.settings}
        aria-haspopup="menu"
        aria-controls="account-menu"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => (open ? setOpen(false) : show())}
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
        ref={menu}
        id="account-menu"
        className="account-menu"
        role="menu"
        aria-label={conversationText.menuLabel}
        hidden={!open}
        data-side={side}
        style={style}
      >
        <p className="menu-note">{conversationText.menuNote}</p>
        <button
          type="button"
          className="settings-open"
          title={conversationText.modelSettings}
          onClick={choose(props.onModelSettings)}
        >
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden />
          {conversationText.modelSettings}
        </button>
        <div className="menu-section">
          <span>{conversationText.theme}</span>
          <ThemeControl />
        </div>
        <div className="menu-section">
          <span>{conversationText.background}</span>
          <BackgroundControl />
        </div>
        <button type="button" onClick={choose(props.onResearch)}>
          {researchText.settings}
        </button>
        <Button type="button" variant="menu" onClick={choose(() => setShortcutsOpen(true))}>
          <Keyboard size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
          {shortcutsText.open}
        </Button>
        <button type="button" id="reconnect" onClick={choose(props.onReconnect)}>
          <History size={18} strokeWidth={1.75} aria-hidden />
          {conversationText.reconnect}
        </button>
      </div>
      <KeyboardShortcutsDialog open={shortcutsOpen} onClose={closeShortcuts} />
    </>
  )
}

/** The composer: the draft text, its files, the research choice, the model and Send or Stop. */
function Composer(props: {
  readonly conversation: Conversation<DeckScreens>
  readonly deck: DeckScreens
  readonly markedRegions: readonly MarkedSlideRegion[]
  readonly onRemoveMarkedRegion: (region: MarkedSlideRegion) => void
  readonly onClearMarkedRegions: () => void
  readonly onResearchInfo: () => void
  readonly onResearchSources: () => void
  /** The workspace of the page that shows this composer. A new chat says in its placeholder where it starts. */
  readonly workspaceName?: string | undefined
}) {
  const { conversation, deck } = props
  const input = useRef<HTMLTextAreaElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const current = conversation.current
  const settings = conversation.settings
  const blocked = sendBlocked(current, settings)
  const draft = conversation.draft()
  const activeId = conversation.activeRequestId
  const disabled = conversation.submitDisabled()
  const text = conversation.text
  // Selected interview answers can be sent without typed text.
  const ariaDisabled =
    disabled || (!text.trim() && !draft?.attachments?.length && !deck.hasAnswers()) || [...text].length > requestLimit
  const pickerId = 'composer-files'
  const hint = deck.inputHint(conversation.currentProposal())

  // A native listener also gets an `input` event that does not bubble, as a script sends it.
  useEffect(() => {
    const node = input.current
    if (!node) return

    conversation.attachInput(node)
    const fit = () => {
      node.style.height = 'auto'
      node.style.height = `${Math.min(180, Math.max(44, node.scrollHeight))}px`
    }
    const onInput = () => {
      conversation.saveDraft()
      conversation.changed()
      fit()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
      event.preventDefault()
      if (
        !conversation.submitDisabled() &&
        (node.value.trim() || conversation.draft()?.attachments?.length || conversation.deck.hasAnswers())
      )
        form.current?.requestSubmit()
    }
    node.addEventListener('input', onInput)
    node.addEventListener('keydown', onKey)
    fit()

    return () => {
      node.removeEventListener('input', onInput)
      node.removeEventListener('keydown', onKey)
      conversation.detachInput(node)
    }
  }, [conversation])

  const busy = conversation.working() || conversation.busy
  const researchDisabled =
    !current || !!activeId || (settings.research?.configured !== true && !conversation.researchEnabled())
  return (
    <form
      ref={form}
      className="composer"
      noValidate
      data-slot="request"
      onSubmit={event => {
        event.preventDefault()
        const prefix = props.markedRegions.length
          ? `${props.markedRegions.map(r => `[${r.slideId}/${r.label}]`).join(' ')}\n`
          : ''
        props.onClearMarkedRegions()
        conversation.run(conversation.submit(`${prefix}${conversation.text}`))
      }}
    >
      <p className="requests-unavailable" role="note" hidden={!blocked || !!activeId}>
        <TriangleAlert size={16} strokeWidth={1.75} aria-hidden className="inline shrink-0 align-text-bottom mr-1.5" />
        {blocked ?? ''}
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
      <AttachmentDraft
        draft={draft}
        busy={conversation.attachmentsBusy()}
        onPreview={item => conversation.run(conversation.previewAttachment(item))}
        onRemove={id => conversation.run(conversation.removeAttachment(id))}
      />
      <AttachmentPicker id={pickerId} onFiles={files => conversation.run(conversation.uploadAttachments(files))} />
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
      />
      <div className="composer-actions">
        <div className="composer-controls">
          <ComposerMenu
            deck={deck}
            proposal={conversation.currentProposal()}
            busy={busy}
            files={{
              disabled: !draft || conversation.attachmentsBusy(),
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
          >
            <ModeChip deck={deck} busy={busy} />
          </ComposerMenu>
        </div>
        <div className="composer-primary">
          <ModelPicker
            settings={settings}
            selection={current?.selectable ? current.selection : undefined}
            disabled={
              !current ||
              conversation.selecting.has(current.sessionId) ||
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
            title={conversationText.sendTitle}
            disabled={disabled}
            aria-disabled={ariaDisabled ? 'true' : 'false'}
            hidden={!!activeId}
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
  // The conversation keeps the options of its first render; the settings read the place of this screen now.
  const place = useRef(location)
  useEffect(() => {
    place.current = location
  }, [location])
  const root = useRef<HTMLElement>(null)
  const research = useRef<ResearchDialogHandle>(null)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [navigationWidth] = useState(readNavigationWidth)
  const { container: navigation, divider } = usePanelResizer({
    initial: navigationWidth,
    save: saveNavigationWidth,
    reset: () => saveNavigationWidth(undefined),
    valueText: conversationText.navigationResizer.value,
    side: 'end',
    bounds: navigationBounds,
    disabled: collapsed,
  })
  const [markedRegions, setMarkedRegions] = useState<readonly MarkedSlideRegion[]>([])

  const toggleMarkedRegion = (region: MarkedSlideRegion) => {
    setMarkedRegions(prev => {
      const exists = prev.some(
        item => item.slideId === region.slideId && item.nodeId === region.nodeId && item.subPath === region.subPath,
      )
      return exists
        ? prev.filter(
            item =>
              !(item.slideId === region.slideId && item.nodeId === region.nodeId && item.subPath === region.subPath),
          )
        : [...prev, region]
    })
  }
  const conversation = useConversation<DeckScreens>(owner => new DeckScreens(() => owner.changed()), {
    ...(props.initialSessionId === undefined ? {} : { initialSessionId: props.initialSessionId }),
    // The settings open as a dialog over this screen, which stays mounted behind it (see AppRoutes).
    openSettings: (_sessionId, section) =>
      navigate(
        { pathname: '/settings', hash: place.current.hash },
        { state: { background: place.current.pathname, ...(section ? { section } : {}) } },
      ),
    missingChat: () => props.onMissingChat?.(),
  })
  const deck = useDeckScreens(conversation.deck)
  const designSystems = useDesignSystems()
  const library = useContext(LibrarySlotContext)

  useMotion(root)

  // The narrow layout puts the navigation above the chat; the chat takes the height that is left.
  useEffect(() => {
    const size = new ResizeObserver(() => {
      const box = navigation.current?.getBoundingClientRect()
      if (box) root.current?.style.setProperty('--navigation-height', `${box.height}px`)
    })
    if (navigation.current) size.observe(navigation.current)

    return () => size.disconnect()
  }, [navigation])

  const setNavigation = (value: boolean) => {
    setCollapsed(value)
    try {
      localStorage.setItem('deckagent-nav', value ? 'collapsed' : 'open')
    } catch {
      /* Optional layout preference. */
    }
  }

  const current = conversation.current
  const activeId = conversation.activeRequestId
  const working = conversation.working()
  const opening = conversation.opening !== undefined
  const welcomeHidden = conversation.historyPresent || working || !current || opening
  const workspaces = useWorkspaces()
  const workspace = workspaces.data?.workspaces.find(item => item.id === current?.workspaceId)
  // A new chat with nothing in it shows the page of its workspace, like a project of Claude Desktop.
  const onPage = !welcomeHidden && !!workspace
  const openState = {
    currentSessionId: conversation.currentId,
    locked: conversation.locked,
    draftIds: conversation.draftIds(),
    onPage,
  }
  const saved = deck.deck
  const ownDeck = saved?.sessionId === current?.sessionId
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
      onManageDesignSystems={() =>
        navigate(
          { pathname: '/design-systems', hash: place.current.hash },
          { state: { background: place.current.pathname } },
        )
      }
    />
  )
  const label = collapsed ? conversationText.showList : conversationText.hideList
  return (
    <DesignSystemsContext value={designSystems.data?.designSystems}>
      <main id="app" ref={root} data-nav={collapsed ? 'collapsed' : undefined}>
        <aside
          ref={navigation}
          className="chat-navigation narrow:has-[~_[data-design-setup]]:hidden has-[~_[data-design-fullscreen]]:hidden"
        >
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
          <Button
            type="button"
            variant="ghost"
            title={conversationText.designSystems}
            aria-label={conversationText.designSystems}
            className={cn(
              'flex min-h-9 w-full items-center justify-start gap-2 rounded-lg px-3 text-left text-(length:--t-sm) font-normal text-(--ink) hover:bg-(--selected) rail:size-11 rail:w-11 rail:justify-center rail:gap-0 rail:px-0',
              library && 'bg-(--selected)',
            )}
            aria-current={library ? 'page' : undefined}
            onClick={() => {
              if (library) return
              navigate(
                { pathname: '/design-systems', hash: place.current.hash },
                { state: { background: place.current.pathname } },
              )
            }}
          >
            <Palette size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
            <span className="rail:hidden">{conversationText.designSystems}</span>
          </Button>
          <WorkspaceControls
            busy={conversation.busy}
            chats={{
              open: openState,
              onOpen: chat => {
                library?.leave()
                return openChat(conversation, chat)
              },
              onNewChat: () => {
                library?.leave()
                return startChat(conversation)
              },
            }}
          />
          <AccountMenu
            onModelSettings={() => conversation.run(conversation.openSettings())}
            onResearch={() => conversation.run(conversation.openSettings('research'))}
            onReconnect={() => conversation.run(conversation.reconnect())}
          />
        </aside>
        <div
          ref={divider}
          role="separator"
          aria-orientation="vertical"
          aria-label={conversationText.navigationResizer.label}
          title={conversationText.navigationResizer.title}
          className="group relative z-20 w-0 shrink-0 cursor-col-resize touch-none outline-none narrow:hidden rail:hidden has-[~_[data-design-fullscreen]]:hidden"
        >
          <span aria-hidden className="absolute inset-y-0 -left-1 w-2" />
          <span
            aria-hidden
            className="absolute top-1/2 -left-px h-8 w-[3px] -translate-y-1/2 rounded-sm bg-(--line-strong) opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </div>
        <section className="conversation" data-page={onPage ? 'true' : undefined} hidden={!!library}>
          <header className="conversation-header" hidden={onPage}>
            <div className="chat-heading">
              <h1 title={conversation.chatTitle}>{conversation.chatTitle}</h1>
              <small className="chat-state" aria-live="polite" data-waiting="false">
                {activeId ? conversationText.working : working ? conversationText.sendingState : ''}
              </small>
            </div>
            <div className="chat-heading-actions">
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
          {onPage && workspace && <WorkspaceTitle workspace={workspace} />}
          <ConversationMessages
            records={conversation}
            hidden={!welcomeHidden}
            preview={item => conversation.run(conversation.previewAttachment(item))}
            outlineActions={outlineActions}
            actions={{
              retry: text => conversation.retry(text),
              settings: () => conversation.run(conversation.openSettings()),
              draft: () => conversation.text,
              approve: (requestId, approvalId, decision) => conversation.approve(requestId, approvalId, decision),
            }}
          />
          <div className={cn('composer-dock', onPage && 'order-2 max-h-none!')}>
            <OutlineDock proposal={conversation.currentProposal()} actions={outlineActions} />
            {!onPage && interviewCard}
            <Composer
              conversation={conversation}
              deck={deck}
              onResearchInfo={() => conversation.run(conversation.openSettings('research'))}
              markedRegions={markedRegions}
              onRemoveMarkedRegion={toggleMarkedRegion}
              onClearMarkedRegions={() => setMarkedRegions([])}
              onResearchSources={() => research.current?.openSources()}
              workspaceName={onPage ? workspace?.name : undefined}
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
        {library?.page}
        <SampleDeck open={deck.sampleOpen} onOpenChange={open => deck.setSampleOpen(open)} />
        <PublishedDeck
          model={deck.model}
          open={deck.publishedOpen}
          onClose={() => deck.setPublishedOpen(false)}
          markedRegions={markedRegions}
          onToggleMark={toggleMarkedRegion}
        />
        <ResearchDialog ref={research} chatId={conversation.currentId} />
        {conversation.preview && (
          <AttachmentPreviewDialog
            key={conversation.preview.name}
            preview={conversation.preview}
            onClose={() => conversation.closePreview()}
          />
        )}
      </main>
    </DesignSystemsContext>
  )
}
