import { Ellipsis, Folder, FolderOpen, House, Plus, TriangleAlert } from 'lucide-react'
import { useRef } from 'react'
import { useMenu } from '../hooks/use-menu.ts'
import { useChats, useWorkspaceChats } from '../hooks/use-chats.ts'
import { ChatRow } from './chat-list.tsx'
import { cn } from './ui/cn.ts'
import { WorkspaceActionsMenu } from './workspace-actions-menu.tsx'
import { menuWidth, needsAttention, rowLabel, rowTitle, workspaceActivityStatus } from './workspace-rows.tsx'
import type { WorkspaceViewProps } from './workspace-rows.tsx'
import { chatStatusText, workspaceText } from '../text.ts'

const scroll =
  'flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]'

/**
 * The narrow layout: the workspaces in one row, and below it the chats of the workspace in use in another row. A chip
 * is at least 44 px high. The workspace in use has the menu of its actions.
 */
export function WorkspaceStrip(props: WorkspaceViewProps) {
  const { list, selected } = props
  const menu = useMenu({ width: menuWidth })
  const chats = useWorkspaceChats(selected?.id ?? '', props.open)
  const allChats = useChats()
  // The chip of the workspace in use scrolls into the strip once each time the workspace in use changes.
  const shown = useRef<string | undefined>(undefined)
  const showChosen = (node: HTMLDivElement | null) => {
    if (!node || !selected || shown.current === selected.id) return
    shown.current = selected.id
    node.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }
  return (
    <>
      <div className="flex w-full items-center gap-1.5">
        <div data-action="select-workspace" className={cn(scroll, 'flex-1')}>
          {list.workspaces.map(item => {
            const inUse = item.id === selected?.id
            const Icon = item.isDefault ? House : inUse ? FolderOpen : Folder
            const rollup = workspaceActivityStatus(allChats.data, item.id)
            return (
              <div
                key={item.id}
                ref={inUse ? showChosen : undefined}
                data-workspace-id={item.id}
                className={cn(
                  'flex min-h-11 shrink-0 items-center rounded-xl border border-(--line) bg-(--card)',
                  inUse && props.open.onPage && 'border-transparent bg-(--selected)',
                )}
              >
                <button
                  type="button"
                  data-part="pick"
                  aria-current={inUse ? 'location' : undefined}
                  aria-label={rowLabel(item)}
                  title={rowTitle(item)}
                  disabled={props.chatsLocked}
                  className="flex min-h-[inherit]! max-w-45 items-center gap-2 rounded-xl! border-transparent! bg-transparent! px-3! py-0! text-left font-normal! shadow-none!"
                  onClick={() => props.onOpenPage(item.id)}
                >
                  <Icon
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden
                    className={cn('shrink-0', inUse ? 'text-(--accent-text)' : 'text-(--mut)')}
                  />
                  <span
                    data-part="name"
                    className={cn('truncate text-(length:--t-sm)', inUse ? 'font-semibold' : 'font-normal')}
                  >
                    {item.name}
                  </span>
                  {rollup && (
                    <span
                      data-testid="workspace-rollup-badge"
                      data-status={rollup}
                      title={rollup === 'waiting_approval' ? chatStatusText.waitingApproval : chatStatusText.working}
                      className={cn(
                        'flex shrink-0 items-center',
                        rollup === 'waiting_approval' ? 'text-destructive' : 'text-primary',
                      )}
                    >
                      {rollup === 'waiting_approval' ? (
                        <TriangleAlert size={13} strokeWidth={1.75} aria-hidden />
                      ) : (
                        <span aria-hidden className="size-2 rounded-full bg-primary motion-safe:animate-pulse" />
                      )}
                      <span className="sr-only">
                        {rollup === 'waiting_approval' ? chatStatusText.waitingApproval : chatStatusText.working}
                      </span>
                    </span>
                  )}
                  {needsAttention(item) && (
                    <TriangleAlert size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--err)" />
                  )}
                </button>
                {inUse && (
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-label={`${workspaceText.actions}: ${item.name}`}
                    title={workspaceText.actions}
                    disabled={props.locked}
                    {...menu.triggerProps}
                    className="mr-1 grid size-9 shrink-0 place-items-center rounded-lg! border-transparent! bg-transparent! p-0! text-(--mut)! shadow-none! disabled:text-(--disabled-fg)!"
                  >
                    <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <button
          type="button"
          data-action="add-workspace"
          title={workspaceText.addTitle}
          aria-label={workspaceText.add}
          disabled={props.locked}
          className="grid size-11 shrink-0 place-items-center rounded-xl! border! border-(--line)! bg-transparent! p-0! text-(--mut)! shadow-none! disabled:text-(--disabled-fg)!"
          onClick={props.onAdd}
        >
          <Plus size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div className={cn(scroll, 'w-full')}>
        {chats?.map(chat => (
          <ChatRow
            key={chat.sessionId}
            chat={chat}
            current={chat.sessionId === props.open.currentSessionId}
            disabled={props.chatsLocked}
            layout="chip"
            workspaces={list.workspaces}
            onOpen={props.onOpenChat}
          />
        ))}
      </div>
      <WorkspaceActionsMenu
        menu={menu}
        selected={selected}
        onRename={() => selected && props.onRename(selected)}
        onRelink={() => selected && props.onRelink(selected)}
        onLinkedFolders={selected && props.onLinkedFolders ? () => props.onLinkedFolders?.(selected) : undefined}
        onRemove={() => selected && props.onRemove(selected)}
      />
    </>
  )
}
