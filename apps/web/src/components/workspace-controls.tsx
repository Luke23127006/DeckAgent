import type {
  WebSession,
  WorkspaceDeleteChatAction,
  WorkspaceLinkedFolderView,
  WorkspaceList,
  WorkspaceView,
} from '@deckagent/host-contracts'
import { ChevronDown, ChevronRight, CircleCheck, FolderPlus, FolderSearch, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useInRouterContext, useNavigate } from 'react-router'
import { useToast } from '../contexts/toast-context.tsx'
import { useChats, useWorkspaceChats } from '../hooks/use-chats.ts'
import type { OpenChatState } from '../hooks/use-chats.ts'
import { useNarrow } from '../hooks/use-narrow.ts'
import {
  useAddLinkedFolder,
  usePickWorkspaceFolder,
  useRemoveLinkedFolder,
  useWorkspaceChange,
  useWorkspaces,
  workspaceFailure,
} from '../hooks/use-workspaces.ts'
import type { WorkspaceChange } from '../hooks/use-workspaces.ts'
import {
  chatStatusText,
  errorText,
  linkedFoldersText,
  workspaceDialogText,
  workspaceErrorText,
  workspaceText,
} from '../text.ts'
import { ChatRow } from './chat-list.tsx'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { Dialog } from './ui/dialog.tsx'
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

function linkedFolderError(error: unknown): string {
  const failure = workspaceFailure(error)
  if (failure.code === 'WORKSPACE_LINKED_FOLDER_DUPLICATE') return linkedFoldersText.duplicate
  if (failure.code === 'WORKSPACE_LINKED_FOLDER_LIMIT') return linkedFoldersText.limit
  if (failure.code === 'WORKSPACE_LINKED_FOLDER_NOT_FOUND') return linkedFoldersText.notFound
  if (
    failure.code === 'WORKSPACES_STALE' ||
    failure.code === 'WORKSPACE_FOLDER_INVALID' ||
    failure.code === 'WORKSPACE_FOLDER_UNREADABLE' ||
    failure.code === 'WORKSPACE_FOLDER_REFUSED' ||
    failure.code === 'WORKSPACE_FOLDER_IN_USE' ||
    failure.code === 'WORKSPACE_NOT_FOUND'
  )
    return workspaceErrorText(failure.code, failure.detail)
  return errorText[failure.code]
}

function LinkedFolderStatus(props: { readonly folder: WorkspaceLinkedFolderView }) {
  const { folder } = props
  const bad = folder.folderStatus === 'unreadable' || folder.folderStatus === 'different-folder'
  const label = linkedFoldersText.statuses[folder.folderStatus] ?? folder.folderStatus
  return (
    <div className="grid gap-1">
      <span
        className={cn('inline-flex items-center gap-1.5 text-xs', bad ? 'text-destructive' : 'text-muted-foreground')}
        data-folder-status={folder.folderStatus}
      >
        {folder.folderStatus === 'available' ? (
          <CircleCheck size={13} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--ok)" />
        ) : bad ? (
          <TriangleAlert size={13} strokeWidth={1.75} aria-hidden className="shrink-0" />
        ) : (
          <span aria-hidden className="size-2 shrink-0 rounded-full border border-muted-foreground" />
        )}
        <span>{label}</span>
      </span>
      {folder.folderStatus === 'unreadable' && (
        <p role="note" className="m-0 text-xs leading-normal text-destructive">
          {linkedFoldersText.unreadable(folder.name)}
        </p>
      )}
      {folder.folderStatus === 'different-folder' && (
        <p role="note" className="m-0 text-xs leading-normal text-destructive">
          {linkedFoldersText.differentFolder(folder.name)}
        </p>
      )}
    </div>
  )
}

function OpenActiveChatButton(props: { readonly activeSessionId: string; readonly onBefore: () => void }) {
  const inRouter = useInRouterContext()
  return inRouter ? (
    <OpenActiveChatRouted activeSessionId={props.activeSessionId} onBefore={props.onBefore} />
  ) : (
    <Button type="button" variant="link" size="compact" onClick={props.onBefore}>
      {workspaceDialogText.openActiveChat}
    </Button>
  )
}

