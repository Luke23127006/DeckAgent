import type { ChatPatchBody, WebSession, WorkspaceView } from '@deckagent/host-contracts'
import { Archive, ArchiveRestore, ChevronRight, Ellipsis, FolderInput, Pencil, Pin, PinOff, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useInRouterContext, useNavigate } from 'react-router'
import { useConfirmDialog } from '../contexts/confirm-dialog-context.tsx'
import { useToast } from '../contexts/toast-context.tsx'
import { chatFailure, useDeleteChat, usePatchChat } from '../hooks/use-chats.ts'
import { useMenu } from '../hooks/use-menu.ts'
import { chatActionsText, errorText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

export interface ChatActionsMenuProps {
  readonly chat: WebSession
  readonly chatName: string
  readonly current: boolean
  readonly disabled: boolean
  readonly workspaces: readonly WorkspaceView[]
  readonly onRename: () => void
}

function MenuItem(props: {
  readonly action: string
  readonly icon: LucideIcon
  readonly label: string
  readonly title?: string | undefined
  readonly disabled?: boolean
  readonly expanded?: boolean
  readonly danger?: boolean
  readonly onSelect: () => void
}) {
  const Icon = props.icon
  return (
    <Button
      type="button"
      variant="menu"
      role="menuitem"
      data-action={props.action}
      aria-disabled={props.disabled ? 'true' : undefined}
      aria-expanded={props.expanded}
      disabled={props.disabled}
      title={props.title}
      className={cn('min-h-8 rounded-lg px-2.5 py-1 text-sm', props.danger && 'text-destructive')}
      onClick={() => {
        if (!props.disabled) props.onSelect()
      }}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-left">{props.label}</span>
      {props.expanded && <ChevronRight size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />}
    </Button>
  )
}

function ChatActionsMenuBody(props: ChatActionsMenuProps & { readonly onNavigateHome?: () => void }) {
  const { chat, chatName } = props
  const menu = useMenu({ width: 232 })
  const patch = usePatchChat()
  const remove = useDeleteChat()
  const toast = useToast()
  const { confirm } = useConfirmDialog()
  const [moveOpen, setMoveOpen] = useState(false)
  const active = chat.activeRequestStatus !== undefined || chat.activeRequestId !== undefined
  const otherWorkspaces = props.workspaces.filter(item => item.id !== chat.workspaceId)

  function applyPatch(body: ChatPatchBody) {
    menu.close(true)
    patch.mutate(
      { sessionId: chat.sessionId, patch: body },
      {
        onError: error => {
          const failure = chatFailure(error)
          toast.push({ kind: 'error', title: errorText[failure.code] })
        },
      },
    )
  }

  async function requestDelete() {
    menu.close(true)
    const accepted = await confirm({
      title: chatActionsText.deleteTitle(chatName),
      description: chatActionsText.deleteDescription,
      confirmLabel: chatActionsText.deleteConfirm,
      destructive: true,
    })
    if (!accepted) return

    try {
      await remove.mutateAsync(chat.sessionId)
      toast.push({ kind: 'success', title: chatActionsText.deleted(chatName) })
      if (props.current) props.onNavigateHome?.()
    } catch (error) {
      const failure = chatFailure(error)
      toast.push({ kind: 'error', title: errorText[failure.code] })
    }
  }

  const choose = (action: () => void) => () => {
    menu.close(true)
    action()
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-chat-actions={chat.sessionId}
        aria-label={chatActionsText.actionsFor(chatName)}
        title={chatActionsText.actionsFor(chatName)}
        disabled={props.disabled}
        {...menu.triggerProps}
        className="shrink-0"
      >
        <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
      </Button>
      <div
        {...menu.menuProps}
        role="menu"
        aria-label={chatActionsText.actions}
        className="fixed z-50 grid gap-0.5 overflow-auto rounded-lg border border-border bg-card p-1 text-sm text-card-foreground shadow-pop transition-[opacity,transform] duration-150 ease-(--ease-out) starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
      >
        <MenuItem action="rename-chat" icon={Pencil} label={chatActionsText.rename} onSelect={choose(props.onRename)} />
        <MenuItem
          action="pin-chat"
          icon={chat.pinnedAt ? PinOff : Pin}
          label={chat.pinnedAt ? chatActionsText.unpin : chatActionsText.pin}
          onSelect={() => applyPatch({ pinned: !chat.pinnedAt })}
        />
        <MenuItem
          action="move-chat"
          icon={FolderInput}
          label={chatActionsText.move}
          title={active ? chatActionsText.moveBlocked : undefined}
          disabled={active}
          expanded={moveOpen}
          onSelect={() => setMoveOpen(open => !open)}
        />
        {moveOpen && !active && (
          <div role="group" aria-label={chatActionsText.move} className="ml-4 grid gap-0.5">
            {otherWorkspaces.length === 0 && (
              <p className="m-0 px-2.5 py-1 text-xs text-muted-foreground">{chatActionsText.moveEmpty}</p>
            )}
            {otherWorkspaces.map(workspace => (
              <MenuItem
                key={workspace.id}
                action={`move-chat-${workspace.id}`}
                icon={FolderInput}
                label={chatActionsText.moveTo(workspace.name)}
                onSelect={() => applyPatch({ workspaceId: workspace.id })}
              />
            ))}
          </div>
        )}
        <MenuItem
          action="archive-chat"
          icon={chat.archivedAt ? ArchiveRestore : Archive}
          label={chat.archivedAt ? chatActionsText.unarchive : chatActionsText.archive}
          onSelect={() => applyPatch({ archived: !chat.archivedAt })}
        />
        <div role="separator" className="mx-1.5 my-1 h-px bg-border" />
        <MenuItem
          action="delete-chat"
          icon={Trash2}
          label={chatActionsText.delete}
          danger
          onSelect={() => void requestDelete()}
        />
      </div>
    </>
  )
}

function ChatActionsMenuRouted(props: ChatActionsMenuProps) {
  const navigate = useNavigate()
  return <ChatActionsMenuBody {...props} onNavigateHome={() => navigate('/')} />
}

/** The `...` menu of one chat row: Rename, Pin, Move, Archive and Delete. */
export function ChatActionsMenu(props: ChatActionsMenuProps) {
  const inRouter = useInRouterContext()
  return inRouter ? <ChatActionsMenuRouted {...props} /> : <ChatActionsMenuBody {...props} />
}
