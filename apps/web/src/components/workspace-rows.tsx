import type { WebSession, WorkspaceList, WorkspaceView } from '@deckagent/host-contracts'
import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, Ellipsis, Folder, FolderOpen, House, Plus } from 'lucide-react'
import { useExpandedWorkspaces } from '../hooks/use-expanded-workspaces.ts'
import { useChats } from '../hooks/use-chats.ts'
import { useMenu } from '../hooks/use-menu.ts'
import type { Menu } from '../hooks/use-menu.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { workspaceText } from '../text.ts'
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
  readonly onRename: () => void
  readonly onRelink: () => void
  readonly onRemove: () => void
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

/** The name with its state, for a screen reader and for a script that reads the list. */
export function rowLabel(item: WorkspaceView): string {
  if (item.isDefault) return `${item.name}${workspaceText.defaultSuffix}`
  return item.folderStatus === 'available' ? item.name : `${item.name}${workspaceText.checkFolderSuffix}`
}

export function rowTitle(item: WorkspaceView): string {
  return `${item.name} · ${item.folder ?? workspaceText.defaultPath}`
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
  readonly menu: Menu
  readonly onPick: () => void
  readonly onToggle: () => void
  readonly children?: ReactNode
}) {
  const { item, inUse, menu } = props
  const Icon = item.isDefault ? House : props.inUse ? FolderOpen : Folder
  return (
    <div data-workspace-id={item.id} data-on-page={props.onPage ? 'true' : undefined} className="group/row grid">
      <div
        className={cn(
          'flex min-h-9 items-center rounded-[10px] pr-1.5 rail:min-h-11 rail:w-11 rail:pr-0',
          props.onPage && 'bg-(--selected)',
        )}
      >
        <button
          type="button"
          data-part="toggle"
          aria-expanded={props.open}
          aria-label={`${props.open ? workspaceText.collapse : workspaceText.expand} ${item.name}`}
          className="grid size-9 shrink-0 place-items-center rounded-[10px]! border-transparent! bg-transparent! p-0! text-(--ink)! shadow-none! rail:hidden"
          onClick={props.onToggle}
        >
          <Icon
            size={16}
            strokeWidth={1.5}
            aria-hidden
            className="group-focus-within/row:hidden group-hover/row:hidden"
          />
          {props.open ? (
            <ChevronDown
              size={16}
              strokeWidth={1.5}
              aria-hidden
              className="hidden text-(--mut) group-focus-within/row:block group-hover/row:block"
            />
          ) : (
            <ChevronRight
              size={16}
              strokeWidth={1.5}
              aria-hidden
              className="hidden text-(--mut) group-focus-within/row:block group-hover/row:block"
            />
          )}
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
          <span data-part="name" className="min-w-0 flex-1 truncate text-sm text-(--ink) rail:hidden">
            {item.name}
          </span>
          {needsAttention(item) && (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full bg-(--err) rail:absolute rail:top-2 rail:right-2"
            />
          )}
        </button>
        {inUse && (
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={workspaceText.actions}
            title={workspaceText.actions}
            disabled={props.menuLocked}
            {...menu.triggerProps}
            className="grid size-7 shrink-0 place-items-center rounded-lg! border-transparent! bg-transparent! p-0! text-(--mut)! shadow-none! hover:text-(--ink)! disabled:text-(--disabled-fg)! rail:hidden"
          >
            <Ellipsis size={16} strokeWidth={1.5} aria-hidden />
          </button>
        )}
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
  const firstRun = list.workspaces.length > 0 && list.workspaces.every(item => item.isDefault)
  return (
    <>
      <div
        data-action="select-workspace"
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto rail:flex-none rail:items-center"
      >
        {list.workspaces.map(item => {
          const inUse = item.id === selected?.id
          const open = expanded.isOpen(item.id)
          return (
            <Row
              key={item.id}
              item={item}
              inUse={inUse}
              onPage={inUse && props.open.onPage}
              open={open}
              pickLocked={props.chatsLocked}
              menuLocked={props.locked}
              menu={menu}
              onPick={() => {
                props.onOpenPage(item.id)
                expanded.open(item.id)
              }}
              onToggle={() => expanded.toggle(item.id)}
            >
              {open && (
                <WorkspaceChats
                  workspaceId={item.id}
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
        <Plus size={16} strokeWidth={1.5} aria-hidden className="shrink-0" />
        <span className="text-sm rail:hidden">{workspaceText.add}</span>
      </button>
      <p className="m-0 px-2.5 pt-0.5 text-xs leading-normal text-(--mut) rail:hidden" hidden={!firstRun}>
        {workspaceText.firstRunHint}
      </p>
      <WorkspaceActionsMenu
        menu={menu}
        selected={selected}
        onRename={props.onRename}
        onRelink={props.onRelink}
        onRemove={props.onRemove}
      />
    </>
  )
}