function OpenActiveChatRouted(props: { readonly activeSessionId: string; readonly onBefore: () => void }) {
  const navigate = useNavigate()
  return (
    <Button
      type="button"
      variant="link"
      size="compact"
      onClick={() => {
        props.onBefore()
        navigate(`/chats/${encodeURIComponent(props.activeSessionId)}`)
      }}
    >
      {workspaceDialogText.openActiveChat}
    </Button>
  )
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
  const pickFolder = usePickWorkspaceFolder()
  const addLinked = useAddLinkedFolder()
  const removeLinked = useRemoveLinkedFolder()
  const chats = useChats()
  const narrow = useNarrow()
  const toast = useToast()
  const fieldRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [linkedFor, setLinkedFor] = useState<string | undefined>()
  const [linkedPath, setLinkedPath] = useState('')
  const [linkedFeedback, setLinkedFeedback] = useState<{ readonly failed: boolean; readonly text: string }>()
  const [dialog, setDialog] = useState<{
    readonly mode: DialogMode
    readonly count: number
    readonly initial: string
    /** The name of the workspace when the dialog opened. A refresh of the list does not change the heading. */
    readonly name: string
  }>()
  const [errorPlace, setErrorPlace] = useState<'controls' | 'dialog'>('controls')
  const [deleteAction, setDeleteAction] = useState<WorkspaceDeleteChatAction>('move-default')
  const [deleteTargetId, setDeleteTargetId] = useState('')
  const [archivedOpen, setArchivedOpen] = useState(false)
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
  const activeSessionId =
    failure?.code === 'WORKSPACE_REQUEST_ACTIVE' && typeof failure.detail.activeSessionId === 'string'
      ? failure.detail.activeSessionId
      : undefined
  const failureText = failure
    ? failure.code === 'WORKSPACE_REQUEST_ACTIVE'
      ? workspaceDialogText.deleteActive
      : workspaceErrorText(failure.code, failure.detail)
    : ''
  const mode = dialog?.mode
  const archived =
    chats.data
      ?.filter(chat => !!chat.archivedAt)
      .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.sessionId.localeCompare(b.sessionId)) ?? []
  const removeTargets = list.workspaces.filter(item => item.id !== removedId)
  const targetId = removeTargets.some(item => item.id === deleteTargetId)
    ? deleteTargetId
    : (removeTargets[0]?.id ?? '')
  const targetWorkspace = removeTargets.find(item => item.id === targetId)
  const linkedTarget = list.workspaces.find(item => item.id === linkedFor) ?? selected
  const linkedFolders = linkedTarget?.linkedFolders ?? []
  const linkedLimitReached = linkedFolders.length >= 10
  const linkedPending = addLinked.isPending || removeLinked.isPending

  // The handlers of a chat read the list after an await, so they need the newest one.
  useEffect(() => {
    latest.current = list
  })

  // The dialog opens after React has drawn its content for the mode, and the first field takes the focus.
  useEffect(() => {
    if (!dialog) return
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
    if (next.kind === 'remove' && target) {
      setDeleteAction('move-default')
      setDeleteTargetId(list.workspaces.find(item => item.id !== target.id)?.id ?? '')
    }
    setDialog(previous => ({ mode: next, count: (previous?.count ?? 0) + 1, initial, name: target?.name ?? '' }))
  }

  function closeDialog(): void {
    setDialog(undefined)
  }

  function setFolderValue(folder: string): void {
    if (fieldRef.current) fieldRef.current.value = folder
  }

  function browseFolder(): void {
    if (pickFolder.isPending || change.isPending) return

    pickFolder.mutate(undefined, {
      onSuccess: result => {
        if (!result.cancelled) setFolderValue(result.folder)
      },
      onError: error => {
        const refusal = workspaceFailure(error)
        toast.push({ kind: 'error', title: errorText[refusal.code] })
      },
    })
  }

  function openLinkedFolders(target: WorkspaceView | undefined = selected): void {
    if (locked || !target) return
    setLinkedFeedback(undefined)
    setLinkedPath('')
    setLinkedFor(target.id)
  }

  function closeLinkedFolders(): void {
    setLinkedFor(undefined)
    setLinkedPath('')
    setLinkedFeedback(undefined)
  }

  function browseLinkedFolder(): void {
    if (pickFolder.isPending || addLinked.isPending || linkedLimitReached) return
    pickFolder.mutate(undefined, {
      onSuccess: result => {
        if (!result.cancelled) setLinkedPath(result.folder)
      },
      onError: error => {
        setLinkedFeedback({ failed: true, text: linkedFolderError(error) })
      },
    })
  }

  function submitLinkedFolder(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const folder = linkedPath.trim()
    if (!linkedTarget || !folder || linkedLimitReached || addLinked.isPending) return
    setLinkedFeedback(undefined)
    addLinked.mutate(
      { workspaceId: linkedTarget.id, folder, expectedVersion: list.version },
      {
        onSuccess: () => {
          setLinkedPath('')
          setLinkedFeedback({ failed: false, text: linkedFoldersText.added })
        },
        onError: error => {
          setLinkedFeedback({ failed: true, text: linkedFolderError(error) })
        },
      },
    )
  }

  function removeLinkedFolder(folder: WorkspaceLinkedFolderView): void {
    if (!linkedTarget || removeLinked.isPending) return
    setLinkedFeedback(undefined)
    removeLinked.mutate(
      { workspaceId: linkedTarget.id, linkedFolderId: folder.id, expectedVersion: list.version },
      {
        onSuccess: () => {
          setLinkedFeedback({ failed: false, text: linkedFoldersText.removed })
        },
        onError: error => {
          setLinkedFeedback({ failed: true, text: linkedFolderError(error) })
        },
      },
    )
  }

  function submitDialog(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!mode) return

    // The field is read when the form is sent, so a script that sets its value gets the same result as typing.
    const text = fieldRef.current?.value ?? ''
    const expectedVersion = list.version
    if (mode.kind === 'remove') {
      if (deleteAction === 'move-workspace' && !targetId) return

      return send(
        {
          kind: 'remove',
          id: mode.id,
          expectedVersion,
          chatAction: deleteAction,
          ...(deleteAction === 'move-workspace' ? { targetWorkspaceId: targetId } : {}),
        },
        'dialog',
        closeDialog,
      )
    }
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
  const folderMode = mode?.kind === 'add' || mode?.kind === 'relink'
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
    onLinkedFolders: item => openLinkedFolders(item),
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
        <TriangleAlert size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-(--err)" />
        <div className="grid min-w-0 gap-2">
          <p className="m-0">{notice}</p>
          <Button
            type="button"
            variant="default"
            size="compact"
            data-action={adopt ? 'adopt-folder' : 'relink-from-notice'}
            disabled={locked || !selected}
            className="justify-self-start"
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
          </Button>
        </div>
      </div>
      <p
        className="workspace-error m-0 shrink-0 px-2.5 pt-1 text-xs text-destructive rail:hidden"
        role="alert"
        hidden={!failureText || errorPlace !== 'controls'}
      >
        {errorPlace === 'controls' ? failureText : ''}
      </p>
      {selected && (
        <Button
          type="button"
          variant="ghost"
          size="compact"
          className="w-full shrink-0 justify-start gap-2 px-2.5 font-normal text-(--mut) rail:hidden"
          title={linkedFoldersText.heading}
          disabled={locked || linkedPending}
          onClick={() => openLinkedFolders()}
        >
          <FolderPlus size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{linkedFoldersText.heading}</span>
          {(selected.linkedFolders?.length ?? 0) > 0 && (
            <span className="ml-auto text-xs" aria-hidden>
              {selected.linkedFolders?.length}
            </span>
          )}
        </Button>
      )}
      {archived.length > 0 && (
        <section className="shrink-0 rail:hidden" aria-label={chatStatusText.archivedShow}>
          <Button
            type="button"
            variant="ghost"
            size="compact"
            aria-expanded={archivedOpen}
            className="w-full justify-start gap-2 px-2.5 font-normal text-(--mut)"
            onClick={() => setArchivedOpen(open => !open)}
          >
            {archivedOpen ? (
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden />
            ) : (
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden />
            )}
            <span>{chatStatusText.archivedHeading(archived.length)}</span>
          </Button>
          {archivedOpen && (
            <div className="mt-0.5 mb-1.5 ml-[17px] grid gap-px border-l border-(--line-strong) pl-3.5">
              {archived.map(chat => (
                <ChatRow
                  key={chat.sessionId}
                  chat={chat}
                  current={chat.sessionId === props.chats.open.currentSessionId}
                  disabled={chatsLocked}
                  layout="row"
                  workspaces={list.workspaces}
                  onOpen={item => void openChat(item)}
                />
              ))}
            </div>
          )}
        </section>
      )}
      <Dialog
        open={dialog !== undefined}
        onClose={closeDialog}
        className="workspace-dialog"
        aria-labelledby="workspace-dialog-title"
      >
        <form className="grid gap-4 p-5" onSubmit={submitDialog}>
          <header className="flex items-start justify-between gap-3">
            <h2 id="workspace-dialog-title" className="m-0 text-base leading-7 font-semibold">
              {heading}
            </h2>
            <Button
              type="button"
              variant="close"
              size="icon"
              aria-label={workspaceText.close}
              title={workspaceText.close}
              onClick={closeDialog}
            >
              <X size={16} strokeWidth={1.75} aria-hidden />
            </Button>
          </header>
          {removing ? (
            <>
              <p className="m-0 text-sm leading-normal">
                {workspaceText.removeHelp}
                {movingChats > 0 && deleteAction === 'move-default' && ` ${workspaceText.removeCount(movingChats)}`}
              </p>
              <fieldset className="m-0 grid gap-2 border-0 p-0">
                <legend className="mb-1 text-xs text-(--mut)">{workspaceDialogText.deleteHeading}</legend>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="workspace-delete-action"
                    value="move-default"
                    checked={deleteAction === 'move-default'}
                    onChange={() => setDeleteAction('move-default')}
                  />
                  <span>{workspaceDialogText.deleteActionDefault}</span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="workspace-delete-action"
                    value="move-workspace"
                    checked={deleteAction === 'move-workspace'}
                    disabled={removeTargets.length === 0}
                    onChange={() => setDeleteAction('move-workspace')}
                  />
                  <span>{workspaceDialogText.deleteActionMove}</span>
                </label>
                {deleteAction === 'move-workspace' && removeTargets.length >= 2 && (
                  <label className="ml-5 grid gap-1.5">
                    <span className="text-xs text-(--mut)">{workspaceDialogText.deleteTargetLabel}</span>
                    <select
                      value={targetId}
                      aria-label={workspaceDialogText.deleteTargetLabel}
                      onChange={event => setDeleteTargetId(event.target.value)}
                    >
                      {removeTargets.map(item => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="workspace-delete-action"
                    value="delete-chats"
                    checked={deleteAction === 'delete-chats'}
                    onChange={() => setDeleteAction('delete-chats')}
                  />
                  <span className="grid gap-1">
                    <span>{workspaceDialogText.deleteActionDelete}</span>
                    <span className="text-xs text-(--mut)">{workspaceDialogText.deleteDiskNote}</span>
                  </span>
                </label>
              </fieldset>
              {movingChats > 0 && deleteAction !== 'move-default' && (
                <p className="m-0 text-xs leading-normal text-(--mut)">
                  {deleteAction === 'delete-chats'
                    ? workspaceDialogText.deleteRemoveCount(movingChats)
                    : workspaceDialogText.deleteMoveCount(movingChats, targetWorkspace?.name ?? '')}
                </p>
              )}
            </>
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
              {folderMode && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="default"
                      size="compact"
                      disabled={change.isPending || pickFolder.isPending}
                      onClick={browseFolder}
                    >
                      <FolderSearch size={14} strokeWidth={1.75} aria-hidden />
                      {workspaceDialogText.browse}
                    </Button>
                  </div>
                  {(list.recentFolders?.length ?? 0) > 0 && (
                    <div className="grid gap-1.5">
                      <span className="text-xs text-(--mut)">{workspaceDialogText.recentHint}</span>
                      <div role="group" aria-label={workspaceDialogText.recentLabel} className="flex flex-wrap gap-1.5">
                        {list.recentFolders?.map(folder => (
                          <Button
                            key={folder.folder}
                            type="button"
                            variant="chip"
                            size="chip"
                            data-recent-folder={folder.folder}
                            title={folder.folder}
                            onClick={() => setFolderValue(folder.folder)}
                          >
                            {folder.name}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <p
            id="workspace-dialog-error"
            className="workspace-error m-0 text-xs text-destructive empty:hidden"
            role="alert"
          >
            {errorPlace === 'dialog' ? failureText : ''}
          </p>
          {activeSessionId && (
            <div className="flex justify-start">
              <OpenActiveChatButton activeSessionId={activeSessionId} onBefore={closeDialog} />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="default" ref={cancelRef} onClick={closeDialog}>
              {workspaceText.cancel}
            </Button>
            <Button type="submit" variant={removing ? 'destructive' : 'primary'} disabled={change.isPending}>
              {action}
            </Button>
          </div>
        </form>
      </Dialog>
      {linkedFor !== undefined && (
        <Dialog
          open={true}
          onClose={closeLinkedFolders}
          className="workspace-dialog w-[min(520px,calc(100vw-32px))]"
          aria-labelledby="linked-folders-title"
        >
          <div className="grid gap-4 p-5 narrow:p-4">
            <header className="flex items-start justify-between gap-3">
              <h2 id="linked-folders-title" className="m-0 text-base leading-7 font-semibold">
                {linkedFoldersText.heading}
              </h2>
              <Button
                type="button"
                variant="close"
                size="icon"
                aria-label={workspaceText.close}
                title={workspaceText.close}
                onClick={closeLinkedFolders}
              >
                <X size={16} strokeWidth={1.75} aria-hidden />
              </Button>
            </header>
            {linkedFolders.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">{linkedFoldersText.empty}</p>
            ) : (
              <ul className="m-0 grid max-h-56 list-none gap-2 overflow-auto p-0" aria-label={linkedFoldersText.label}>
                {linkedFolders.map(folder => (
                  <li key={folder.id} className="grid gap-2 rounded-lg bg-muted p-2.5" data-linked-folder={folder.id}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid min-w-0 gap-0.5">
                        <span className="truncate text-sm font-medium text-foreground">{folder.name}</span>
                        <span className="truncate font-mono text-xs text-muted-foreground" title={folder.folder}>
                          {folder.folder}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="compact"
                        aria-label={linkedFoldersText.removeLabel(folder.name)}
                        disabled={removeLinked.isPending || addLinked.isPending}
                        onClick={() => removeLinkedFolder(folder)}
                      >
                        {linkedFoldersText.remove}
                      </Button>
                    </div>
                    <LinkedFolderStatus folder={folder} />
                  </li>
                ))}
              </ul>
            )}
            <form className="grid gap-2 border-t border-border pt-3" onSubmit={submitLinkedFolder}>
              <p className="m-0 text-xs leading-normal text-muted-foreground">{linkedFoldersText.addHeading}</p>
              <label className="grid gap-1.5">
                <span className="text-sm font-medium">{linkedFoldersText.folderLabel}</span>
                <input
                  aria-label={linkedFoldersText.folderLabel}
                  className="box-border w-full min-w-0 font-mono! text-xs!"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={linkedFoldersText.folderPlaceholder}
                  value={linkedPath}
                  disabled={linkedLimitReached || linkedPending}
                  onChange={event => setLinkedPath(event.target.value)}
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="default"
                  size="compact"
                  disabled={linkedLimitReached || pickFolder.isPending || linkedPending}
                  onClick={browseLinkedFolder}
                >
                  <FolderSearch size={14} strokeWidth={1.75} aria-hidden />
                  {linkedFoldersText.browse}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="compact"
                  disabled={linkedLimitReached || linkedPending || !linkedPath.trim()}
                >
                  {linkedFoldersText.add}
                </Button>
              </div>
              {linkedLimitReached && (
                <p role="note" className="m-0 text-xs leading-normal text-muted-foreground">
                  {linkedFoldersText.limit}
                </p>
              )}
              {linkedFeedback && (
                <p
                  role={linkedFeedback.failed ? 'alert' : 'status'}
                  className={cn(
                    'm-0 text-xs leading-normal',
                    linkedFeedback.failed ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {linkedFeedback.text}
                </p>
              )}
            </form>
          </div>
        </Dialog>
      )}
    </nav>
  )
}
