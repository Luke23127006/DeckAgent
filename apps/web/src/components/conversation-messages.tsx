import type {
  ApprovalDecisionBody,
  AttachmentView,
  HistoryMessage,
  OutlineProposal,
  OutlineSnapshot,
  RequestSnapshot,
  RequestStatus,
  StoredActivity,
  StoredRequest,
} from '@deckagent/host-contracts'
import { Virtualizer, elementScroll, observeElementOffset, observeElementRect } from '@tanstack/react-virtual'
import { ArrowDown, Check, Copy, FileText } from 'lucide-react'
import type { ReactNode } from 'react'
import { Fragment, memo, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import { useStickToBottom } from '../hooks/use-stick-to-bottom.ts'
import type { ToolLoopWarning } from '../hooks/use-request-stream.ts'
import { attachmentText, conversationText, conversationUxText, deckText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { ChatMessageRail } from './chat-message-rail.tsx'
import type { ChatMessageRailTarget } from './chat-message-rail.tsx'
import { MessageContent } from './message-content.tsx'
import { OutlineCard } from './outline-card.tsx'
import type { OutlineActions } from './outline-card.tsx'
import { activeStatus, LiveReply, RequestRow } from './request-row.tsx'
import type { RequestRowActions } from './request-row.tsx'

const messageVirtualizeThreshold = 80
const copiedResetMs = 1500

export interface ConversationRecords {
  readonly history: readonly HistoryMessage[]
  readonly requests: readonly StoredRequest[]
  readonly activities: readonly StoredActivity[]
  readonly live: ReadonlyMap<string, RequestSnapshot>
  readonly thinkingText: ReadonlyMap<string, string>
  readonly thinkingActive: ReadonlyMap<string, boolean>
  readonly toolLoopWarnings: ReadonlyMap<string, ToolLoopWarning>
  readonly disconnected: ReadonlySet<string>
  readonly summarized: ReadonlySet<string>
  readonly outlines: OutlineSnapshot | undefined
}

interface ConversationItem {
  readonly key: string
  readonly node: ReactNode
}

interface MessageVirtualizerOptions {
  readonly count: number
  readonly getScrollElement: () => HTMLDivElement | null
  readonly estimateSize: (index: number) => number
  readonly overscan: number
  readonly getItemKey: (index: number) => string | number
  readonly enabled: boolean
}

/**
 * The React binding of the TanStack virtual core. The project lint rule marks the useVirtualizer hook as
 * incompatible with automatic memoization, so this wrapper owns the same core instance and its render subscription.
 */
function useMessageVirtualizer(options: MessageVirtualizerOptions) {
  const [, rerender] = useReducer((value: number) => value + 1, 0)
  const [instance] = useState(() => {
    return new Virtualizer<HTMLDivElement, Element>({
      ...options,
      observeElementRect,
      observeElementOffset,
      scrollToFn: elementScroll,
      onChange: () => rerender(),
    })
  })
  instance.setOptions({
    ...options,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    onChange: () => rerender(),
  })
  useLayoutEffect(() => instance['_didMount'](), [instance])
  useLayoutEffect(() => instance['_willUpdate']())
  return instance
}

/** A terminal status is never regressed by an older response. */
function requestState(live: RequestSnapshot | undefined, stored: StoredRequest | undefined): RequestStatus {
  if (live && !activeStatus(live.status)) return live.status
  if (stored && !activeStatus(stored.status)) return stored.status
  return live?.status ?? stored?.status ?? 'active'
}

function hasAssistantReply(history: readonly HistoryMessage[], start: number | undefined): boolean {
  if (start === undefined) return false
  for (let index = start + 1; index < history.length; index++) {
    const message = history[index]
    if (!message || message.role === 'user') break
    if (message.role === 'assistant' && message.content.trim().length > 0) return true
  }
  return false
}

const actionBarClass =
  'flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100 narrow:opacity-100 [@media(any-hover:none)]:opacity-100'

function CopyAction(props: { readonly text: string }) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) clearTimeout(timerRef.current)
    }
  }, [])

  const copy = async () => {
    const clipboard = navigator.clipboard
    if (!clipboard) {
      toast.push({ kind: 'error', title: conversationUxText.copyFailed })
      return
    }
    try {
      await clipboard.writeText(props.text)
      setCopied(true)
      if (timerRef.current !== undefined) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => setCopied(false), copiedResetMs)
    } catch {
      toast.push({ kind: 'error', title: conversationUxText.copyFailed })
    }
  }

  return (
    <Button variant="ghost" size="compact" type="button" onClick={() => void copy()}>
      {copied ? (
        <Check size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
      ) : (
        <Copy size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
      )}
      {copied ? conversationUxText.copied : conversationUxText.copy}
    </Button>
  )
}

