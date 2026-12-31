import type { WorkspaceFileEntry } from '@deckagent/host-contracts'
import { BookOpenCheck, ChevronDown, ChevronRight, FileImage, FileText, Folder, FolderOpen, X } from 'lucide-react'
import { useState } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import { useWorkspaceFileList, useWorkspaceFilePreview, useWorkspaceFileSearch } from '../hooks/use-workspace-files.ts'
import { useWorkspaces } from '../hooks/use-workspaces.ts'
import { linkedFoldersText, workspaceFileText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

function fileName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path
}

function isImageName(name: string): boolean {
  return /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(name)
}

function ReadByAgentBadge() {
  return (
    <span
      data-testid="agent-read-badge"
      title={workspaceFileText.agentRead}
      className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
    >
      <BookOpenCheck size={12} strokeWidth={1.75} aria-hidden />
      {workspaceFileText.agentRead}
    </span>
  )
}

function EntryRow(props: {
  readonly entry: WorkspaceFileEntry
  readonly depth: number
  readonly expanded: boolean
  readonly onToggle?: (() => void) | undefined
  readonly onPreview?: (() => void) | undefined
}) {
  const { entry } = props
  const Icon =
    entry.kind === 'directory' ? (props.expanded ? FolderOpen : Folder) : isImageName(entry.name) ? FileImage : FileText
  const content = (
    <>
      {entry.kind === 'directory' &&
        (props.expanded ? (
          <ChevronDown size={13} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight size={13} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
        ))}
      <Icon size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{entry.name}</span>
      {entry.readByAgent === true && <ReadByAgentBadge />}
    </>
  )
  const style = { paddingInlineStart: `${props.depth * 14 + 4}px` }

  if (entry.kind === 'directory' && props.onToggle)
    return (
      <Button
        type="button"
        variant="ghost"
        size="compact"
        data-file-entry={entry.path}
        data-kind="directory"
        aria-expanded={props.expanded}
        title={
          props.expanded
            ? workspaceFileText.directoryCollapse(entry.name)
            : workspaceFileText.directoryExpand(entry.name)
        }
        className="w-full justify-start gap-1.5 font-normal"
        style={style}
        onClick={props.onToggle}
      >
        {content}
      </Button>
    )

  if (entry.kind === 'file' && props.onPreview)
    return (
      <Button
        type="button"
        variant="ghost"
        size="compact"
        data-file-entry={entry.path}
        data-kind="file"
        title={entry.path}
        className="w-full justify-start gap-1.5 font-normal"
        style={style}
        onClick={props.onPreview}
      >
        {content}
      </Button>
    )

  return (
    <div
      data-file-entry={entry.path}
      data-kind={entry.kind}
      className="flex min-h-7.5 items-center gap-1.5 px-1 text-sm text-foreground"
      style={style}
    >
      {content}
    </div>
  )
}

function DirectoryBranch(props: {
  readonly workspaceId: string
  readonly linkedFolderId?: string | undefined
  readonly path: string
  readonly depth: number
  readonly expanded: ReadonlySet<string>
  readonly onToggle: (path: string) => void
  readonly onPreview: (path: string) => void
}) {
  const query = useWorkspaceFileList(props.workspaceId, props.path, props.linkedFolderId)
  if (query.isPending)
    return (
      <p
        role="status"
        className="m-0 py-1 text-xs text-muted-foreground"
        style={{ paddingInlineStart: `${props.depth * 14 + 22}px` }}
      >
        {workspaceFileText.loading}
      </p>
    )
  if (query.isError)
    return (
      <p
        role="alert"
        className="m-0 py-1 text-xs text-destructive"
        style={{ paddingInlineStart: `${props.depth * 14 + 22}px` }}
      >
        {workspaceFileText.loadFailed}
      </p>
    )
  if (query.data.entries.length === 0)
    return (
      <p
        className="m-0 py-1 text-xs text-muted-foreground"
        style={{ paddingInlineStart: `${props.depth * 14 + 22}px` }}
      >
        {workspaceFileText.empty}
      </p>
    )

  return (
    <FileEntries
      workspaceId={props.workspaceId}
      linkedFolderId={props.linkedFolderId}
      entries={query.data.entries}
      depth={props.depth}
      expanded={props.expanded}
      onToggle={props.onToggle}
      onPreview={props.onPreview}
      truncated={query.data.truncated}
    />
  )
}

