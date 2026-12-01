import type { WebSession, WorkspaceList, WorkspaceView } from '@deckagent/host-contracts'
import { TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { useNarrow } from '../hooks/use-narrow.ts'
import { useWorkspaceChange, useWorkspaces, workspaceFailure } from '../hooks/use-workspaces.ts'
import type { WorkspaceChange } from '../hooks/use-workspaces.ts'
import { workspaceErrorText, workspaceText } from '../text.ts'
import { cn } from './ui/cn.ts'
import { WorkspaceRows } from './workspace-rows.tsx'
import type { WorkspaceViewProps } from './workspace-rows.tsx'
import { WorkspaceStrip } from './workspace-strip.tsx'

/** What the chat screen gives the workspace list: the open chat and the two actions on chats. */
export interface ChatNavigation {
  readonly open: OpenChatState
  /** Opens the chat. Resolves to true when the chat is the open chat afterwards. */
  readonly onOpen: (chat: WebSession) => Promise<boolean>
  readonly onNewChat: () => Promise<void>
}

type DialogMode = { readonly kind: 'add' } | { readonly kind: 'relink' | 'rename' | 'remove'; readonly id: string }

const emptyList: WorkspaceList = { workspaces: [], selectedId: 'default', version: 0 }

function selectedWorkspace(list: WorkspaceList): WorkspaceView | undefined {
  return list.workspaces.find(item => item.id === list.selectedId)
}

function folderNotice(workspace: WorkspaceView | undefined): string {
  if (workspace?.folderStatus === 'unreadable') return workspaceText.unreadableFolder(workspace.name)
  if (workspace?.folderStatus === 'different-folder') return workspaceText.differentFolder(workspace.name)
  return ''
}

/**
 * The workspaces with their chats, and the changes of the workspaces (UC-013, UC-006, UC-012). Folder paths go only
 * to the authenticated local Host; the Browser never reads a folder or a file. A press on the name of a workspace opens
 * its page: a new chat in it, and the chat that was open stays saved with its draft (FR-053, FR-071.e). Opening a chat
 * makes its workspace the workspace in use (FR-049).
 */
export function WorkspaceControls(props: { readonly busy: boolean; readonly chats: ChatNavigation }) {
  const workspaces = useWorkspaces()
  const change = useWorkspaceChange()
  const narrow = useNarrow()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [dialog, setDialog] = useState<{
    readonly mode: DialogMode
    readonly count: number
    readonly initial: string
    /** The name of the workspace when the dialog opened. A refresh of the list does not change the heading. */
    readonly name: string
  }>()
  const [errorPlace, setErrorPlace] = useState<'controls' | 'dialog'>('controls')
  const list = workspaces.data ?? emptyList
  const selected = selectedWorkspace(list)
  const locked = props.busy || change.isPending
  // A running request locks neither the chats nor the choice of a workspace that follows them: the Host accepts it.
  const chatsLocked = props.chats.open.locked || change.isPending
  const latest = useRef(list)
  const notice = folderNotice(selected)
  // The count matches the chats that the list shows for the workspace: empty chats stay out of both.
  const removedId = dialog?.mode.kind === 'remove' ? dialog.mode.id : ''
  const movingChats = useWorkspaceChats(removedId, props.chats.open)?.length ?? 0
  const failure = change.error ? workspaceFailure(change.error) : undefined
  const failureText = failure ? workspaceErrorText(failure.code, failure.detail) : ''
  const mode = dialog?.mode

  // The handlers of a chat read the list after an await, so they need the newest one.
  useEffect(() => {
    latest.current = list
  })

  // The dialog opens after React has drawn its content for the mode, and the first field takes the focus.
  useEffect(() => {
    const node = dialogRef.current
    if (!dialog || !node) return

    if (!node.open) node.showModal()
    ;(fieldRef.current ?? cancelRef.current)?.focus()
  }, [dialog])

  function send(next: WorkspaceChange, place: 'controls' | 'dialog', done?: () => void): void {
    if (change.isPending) return

    setErrorPlace(place)
    change.mutate(next, { onSuccess: () => done?.() })
  }

  // Open the chat first; the workspace follows only when the chat is open. A refused switch keeps the chat open.
  async function openChat(chat: WebSession): Promise<void> {
    if (!(await props.chats.onOpen(chat))) return

    const now = latest.current
    if (chat.workspaceId !== now.selectedId)
      send({ kind: 'select', id: chat.workspaceId, expectedVersion: now.version }, 'controls')
  }

  // Choose the workspace first; no chat is made when the Host refuses the switch.
  async function newChatIn(workspaceId: string): Promise<void> {
    if (change.isPending) return

    const now = latest.current
    if (workspaceId !== now.selectedId) {
      setErrorPlace('controls')
      try {
        await change.mutateAsync({ kind: 'select', id: workspaceId, expectedVersion: now.version })
      } catch {
        return
      }
    }
    await props.chats.onNewChat()
  }

  function openDialog(next: DialogMode, target: WorkspaceView | undefined = selected): void {
    if (locked) return

    change.reset()
    const initial = next.kind === 'rename' ? (target?.name ?? '') : next.kind === 'relink' ? (target?.folder ?? '') : ''
    setDialog(previous => ({ mode: next, count: (previous?.count ?? 0) + 1, initial, name: target?.name ?? '' }))
  }

  function closeDialog(): void {
    dialogRef.current?.close()
  }

  function submitDialog(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!mode) return

    // The field is read when the form is sent, so a script that sets its value gets the same result as typing.
    const text = fieldRef.current?.value ?? ''
    const expectedVersion = list.version
    if (mode.kind === 'remove') return send({ kind: 'remove', id: mode.id, expectedVersion }, 'dialog', closeDialog)
    // UC-013 A9: no folder chosen, no workspace set up.
    if (mode.kind === 'add' && !text.trim()) return closeDialog()

    if (mode.kind === 'rename')
      send({ kind: 'rename', id: mode.id, name: text, expectedVersion }, 'dialog', closeDialog)
    else if (mode.kind === 'relink')
      send({ kind: 'relink', id: mode.id, folder: text.trim(), expectedVersion }, 'dialog', closeDialog)
    else send({ kind: 'add', folder: text.trim(), expectedVersion }, 'dialog', closeDialog)
  }

  const removing = mode?.kind === 'remove'
  const renaming = mode?.kind === 'rename'
  const heading =
    mode?.kind === 'rename'
      ? workspaceText.renameHeading
      : mode?.kind === 'relink'
        ? workspaceText.relinkHeading
        : mode?.kind === 'remove'
          ? workspaceText.removeHeading(dialog?.name ?? '')
          : workspaceText.addHeading
  const action =
    mode?.kind === 'rename'
      ? workspaceText.save
      : mode?.kind === 'relink'
        ? workspaceText.relink
        : mode?.kind === 'remove'
          ? workspaceText.remove
          : workspaceText.add
  const adopt = selected?.folderStatus === 'different-folder'
  const view: WorkspaceViewProps = {
    list,
    selected,
    locked,
    chatsLocked,
    open: props.chats.open,
    onAdd: () => openDialog({ kind: 'add' }),
    onRename: (item: WorkspaceView) => openDialog({ kind: 'rename', id: item.id }, item),
    onRelink: (item: WorkspaceView) => openDialog({ kind: 'relink', id: item.id }, item),
    onRemove: (item: WorkspaceView) => openDialog({ kind: 'remove', id: item.id }, item),
    onOpenChat: chat => void openChat(chat),
    onOpenPage: id => void newChatIn(id),
  }
  return (
    <nav
      aria-labelledby="workspace-heading"
      className="workspace-controls mt-1 mb-2 flex min-h-0 min-w-0 flex-1 flex-col gap-0.5 narrow:m-0 narrow:flex-none narrow:basis-full narrow:gap-1.5 rail:items-center"
    >
      <h2 id="workspace-heading" className="px-2.5 pb-1 text-xs! text-(--mut) narrow:hidden rail:hidden">
        {workspaceText.label}
      </h2>
      {narrow ? <WorkspaceStrip {...view} /> : <WorkspaceRows {...view} />}
      <div
        className="workspace-notice mt-1.5 flex shrink-0 gap-2 rounded-xl bg-(--fill) p-2.5 text-xs leading-normal text-(--ink) rail:hidden"
        role="status"
        hidden={!notice}
      >
        <TriangleAlert size={16} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-(--err)" />
        <div className="grid min-w-0 gap-2">
          <p className="m-0">{notice}</p>
          <button
            type="button"
            data-action={adopt ? 'adopt-folder' : 'relink-from-notice'}
            disabled={locked || !selected}
            className="min-h-7! justify-self-start rounded-lg! px-2.5! py-0! text-xs!"
            onClick={() => {
              if (!selected) return

              if (adopt && selected.folder)
                send(
                  { kind: 'relink', id: selected.id, folder: selected.folder, expectedVersion: list.version },
                  'controls',
                )
              else openDialog({ kind: 'relink', id: selected.id })
            }}
          >
            {adopt ? workspaceText.adopt : workspaceText.relink}
          </button>
        </div>
      </div>
      <p
        className="workspace-error m-0 shrink-0 px-2.5 pt-1 text-xs text-destructive rail:hidden"
        role="alert"
        hidden={!failureText || errorPlace !== 'controls'}
      >
        {errorPlace === 'controls' ? failureText : ''}
      </p>
      <dialog
        ref={dialogRef}
        className="workspace-dialog m-auto box-border w-[min(440px,calc(100vw-32px))] rounded-[20px] border border-(--edge) bg-(--card) p-0 text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-200 ease-(--ease-out) backdrop:bg-(--scrim) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] starting:open:scale-95 starting:open:opacity-0 motion-reduce:transition-none"
        onMouseDown={event => {
          // A press on the dimmed page around the card closes the dialog. A press that starts in the card does not.
          if (event.target === event.currentTarget) closeDialog()
        }}
      >
        <form className="grid gap-4 p-5" onSubmit={submitDialog}>
          <header className="flex items-start justify-between gap-3">
            <h2 className="m-0 text-(length:--t-md) leading-7">{heading}</h2>
            <button
              type="button"
              aria-label={workspaceText.close}
              className="grid size-7 shrink-0 place-items-center rounded-lg! border-transparent! bg-transparent! p-0! text-(--mut)! shadow-none! hover:text-(--ink)!"
              onClick={closeDialog}
            >
              <X size={16} strokeWidth={1.5} aria-hidden />
            </button>
          </header>
          {removing ? (
            <p className="m-0 text-(length:--t-sm) leading-normal">
              {workspaceText.removeHelp}
              {movingChats > 0 && ` ${workspaceText.removeCount(movingChats)}`}
            </p>
          ) : (
            <>
              <p className="m-0 text-xs leading-normal text-(--mut)">
                {renaming ? workspaceText.renameHelp : workspaceText.folderHelp}
              </p>
              <label className="grid gap-1.5">
                <span>{renaming ? workspaceText.nameLabel : workspaceText.folderLabel}</span>
                <input
                  key={dialog?.count}
                  ref={fieldRef}
                  name="workspace-value"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={renaming ? undefined : workspaceText.folderPlaceholder}
                  defaultValue={dialog?.initial}
                  aria-invalid={errorPlace === 'dialog' && !!failureText}
                  aria-describedby="workspace-dialog-error"
                  className={cn('box-border w-full min-w-0', !renaming && 'font-mono! text-xs!')}
                />
              </label>
            </>
          )}
          <p
            id="workspace-dialog-error"
            className="workspace-error m-0 text-xs text-destructive empty:hidden"
            role="alert"
          >
            {errorPlace === 'dialog' ? failureText : ''}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" ref={cancelRef} className="min-h-8! px-3.5!" onClick={closeDialog}>
              {workspaceText.cancel}
            </button>
            <button
              type="submit"
              disabled={change.isPending}
              className={cn(
                'min-h-8! border-transparent! px-3.5! shadow-none!',
                removing
                  ? 'bg-destructive! text-destructive-foreground!'
                  : 'bg-(--accent-fill)! text-(--on-accent)! [--hover:var(--hover-p)] [--press:var(--press-p)]',
              )}
            >
              {action}
            </button>
          </div>
        </form>
      </dialog>
    </nav>
  )
}
