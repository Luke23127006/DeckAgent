import type { RunUsageView } from '@deckagent/host-contracts'
import { Gauge } from 'lucide-react'
import { contextMeterText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

export interface ContextMeterProps {
  readonly usage?: RunUsageView | undefined
  readonly hasHistory: boolean
  readonly busy: boolean
  readonly compacting: boolean
  readonly onCompact: () => void
}

/** The compact token and context fill meter with the manual conversation compact action. */
export function ContextMeter(props: ContextMeterProps) {
  const { usage, hasHistory, busy, compacting, onCompact } = props
  const inputTokens = usage?.inputTokens
  const outputTokens = usage?.outputTokens
  const hasTokens = inputTokens !== undefined || outputTokens !== undefined
  const hasUsage = hasTokens || (usage?.modelCalls ?? 0) > 0
  if (!hasUsage && !hasHistory) return null

  const contextWindow = usage?.contextWindow
  const percent =
    typeof contextWindow === 'number' &&
    Number.isFinite(contextWindow) &&
    contextWindow > 0 &&
    typeof inputTokens === 'number' &&
    Number.isFinite(inputTokens)
      ? Math.max(0, Math.min(100, Math.round((inputTokens / contextWindow) * 100)))
      : undefined
  const warning = percent !== undefined && percent >= 80
  const tokenSummary = contextMeterText.tokens(
    typeof inputTokens === 'number' && Number.isFinite(inputTokens) ? inputTokens : undefined,
    typeof outputTokens === 'number' && Number.isFinite(outputTokens) ? outputTokens : undefined,
  )
  const usageTitle = hasUsage && usage ? contextMeterText.usageTitle(usage) : undefined

  return (
    <div
      className="inline-flex flex-wrap items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground shadow-lift"
      role="group"
      aria-label={contextMeterText.label}
      title={usageTitle}
      data-slot="context-meter"
    >
      <Gauge size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
      {tokenSummary && (
        <span className="tabular-nums text-foreground" title={usageTitle}>
          {tokenSummary}
        </span>
      )}
      {percent !== undefined && (
        <span className={cn('tabular-nums', warning && 'font-medium text-destructive')}>
          {contextMeterText.percent(percent)}
          {warning ? ` · ${contextMeterText.nearLimit}` : ''}
        </span>
      )}
      <Button
        variant="default"
        size="compact"
        type="button"
        disabled={busy || compacting || !hasHistory}
        onClick={onCompact}
      >
        {compacting ? contextMeterText.compacting : contextMeterText.compact}
      </Button>
    </div>
  )
}