function ThinkingCopyFallback(props: { readonly text: string }) {
  return (
    <div className="message assistant group self-stretch max-w-none" data-slot="assistant-copy-fallback">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{conversationUxText.thinkingOnly}</span>
        <div className={actionBarClass}>
          <CopyAction text={props.text} />
        </div>
      </div>
    </div>
  )
}

interface MessageProps {
  readonly value: HistoryMessage
  readonly outline: OutlineProposal | undefined
  readonly outlineActions: OutlineActions
  readonly preview: (item: AttachmentView) => void
  readonly itemIndex: number
}

function MessageView(props: MessageProps) {
  const { value } = props
  if (value.role === 'tool')
    return (
      <details className="unassigned-tool-output">
        <summary>{conversationText.unassignedTool}</summary>
        <pre className="activity-output">{value.content}</pre>
      </details>
    )
  return (
    <article
      className={`message ${value.role} group${props.outline ? ' self-stretch max-w-none' : ''}`}
      aria-label={value.role === 'assistant' ? conversationText.assistant : conversationText.user}
      data-interrupted={value.interrupted ? 'true' : undefined}
      data-item-index={props.itemIndex}
    >
      {value.role === 'user' && !!value.markedRegions?.length && (
        <div
          className="message-marked-regions flex flex-wrap items-center gap-1.5 text-xs"
          aria-label={deckText.editor.markedRegionsLabel}
        >
          {value.markedRegions.map((region, index) => (
            <span
              key={`${region.slideId}:${region.nodeId}:${region.subPath ?? ''}:${index}`}
              data-marked-region={`${region.slideId}:${region.nodeId}`}
              className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-accent-foreground"
            >
              {region.label}
            </span>
          ))}
        </div>
      )}
      {value.role === 'assistant' ? <MessageContent text={value.content} /> : <p>{value.content}</p>}
      {value.role === 'user' && !!value.attachments?.length && (
        <div className="message-attachments">
          {value.attachments.map(attachment => (
            <Button key={attachment.attachmentId} type="button" onClick={() => props.preview(attachment)}>
              <FileText size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
              {attachment.name}
              <small className="text-xs text-muted-foreground">{attachmentText.size(attachment.byteSize)}</small>
            </Button>
          ))}
        </div>
      )}
      <div className={`${actionBarClass} mt-1 ${value.role === 'user' ? 'justify-end' : 'justify-start'}`}>
        <CopyAction text={value.content} />
      </div>
      {/* FR-019: a reply of a request that did not finish is kept, and says so. */}
      {value.interrupted && <small className="message-note">{conversationText.interrupted}</small>}
      {props.outline && <OutlineCard proposal={props.outline} actions={props.outlineActions} />}
    </article>
  )
}

/** Completed message rows keep their identity while the reply of another request streams. */
const Message = memo(
  MessageView,
  (previous, next) =>
    previous.value === next.value &&
    previous.outline === next.outline &&
    previous.itemIndex === next.itemIndex &&
    previous.outlineActions.busy === next.outlineActions.busy,
)

Message.displayName = 'Message'

/**
 * The scrollable conversation: the saved messages, each request record at the place of its message, the reply of a
 * running request and the boundary of a summary (FR-079). It follows the bottom only while the user stays there,
 * virtualizes long chats and shows a rail of user prompts.
 */
