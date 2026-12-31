import type { WebSession, WorkspaceView } from '@deckagent/host-contracts'
import { FolderTree, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { chatListText, workspaceFileText, workspacePageText } from '../text.ts'
import { chatName } from './chat-list.tsx'
import { OnboardingCard } from './onboarding-card.tsx'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { needsAttention, shortPath } from './workspace-rows.tsx'
import { WorkspaceFileTree } from './workspace-file-tree.tsx'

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
export function WorkspaceTitle(props: {
  readonly workspace: WorkspaceView
  /** When given, the workspace page also mounts the first-run onboarding card and its starter prompts. */
  readonly onStarterPrompt?: (prompt: string) => void
}) {
  const { workspace } = props
  return (
    <div className={cn('workspace-page-title order-1 min-h-0 w-full overflow-auto pt-14 pb-7', column)}>
      <h1 className="m-0 line-clamp-2 text-[20px]/7 font-semibold text-balance break-words text-(--ink)">
        {workspace.name}
      </h1>
      <p className="m-0 mt-1 truncate text-xs text-(--mut)" title={workspace.folder ?? workspacePageText.noFolderTitle}>
        {workspace.folder ? (
          <span className="font-mono">{shortPath(workspace.folder, 56)}</span>
        ) : (
          workspacePageText.noFolder
        )}
      </p>
      {needsAttention(workspace) && (
        <p role="note" className="m-0 mt-2 flex items-center gap-1.5 text-xs text-(--err)">
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          {workspacePageText.missingFolder}
        </p>
      )}
      {props.onStarterPrompt && <OnboardingCard onStarterPrompt={props.onStarterPrompt} />}
    </div>
  )
}

/** The toggle and the read-only file tree of a workspace that has an available folder. */
export function WorkspaceFilesPanel(props: { readonly workspace: WorkspaceView }) {
  const [open, setOpen] = useState(false)
  const { workspace } = props
  if (!workspace.folder || workspace.folderStatus !== 'available') return null

  return (
    <section
      aria-label={workspaceFileText.panelLabel}
      className="mt-1 flex min-h-0 min-w-0 shrink-0 flex-col gap-1 rail:hidden"
    >
      <Button
        type="button"
        variant="ghost"
        size="compact"
        aria-expanded={open}
        className="w-full justify-start gap-2 px-2.5 font-normal text-(--mut)"
        onClick={() => setOpen(value => !value)}
      >
        <FolderTree size={14} strokeWidth={1.75} aria-hidden />
        <span>{open ? workspaceFileText.hide : workspaceFileText.show}</span>
      </Button>
      {open && <WorkspaceFileTree workspaceId={workspace.id} />}
    </section>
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
          className="-mx-[12px] box-border flex min-h-13.5 w-[calc(100%+24px)] items-center justify-between gap-4 rounded-xl! border-0! bg-transparent! px-3! py-0! text-left font-normal! shadow-none! hover:bg-(--hover)!"
          onClick={() => props.onOpen(chat)}
        >
          <span className="truncate text-[15px] text-(--ink)">{chatName(chat)}</span>
          {chat.hasSlides && <span className="ml-auto shrink-0 text-xs text-(--mut)">{chatListText.hasSlides}</span>}
          <span className="shrink-0 text-sm text-(--mut)">{shortDate(chat.updatedAt)}</span>
        </button>
      ))}
    </section>
  )
}
