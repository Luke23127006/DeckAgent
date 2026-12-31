import type { StoredActivity } from '@deckagent/host-contracts'
import {
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircleX,
  FileText,
  Globe,
  LoaderCircle,
  Plug,
  Presentation,
  Sparkles,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { activityText, formatDuration, toolText } from '../text.ts'
import { cn } from './ui/cn.ts'
import { Button } from './ui/button.tsx'

const fileReadTools = new Set(['read_source', 'read_attachment', 'read_external', 'list_sources'])
const webSearchTools = new Set(['research_public', 'read_research'])
const deckKeywords = ['deck', 'brief', 'outline', 'slide', 'image', 'generation']

interface ToolCategory {
  readonly key: 'fileRead' | 'webSearch' | 'deck' | 'model' | 'tool' | 'mcp'
  readonly label: string
  readonly icon: LucideIcon
}

function normalizedToolLabel(label: string): string {
  const lower = label.trim().toLowerCase()
  const withoutPrefix = lower.startsWith('deckagent_') ? lower.slice('deckagent_'.length) : lower
  const separator = withoutPrefix.lastIndexOf('__')
  return separator >= 0 ? withoutPrefix.slice(separator + 2) : withoutPrefix
}

function mcpParts(label: string): { readonly server: string; readonly tool: string } | undefined {
  const trimmed = label.trim()
  const withoutPrefix =
    trimmed.toLowerCase().startsWith('deckagent_') === true ? trimmed.slice('deckagent_'.length) : trimmed
  const match = /^mcp__(.+?)__(.+)$/.exec(withoutPrefix)
  if (!match) return undefined
  const server = match[1] ?? ''
  const tool = match[2] ?? ''
  if (!server || !tool) return undefined
  return { server, tool }
}

function toolCategory(activity: StoredActivity): ToolCategory {
  const name = normalizedToolLabel(activity.label)
  const mcp = mcpParts(activity.label)
  if (mcp && activity.type === 'tool') {
    return { key: 'mcp', label: toolText.mcpTool(mcp.server, mcp.tool), icon: Plug }
  }
  if (activity.type === 'model' || name === 'model response' || name.startsWith('model')) {
    return { key: 'model', label: toolText.categories.model, icon: Sparkles }
  }
  if (name === 'fetch_url') return { key: 'webSearch', label: toolText.fetchUrl, icon: Globe }
  if (fileReadTools.has(name)) return { key: 'fileRead', label: toolText.categories.fileRead, icon: FileText }
  if (webSearchTools.has(name)) return { key: 'webSearch', label: toolText.categories.webSearch, icon: Globe }
  if (name === 'read_generation_plan' || deckKeywords.some(keyword => name.includes(keyword))) {
    return { key: 'deck', label: toolText.categories.deck, icon: Presentation }
  }
  return { key: 'tool', label: toolText.categories.tool, icon: Wrench }
}

function statusIcon(status: StoredActivity['status']): { readonly icon: LucideIcon; readonly label: string } {
  switch (status) {
    case 'running':
      return { icon: LoaderCircle, label: toolText.statuses.running }
    case 'completed':
      return { icon: CircleCheck, label: toolText.statuses.completed }
    case 'failed':
      return { icon: CircleX, label: toolText.statuses.failed }
    case 'stopped':
      return { icon: CircleDashed, label: toolText.statuses.stopped }
  }
}

function timestampMs(value: string | undefined): number | undefined {
  if (!value) return undefined
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : undefined
}

function elapsedMs(activity: StoredActivity, nowMs: number): number | undefined {
  const started = timestampMs(activity.startedAt)
  if (started === undefined) return undefined
  const ended = timestampMs(activity.endedAt)
  if (ended !== undefined) return Math.max(0, ended - started)
  if (activity.status === 'running' && Number.isFinite(nowMs)) return Math.max(0, nowMs - started)
  return undefined
}

function DetailSection(props: { readonly label: string; readonly text: string; readonly error?: boolean }) {
  return (
    <section className="flex min-w-0 flex-col gap-1">
      <h4 className={cn('text-xs font-medium', props.error ? 'text-destructive' : 'text-muted-foreground')}>
        {props.label}
      </h4>
      <pre
        className={cn(
          'max-h-40 overflow-auto rounded-sm bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words',
          props.error ? 'text-destructive' : 'text-foreground',
        )}
      >
        {props.text}
      </pre>
    </section>
  )
}

/**
 * One tool or model activity in the request inspector: its category, inline summary chip, status mark and elapsed
 * duration. A failed activity starts expanded so the error detail is visible at once.
 */
export function ToolRow(props: { readonly activity: StoredActivity; readonly nowMs: number }) {
  const { activity, nowMs } = props
  const [open, setOpen] = useState(activity.status === 'failed')
  const userToggled = useRef(false)
  const wasFailed = useRef(activity.status === 'failed')
  const category = toolCategory(activity)
  const status = statusIcon(activity.status)
  const StatusIcon = status.icon
  const CategoryIcon = category.icon
  const duration = elapsedMs(activity, nowMs)
  const hasDetails =
    activity.status === 'failed' ||
    Boolean(activity.inputPreview) ||
    Boolean(activity.outputPreview) ||
    Boolean(activity.errorDetail)
  const hasAnySection = Boolean(activity.inputPreview || activity.outputPreview || activity.errorDetail)
  const toolName =
    category.key === 'mcp' || normalizedToolLabel(activity.label) === 'fetch_url'
      ? category.label
      : (activityText.names[activity.label] ?? activity.label)

  useEffect(() => {
    const failed = activity.status === 'failed'
    if (failed && !wasFailed.current && !userToggled.current) setOpen(true)
    wasFailed.current = failed
  }, [activity.status])

  const toggle = () => {
    userToggled.current = true
    setOpen(value => !value)
  }

  const header = (
    <>
      <span
        role="img"
        aria-label={status.label}
        className={cn(
          'inline-flex shrink-0 items-center',
          activity.status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        <StatusIcon
          size={14}
          strokeWidth={1.75}
          aria-hidden
          className={activity.status === 'running' ? 'animate-spin motion-reduce:animate-none' : undefined}
        />
      </span>
      <CategoryIcon size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 font-medium text-foreground" title={toolName}>
        {category.label}
      </span>
      {activity.summary && (
        <span
          className="min-w-0 max-w-48 truncate rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          title={activity.summary}
        >
          {activity.summary}
        </span>
      )}
      {duration !== undefined && (
        <span className="ml-auto shrink-0 tabular-nums text-xs text-muted-foreground">{formatDuration(duration)}</span>
      )}
      {hasDetails && (
        <ChevronRight
          size={14}
          strokeWidth={1.75}
          aria-hidden
          className={cn(
            'shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-90',
          )}
        />
      )}
    </>
  )

  return (
    <div
      className="flex min-w-0 flex-col gap-1 py-1"
      data-activity-id={activity.id}
      data-status={activity.status}
      data-category={category.key}
    >
      {hasDetails ? (
        <Button
          variant="ghost"
          size="compact"
          type="button"
          aria-expanded={open}
          onClick={toggle}
          className="min-w-0 w-full justify-start gap-2 px-1.5 text-sm font-normal"
        >
          {header}
        </Button>
      ) : (
        <div className="flex min-h-6 min-w-0 flex-wrap items-center gap-2 px-1.5 text-sm">{header}</div>
      )}
      {hasDetails && open && (
        <div className="flex min-w-0 flex-col gap-2 pr-1.5 pl-6">
          {activity.inputPreview && <DetailSection label={toolText.input} text={activity.inputPreview} />}
          {activity.outputPreview && <DetailSection label={toolText.output} text={activity.outputPreview} />}
          {activity.errorDetail && <DetailSection label={toolText.error} text={activity.errorDetail} error />}
          {!hasAnySection && <p className="text-xs text-muted-foreground">{toolText.noDetails}</p>}
        </div>
      )}
    </div>
  )
}
