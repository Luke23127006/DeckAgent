import { STYLE_FONT_FAMILIES } from '@deckagent/host-contracts'
import type { EditableRegionStyle, NodeStyleOverrides, StyleTextAlign } from '@deckagent/host-contracts'
import { AlignCenter, AlignLeft, AlignRight, Bold, Eraser, Italic, Minus, Plus, Type } from 'lucide-react'
import { deckText } from '../text.ts'
import { Button } from './ui/button.tsx'

const editorText = deckText.editor

const FONT_LABELS: Readonly<Record<string, string>> = {
  'Inter, system-ui, sans-serif': 'Inter',
  'Georgia, serif': 'Georgia',
  'Merriweather, Georgia, serif': 'Merriweather',
  'JetBrains Mono, ui-monospace, monospace': 'JetBrains Mono',
  'system-ui, sans-serif': 'System Sans',
}

function toHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase()
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(value)
  if (!rgb) return fallback
  const hex = [rgb[1], rgb[2], rgb[3]]
    .map(part =>
      Math.max(0, Math.min(255, Number(part)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
  return `#${hex}`
}

function isBoldWeight(overrides: NodeStyleOverrides | undefined, computed: EditableRegionStyle | undefined): boolean {
  if (overrides?.fontWeight !== undefined) {
    return overrides.fontWeight === 'bold' || overrides.fontWeight === 'semibold'
  }
  const numeric = Number(computed?.fontWeight)
  return Number.isFinite(numeric) ? numeric >= 600 : computed?.fontWeight === 'bold'
}

export interface SlideFormatBarProps {
  readonly enabled: boolean
  readonly targetNodeId: string | undefined
  readonly overrides: NodeStyleOverrides | undefined
  readonly computedStyle: EditableRegionStyle | undefined
  readonly onChangeStyle: (nodeId: string, next: NodeStyleOverrides | undefined) => void
}

/**
 * Capability-gated formatting bar rendered in the top editor toolbar at 1x UI scale.
 * Applies local NodeStyleOverrides (FR-092.b) to the selected slide title or content node.
 */
export function SlideFormatBar(props: SlideFormatBarProps) {
  if (!props.enabled) return null

  const targetNodeId = props.targetNodeId
  const disabled = targetNodeId === undefined
  const current = props.overrides ?? {}
  const activeSize = current.fontSizePx ?? Math.round(props.computedStyle?.fontSizePx ?? 24)
  const activeBold = isBoldWeight(props.overrides, props.computedStyle)
  const activeItalic = current.fontStyle === 'italic'
  const activeAlign: StyleTextAlign = current.textAlign ?? props.computedStyle?.textAlign ?? 'left'
  const activeColor = toHexColor(current.color ?? props.computedStyle?.color, '')

  const update = (patch: Partial<NodeStyleOverrides>) => {
    if (!targetNodeId) return
    const next: NodeStyleOverrides = { ...current, ...patch }
    props.onChangeStyle(targetNodeId, next)
  }

  const clearField = (key: keyof NodeStyleOverrides) => {
    if (!targetNodeId) return
    const { [key]: _removed, ...rest } = current
    props.onChangeStyle(targetNodeId, Object.keys(rest).length > 0 ? rest : undefined)
  }

  const btnClass =
    'inline-flex h-7 w-7 items-center justify-center rounded-md border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent! disabled:hover:text-muted-foreground'
  const activeBtnClass =
    'bg-primary/20! text-primary! ring-1 ring-inset ring-primary/40 hover:bg-primary/25! hover:text-primary'

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 border-t border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
      role="toolbar"
      aria-label={editorText.formatBarLabel}
    >
      <div className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-muted px-2 transition-colors focus-within:border-primary/60">
        <Type className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
        <select
          aria-label={editorText.fontFamily}
          title={editorText.fontFamily}
          disabled={disabled}
          className="h-full border-0! bg-transparent! py-0! pl-0! pr-2! text-xs font-medium text-foreground shadow-none! outline-none disabled:opacity-40"
          value={current.fontFamily ?? ''}
          onChange={event => {
            const value = event.target.value
            if (!value) clearField('fontFamily')
            else update({ fontFamily: value })
          }}
        >
          <option value="" className="bg-card text-foreground">
            {editorText.themeFont}
          </option>
          {STYLE_FONT_FAMILIES.map(font => (
            <option key={font} value={font} className="bg-card text-foreground">
              {FONT_LABELS[font] ?? font}
            </option>
          ))}
        </select>
      </div>

      <div className="inline-flex h-7 items-center overflow-hidden rounded-md border border-border bg-muted">
        <Button
          variant="ghost"
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-none! border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent!"
          aria-label={editorText.fontSizeDecrease}
          title={editorText.fontSizeDecrease}
          disabled={disabled || activeSize <= 12}
          onClick={() => update({ fontSizePx: Math.max(12, activeSize - 2) })}
        >
          <Minus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        </Button>
        <span className="min-w-9 border-x border-border px-1.5 text-center text-[11px] font-medium tabular-nums text-muted-foreground">
          {activeSize}
        </span>
        <Button
          variant="ghost"
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-none! border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent!"
          aria-label={editorText.fontSizeIncrease}
          title={editorText.fontSizeIncrease}
          disabled={disabled || activeSize >= 144}
          onClick={() => update({ fontSizePx: Math.min(144, activeSize + 2) })}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        </Button>
      </div>

      <span className="mx-0.5 h-4 w-px bg-muted" aria-hidden="true" />

      <div className="inline-flex items-center gap-0.5">
        <Button
          variant="ghost"
          type="button"
          className={`${btnClass} ${activeBold ? activeBtnClass : ''}`}
          aria-label={editorText.bold}
          aria-pressed={activeBold ? 'true' : 'false'}
          title={editorText.bold}
          disabled={disabled}
          onClick={() => update({ fontWeight: activeBold ? 'normal' : 'bold' })}
        >
          <Bold className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          type="button"
          className={`${btnClass} ${activeItalic ? activeBtnClass : ''}`}
          aria-label={editorText.italic}
          aria-pressed={activeItalic ? 'true' : 'false'}
          title={editorText.italic}
          disabled={disabled}
          onClick={() => update({ fontStyle: activeItalic ? 'normal' : 'italic' })}
        >
          <Italic className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        </Button>

        <label
          className={`relative inline-flex h-7 w-7 flex-col items-center justify-center rounded-md text-muted-foreground transition-colors ${
            disabled ? 'opacity-35' : 'cursor-pointer hover:bg-muted hover:text-foreground'
          }`}
          title={editorText.textColor}
        >
          <span className="text-[13px] font-semibold leading-none tracking-tight" aria-hidden="true">
            A
          </span>
          <span
            className="mt-0.5 h-[3px] w-4 rounded-full ring-1 ring-ring"
            style={{ backgroundColor: activeColor }}
            aria-hidden="true"
          />
          <input
            type="color"
            aria-label={editorText.textColor}
            disabled={disabled}
            value={activeColor}
            className="absolute inset-0 h-full w-full cursor-pointer border-0! p-0! opacity-0 disabled:cursor-default"
            onChange={event => update({ color: event.target.value })}
          />
        </label>
      </div>

      <span className="mx-0.5 h-4 w-px bg-muted" aria-hidden="true" />

      <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-muted p-0.5">
        <Button
          variant="ghost"
          type="button"
          className={`inline-flex h-6 w-6 items-center justify-center rounded border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 ${
            activeAlign === 'left' ? activeBtnClass : ''
          }`}
          aria-label={editorText.alignLeft}
          aria-pressed={activeAlign === 'left' ? 'true' : 'false'}
          title={editorText.alignLeft}
          disabled={disabled}
          onClick={() => update({ textAlign: 'left' })}
        >
          <AlignLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          type="button"
          className={`inline-flex h-6 w-6 items-center justify-center rounded border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 ${
            activeAlign === 'center' ? activeBtnClass : ''
          }`}
          aria-label={editorText.alignCenter}
          aria-pressed={activeAlign === 'center' ? 'true' : 'false'}
          title={editorText.alignCenter}
          disabled={disabled}
          onClick={() => update({ textAlign: 'center' })}
        >
          <AlignCenter className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          type="button"
          className={`inline-flex h-6 w-6 items-center justify-center rounded border-0! bg-transparent! p-0! min-h-0! shadow-none! text-muted-foreground transition-colors hover:bg-muted! hover:text-foreground disabled:opacity-35 ${
            activeAlign === 'right' ? activeBtnClass : ''
          }`}
          aria-label={editorText.alignRight}
          aria-pressed={activeAlign === 'right' ? 'true' : 'false'}
          title={editorText.alignRight}
          disabled={disabled}
          onClick={() => update({ textAlign: 'right' })}
        >
          <AlignRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        </Button>
      </div>

      <Button
        variant="ghost"
        type="button"
        className={`${btnClass} ml-0.5 hover:text-destructive`}
        aria-label={editorText.resetFormatting}
        title={editorText.resetFormatting}
        disabled={disabled || Object.keys(current).length === 0}
        onClick={() => {
          if (targetNodeId) props.onChangeStyle(targetNodeId, undefined)
        }}
      >
        <Eraser className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
      </Button>
    </div>
  )
}
