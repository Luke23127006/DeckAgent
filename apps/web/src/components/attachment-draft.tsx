import type { AttachmentView, ChatDraft } from '@deckagent/host-contracts'
import { Check, FileImage, FileText, LoaderCircle, RefreshCw, TriangleAlert, Upload, X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import type { LocalUpload } from '../hooks/use-parallel-uploads.ts'
import { attachmentText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

function stateText(item: AttachmentView): string {
  if (item.state === 'preparing') return attachmentText.preparing
  if (item.state === 'rejected') return attachmentText.reasons[item.rejectionCode ?? ''] ?? attachmentText.unusable
  return item.preparation?.completeness === 'partial' ? attachmentText.partial : attachmentText.ready
}

function localStateText(item: LocalUpload): string {
  if (item.state === 'queued') return attachmentText.queued
  if (item.state === 'uploading') return attachmentText.uploading
  return attachmentText.reasons[item.errorCode ?? ''] ?? attachmentText.uploadFailed
}

function Thumbnail(props: { readonly name: string; readonly url: string }) {
  return (
    <img
      data-slot="attachment-thumbnail"
      src={props.url}
      alt={props.name}
      className="size-8 shrink-0 rounded-sm border border-border object-cover"
    />
  )
}

/** The files of the draft and the uploads in flight. Only metadata shows; a file name enters a text node, never HTML. */
export function AttachmentDraft(props: {
  readonly draft: ChatDraft | undefined
  readonly busy: boolean
  readonly onPreview: (item: AttachmentView) => void
  readonly onRemove: (attachmentId: string) => void
  readonly uploads?: readonly LocalUpload[]
  readonly thumbnails?: ReadonlyMap<string, string>
  readonly onRetryUpload?: (id: string) => void
  readonly onRemoveUpload?: (id: string) => void
  readonly onRetryAttachment?: (attachmentId: string) => void
}) {
  const items = props.draft?.attachments ?? []
  const uploads = props.uploads ?? []
  return (
    <section
      className="attachment-draft"
      aria-label={attachmentText.draftFiles}
      aria-live="polite"
      hidden={items.length === 0 && uploads.length === 0 && !props.busy}
    >
      {items.map(item => {
        const thumbnail = props.thumbnails?.get(item.attachmentId)
        const FileIcon =
          item.detectedType?.startsWith('image/') || /\.(png|jpe?g)$/i.test(item.name) ? FileImage : FileText
        const StateIcon =
          item.state === 'preparing'
            ? LoaderCircle
            : item.state === 'rejected' || item.preparation?.completeness === 'partial'
              ? TriangleAlert
              : Check
        return (
          <div
            key={item.attachmentId}
            className="attachment-row flex flex-wrap items-center gap-2.5 rounded-md bg-muted px-3 py-2 text-sm"
            data-attachment-id={item.attachmentId}
            data-state={item.state}
          >
            {thumbnail ? (
              <Thumbnail name={item.name} url={thumbnail} />
            ) : (
              <FileIcon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
            )}
            <span className="attachment-name min-w-0 flex-1 wrap-anywhere">{item.name}</span>
            <small className="text-xs text-muted-foreground">{attachmentText.size(item.byteSize)}</small>
            <small className="inline-flex items-center gap-1.5 text-xs">
              <StateIcon size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
              {stateText(item)}
            </small>
            {item.state === 'rejected' && (
              <Button
                variant="default"
                size="compact"
                type="button"
                onClick={() => props.onRetryAttachment?.(item.attachmentId)}
              >
                <RefreshCw size={12} strokeWidth={1.75} aria-hidden />
                {attachmentText.retry}
              </Button>
            )}
            <Button
              variant="ghost"
              size="compact"
              type="button"
              disabled={item.state !== 'ready'}
              onClick={() => props.onPreview(item)}
            >
              {attachmentText.preview}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              title={attachmentText.remove}
              aria-label={attachmentText.remove}
              disabled={props.busy}
              onClick={() => props.onRemove(item.attachmentId)}
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </Button>
            {item.preparation?.completeness === 'partial' && (
              <small className="basis-full text-xs text-muted-foreground">{attachmentText.partialNote}</small>
            )}
          </div>
        )
      })}
      {uploads.map(upload => {
        const StateIcon = upload.state === 'failed' ? TriangleAlert : Upload
        return (
          <div
            key={upload.id}
            className="attachment-row flex flex-wrap items-center gap-2.5 rounded-md bg-muted px-3 py-2 text-sm"
            data-upload-id={upload.id}
            data-state={upload.state}
          >
            {upload.previewUrl ? (
              <Thumbnail name={upload.name} url={upload.previewUrl} />
            ) : (
              <FileText size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
            )}
            <span className="attachment-name min-w-0 flex-1 wrap-anywhere">{upload.name}</span>
            <small className="text-xs text-muted-foreground">{attachmentText.size(upload.byteSize)}</small>
            <small className="inline-flex items-center gap-1.5 text-xs">
              <StateIcon
                size={14}
                strokeWidth={1.75}
                aria-hidden
                className={upload.state === 'failed' ? 'shrink-0 text-destructive' : 'shrink-0'}
              />
              {localStateText(upload)}
            </small>
            {upload.state === 'failed' && (
              <Button variant="default" size="compact" type="button" onClick={() => props.onRetryUpload?.(upload.id)}>
                <RefreshCw size={12} strokeWidth={1.75} aria-hidden />
                {attachmentText.retry}
              </Button>
            )}
            {props.onRemoveUpload && (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                title={attachmentText.remove}
                aria-label={attachmentText.remove}
                onClick={() => props.onRemoveUpload?.(upload.id)}
              >
                <X size={14} strokeWidth={1.75} aria-hidden />
              </Button>
            )}
          </div>
        )
      })}
      {props.busy && <p>{attachmentText.saving}</p>}
    </section>
  )
}

/** The hidden file input of the composer. A native listener also gets a `change` event that a script sends. */
export function AttachmentPicker(props: { readonly onFiles: (files: readonly File[]) => void; readonly id: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const onFiles = useEffectEvent(props.onFiles)
  useEffect(() => {
    const input = ref.current
    if (!input) return
    const onChange = () => {
      const files = Array.from(input.files ?? [])
      input.value = ''
      if (files.length) onFiles(files)
    }
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [])
  return (
    <input
      ref={ref}
      id={props.id}
      type="file"
      accept=".txt,.md,.pdf,.docx,.png,.jpg,.jpeg,.pptx,.zip,.xlsx,.csv,.tsv,.json,.yaml,.yml,.html,.htm,.xml,.sql,.ts,.tsx,.js,.jsx,.py,.go,.rs,.css,.webp,.gif,.avif,.svg"
      multiple
      hidden
      aria-label={attachmentText.picker}
    />
  )
}

export interface AttachmentPreviewData {
  readonly name: string
  readonly text?: string
  readonly imageUrl?: string
  readonly omitted?: readonly (string | { readonly code: string; readonly entry?: string })[]
}

/** The limited preview of one file in a modal dialog, with omission notices and a Copy action for text. */
export function AttachmentPreviewDialog(props: {
  readonly preview: AttachmentPreviewData
  readonly onClose: () => void
}) {
  const { preview } = props
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const omitted = (preview.omitted ?? []).map(item => (typeof item === 'string' ? { code: item } : item))

  async function copyText(value: string) {
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('CLIPBOARD_UNAVAILABLE')
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.push({ kind: 'success', title: attachmentText.copied })
    } catch {
      toast.push({ kind: 'error', title: attachmentText.copyFailed })
    }
  }

  return (
    <Dialog
      open={true}
      onClose={props.onClose}
      aria-labelledby="attachment-preview-title"
      className="w-[min(760px,calc(100vw-32px))]"
    >
      <div className="grid gap-3 p-5 narrow:p-4">
        <header className="flex items-start justify-between gap-3">
          <h2 id="attachment-preview-title" className="m-0 min-w-0 truncate text-base font-semibold">
            {preview.name}
          </h2>
          <Button
            type="button"
            variant="close"
            size="icon"
            aria-label={attachmentText.closePreview}
            title={attachmentText.closePreview}
            onClick={props.onClose}
          >
            <X size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        <p className="m-0 text-xs text-muted-foreground">{attachmentText.previewNote}</p>
        {omitted.length > 0 && (
          <div
            role="note"
            data-slot="preparation-omitted"
            className="grid gap-1 rounded-md bg-muted p-3 text-xs text-muted-foreground"
          >
            <p className="m-0 font-medium text-foreground">{attachmentText.omittedTitle}</p>
            <p className="m-0">{attachmentText.omittedNote}</p>
            <ul className="m-0 grid list-disc gap-0.5 pl-5">
              {omitted.map((item, index) => (
                <li key={`${item.code}:${item.entry ?? ''}:${index}`}>
                  <code className="font-mono">{attachmentText.omittedCode(item.code, item.entry)}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
        {preview.text !== undefined && (
          <>
            <pre
              data-testid="attachment-preview-text"
              className="m-0 max-h-[55vh] overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words text-foreground"
            >
              {preview.text}
            </pre>
            <div className="flex justify-end">
              <Button type="button" variant="default" size="compact" onClick={() => void copyText(preview.text ?? '')}>
                {copied ? attachmentText.copied : attachmentText.copy}
              </Button>
            </div>
          </>
        )}
        {preview.imageUrl !== undefined && (
          <img src={preview.imageUrl} alt={preview.name} className="mx-auto max-h-[55vh] max-w-full object-contain" />
        )}
      </div>
    </Dialog>
  )
}
