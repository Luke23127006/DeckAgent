import type { QueuedRequestView } from '@deckagent/host-contracts'
import { ArrowDown, ArrowUp, GripVertical, Pencil, Send, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import { maxQueuedRequests } from '../hooks/use-run-queue.ts'
import type { RunQueue } from '../hooks/use-run-queue.ts'
import { queueText } from '../text.ts'
import { Button } from './ui/button.tsx'

/** The queued sends above the composer: edit, reorder, remove and Send now. */
export function QueuedSendStack(props: { readonly queue: RunQueue }) {
  const { queue } = props
  const toast = useToast()
  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [editText, setEditText] = useState('')
  const draggedId = useRef<string | undefined>(undefined)
  const items = queue.items
  const full = items.length >= maxQueuedRequests
  const fail = (description: string) => {
    toast.push({ kind: 'error', title: queueText.failedTitle, description })
  }
  const startEdit = (item: QueuedRequestView) => {
    setEditingId(item.requestId)
    setEditText(item.input)
  }
  const saveEdit = async (requestId: string) => {
    const value = editText.trim()
    if (!value) return
    try {
      await queue.update(requestId, value)
      setEditingId(undefined)
    } catch {
      fail(queueText.editFailed)
    }
  }
  const reorder = async (requestIds: readonly string[]) => {
    try {
      await queue.reorder(requestIds)
    } catch {
      fail(queueText.reorderFailed)
    }
  }
  const move = async (index: number, offset: number) => {
    const target = index + offset
    const moving = items[index]
    const other = items[target]
    if (!moving || !other) return
    const ids = items.map(item => item.requestId)
    ids[index] = other.requestId
    ids[target] = moving.requestId
    await reorder(ids)
  }
  const dropOn = async (targetId: string) => {
    const sourceId = draggedId.current
    draggedId.current = undefined
    if (!sourceId || sourceId === targetId) return
    const ids = items.map(item => item.requestId)
    const from = ids.indexOf(sourceId)
    const to = ids.indexOf(targetId)
    if (from < 0 || to < 0) return
    ids.splice(from, 1)
    ids.splice(to, 0, sourceId)
    await reorder(ids)
  }
  const onDragStart = (event: DragEvent<HTMLLIElement>, requestId: string) => {
    draggedId.current = requestId
    event.dataTransfer?.setData('text/plain', requestId)
  }
  const remove = async (requestId: string) => {
    try {
      await queue.remove(requestId)
      if (editingId === requestId) setEditingId(undefined)
    } catch {
      fail(queueText.deleteFailed)
    }
  }
  const sendNow = async (requestId: string) => {
    try {
      await queue.sendNow(requestId)
    } catch {
      fail(queueText.sendNowFailed)
    }
  }

  if (items.length === 0) return null
  return (
    <section
      aria-label={queueText.label}
      data-slot="queued-send-stack"
      className="flex flex-col gap-1.5 rounded-lg border border-edge bg-card p-2 text-sm shadow-lift"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-1 text-xs text-muted-foreground">
        <span>{queueText.heading(items.length)}</span>
      </div>
      {full && (
        <p role="note" className="px-1 text-xs text-destructive">
          {queueText.full}
        </p>
      )}
      <ol className="flex flex-col gap-1.5">
        {items.map((item, index) => (
          <li
            key={item.requestId}
            draggable={editingId !== item.requestId}
            data-request-id={item.requestId}
            onDragStart={event => onDragStart(event, item.requestId)}
            onDragEnd={() => {
              draggedId.current = undefined
            }}
            onDragOver={event => event.preventDefault()}
            onDrop={event => {
              event.preventDefault()
              void dropOn(item.requestId)
            }}
            className="flex flex-wrap items-center gap-1.5 rounded-md bg-muted px-2 py-1.5"
          >
            {editingId === item.requestId ? (
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <textarea
                  aria-label={queueText.inputLabel}
                  value={editText}
                  onChange={event => setEditText(event.target.value)}
                  rows={2}
                  className="min-h-9 w-full resize-y rounded-sm border border-border bg-card px-2 py-1 text-sm text-foreground"
                />
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="primary"
                    size="compact"
                    type="button"
                    disabled={queue.pending || !editText.trim()}
                    onClick={() => void saveEdit(item.requestId)}
                  >
                    {queueText.save}
                  </Button>
                  <Button
                    variant="ghost"
                    size="compact"
                    type="button"
                    disabled={queue.pending}
                    onClick={() => setEditingId(undefined)}
                  >
                    {queueText.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <GripVertical size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-foreground">{item.input}</p>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="primary"
                    size="compact"
                    type="button"
                    disabled={queue.pending}
                    onClick={() => void sendNow(item.requestId)}
                  >
                    <Send size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    {queueText.sendNow}
                  </Button>
                  <Button
                    variant="ghost"
                    size="compact"
                    type="button"
                    disabled={queue.pending}
                    onClick={() => startEdit(item)}
                  >
                    <Pencil size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    {queueText.edit}
                  </Button>
                  <Button
                    variant="ghost"
                    size="compact"
                    type="button"
                    disabled={queue.pending || index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    <ArrowUp size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    {queueText.moveUp}
                  </Button>
                  <Button
                    variant="ghost"
                    size="compact"
                    type="button"
                    disabled={queue.pending || index === items.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    <ArrowDown size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    {queueText.moveDown}
                  </Button>
                  <Button
                    variant="destructive"
                    size="compact"
                    type="button"
                    disabled={queue.pending}
                    onClick={() => void remove(item.requestId)}
                  >
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    {queueText.delete}
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
