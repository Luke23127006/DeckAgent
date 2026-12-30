import type { WebSession } from '@deckagent/host-contracts'
import { useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { chatListText } from '../text.ts'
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

const row =
  'flex min-h-7.5! w-full items-center rounded-[10px]! border-transparent! bg-transparent! px-2.5! py-1! text-left font-normal! shadow-none!'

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

  return (
    <button
      type="button"
      title={`${name} - ${updated} - ${slides}`}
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
      <strong className="truncate text-sm font-normal">{name}</strong>
      {chat.activeRequestId && (
        <span
          aria-hidden
          data-testid="chat-active-indicator"
          className="ml-auto size-2 shrink-0 rounded-full bg-primary motion-safe:animate-pulse"
        />
      )}
      <time className="sr-only" dateTime={chat.updatedAt}>
        {updated}
      </time>
      <small className="sr-only">{`${slides}${chat.activeRequestId ? chatListText.working : ''}`}</small>
    </button>
  )
}

/** The chats of one workspace, below its row and behind a thin line, newest first (UC-006 S1). */
export function WorkspaceChats(props: {
  readonly workspaceId: string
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
        <ChatButton
          key={chat.sessionId}
          chat={chat}
          current={chat.sessionId === props.open.currentSessionId}
          disabled={props.locked}
          layout="row"
          onOpen={props.onOpen}
        />
      ))}
    </div>
  )
}
