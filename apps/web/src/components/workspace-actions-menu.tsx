import type { WorkspaceView } from '@deckagent/host-contracts'
import { Copy, FolderInput, FolderOpen, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import type { Menu } from '../hooks/use-menu.ts'
import { useRevealWorkspaceFolder, workspaceFailure } from '../hooks/use-workspaces.ts'
import { errorText, linkedFoldersText, workspaceMenuText, workspaceText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

function MenuItem(props: {
  readonly action: string
  readonly icon: LucideIcon
  readonly label: string
  readonly title?: string | undefined
  readonly disabled?: boolean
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
      disabled={props.disabled}
      title={props.title}
      className={cn(props.danger && 'text-destructive')}
      onClick={() => {
        if (!props.disabled) props.onSelect()
      }}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
      <span>{props.label}</span>
    </Button>
  )
}

function rowsIn(root: HTMLElement | null): HTMLElement[] {
  return [
    ...(root?.querySelectorAll<HTMLElement>('[role=menuitem]:not([aria-disabled=true]):not(:disabled)') ?? []),
  ].filter(row => !row.closest('[hidden]'))
}

/** The actions on the workspace in use. The default workspace has no project folder and cannot be removed. */
export function WorkspaceActionsMenu(props: {
  readonly menu: Menu
  readonly selected: WorkspaceView | undefined
  readonly onRename: () => void
  readonly onRelink: () => void
  readonly onRemove: () => void
  readonly onLinkedFolders?: (() => void) | undefined
}) {
  const { menu, selected } = props
  const toast = useToast()
  const reveal = useRevealWorkspaceFolder()
  const choose = (action: () => void) => () => {
    menu.close(true)
    action()
  }

  function openExplorer() {
    if (!selected || selected.folderStatus !== 'available') return

    reveal.mutate(selected.id, {
      onSuccess: () => {
        toast.push({ kind: 'success', title: workspaceMenuText.openedExplorer })
      },
      onError: error => {
        const failure = workspaceFailure(error)
        toast.push({ kind: 'error', title: errorText[failure.code] })
      },
    })
  }

  async function copyPath() {
    if (!selected?.folder) return

    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('CLIPBOARD_UNAVAILABLE')
      await navigator.clipboard.writeText(selected.folder)
      toast.push({ kind: 'success', title: workspaceMenuText.pathCopied, description: selected.folder })
    } catch {
      toast.push({ kind: 'error', title: workspaceMenuText.pathCopyFailed })
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      menu.close(true)
      return
    }

    const root = menu.menuProps.ref.current
    const active = document.activeElement
    const group = active instanceof HTMLElement ? active.closest<HTMLElement>('[data-menu-group]') : null
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const groups = root ? [...root.querySelectorAll<HTMLElement>('[data-menu-group]')] : []
      if (groups.length === 0) return

      const index = group ? groups.indexOf(group) : 0
      const step = event.key === 'ArrowRight' ? 1 : -1
      const next = groups[(index + step + groups.length) % groups.length]
      const target = next ? rowsIn(next)[0] : undefined
      if (!target) return

      event.preventDefault()
      target.focus()
      return
    }

    const rows = rowsIn(group ?? root)
    if (rows.length === 0) return

    const current = rows.findIndex(row => row === active)
    const target =
      event.key === 'ArrowDown'
        ? rows[(current + 1) % rows.length]
        : event.key === 'ArrowUp'
          ? rows[current <= 0 ? rows.length - 1 : current - 1]
          : event.key === 'Home'
            ? rows[0]
            : event.key === 'End'
              ? rows.at(-1)
              : undefined
    if (!target) return

    event.preventDefault()
    target.focus()
  }

  return (
    <div
      {...menu.menuProps}
      role="menu"
      aria-label={workspaceText.actions}
      onKeyDown={onKeyDown}
      className="fixed z-50 grid gap-0.5 overflow-auto rounded-2xl border border-(--edge) bg-(--card) p-1 text-(length:--t-sm) text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-150 ease-(--ease-out) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] data-[side=above]:origin-bottom-right data-[side=below]:origin-top-right starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
    >
      <div role="group" data-menu-group="workspace" className="grid gap-0.5">
        <MenuItem
          action="rename-workspace"
          icon={Pencil}
          label={workspaceText.rename}
          disabled={!selected}
          onSelect={choose(props.onRename)}
        />
        <MenuItem
          action="relink-workspace"
          icon={FolderInput}
          label={workspaceText.relink}
          title={selected?.isDefault ? workspaceText.defaultTitle : undefined}
          disabled={!selected || selected.isDefault}
          onSelect={choose(props.onRelink)}
        />
        <div role="separator" className="mx-1.5 my-1 h-px bg-(--line)" />
        <MenuItem
          action="remove-workspace"
          icon={Trash2}
          label={workspaceText.remove}
          title={selected?.isDefault ? workspaceText.removeDefaultTitle : undefined}
          disabled={!selected || selected.isDefault}
          danger
          onSelect={choose(props.onRemove)}
        />
      </div>
      <div role="separator" className="mx-1.5 my-1 h-px bg-(--line)" />
      <div role="group" data-menu-group="folder" className="grid gap-0.5">
        <MenuItem
          action="reveal-workspace"
          icon={FolderOpen}
          label={workspaceMenuText.openExplorer}
          title={selected?.folderStatus !== 'available' ? workspaceMenuText.openExplorerDisabled : undefined}
          disabled={!selected || selected.folderStatus !== 'available'}
          onSelect={choose(openExplorer)}
        />
        <MenuItem
          action="copy-workspace-path"
          icon={Copy}
          label={workspaceMenuText.copyPath}
          title={!selected?.folder ? workspaceMenuText.copyPathDisabled : undefined}
          disabled={!selected?.folder}
          onSelect={choose(() => void copyPath())}
        />
        <MenuItem
          action="linked-folders"
          icon={FolderPlus}
          label={linkedFoldersText.heading}
          disabled={!selected || !props.onLinkedFolders}
          onSelect={choose(props.onLinkedFolders ?? (() => {}))}
        />
      </div>
    </div>
  )
}
