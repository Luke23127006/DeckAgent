import type { ActiveRequestStatus, WebSession, WorkspaceList, WorkspaceView } from '@deckagent/host-contracts'
import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, Ellipsis, Folder, FolderOpen, House, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useExpandedWorkspaces } from '../hooks/use-expanded-workspaces.ts'
import { useChats } from '../hooks/use-chats.ts'
import { useMenu } from '../hooks/use-menu.ts'
import type { Menu } from '../hooks/use-menu.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { chatStatusText, workspaceText } from '../text.ts'
import { WorkspaceChats } from './chat-list.tsx'
import { cn } from './ui/cn.ts'
import { WorkspaceActionsMenu } from './workspace-actions-menu.tsx'

/** What the two views of the workspaces need: the tree, and the strip of the narrow layout. */
export interface WorkspaceViewProps {
  readonly list: WorkspaceList
  readonly selected: WorkspaceView | undefined
  /** A workspace write is on its way, or a request is open: the workspace controls wait. */
  readonly locked: boolean
  /** Opening a chat and a workspace wait for an open or a send. A running request does not lock them. */
  readonly chatsLocked: boolean
  readonly open: OpenChatState
  readonly onAdd: () => void
  readonly onRename: (item: WorkspaceView) => void
  readonly onRelink: (item: WorkspaceView) => void
  readonly onRemove: (item: WorkspaceView) => void
  readonly onLinkedFolders?: ((item: WorkspaceView) => void) | undefined
  readonly onOpenChat: (chat: WebSession) => void
  /** Opens the page of a workspace: the workspace becomes the workspace in use, with a new chat to write in. */
  readonly onOpenPage: (workspaceId: string) => void
}

/** The width of the actions menu in pixels, and the length at which a folder path gets an ellipsis, in characters. */
export const menuWidth = 224
const pathLength = 20

export function needsAttention(item: WorkspaceView): boolean {
  return item.folderStatus === 'unreadable' || item.folderStatus === 'different-folder'
}

/**
 * The rollup of the active requests of the chats in one workspace. A chat that waits for approval takes visual
 * priority over a chat that is only active.
 */
export function workspaceActivityStatus(
  chats: readonly WebSession[] | undefined,
  workspaceId: string,
): ActiveRequestStatus | undefined {
  let active = false
  for (const chat of chats ?? []) {
    if (chat.workspaceId !== workspaceId) continue
    if (chat.activeRequestStatus === 'waiting_approval') return 'waiting_approval'
    if (chat.activeRequestStatus === 'active' || chat.activeRequestId) active = true
  }
  return active ? 'active' : undefined
}

/** The name with its state, for a screen reader and for a script that reads the list. */
export function rowLabel(item: WorkspaceView): string {
  if (item.isDefault) return `${item.name}${workspaceText.defaultSuffix}`
  return item.folderStatus === 'available' ? item.name : `${item.name}${workspaceText.checkFolderSuffix}`
}

export function rowTitle(item: WorkspaceView): string {
  return `${item.name} - ${item.folder ?? workspaceText.defaultPath}`
}

/** A path that fits a narrow place: the root, an ellipsis and the last folder. The full path stays in the tooltip. */
export function shortPath(folder: string, limit: number = pathLength): string {
  if (folder.length <= limit) return folder

  const parts = folder.split(/[\\/]+/).filter(Boolean)
  const last = parts.at(-1) ?? folder
  const separator = folder.includes('\\') ? '\\' : '/'
  const root = /^[A-Za-z]:/.test(folder) ? `${parts[0]}${separator}` : folder.startsWith('/') ? '/' : ''
  const short = `${root}…${separator}${last}`
  return short.length <= limit ? short : `…${separator}${last}`
}