export function ConversationMessages(props: {
  readonly records: ConversationRecords
  readonly hidden: boolean
  readonly actions: RequestRowActions
  readonly onApprove?:
    | ((requestId: string, approvalId: string, body: ApprovalDecisionBody) => Promise<void> | void)
    | undefined
  readonly preview: (item: AttachmentView) => void
  readonly outlineActions: OutlineActions
  readonly busy?: boolean
}) {
  const { records, actions } = props
  const { scrollRef, isAtBottom, isAtTop, jumpToLatest } = useStickToBottom()
  const history = records.history
  const stored = new Map(records.requests.map(request => [request.requestId, request]))
  const ids = [...new Set([...stored.keys(), ...records.live.keys()])]
  const positions = new Map<number, ConversationItem[]>()
  const boundaries = new Map<number, ConversationItem[]>()
  const lastId = ids.at(-1)

  for (const [index, id] of ids.entries()) {
    const request = stored.get(id)
    const live = records.live.get(id)
    const start = request?.historyStart
    // A live request that the list does not hold yet shows after the conversation.
    const position =
      start === undefined ? history.length : Math.min(start + (history[start]?.role === 'user' ? 1 : 0), history.length)
    const positionItems = positions.get(position) ?? []
    const state = requestState(live, request)
    const thinking = records.thinkingText.get(id) ?? ''
    const recordsForRequest = records.activities.filter(activity => activity.requestId === id)
    positionItems.push({
      key: `request:${id}`,
      node: (
        <RequestRow
          id={id}
          number={index + 1}
          state={state}
          live={live}
          stored={request}
          records={recordsForRequest}
          disconnected={records.disconnected.has(id)}
          original={request === undefined ? undefined : history[request.historyStart]}
          newest={id === lastId}
          isLatestRequest={id === lastId}
          actions={actions}
          onApprove={props.onApprove}
          busy={props.busy ?? false}
          thinkingText={thinking}
          thinkingActive={records.thinkingActive.get(id) ?? false}
          hasFinalText={Boolean(live?.text.trim())}
          toolLoopWarning={records.toolLoopWarnings.get(id)}
        />
      ),
    })
    const partial = activeStatus(state) ? (live?.text ?? '') : ''
    if (partial) positionItems.push({ key: `reply:${id}`, node: <LiveReply text={partial} /> })
    const finalLiveText = (live?.text ?? '').trim()
    if (
      !finalLiveText &&
      thinking.trim() &&
      !hasAssistantReply(history, start) &&
      (state === 'stopped' || state === 'interrupted')
    )
      positionItems.push({ key: `copy-thinking:${id}`, node: <ThinkingCopyFallback text={thinking} /> })
    positions.set(position, positionItems)
    // The summary covers everything before this request: the boundary sits right above its user message.
    if (request?.summarized || records.summarized.has(id)) {
      const at = start ?? history.length
      const before = boundaries.get(at) ?? []
      before.push({
        key: `boundary:${id}`,
        node: (
          <p className="summary-boundary" role="note" data-request-id={id}>
            {conversationText.summaryBoundary}
          </p>
        ),
      })
      boundaries.set(at, before)
    }
  }

  const items: ConversationItem[] = []
  const rails: ChatMessageRailTarget[] = []
  for (let index = 0; index <= history.length; index++) {
    for (const item of positions.get(index) ?? []) items.push(item)
    for (const item of boundaries.get(index) ?? []) items.push(item)
    const value = history[index]
    if (!value) continue
    if (value.role === 'assistant' && !value.content) continue
    if (
      value.role === 'tool' &&
      value.toolCallId &&
      records.activities.some(entry => entry.id === `tool-${value.toolCallId}` && entry.label === value.name)
    )
      continue
    const proposal =
      value.role === 'assistant' ? records.outlines?.proposals.find(p => p.responseIndex === index) : undefined
    const itemIndex = items.length
    items.push({
      key: `message:${index}:${value.role}`,
      node: (
        <Message
          value={value}
          outline={proposal}
          outlineActions={props.outlineActions}
          preview={props.preview}
          itemIndex={itemIndex}
        />
      ),
    })
    if (value.role === 'user')
      rails.push({ index: itemIndex, label: conversationUxText.jumpToMessage(rails.length + 1) })
  }

  const virtualized = items.length > messageVirtualizeThreshold
  const virtualizer = useMessageVirtualizer({
    count: virtualized ? items.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 76,
    overscan: 8,
    getItemKey: index => items[index]?.key ?? index,
    enabled: virtualized,
  })

  const jumpToItem = (itemIndex: number) => {
    if (virtualized) {
      virtualizer.scrollToIndex(itemIndex, { align: 'start' })
      return
    }
    const target = scrollRef.current?.querySelector<HTMLElement>(`[data-item-index="${itemIndex}"]`)
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const jumpToLatestAction = () => {
    if (virtualized && items.length > 0) virtualizer.scrollToIndex(items.length - 1, { align: 'end' })
    jumpToLatest()
  }

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" hidden={props.hidden}>
      {!isAtTop && (
        <div
          aria-hidden
          data-slot="top-fade"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b from-background to-transparent"
        />
      )}
      <div
        ref={scrollRef}
        className="messages"
        aria-label={conversationText.conversation}
        data-virtualized={virtualized ? 'true' : 'false'}
      >
        {virtualized ? (
          <div className="relative w-full shrink-0" style={{ height: `${virtualizer.getTotalSize()}px` }}>
            {virtualizer.getVirtualItems().map(virtualItem => {
              const item = items[virtualItem.index]
              if (!item) return null
              return (
                <div
                  key={virtualItem.key}
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  className="absolute top-0 left-0 w-full pb-3.5"
                  style={{ transform: `translateY(${virtualItem.start}px)` }}
                >
                  {item.node}
                </div>
              )
            })}
          </div>
        ) : (
          items.map(item => <Fragment key={item.key}>{item.node}</Fragment>)
        )}
      </div>
      <ChatMessageRail targets={rails} onJump={jumpToItem} />
      {!isAtBottom && !props.hidden && (
        <Button
          variant="default"
          size="compact"
          type="button"
          className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-pop"
          onClick={jumpToLatestAction}
        >
          <ArrowDown size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          {conversationUxText.jumpToLatest}
        </Button>
      )}
    </div>
  )
}