function FileEntries(props: {
  readonly workspaceId: string
  readonly linkedFolderId?: string | undefined
  readonly entries: readonly WorkspaceFileEntry[]
  readonly depth: number
  readonly expanded: ReadonlySet<string>
  readonly onToggle: (path: string) => void
  readonly onPreview: (path: string) => void
  readonly truncated: boolean
}) {
  return (
    <>
      <ul className="m-0 grid list-none gap-0.5 p-0">
        {props.entries.map(entry => (
          <li key={entry.path} className="grid gap-0.5">
            <EntryRow
              entry={entry}
              depth={props.depth}
              expanded={props.expanded.has(entry.path)}
              onToggle={entry.kind === 'directory' ? () => props.onToggle(entry.path) : undefined}
              onPreview={entry.kind === 'file' ? () => props.onPreview(entry.path) : undefined}
            />
            {entry.kind === 'directory' && props.expanded.has(entry.path) && (
              <DirectoryBranch
                workspaceId={props.workspaceId}
                linkedFolderId={props.linkedFolderId}
                path={entry.path}
                depth={props.depth + 1}
                expanded={props.expanded}
                onToggle={props.onToggle}
                onPreview={props.onPreview}
              />
            )}
          </li>
        ))}
      </ul>
      {props.truncated && (
        <p role="status" className="m-0 px-1 py-1 text-xs text-muted-foreground">
          {workspaceFileText.truncated}
        </p>
      )}
    </>
  )
}

function PreviewNotices(props: { readonly truncated: boolean; readonly omitted?: readonly string[] | undefined }) {
  return (
    <>
      {props.truncated && (
        <p role="status" data-testid="preview-truncated" className="m-0 text-xs text-muted-foreground">
          {workspaceFileText.previewTruncated}
        </p>
      )}
      {props.omitted && props.omitted.length > 0 && (
        <p role="status" data-testid="preview-omitted" className="m-0 text-xs text-muted-foreground">
          {workspaceFileText.previewOmitted(props.omitted)}
        </p>
      )}
    </>
  )
}

function FilePreviewDialog(props: {
  readonly workspaceId: string
  readonly linkedFolderId?: string | undefined
  readonly path: string
  readonly onClose: () => void
}) {
  const query = useWorkspaceFilePreview(props.workspaceId, props.path, props.linkedFolderId)
  const toast = useToast()
  const name = fileName(props.path)

  async function copyText(value: string) {
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('CLIPBOARD_UNAVAILABLE')
      await navigator.clipboard.writeText(value)
      toast.push({ kind: 'success', title: workspaceFileText.copied })
    } catch {
      toast.push({ kind: 'error', title: workspaceFileText.copyFailed })
    }
  }

  const preview = query.data
  return (
    <Dialog
      open={true}
      onClose={props.onClose}
      aria-labelledby="workspace-file-preview-title"
      className="w-[min(760px,calc(100vw-32px))]"
    >
      <div className="grid gap-3 p-5 narrow:p-4">
        <header className="flex items-start justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <h2 id="workspace-file-preview-title" className="m-0 truncate text-base font-semibold">
              {workspaceFileText.previewTitle(name)}
            </h2>
            <p className="m-0 truncate font-mono text-xs text-muted-foreground">{props.path}</p>
          </div>
          <Button
            type="button"
            variant="close"
            size="icon"
            aria-label={workspaceFileText.close}
            title={workspaceFileText.close}
            onClick={props.onClose}
          >
            <X size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        <p className="m-0 text-xs text-muted-foreground">{workspaceFileText.readOnly}</p>
        {query.isPending && (
          <p role="status" className="m-0 text-sm text-muted-foreground">
            {workspaceFileText.loadingPreview}
          </p>
        )}
        {query.isError && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {workspaceFileText.previewFailed}
          </p>
        )}
        {preview?.kind === 'text' && (
          <>
            <pre
              data-testid="workspace-file-preview-text"
              className="m-0 max-h-[60vh] overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words text-foreground"
            >
              {preview.text ?? ''}
            </pre>
            <div className="flex justify-end">
              <Button type="button" variant="default" size="compact" onClick={() => void copyText(preview.text ?? '')}>
                {workspaceFileText.copy}
              </Button>
            </div>
          </>
        )}
        {preview?.kind === 'image' && (
          <img
            data-testid="workspace-file-preview-image"
            src={`data:${preview.contentType};base64,${preview.imageBase64 ?? ''}`}
            alt={workspaceFileText.imageAlt(name)}
            className="mx-auto max-h-[60vh] max-w-full object-contain"
          />
        )}
        {preview && <PreviewNotices truncated={preview.truncated} omitted={preview.omitted} />}
      </div>
    </Dialog>
  )
}

