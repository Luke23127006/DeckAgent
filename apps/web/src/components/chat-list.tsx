import type { ChatSearchMatch, WebSession, WorkspaceView } from '@deckagent/host-contracts'
import { Pin, Search, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import { chatFailure, useChats, useChatSearch, usePatchChat, useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { chatActionsText, chatListText, chatStatusText, errorText, sidebarSearchText } from '../text.ts'
import { ChatActionsMenu } from './chat-actions-menu.tsx'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

function slidesText(chat: WebSession): string {
  if (!chat.readable) return chatListText.unreadable
  if (chat.hasSlides === undefined) return chatListText.slidesUnknown
  return chat.hasSlides ? chatListText.hasSlides : chatListText.noSlides
}

export function chatName(chat: WebSession): string {
  if (!chat.readable) return chatListText.unreadableName
  if (!chat.messageCount) return chatListText.newChat
  return chat.title ?? chatListText.untitled
}

function activeStatus(chat: WebSession): 'active' | 'waiting_approval' | undefined {
  if (chat.activeRequestStatus) return chat.activeRequestStatus
  return chat.activeRequestId ? 'active' : undefined
}

const row =
  'flex min-h-7.5! w-full min-w-0 items-center rounded-[10px]! border-transparent! bg-transparent! px-2.5! py-1! text-left font-normal! shadow-none!'

const chip =
  'flex min-h-9! shrink-0 items-center rounded-[10px]! border! border-(--line)! bg-(--card)! px-3! py-0! font-normal! shadow-none!'

/** One chat of the list. The time and the state of its slides are for a screen reader and for the tooltip. */
export function ChatButton(props: {
  readonly chat: WebSession
  readonly current: boolean
  readonly disabled: boolean
  readonly layout: 'row' | 'chip'
  readonly onOpen: (chat: WebSession) => void
}) {
  const { chat } = props
  const date = new Date(chat.updatedAt)
  const updated = Number.isNaN(date.getTime())
    ? chatListText.unknownTime
    : date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
  const slides = slidesText(chat)
  const name = chatName(chat)
  const status = activeStatus(chat)
  const queued = chat.queuedCount ?? 0
  const statusLabel =
    status === 'waiting_approval'
      ? ` - ${chatStatusText.waitingApproval}`
      : status === 'active'
        ? chatListText.working
        : ''
  const srStatus =
    status === 'waiting_approval'
      ? ` - ${chatStatusText.waitingApproval}`
      : status === 'active' || chat.activeRequestId
        ? chatListText.working
        : ''
  const queuedLabel = queued > 0 ? ` - ${chatStatusText.queued(queued)}` : ''

  return (
    <Button
      type="button"
      variant="ghost"
      title={`${name} - ${updated} - ${slides}${statusLabel}${queuedLabel}`}
      data-session-id={chat.sessionId}
      data-unreadable={chat.readable ? undefined : 'true'}
      aria-current={props.current ? 'true' : 'false'}
      disabled={props.disabled}
      className={cn(
        props.layout === 'row' ? row : cn(chip, 'max-w-45'),
        props.current && 'bg-(--selected)!',
        props.current && props.layout === 'chip' && 'border-transparent!',
      )}
      onClick={() => props.onOpen(chat)}
    >
      <strong className="min-w-0 truncate text-sm font-normal">{name}</strong>
      {chat.pinnedAt && (
        <span
          data-testid="chat-pin-indicator"
          title={chatStatusText.pinned}
          className="ml-auto flex shrink-0 items-center text-muted-foreground"
        >
          <Pin size={12} strokeWidth={1.75} aria-hidden />
          <span className="sr-only">{chatStatusText.pinned}</span>
        </span>
      )}
      {status === 'active' && (
        <span
          aria-hidden
          data-testid="chat-active-indicator"
          className={cn(
            'size-2 shrink-0 rounded-full bg-primary motion-safe:animate-pulse',
            !chat.pinnedAt && 'ml-auto',
          )}
        />
      )}
      {status === 'waiting_approval' && (
        <span
          data-testid="chat-waiting-indicator"
          title={chatStatusText.waitingApproval}
          className={cn('flex shrink-0 items-center text-destructive', !chat.pinnedAt && 'ml-auto')}
        >
          <TriangleAlert size={13} strokeWidth={1.75} aria-hidden />
          <span className="sr-only">{chatStatusText.waitingApproval}</span>
        </span>
      )}
      {queued > 0 && (
        <span
          data-testid="chat-queued-badge"
          title={chatStatusText.queued(queued)}
          className="shrink-0 rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums"
        >
          {queued}
          <span className="sr-only">{` ${chatStatusText.queued(queued)}`}</span>
        </span>
      )}
      <time className="sr-only" dateTime={chat.updatedAt}>
        {updated}
      </time>
      <small className="sr-only">{`${slides}${srStatus}`}</small>
    </Button>
  )
}

/** The inline title input of a chat row. Enter saves with PATCH; Escape cancels without a write. */
function ChatRenameForm(props: { readonly chat: WebSession; readonly onDone: () => void }) {
  const patch = usePatchChat()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const initial = props.chat.title ?? chatName(props.chat)

  useEffect(() => {
    const input = inputRef.current
    if (!input) return

    input.focus()
    input.select()
  }, [])

  async function save() {
    const value = inputRef.current?.value.trim() ?? ''
    if (!value) return

    try {
      await patch.mutateAsync({ sessionId: props.chat.sessionId, patch: { title: value } })
      props.onDone()
    } catch (error) {
      const failure = chatFailure(error)
      toast.push({ kind: 'error', title: errorText[failure.code] })
    }
  }

  return (
    <div
      data-chat-row={props.chat.sessionId}
      className="flex min-h-7.5 w-full min-w-0 items-center rounded-[10px] bg-(--selected) px-1.5"
    >
      <input
        ref={inputRef}
        type="text"
        aria-label={chatActionsText.renameLabel}
        defaultValue={initial}
        autoComplete="off"
        spellCheck={false}
        disabled={patch.isPending}
        className="box-border min-h-6 w-full min-w-0 rounded-md px-1.5 py-0 text-sm"
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void save()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            props.onDone()
          }
        }}
      />
    </div>
  )
}