function Row(props: {
  readonly item: WorkspaceView
  readonly inUse: boolean
  /** The page of this workspace is open: its row has the background of a chosen row. */
  readonly onPage: boolean
  readonly open: boolean
  /** A press on the name waits for an open or a send. */
  readonly pickLocked: boolean
  /** The actions menu waits for a workspace write or an open request. */
  readonly menuLocked: boolean
  /** The active status rollup of the workspace while its chats are collapsed. */
  readonly rollup?: ActiveRequestStatus | undefined
  readonly menu: Menu
  /** The menu of actions is open for this row. */
  readonly menuOpen: boolean
  readonly onMenu: () => void
  readonly onPick: () => void
  readonly onToggle: () => void
  readonly children?: ReactNode
}) {
  const { item, inUse, menu } = props
  const Icon = item.isDefault ? House : props.inUse ? FolderOpen : Folder
  const Chevron = props.open ? ChevronDown : ChevronRight
  const attention = needsAttention(item)
  return (
    // A long name must not widen the list: the track is as wide as the sidebar, and the name ends in an ellipsis.
    <div
      data-workspace-id={item.id}
      data-on-page={props.onPage ? 'true' : undefined}
      className="group/row grid min-w-0 grid-cols-[minmax(0,1fr)]"
    >
      <div
        className={cn(
          'flex min-h-[34px] min-w-0 items-center rounded-[10px] pr-1.5 rail:min-h-11 rail:w-11 rail:pr-0',
          props.onPage && 'bg-(--selected)',
        )}
      >
        <button
          type="button"
          data-part="toggle"
          aria-expanded={props.open}
          aria-label={`${props.open ? workspaceText.collapse : workspaceText.expand} ${item.name}`}
          className="grid size-7 shrink-0 place-items-center rounded-lg! border-transparent! bg-transparent! p-0! text-(--mut)! shadow-none! hover:text-(--ink)! rail:hidden"
          onClick={props.onToggle}
        >
          <Chevron size={14} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          data-part="pick"
          aria-current={inUse ? 'location' : undefined}
          aria-label={rowLabel(item)}
          title={rowTitle(item)}
          disabled={props.pickLocked}
          className="relative flex min-h-[inherit]! min-w-0 flex-1 items-center gap-2 rounded-[10px]! border-transparent! bg-transparent! py-1! pr-2! pl-0.5! text-left font-normal! shadow-none! rail:size-11 rail:flex-none rail:justify-center rail:p-0!"
          onClick={props.onPick}
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
          <span data-part="name" className="min-w-0 flex-[0_1_auto] truncate text-sm text-(--ink) rail:hidden">
            {item.name}
          </span>
          {props.rollup && (
            <span
              data-testid="workspace-rollup-badge"
              data-status={props.rollup}
              title={props.rollup === 'waiting_approval' ? chatStatusText.waitingApproval : chatStatusText.working}
              className={cn(
                'flex shrink-0 items-center gap-1',
                !attention && 'ml-auto',
                props.rollup === 'waiting_approval' ? 'text-destructive' : 'text-primary',
              )}
            >
              {props.rollup === 'waiting_approval' ? (
                <TriangleAlert size={13} strokeWidth={1.75} aria-hidden />
              ) : (
                <span aria-hidden className="size-2 rounded-full bg-primary motion-safe:animate-pulse" />
              )}
              <span className="sr-only">
                {props.rollup === 'waiting_approval' ? chatStatusText.waitingApproval : chatStatusText.working}
              </span>
            </span>
          )}
          {/* A missing folder shows a drawn mark and a word, never color alone. */}
          {attention && (
            <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-(--err) rail:absolute rail:top-1 rail:right-1 rail:ml-0">
              <TriangleAlert size={14} strokeWidth={1.75} aria-hidden />
              {/* The row in use keeps its room for the name: its page and the notice say what to check. */}
              {!inUse && <span className="rail:hidden">{workspaceText.checkShort}</span>}
            </span>
          )}
        </button>
        {/* Every row has its menu, on the workspace that the row shows. The rail has no menus. */}
        <span className="contents rail:hidden">
          <button
            type="button"
            data-part="actions"
            aria-haspopup="menu"
            aria-label={`${workspaceText.actions}: ${item.name}`}
            title={workspaceText.actions}
            disabled={props.menuLocked}
            {...menu.triggerProps}
            ref={props.menuOpen ? menu.triggerProps.ref : undefined}
            aria-expanded={props.menuOpen && menu.open}
            onClick={event => {
              if (props.menuOpen && menu.open) return menu.close()
              // The menu acts on this row and hangs from its button.
              props.onMenu()
              menu.show(event.currentTarget)
            }}
            onKeyDown={event => {
              if (menu.open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
              event.preventDefault()
              props.onMenu()
              menu.show(event.currentTarget)
            }}
            className={cn(
              'grid size-7 shrink-0 place-items-center rounded-lg! border-transparent! bg-transparent! p-0! text-(--mut)! shadow-none! hover:text-(--ink)! disabled:text-(--disabled-fg)! rail:hidden',
              !inUse && !(props.menuOpen && menu.open) && 'hidden! group-focus-within/row:grid! group-hover/row:grid!',
            )}
          >
            <Ellipsis size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </span>
      </div>
      {props.children}
    </div>
  )
}

/**
 * Each workspace is a row with its chats below it, like a project of Claude Desktop. A press on the name opens the page
 * of the workspace; the icon turns into an arrow over the row, and the arrow opens or closes its chats. The workspace
 * in use has the menu of its actions. "Add workspace" is the last row, so the first step needs no menu.
 */
export function WorkspaceRows(props: WorkspaceViewProps) {
  const { list, selected } = props
  const menu = useMenu({ width: menuWidth })
  const chats = useChats()
  // The chat that is open stays in view when another workspace is chosen (FR-071.e).
  const openWorkspace = chats.data?.find(item => item.sessionId === props.open.currentSessionId)?.workspaceId
  const expanded = useExpandedWorkspaces([selected?.id, openWorkspace])
  // The workspace whose menu of actions is open; the menu acts on it.
  const [target, setTarget] = useState<WorkspaceView | undefined>()
  // Before any row opens the menu, it acts on the workspace in use, as the menu of the strip does.
  const menuTarget = target ?? selected
  const firstRun = list.workspaces.length > 0 && list.workspaces.every(item => item.isDefault)
  return (
    <>
      <div
        data-action="select-workspace"
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto rail:flex-none rail:items-center"
      >
        {list.workspaces.map(item => {
          const inUse = item.id === selected?.id
          const open = expanded.isOpen(item.id)
          const rollup = open ? undefined : workspaceActivityStatus(chats.data, item.id)
          return (
            <Row
              key={item.id}
              item={item}
              inUse={inUse}
              onPage={inUse && props.open.onPage}
              open={open}
              pickLocked={props.chatsLocked}
              menuLocked={props.locked}
              rollup={rollup}
              menu={menu}
              menuOpen={target?.id === item.id}
              onMenu={() => setTarget(item)}
              onPick={() => {
                props.onOpenPage(item.id)
                expanded.open(item.id)
              }}
              onToggle={() => expanded.toggle(item.id)}
            >
              {open && (
                <WorkspaceChats
                  workspaceId={item.id}
                  workspaces={list.workspaces}
                  open={props.open}
                  locked={props.chatsLocked}
                  onOpen={props.onOpenChat}
                />
              )}
            </Row>
          )
        })}
      </div>
      <button
        type="button"
        data-action="add-workspace"
        title={workspaceText.addTitle}
        aria-label={workspaceText.add}
        disabled={props.locked}
        className="mt-1 flex min-h-9! w-full shrink-0 items-center gap-2.5 rounded-[10px]! border-transparent! bg-transparent! py-1! pr-2! pl-2.5! text-left font-normal! text-(--mut)! shadow-none! hover:text-(--ink)! disabled:text-(--disabled-fg)! rail:min-h-11! rail:w-11 rail:justify-center rail:p-0!"
        onClick={props.onAdd}
      >
        <Plus size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span className="text-sm rail:hidden">{workspaceText.add}</span>
      </button>
      <p className="m-0 px-2.5 pt-0.5 text-xs leading-normal text-(--mut) rail:hidden" hidden={!firstRun}>
        {workspaceText.firstRunHint}
      </p>
      <WorkspaceActionsMenu
        menu={menu}
        selected={menuTarget}
        onRename={() => menuTarget && props.onRename(menuTarget)}
        onRelink={() => menuTarget && props.onRelink(menuTarget)}
        onLinkedFolders={menuTarget && props.onLinkedFolders ? () => props.onLinkedFolders?.(menuTarget) : undefined}
        onRemove={() => menuTarget && props.onRemove(menuTarget)}
      />
    </>
  )
}
