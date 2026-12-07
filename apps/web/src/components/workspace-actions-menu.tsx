import type { WorkspaceView } from '@deckagent/host-contracts'
import { FolderInput, Pencil, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Menu } from '../hooks/use-menu.ts'
import { workspaceText } from '../text.ts'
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
  const quiet = !props.disabled && !props.danger
  return (
    <button
      type="button"
      role="menuitem"
      data-action={props.action}
      aria-disabled={props.disabled ? 'true' : undefined}
      title={props.title}
      className={cn(
        'flex min-h-9! w-full items-center gap-2.5 rounded-xl! border-transparent! bg-transparent! px-2.5! py-0! text-left font-normal! shadow-none! narrow:min-h-11!',
        props.danger && !props.disabled && 'text-(--err)!',
        props.disabled && 'cursor-not-allowed! text-(--disabled-fg)! hover:bg-none!',
      )}
      onClick={() => {
        if (!props.disabled) props.onSelect()
      }}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden className={cn('shrink-0', quiet && 'text-(--mut)')} />
      <span>{props.label}</span>
    </button>
  )
}

/** The actions on the workspace in use. The default workspace has no project folder and cannot be removed. */
export function WorkspaceActionsMenu(props: {
  readonly menu: Menu
  readonly selected: WorkspaceView | undefined
  readonly onRename: () => void
  readonly onRelink: () => void
  readonly onRemove: () => void
}) {
  const { menu, selected } = props
  const choose = (action: () => void) => () => {
    menu.close(true)
    action()
  }
  return (
    <div
      {...menu.menuProps}
      role="menu"
      aria-label={workspaceText.actions}
      className="fixed z-50 grid gap-0.5 overflow-auto rounded-2xl border border-(--edge) bg-(--card) p-1 text-(length:--t-sm) text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-150 ease-(--ease-out) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] data-[side=above]:origin-bottom-right data-[side=below]:origin-top-right starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
    >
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
  )
}
