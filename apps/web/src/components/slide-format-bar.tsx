import { STYLE_FONT_FAMILIES } from '@deckagent/host-contracts'
import type { EditableRegionStyle, NodeStyleOverrides, StyleTextAlign } from '@deckagent/host-contracts'
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Minus, Plus, RemoveFormatting } from 'lucide-react'
import { deckText } from '../text.ts'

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
  const activeColor = toHexColor(current.color ?? props.computedStyle?.color, '#0f172a')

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
    'inline-flex h-7 items-center justify-center rounded border border-transparent px-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent'

  return (
    <div
      className="flex flex-wrap items-center gap-1 border-t border-white/10 bg-slate-900/80 px-2.5 py-1 text-xs text-slate-100"
      role="toolbar"
      aria-label={editorText.formatBarLabel}
    >
      <select
        aria-label={editorText.fontFamily}
        title={editorText.fontFamily}
        disabled={disabled}
        className="h-7 rounded border border-white/15 bg-white/5 px-2 text-xs text-slate-100 outline-none disabled:opacity-40"
        value={current.fontFamily ?? ''}
        onChange={event => {
          const value = event.target.value
          if (!value) clearField('fontFamily')
          else update({ fontFamily: value })
        }}
      >
        <option value="" className="bg-slate-900 text-slate-100">
          {editorText.themeFont}
        </option>
        {STYLE_FONT_FAMILIES.map(font => (
          <option key={font} value={font} className="bg-slate-900 text-slate-100">
            {FONT_LABELS[font] ?? font}
          </option>
        ))}
      </select>

      <span className="mx-0.5 h-4 w-px bg-white/15" aria-hidden="true" />

      <button
        type="button"
        className={btnClass}
        aria-label={editorText.fontSizeDecrease}
        title={editorText.fontSizeDecrease}
        disabled={disabled || activeSize <= 12}
        onClick={() => update({ fontSizePx: Math.max(12, activeSize - 2) })}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span className="min-w-8 text-center text-[11px] tabular-nums text-slate-300">{activeSize}px</span>
      <button
        type="button"
        className={btnClass}
        aria-label={editorText.fontSizeIncrease}
        title={editorText.fontSizeIncrease}
        disabled={disabled || activeSize >= 144}
        onClick={() => update({ fontSizePx: Math.min(144, activeSize + 2) })}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <span className="mx-0.5 h-4 w-px bg-white/15" aria-hidden="true" />

      <button
        type="button"
        className={`${btnClass} ${activeBold ? 'bg-white/15 text-white' : ''}`}
        aria-label={editorText.bold}
        aria-pressed={activeBold ? 'true' : 'false'}
        title={editorText.bold}
        disabled={disabled}
        onClick={() => update({ fontWeight: activeBold ? 'normal' : 'bold' })}
      >
        <Bold className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`${btnClass} ${activeItalic ? 'bg-white/15 text-white' : ''}`}
        aria-label={editorText.italic}
        aria-pressed={activeItalic ? 'true' : 'false'}
        title={editorText.italic}
        disabled={disabled}
        onClick={() => update({ fontStyle: activeItalic ? 'normal' : 'italic' })}
      >
        <Italic className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <span className="mx-0.5 h-4 w-px bg-white/15" aria-hidden="true" />

      <button
        type="button"
        className={`${btnClass} ${activeAlign === 'left' ? 'bg-white/15 text-white' : ''}`}
        aria-label={editorText.alignLeft}
        aria-pressed={activeAlign === 'left' ? 'true' : 'false'}
        title={editorText.alignLeft}
        disabled={disabled}
        onClick={() => update({ textAlign: 'left' })}
      >
        <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`${btnClass} ${activeAlign === 'center' ? 'bg-white/15 text-white' : ''}`}
        aria-label={editorText.alignCenter}
        aria-pressed={activeAlign === 'center' ? 'true' : 'false'}
        title={editorText.alignCenter}
        disabled={disabled}
        onClick={() => update({ textAlign: 'center' })}
      >
        <AlignCenter className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`${btnClass} ${activeAlign === 'right' ? 'bg-white/15 text-white' : ''}`}
        aria-label={editorText.alignRight}
        aria-pressed={activeAlign === 'right' ? 'true' : 'false'}
        title={editorText.alignRight}
        disabled={disabled}
        onClick={() => update({ textAlign: 'right' })}
      >
        <AlignRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <span className="mx-0.5 h-4 w-px bg-white/15" aria-hidden="true" />

      <label
        className={`inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 ${disabled ? 'opacity-40' : 'cursor-pointer hover:bg-white/10'}`}
        title={editorText.textColor}
      >
        <input
          type="color"
          aria-label={editorText.textColor}
          disabled={disabled}
          value={activeColor}
          className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
          onChange={event => update({ color: event.target.value })}
        />
      </label>

      <button
        type="button"
        className={btnClass}
        aria-label={editorText.resetFormatting}
        title={editorText.resetFormatting}
        disabled={disabled || Object.keys(current).length === 0}
        onClick={() => {
          if (targetNodeId) props.onChangeStyle(targetNodeId, undefined)
        }}
      >
        <RemoveFormatting className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