/** The read-only workspace file tree with lazy directory loading, filename search and a preview dialog. */
export function WorkspaceFileTree(props: { readonly workspaceId: string }) {
  const workspaces = useWorkspaces()
  const workspace = workspaces.data?.workspaces.find(item => item.id === props.workspaceId)
  const linkedFolders = workspace?.linkedFolders ?? []
  const availableLinked = linkedFolders.filter(folder => folder.folderStatus === 'available')
  const primaryAvailable =
    workspace === undefined || (workspace.folder !== null && workspace.folderStatus === 'available')
  const [filter, setFilter] = useState('')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [previewPath, setPreviewPath] = useState<string | undefined>()
  const [linkedFolderId, setLinkedFolderId] = useState<string | undefined>()
  const chosenLinkedFolderId =
    linkedFolderId !== undefined && availableLinked.some(folder => folder.id === linkedFolderId)
      ? linkedFolderId
      : undefined
  const activeLinkedFolderId =
    chosenLinkedFolderId ?? (workspace !== undefined && !primaryAvailable ? availableLinked[0]?.id : undefined)
  const words = filter.trim()
  const root = useWorkspaceFileList(props.workspaceId, undefined, activeLinkedFolderId)
  const search = useWorkspaceFileSearch(props.workspaceId, words, true, activeLinkedFolderId)

  function toggle(path: string) {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function chooseRoot(next: string | undefined) {
    if (next === activeLinkedFolderId) return
    setLinkedFolderId(next)
    setExpanded(new Set())
    setPreviewPath(undefined)
    setFilter('')
  }

  const list = words ? search.data : root.data
  const loading = words ? search.isPending : root.isPending
  const failed = words ? search.isError : root.isError
  const empty = words && !loading && !failed && (list?.entries.length ?? 0) === 0

  return (
    <section aria-label={workspaceFileText.panelLabel} className="grid min-h-0 min-w-0 gap-1.5">
      {availableLinked.length > 0 && (
        <div role="group" aria-label={linkedFoldersText.rootsLabel} className="flex flex-wrap gap-1">
          {primaryAvailable && (
            <Button
              type="button"
              variant={activeLinkedFolderId === undefined ? 'chipActive' : 'chip'}
              size="chip"
              aria-pressed={activeLinkedFolderId === undefined}
              title={workspace?.folder ?? undefined}
              onClick={() => chooseRoot(undefined)}
            >
              {linkedFoldersText.primary}
            </Button>
          )}
          {availableLinked.map(folder => (
            <Button
              key={folder.id}
              type="button"
              variant={activeLinkedFolderId === folder.id ? 'chipActive' : 'chip'}
              size="chip"
              data-linked-folder-root={folder.id}
              aria-pressed={activeLinkedFolderId === folder.id}
              title={folder.folder}
              onClick={() => chooseRoot(folder.id)}
            >
              {folder.name}
            </Button>
          ))}
        </div>
      )}
      <input
        type="search"
        value={filter}
        aria-label={workspaceFileText.filterLabel}
        placeholder={workspaceFileText.filterPlaceholder}
        className="box-border min-h-7 w-full min-w-0 rounded-lg! py-1 text-xs"
        onChange={event => setFilter(event.target.value)}
      />
      {loading && (
        <p role="status" className="m-0 px-1 py-1 text-xs text-muted-foreground">
          {workspaceFileText.loading}
        </p>
      )}
      {failed && (
        <p role="alert" className="m-0 px-1 py-1 text-xs text-destructive">
          {workspaceFileText.loadFailed}
        </p>
      )}
      {empty && (
        <p className="m-0 px-1 py-1 text-xs text-muted-foreground">
          {words ? workspaceFileText.noMatches : workspaceFileText.empty}
        </p>
      )}
      {list && !loading && !failed && !empty && (
        <div className="min-h-0 max-h-[40dvh] overflow-auto">
          {words ? (
            <ul className="m-0 grid list-none gap-0.5 p-0">
              {list.entries.map(entry => (
                <li key={entry.path}>
                  <EntryRow
                    entry={entry}
                    depth={0}
                    expanded={false}
                    onPreview={entry.kind === 'file' ? () => setPreviewPath(entry.path) : undefined}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <FileEntries
              workspaceId={props.workspaceId}
              linkedFolderId={activeLinkedFolderId}
              entries={list.entries}
              depth={0}
              expanded={expanded}
              onToggle={toggle}
              onPreview={setPreviewPath}
              truncated={list.truncated}
            />
          )}
          {words && list.truncated && (
            <p role="status" className="m-0 px-1 py-1 text-xs text-muted-foreground">
              {workspaceFileText.truncated}
            </p>
          )}
        </div>
      )}
      {previewPath && (
        <FilePreviewDialog
          key={`${activeLinkedFolderId ?? 'primary'}:${previewPath}`}
          workspaceId={props.workspaceId}
          linkedFolderId={activeLinkedFolderId}
          path={previewPath}
          onClose={() => setPreviewPath(undefined)}
        />
      )}
    </section>
  )
}
