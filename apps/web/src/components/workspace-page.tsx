import type { WebSession, WorkspaceView } from '@deckagent/host-contracts'
import { useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { chatListText, workspacePageText } from '../text.ts'
import { cn } from './ui/cn.ts'
import { chatName } from './chat-list.tsx'
import { shortPath } from './workspace-rows.tsx'

/** The side padding of the conversation column: 20 pixels, and more when the window is wider than 760 pixels. */
const column = 'px-[max(20px,calc((100%-760px)/2))]'

/** "Nov 12" for a date in this year, and "Nov 12, 2025" for another year. */
function shortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return chatListText.unknownTime

  const sameYear = date.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

/** The name of the workspace, and its folder in small type, above the composer of a new chat. */
export function WorkspaceTitle(props: { readonly workspace: WorkspaceView }) {
  const { workspace } = props
  return (
    <div className={cn('workspace-page-title order-1 w-full shrink-0 pt-14 pb-7', column)}>
      <h1 className="m-0 font-serif text-[30px]/9 font-semibold tracking-tight text-(--ink)">{workspace.name}</h1>
      <p className="m-0 mt-1 truncate text-xs text-(--mut)" title={workspace.folder ?? workspacePageText.noFolderTitle}>
        {workspace.folder ? (
          <span className="font-mono">{shortPath(workspace.folder, 56)}</span>
        ) : (
          workspacePageText.noFolder
        )}
      </p>
    </div>
  )
}

/** The chats of the workspace below the composer, newest first, each with the date of its last change. */
export function WorkspaceRecents(props: {
  readonly workspace: WorkspaceView
  readonly open: OpenChatState
  readonly locked: boolean
  readonly onOpen: (chat: WebSession) => void
}) {
  const chats = useWorkspaceChats(props.workspace.id, props.open)
  return (
    <section
      aria-label={workspacePageText.recents}
      className={cn('workspace-recents order-3 min-h-0 w-full flex-1 overflow-auto pt-12 pb-10', column)}
    >
      <h2 className="m-0 mb-2 text-sm font-medium text-(--mut)">{workspacePageText.recents}</h2>
      {chats?.length === 0 && <p className="m-0 py-3 text-sm text-(--mut)">{chatListText.none}</p>}
      {chats?.map(chat => (
        <button
          key={chat.sessionId}
          type="button"
          data-recent-id={chat.sessionId}
          data-unreadable={chat.readable ? undefined : 'true'}
          title={chatName(chat)}
          disabled={props.locked}
          className="flex min-h-13.5 w-full items-center justify-between gap-4 rounded-none! border-0! border-b! border-b-(--line)! bg-transparent! px-0! py-0! text-left font-normal! shadow-none! last:border-b-0! hover:rounded-xl! hover:px-3! hover:[margin-inline:-12px]"
          onClick={() => props.onOpen(chat)}
        >
          <span className="truncate text-[15px] text-(--ink)">{chatName(chat)}</span>
          <span className="shrink-0 text-sm text-(--mut)">{shortDate(chat.updatedAt)}</span>
        </button>
      ))}
    </section>
  )
}