/** One chat row with its inline rename and its `...` menu. */
export function ChatRow(props: {
  readonly chat: WebSession
  readonly current: boolean
  readonly disabled: boolean
  readonly layout: 'row' | 'chip'
  readonly workspaces: readonly WorkspaceView[]
  readonly onOpen: (chat: WebSession) => void
}) {
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <ChatRenameForm
        chat={props.chat}
        onDone={() => {
          setEditing(false)
        }}
      />
    )

  return (
    <div
      data-chat-row={props.chat.sessionId}
      className={cn(
        'group/chat flex min-w-0 items-center gap-0.5',
        props.layout === 'row' && 'w-full',
        props.layout === 'chip' && 'shrink-0',
      )}
    >
      <ChatButton
        chat={props.chat}
        current={props.current}
        disabled={props.disabled}
        layout={props.layout}
        onOpen={props.onOpen}
      />
      <ChatActionsMenu
        chat={props.chat}
        chatName={chatName(props.chat)}
        current={props.current}
        disabled={props.disabled}
        workspaces={props.workspaces}
        onRename={() => setEditing(true)}
      />
    </div>
  )
}

/** The chats of one workspace, below its row and behind a thin line, pinned first and newest next (UC-006 S1). */
export function WorkspaceChats(props: {
  readonly workspaceId: string
  readonly workspaces: readonly WorkspaceView[]
  readonly open: OpenChatState
  readonly locked: boolean
  readonly onOpen: (chat: WebSession) => void
}) {
  const chats = useWorkspaceChats(props.workspaceId, props.open)
  return (
    <div className="mt-0.5 mb-1.5 ml-[17px] grid gap-px border-l border-(--line-strong) pl-3.5 rail:hidden">
      {chats?.length === 0 && (
        <p className="m-0 px-2.5 py-1 text-xs leading-normal text-(--mut)">{chatListText.none}</p>
      )}
      {chats?.map(chat => (
        <ChatRow
          key={chat.sessionId}
          chat={chat}
          current={chat.sessionId === props.open.currentSessionId}
          disabled={props.locked}
          layout="row"
          workspaces={props.workspaces}
          onOpen={props.onOpen}
        />
      ))}
    </div>
  )
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function HighlightedText(props: { readonly text: string; readonly query: string }) {
  const terms = [...new Set(props.query.trim().split(/\s+/).filter(Boolean))].filter(term => term.length > 0)
  if (terms.length === 0) return <>{props.text}</>

  const matcher = new RegExp(
    `(${terms
      .toSorted((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|')})`,
    'gi',
  )
  const lower = new Set(terms.map(term => term.toLowerCase()))
  return (
    <>
      {props.text.split(matcher).map((part, index) =>
        lower.has(part.toLowerCase()) ? (
          <mark key={`${part}-${index}`} className="rounded-sm bg-accent px-0.5 text-accent-foreground">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  )
}

function SearchResult(props: {
  readonly match: ChatSearchMatch
  readonly query: string
  readonly disabled: boolean
  readonly onOpen: (chat: WebSession) => void
}) {
  const chats = useChats()
  const { match } = props
  const chat = chats.data?.find(item => item.sessionId === match.sessionId)
  const title = match.title || (chat ? chatName(chat) : chatListText.untitled)
  return (
    <li>
      <Button
        type="button"
        variant="ghost"
        disabled={props.disabled || !chat}
        data-search-result={match.sessionId}
        className="h-auto w-full flex-col items-start justify-start gap-0.5 whitespace-normal px-2.5 py-1.5 text-left font-normal"
        onClick={() => {
          if (chat) props.onOpen(chat)
        }}
      >
        <strong className="w-full truncate text-sm font-normal text-foreground">{title}</strong>
        {match.snippets.slice(0, 2).map((snippet, index) => (
          <span
            key={`${snippet.messageSequence ?? 'title'}-${index}`}
            className="line-clamp-2 w-full text-xs leading-normal text-muted-foreground"
          >
            <HighlightedText text={snippet.text} query={props.query} />
          </span>
        ))}
      </Button>
    </li>
  )
}

/** The sidebar chat search: debounced FTS5 matches with highlighted snippets. */
export function SidebarChatSearch(props: {
  readonly query: string
  readonly onQueryChange: (value: string) => void
  readonly locked: boolean
  readonly onOpen: (chat: WebSession) => void
}) {
  const search = useChatSearch(props.query)
  const words = props.query.trim()
  return (
    <div className="grid shrink-0 gap-1">
      <label className="relative flex items-center">
        <Search size={14} strokeWidth={1.75} aria-hidden className="absolute left-2.5 text-muted-foreground" />
        <input
          type="search"
          value={props.query}
          aria-label={sidebarSearchText.label}
          placeholder={sidebarSearchText.placeholder}
          className="box-border min-h-8 w-full min-w-0 rounded-lg! py-1 pr-2.5 pl-8 text-sm"
          onChange={event => props.onQueryChange(event.target.value)}
        />
      </label>
      {words.length > 0 && (
        <div className="grid min-h-0 gap-1.5" aria-label={sidebarSearchText.results}>
          {search.searching && (
            <p className="m-0 px-2.5 py-1 text-xs text-muted-foreground" role="status">
              {sidebarSearchText.searching}
            </p>
          )}
          {!search.searching && search.matches.length === 0 && (
            <p className="m-0 px-2.5 py-1 text-xs text-muted-foreground" role="status">
              {sidebarSearchText.empty}
            </p>
          )}
          {search.matches.length > 0 && (
            <ul className="m-0 grid max-h-[60dvh] list-none gap-0.5 overflow-auto p-0">
              {search.matches.map(match => (
                <SearchResult
                  key={match.sessionId}
                  match={match}
                  query={props.query}
                  disabled={props.locked}
                  onOpen={props.onOpen}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
