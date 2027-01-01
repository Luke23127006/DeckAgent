import {
  decodeDesignReviewPatch,
  designLayoutIds,
  editedSizeLimits,
  surfaceLimits,
  type DesignReviewPatch,
  type DesignSystemProposal,
} from '@deckagent/host-contracts'
import { ArrowLeft, Check, ChevronDown, Info, RotateCcw, TriangleAlert, X } from 'lucide-react'
import { memo, type ReactNode, useMemo, useState } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designReviewText as text,
  designSystemSetupText as setupText,
  blockingIssues,
  designSystemsText,
  reviewMessage,
  slideColorNote,
} from '../../../text.ts'
import {
  QUICK_SWATCHES,
  colorName,
  fontDisplayName,
  fromHsl,
  normalizeHex,
  relativeLuminance,
  toHsl,
} from './design-colors.ts'
import { LogoPlacementFields, type PlacementChoice } from './logo-placement-fields.tsx'
import { RuleRow, type RuleChange } from './rule-row.tsx'
import { field } from './setup-classes.ts'

export type RevisionInput = {
  readonly words: string
  readonly answers: ReadonlyMap<string, string>
}

export type EditorSection = 'colors' | 'typography' | 'layout' | 'components' | 'visual' | 'logo' | 'rules'

type Direction = 'minimal' | 'editorial' | 'modular'
const DIRECTIONS: readonly Direction[] = ['minimal', 'editorial', 'modular']
const COMPONENTS = ['card', 'table', 'chart', 'quote', 'badge', 'callout'] as const
const VISUALS = ['image', 'icon', 'illustration', 'chart', 'table', 'motion', 'staticFallback'] as const
const COLOR_KEYS = Object.keys(text.colors) as (keyof typeof text.colors)[]
const TYPE_KEYS = Object.keys(text.type) as (keyof typeof text.type)[]
const TOKEN_KEYS = Object.keys(text.tokens) as (keyof typeof text.tokens)[]
const RULE_KINDS = ['required', 'preferred', 'forbidden'] as const

/** Builds the live preview proposal while editing a section before applying the patch. */
export function applyDraftPreview(proposal: DesignSystemProposal, draft: DesignReviewPatch): DesignSystemProposal {
  const { theme, profile, preview, ...rest } = proposal
  const previewTheme = { ...theme }
  for (const [role, value] of Object.entries(draft.theme ?? {})) {
    if (value !== undefined) Object.assign(previewTheme, { [role]: value })
  }
  const previewComponents = { ...profile?.components }
  for (const id of COMPONENTS) {
    if (draft.components?.[id]) previewComponents[id] = { ...previewComponents[id], ...draft.components[id] }
  }
  const cover = preview?.cover
  return {
    ...rest,
    ...(preview && cover
      ? {
          preview: {
            content: { ...preview.content, theme: previewTheme },
            cover: {
              ...cover,
              theme: cover.slideLayout?.cover
                ? {
                    ...previewTheme,
                    'color.background': cover.theme['color.background'],
                    'color.text': cover.theme['color.text'],
                    'color.muted': cover.theme['color.muted'],
                  }
                : previewTheme,
            },
          },
        }
      : {}),
    theme: previewTheme,
    profile: {
      layouts: profile?.layouts ?? [],
      ruleKinds: profile?.ruleKinds ?? [],
      visual: { ...profile?.visual, ...draft.visual },
      tokens: { ...profile?.tokens, ...draft.tokens },
      components: previewComponents,
    },
  }
}

export function ReviewNotes({ warnings }: { readonly warnings: readonly string[] }) {
  const notes: string[] = []
  const samples: { readonly label: string | undefined; readonly colors: readonly string[] }[] = []
  for (const warning of warnings) {
    const sample = slideColorNote(warning)
    if (sample) samples.push(sample)
    else notes.push(reviewMessage(warning))
  }
  return (
    <aside
      className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/60 p-3.5 text-sm leading-relaxed text-muted-foreground"
      aria-label={text.notes}
    >
      <Info size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
      <div className="grid min-w-0 gap-2 wrap-anywhere">
        {notes.map((note, index) => (
          <p key={index} className="m-0">
            {note}
          </p>
        ))}
        {samples.length > 0 && (
          <>
            <p className="m-0">{text.slideColors}</p>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              {samples.map(({ label, colors }, index) => (
                <div className="contents" key={index}>
                  <dt className="text-foreground">{label}</dt>
                  <dd className="m-0 flex flex-wrap items-center gap-1.5">
                    {colors.map(color => (
                      <span
                        key={color}
                        role="img"
                        aria-label={color}
                        title={color}
                        className="h-5 w-8 rounded-sm border border-border"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </aside>
  )
}

export function ReviewNotices(props: {
  readonly proposal: DesignSystemProposal
  readonly busy: boolean
  readonly input: RevisionInput
  readonly onInput: (value: RevisionInput) => void
  readonly onKeepBase: () => void
  readonly onAdjustColors: () => void
}) {
  const { words, answers } = props.input
  const { review } = props.proposal
  const questions = review?.questions ?? []
  const issues = blockingIssues(review?.blocking ?? [])

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      {issues.map((issue, index) => (
        <div key={index} className="grid gap-2.5 rounded-xl border border-destructive/40 bg-muted/60 p-3.5 text-sm">
          <p className="m-0 flex items-start gap-2 leading-relaxed text-destructive" role="alert">
            <TriangleAlert size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
            <span>{issue.text}</span>
          </p>
          {issue.isColor && (
            <div>
              <Button type="button" disabled={props.busy} onClick={props.onAdjustColors}>
                {text.adjustColors}
              </Button>
            </div>
          )}
        </div>
      ))}

      {questions.length > 0 && (
        <fieldset
          className="m-0 grid min-w-0 gap-3 rounded-xl border border-border bg-muted/60 p-3.5"
          disabled={props.busy}
        >
          <legend className="px-1 text-sm font-semibold">{text.questions}</legend>
          {questions.map(question => (
            <label key={question} className="grid gap-1.5 text-sm font-medium wrap-anywhere">
              {question}
              <input
                className={field}
                placeholder={text.answerHint}
                value={answers.get(question) ?? ''}
                onChange={event =>
                  props.onInput({ words, answers: new Map(answers).set(question, event.target.value) })
                }
              />
            </label>
          ))}
        </fieldset>
      )}

      {review?.needsConfirmation && (
        <div className="rounded-xl border border-border bg-muted/60 p-3.5">
          <Button type="button" disabled={props.busy} onClick={props.onKeepBase}>
            {text.keepBase}
          </Button>
        </div>
      )}

      {!!review?.warnings.length && <ReviewNotes warnings={review.warnings} />}
    </div>
  )
}

export function RefineBar(props: {
  readonly proposal: DesignSystemProposal
  readonly busy: boolean
  readonly editing: boolean
  readonly input: RevisionInput
  readonly onInput: (value: RevisionInput) => void
  readonly onRefine: (instruction: string, summary: string) => void
}) {
  if (props.editing) {
    return <p className="m-0 text-sm text-muted-foreground">{setupText.livePreviewNote}</p>
  }

  const { words, answers } = props.input
  const questions = props.proposal.review?.questions ?? []
  // A direct edit can resolve a question. Number the remaining answers in the current order (FR-171).
  const replies = questions.flatMap((question, index) => {
    const answer = answers.get(question)?.trim()
    return answer ? [{ question, answer, number: index + 1 }] : []
  })
  const revision = [...replies.map(row => `Q${row.number}: ${row.answer}`), words.trim()].filter(Boolean).join('\n')
  const summary = [...replies.map(row => `${row.question} ${row.answer}`), words.trim()].filter(Boolean).join('\n')
  const tooLong = [...revision].length > 16000

  return (
    <div className="mt-1 grid min-w-0 gap-2">
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-lift focus-within:border-accent-foreground focus-within:ring-2 focus-within:ring-(--ring) sm:flex-row sm:items-end">
        <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-muted-foreground">
          <span>{text.adjust}</span>
          <textarea
            className="min-h-11 max-h-36 w-full resize-none border-0 bg-transparent p-0 text-sm leading-relaxed text-foreground shadow-none outline-none focus-visible:border-0 focus-visible:shadow-none focus-visible:outline-none"
            rows={1}
            value={words}
            maxLength={16000}
            placeholder={text.guidance}
            disabled={props.busy}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && revision && !tooLong && !props.busy) {
                event.preventDefault()
                props.onRefine(revision, summary)
              }
            }}
            onChange={event => props.onInput({ words: event.target.value, answers })}
          />
        </label>
        <Button
          type="button"
          variant="primary"
          className="shrink-0 self-end"
          disabled={props.busy || !revision || tooLong}
          onClick={() => props.onRefine(revision, summary)}
        >
          {text.send}
        </Button>
      </div>
      {tooLong && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {text.longRevision}
        </p>
      )}
    </div>
  )
}

const ColorRowEditor = memo(function ColorRowEditor(props: {
  readonly role: keyof typeof text.colors
  readonly label: string
  readonly note: string | undefined
  readonly value: string
  readonly originalValue: string
  readonly expanded: boolean
  readonly disabled: boolean
  readonly onToggle: () => void
  readonly onChange: (hex: string) => void
}) {
  const { role, label, value, originalValue, expanded, disabled } = props
  const channels = useMemo(() => toHsl(value), [value])
  const [h, s, l] = channels

  const updateChannel = (index: 0 | 1 | 2, nextVal: number) => {
    const next: [number, number, number] = [h, s, l]
    next[index] = nextVal
    props.onChange(fromHsl(next).toUpperCase())
  }

  return (
    <div className="border-b border-border py-2.5 last:border-0">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-expanded={expanded}
          disabled={disabled}
          className={cn(
            'h-auto min-h-0 flex-1 justify-start gap-3 rounded-xl px-1.5 py-1 text-left',
            expanded && 'text-accent-foreground',
          )}
          onClick={props.onToggle}
        >
          <span
            aria-hidden
            className="h-9 w-10 shrink-0 rounded-lg border border-border"
            style={{ backgroundColor: value }}
          />
          <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
            <strong className="truncate text-sm font-medium">{label}</strong>
            <small className="truncate text-xs font-normal text-muted-foreground">{colorName(value)}</small>
            {props.note && <small className="text-xs font-normal text-muted-foreground">{props.note}</small>}
          </span>
          <ChevronDown
            size={15}
            strokeWidth={1.75}
            aria-hidden
            className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')}
          />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled || normalizeHex(value) === normalizeHex(originalValue)}
          aria-label={text.restoreColor(label)}
          title={text.restoreColor(label)}
          onClick={() => props.onChange(originalValue)}
        >
          <RotateCcw size={15} strokeWidth={1.75} aria-hidden />
        </Button>
      </div>

      {expanded && (
        <div className="mt-2.5 grid gap-3 rounded-xl border border-border bg-muted/60 p-3">
          <div className="grid grid-cols-8 gap-1.5">
            {QUICK_SWATCHES.map(swatch => {
              const selected = normalizeHex(value) === normalizeHex(swatch)
              const lightSwatch = relativeLuminance(swatch) > 0.35
              return (
                <Button
                  key={swatch}
                  type="button"
                  variant="thumbnail"
                  aria-label={colorName(swatch)}
                  title={colorName(swatch)}
                  aria-pressed={selected}
                  disabled={disabled}
                  className="grid h-7 w-full place-items-center rounded-md border border-border"
                  style={{ backgroundColor: swatch }}
                  onClick={() => props.onChange(swatch.toUpperCase())}
                >
                  {selected && (
                    <Check
                      size={14}
                      strokeWidth={2.4}
                      aria-hidden
                      className={lightSwatch ? 'text-foreground' : 'text-primary-foreground'}
                    />
                  )}
                </Button>
              )
            })}
          </div>

          <label className="flex flex-row items-center justify-between gap-3 text-xs font-medium">
            <span>{label}</span>
            <input
              type="color"
              name={role}
              aria-label={label}
              value={normalizeHex(value)}
              disabled={disabled}
              className="h-8 w-16 cursor-pointer rounded-md border border-border bg-card p-0.5"
              onChange={event => props.onChange(event.target.value.toUpperCase())}
            />
          </label>

          {(
            [
              [text.hue, 0, 359, h],
              [text.saturation, 1, 100, s],
              [text.lightness, 2, 100, l],
            ] as const
          ).map(([sliderLabel, idx, max, current]) => (
            <label key={sliderLabel} className="grid gap-1 text-xs font-medium">
              <span className="flex justify-between">
                <span>{sliderLabel}</span>
                <span className="text-muted-foreground tabular-nums">{Math.round(current)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={max}
                step={1}
                disabled={disabled}
                value={Math.round(current)}
                className="w-full cursor-pointer border-0 bg-transparent p-0 shadow-none"
                onChange={event => updateChannel(idx, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
})

/**
 * A number of the draft. It shows the characters that the user typed, because a number is not complete at each key. An
 * empty field shows the value that stays.
 */
function NumberField(props: {
  readonly name: string
  readonly label: string
  readonly typed: string | undefined
  readonly value: number | undefined
  readonly kept: number | undefined
  readonly min: number
  readonly max: number
  readonly step?: number
  readonly disabled: boolean
  readonly onType: (value: string) => void
}) {
  return (
    <label className="grid gap-1.5 text-xs font-medium">
      <span>{props.label}</span>
      <input
        type="number"
        name={props.name}
        min={props.min}
        max={props.max}
        step={props.step}
        disabled={props.disabled}
        className={field}
        placeholder={props.kept === undefined ? undefined : String(props.kept)}
        value={props.typed ?? String(props.value ?? '')}
        onChange={event => props.onType(event.target.value)}
      />
    </label>
  )
}

/** The limits of the values that the user can type in this section. */
function invalidText(section: EditorSection) {
  if (section === 'typography') return text.invalidSizes(editedSizeLimits)
  if (section === 'layout' || section === 'components') return text.invalidSurface(surfaceLimits)
  return text.invalid
}

/** Focused section editor matching studio.html's inline drill-down inspector with live preview. */
export function SectionEditor(props: {
  readonly section: EditorSection
  readonly proposal: DesignSystemProposal
  readonly live: DesignSystemProposal
  readonly source: DesignSystemProposal
  readonly draft: DesignReviewPatch
  readonly busy: boolean
  /** Why the Host refused the last change of the draft. */
  readonly refusal: string | undefined
  readonly choice: PlacementChoice
  readonly onChoosePlacement: (choice: PlacementChoice) => void
  readonly onDraftChange: (patch: DesignReviewPatch) => void
  readonly onApply: (patch: DesignReviewPatch) => void
  readonly onDiscard: () => void
  readonly onRemoveAsset: (assetId: string) => void
  readonly onRemoveFrame: () => void
  readonly onRemoveSlideLayout: () => void
  readonly onExcludeLayout: (id: string) => void
  readonly onChangeRule: (change: RuleChange) => void
}) {
  const { section, proposal, live, draft, busy } = props
  const [expandedColor, setExpandedColor] = useState<keyof typeof text.colors | null>('color.accent')
  const [preset, setPreset] = useState<Direction>()
  const [component, setComponent] = useState<(typeof COMPONENTS)[number]>('card')
  const [visual, setVisual] = useState<(typeof VISUALS)[number]>('image')
  const [newRuleText, setNewRuleText] = useState('')
  const [newRuleKind, setNewRuleKind] = useState<(typeof RULE_KINDS)[number]>('preferred')
  // The patch with each value that the user typed. The draft and its preview take it only when all values are correct.
  const [edit, setEdit] = useState(draft)
  const [typed, setTyped] = useState<ReadonlyMap<string, string>>(new Map())
  const [invalid, setInvalid] = useState(false)

  const unit = proposal.theme['space.unit']
  const presetOptions = {
    minimal: { gap: unit * 2, radius: 0, border: 0 },
    editorial: { gap: unit * 3, radius: 0, border: 1 },
    modular: { gap: unit, radius: unit * 2, border: 1 },
  }

  const type = (name: string, value: string) => setTyped(current => new Map(current).set(name, value))

  const updatePatch = (next: DesignReviewPatch, validate = true) => {
    setEdit(next)
    if (!validate) {
      setInvalid(false)
      props.onDraftChange(next)
      return
    }
    try {
      const cleaned = decodeDesignReviewPatch(next)
      setInvalid(false)
      props.onDraftChange(cleaned)
    } catch {
      setInvalid(true)
    }
  }

  const setThemeValue = (
    key: keyof typeof text.colors | keyof typeof text.type,
    value: string | number | undefined,
    validate = true,
  ) => {
    const nextTheme: NonNullable<DesignReviewPatch['theme']> = { ...edit.theme, [key]: value }
    if (value === undefined || String(value).toUpperCase() === String(proposal.theme[key]).toUpperCase()) {
      delete nextTheme[key]
    }
    const { theme: _prev, ...rest } = edit
    updatePatch(Object.keys(nextTheme).length ? { ...rest, theme: nextTheme } : rest, validate)
  }

  const setTokenValue = (key: (typeof TOKEN_KEYS)[number], raw: string) => {
    const nextTokens = { ...edit.tokens }
    if (!raw.trim()) delete nextTokens[key]
    else nextTokens[key] = Number(raw)
    const { tokens: _prev, ...rest } = edit
    updatePatch(Object.keys(nextTokens).length ? { ...rest, tokens: nextTokens } : rest)
  }

  const setComponentValue = (id: (typeof COMPONENTS)[number], key: 'gap' | 'radius' | 'border', raw: string) => {
    const existing = { ...edit.components?.[id] }
    if (!raw.trim()) delete existing[key]
    else existing[key] = Number(raw)
    const nextComponents = { ...edit.components }
    if (Object.keys(existing).length) nextComponents[id] = existing
    else delete nextComponents[id]
    const { components: _prev, ...rest } = edit
    updatePatch(Object.keys(nextComponents).length ? { ...rest, components: nextComponents } : rest)
  }

  const setVisualValue = (id: (typeof VISUALS)[number], value: string) => {
    const nextVisual = { ...edit.visual }
    if (!value.trim()) delete nextVisual[id]
    else nextVisual[id] = value
    const { visual: _prev, ...rest } = edit
    updatePatch(Object.keys(nextVisual).length ? { ...rest, visual: nextVisual } : rest)
  }

  const commit = () => {
    const candidate: DesignReviewPatch = {
      ...edit,
      ...(section === 'rules' && newRuleText.trim() ? { rule: { text: newRuleText.trim(), kind: newRuleKind } } : {}),
    }
    try {
      const valid = decodeDesignReviewPatch(candidate)
      setInvalid(false)
      props.onApply(valid)
    } catch {
      setInvalid(true)
    }
  }

  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  const headingFont = fontDisplayName('font.heading', proposal.theme, proposal.brandAssets, setupText.defaultFont)
  const bodyFont = fontDisplayName('font.body', proposal.theme, proposal.brandAssets, setupText.defaultFont)

  let editorBody: ReactNode
  if (section === 'colors') {
    editorBody = (
      <div className="grid">
        {COLOR_KEYS.map(role => (
          <ColorRowEditor
            key={role}
            role={role}
            label={text.colors[role]}
            note={text.guidanceColors[role]}
            value={live.theme[role]}
            originalValue={proposal.theme[role]}
            expanded={expandedColor === role}
            disabled={busy}
            onToggle={() => setExpandedColor(current => (current === role ? null : role))}
            onChange={hex => setThemeValue(role, hex, false)}
          />
        ))}
      </div>
    )
  } else if (section === 'typography') {
    editorBody = (
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="grid gap-0.5 rounded-xl bg-muted px-3 py-2.5 text-xs">
            <span className="text-muted-foreground">{text.titleFont}</span>
            <strong className="truncate text-sm font-semibold">{headingFont}</strong>
          </div>
          <div className="grid gap-0.5 rounded-xl bg-muted px-3 py-2.5 text-xs">
            <span className="text-muted-foreground">{text.bodyFont}</span>
            <strong className="truncate text-sm font-semibold">{bodyFont}</strong>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {TYPE_KEYS.map(role => (
            <NumberField
              key={role}
              name={role}
              label={text.type[role]}
              typed={typed.get(role)}
              value={live.theme[role]}
              kept={proposal.theme[role]}
              min={0}
              max={editedSizeLimits[role]}
              step={role === 'type.lineHeight' ? 0.05 : 1}
              disabled={busy}
              onType={value => {
                type(role, value)
                setThemeValue(role, value.trim() ? Number(value) : undefined)
              }}
            />
          ))}
        </div>
      </div>
    )
  } else if (section === 'layout') {
    const availableLayouts = designLayoutIds.filter(
      id => !proposal.profile?.layouts.some(item => item.id === id) && !proposal.review?.excludedLayouts?.includes(id),
    )
    editorBody = (
      <div className="grid gap-4">
        <div className="grid gap-2">
          <span className="text-xs font-semibold">{text.presets}</span>
          <div className="flex flex-wrap gap-1.5">
            {DIRECTIONS.map(id => (
              <Button
                key={id}
                type="button"
                variant={preset === id ? 'chipActive' : 'chip'}
                size="chip"
                aria-pressed={preset === id}
                disabled={busy}
                onClick={() => {
                  setPreset(id)
                  // The preset gives new values to all fields of this group except the grid columns.
                  setTyped(current => new Map([...current].filter(([name]) => name === 'gridColumns')))
                  const opts = presetOptions[id]
                  updatePatch({
                    ...edit,
                    direction: text[id],
                    tokens: {
                      ...edit.tokens,
                      gap: Math.min(96, opts.gap),
                      radius: Math.min(96, opts.radius),
                      border: opts.border,
                    },
                  })
                }}
              >
                {text[id]}
              </Button>
            ))}
          </div>
          <p className="m-0 text-xs text-muted-foreground">{text.guidanceOnly}</p>
        </div>

        <label className="grid gap-1.5 text-xs font-medium">
          <span>{text.direction}</span>
          <input
            className={field}
            name="direction"
            maxLength={200}
            disabled={busy}
            placeholder={proposal.review?.direction}
            value={typed.get('direction') ?? edit.direction ?? proposal.review?.direction ?? ''}
            onChange={event => {
              const { value } = event.target
              type('direction', value)
              const { direction: _prev, ...rest } = edit
              updatePatch(value.trim() ? { ...rest, direction: value } : rest)
            }}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          {TOKEN_KEYS.map(key => (
            <NumberField
              key={key}
              name={key}
              label={text.tokens[key]}
              typed={typed.get(key)}
              value={live.profile?.tokens[key]}
              kept={proposal.profile?.tokens[key]}
              min={key === 'gridColumns' ? 1 : 0}
              max={surfaceLimits[key]}
              disabled={busy}
              onType={value => {
                type(key, value)
                setTokenValue(key, value)
              }}
            />
          ))}
        </div>

        <label className="grid gap-1.5 text-xs font-medium">
          <span>{text.layout}</span>
          <select
            className={field}
            name="layout"
            disabled={busy}
            value={edit.layout ?? ''}
            onChange={event => {
              const val = designLayoutIds.find(item => item === event.target.value)
              const { layout: _prev, ...rest } = edit
              updatePatch(val ? { ...rest, layout: val } : rest)
            }}
          >
            <option value="">{text.keep}</option>
            {availableLayouts.map(id => (
              <option key={id} value={id}>
                {id.replaceAll('-', ' ')}
              </option>
            ))}
          </select>
        </label>

        {!!proposal.profile?.layouts.length && (
          <div className="grid gap-2 border-t border-border pt-3">
            <span className="text-xs font-semibold text-muted-foreground">{designSystemsText.layoutLibrary}</span>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {proposal.profile.layouts.map(layout => (
                <li
                  key={layout.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm"
                >
                  <span className="font-medium capitalize">{layout.id.replaceAll('-', ' ')}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    disabled={busy}
                    onClick={() => props.onExcludeLayout(layout.id)}
                  >
                    {designSystemsText.excludeLayout(layout.id)}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {proposal.slideLayout && (
          <div className="grid gap-1.5 border-t border-border pt-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs font-semibold text-muted-foreground">{setupText.slideLayoutTitle}</strong>
              <Button
                type="button"
                variant="ghost"
                size="compact"
                aria-label={setupText.removeSlideLayout}
                title={setupText.removeSlideLayout}
                disabled={busy}
                onClick={props.onRemoveSlideLayout}
              >
                <X size={14} strokeWidth={1.75} aria-hidden />
              </Button>
            </div>
            <p className="m-0 text-xs text-muted-foreground">
              {proposal.slideLayoutFrom === 'file' && proposal.slideLayoutFile
                ? setupText.slideLayoutFromFile(proposal.slideLayoutFile.file, proposal.slideLayoutFile.location)
                : setupText.slideLayoutKept(proposal.from.name)}
            </p>
            <ul className="m-0 grid list-none gap-1 p-0 text-xs">
              {proposal.slideLayout.margin !== undefined && (
                <li>{setupText.marginLine(proposal.slideLayout.margin)}</li>
              )}
              {proposal.slideLayout.titleAlign && <li>{setupText.titleAlignLine(proposal.slideLayout.titleAlign)}</li>}
              {proposal.slideLayout.cover && <li>{setupText.coverLine}</li>}
              {proposal.slideLayout.section && <li>{setupText.sectionLine}</li>}
              {proposal.slideLayout.chrome?.map(item => (
                <li key={item.role}>{setupText.chromeLine(item.role, item.corner)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  } else if (section === 'components') {
    editorBody = (
      <div className="grid gap-4">
        <div className="grid gap-2">
          <span className="text-xs font-semibold">{text.group}</span>
          <div className="flex flex-wrap gap-1.5">
            {COMPONENTS.map(id => (
              <Button
                key={id}
                type="button"
                variant={component === id ? 'chipActive' : 'chip'}
                size="chip"
                aria-pressed={component === id}
                className="capitalize"
                disabled={busy}
                onClick={() => setComponent(id)}
              >
                {id}
              </Button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {(['gap', 'radius', 'border'] as const).map(key => {
            const name = `${component}.${key}`
            return (
              <NumberField
                key={name}
                name={name}
                label={text.tokens[key]}
                typed={typed.get(name)}
                value={live.profile?.components?.[component]?.[key]}
                kept={proposal.profile?.components?.[component]?.[key]}
                min={0}
                max={surfaceLimits[key]}
                disabled={busy}
                onType={value => {
                  type(name, value)
                  setComponentValue(component, key, value)
                }}
              />
            )
          })}
        </div>
        <p className="m-0 text-xs text-muted-foreground">{text.guidanceOnly}</p>
        {proposal.frame.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
            <div className="grid gap-0.5">
              <strong className="text-xs font-semibold text-muted-foreground">{setupText.frameTitle}</strong>
              <span className="text-xs">
                {proposal.frameFile
                  ? setupText.frameFromFile(proposal.frame.length, proposal.frameFile.file, proposal.frameFile.location)
                  : setupText.frameKept(proposal.frame.length, proposal.from.name)}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              aria-label={setupText.removeFrame}
              title={setupText.removeFrame}
              disabled={busy}
              onClick={props.onRemoveFrame}
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        )}
      </div>
    )
  } else if (section === 'visual') {
    editorBody = (
      <div className="grid gap-4">
        <label className="grid gap-1.5 text-xs font-medium">
          <span>{text.visual}</span>
          <select
            className={field}
            aria-label={text.visual}
            disabled={busy}
            value={visual}
            onChange={event => {
              const next = VISUALS.find(item => item === event.target.value)
              if (next) setVisual(next)
            }}
          >
            {VISUALS.map(id => (
              <option key={id} value={id}>
                {designSystemsText.settingLabel(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-medium">
          <span>{text.visualNote}</span>
          <textarea
            className={cn(field, 'min-h-24 resize-y')}
            name={`guidance.${visual}`}
            disabled={busy}
            placeholder={proposal.profile?.visual[visual]}
            value={typed.get(`guidance.${visual}`) ?? live.profile?.visual[visual] ?? ''}
            onChange={event => {
              type(`guidance.${visual}`, event.target.value)
              setVisualValue(visual, event.target.value)
            }}
          />
        </label>
        <p className="m-0 text-xs text-muted-foreground">{text.guidanceOnly}</p>
      </div>
    )
  } else if (section === 'logo') {
    editorBody = (
      <div className="grid gap-4">
        {logo ? (
          <LogoPlacementFields
            source={props.source}
            placement={logo.placement}
            choice={props.choice}
            onChoose={props.onChoosePlacement}
          />
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{text.noLogo}</p>
        )}
        {proposal.brandAssets.length > 0 && (
          <section className="grid gap-2">
            <h3 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.assetsTitle}</h3>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-sm">
              {proposal.brandAssets.map(asset => (
                <li
                  key={asset.id}
                  className="flex min-h-9 items-center justify-between gap-2 rounded-xl bg-muted px-3 py-1.5"
                >
                  <span className="min-w-0 truncate">
                    {setupText.assetLine(
                      asset.kind === 'logo'
                        ? setupText.logoRole
                        : asset.role === 'font.heading'
                          ? setupText.headingFontRole
                          : setupText.bodyFontRole,
                      asset.name,
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    aria-label={setupText.removeAsset(asset.name)}
                    title={setupText.removeAsset(asset.name)}
                    disabled={busy}
                    onClick={() => props.onRemoveAsset(asset.id)}
                  >
                    <X size={14} strokeWidth={1.75} aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    )
  } else {
    editorBody = (
      <div className="grid gap-4">
        {!!proposal.readFiles?.length && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.readFiles}</h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-sm wrap-anywhere">
              {proposal.readFiles.map((item, index) => (
                <li key={index}>{setupText.readFile(item.file, item.kind)}</li>
              ))}
            </ul>
          </section>
        )}
        {proposal.rules.length > 0 && (
          <ul className="m-0 grid list-none gap-2.5 p-0 text-sm">
            {proposal.rules.map((rule, index) => (
              <RuleRow
                key={`${index}-${rule}`}
                rule={rule}
                kind={proposal.profile?.ruleKinds[index]}
                from={proposal.ruleSources[index] ?? null}
                above={proposal.linesAbove?.[index] ?? null}
                isInherited={!!proposal.review?.inheritedRules.includes(index)}
                onChange={props.onChangeRule}
                busy={busy}
              />
            ))}
          </ul>
        )}
        <div className="grid gap-2.5 border-t border-border pt-3">
          <label className="grid gap-1.5 text-xs font-medium">
            <span>{text.rule}</span>
            <input
              maxLength={200}
              className={field}
              name="rule"
              disabled={busy}
              value={newRuleText}
              onChange={event => setNewRuleText(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium">
            <span>{text.kind}</span>
            <select
              className={field}
              name="kind"
              disabled={busy}
              value={newRuleKind}
              onChange={event => {
                const next = RULE_KINDS.find(item => item === event.target.value)
                if (next) setNewRuleKind(next)
              }}
            >
              {RULE_KINDS.map(kind => (
                <option key={kind} value={kind}>
                  {designSystemsText.roles[kind]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    )
  }

  const hasPatchAction = section !== 'logo'

  return (
    <form
      className="flex min-h-full flex-col gap-4"
      onSubmit={event => {
        event.preventDefault()
        if (hasPatchAction) commit()
        else props.onDiscard()
      }}
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={text.cancel}
          title={text.cancel}
          disabled={busy}
          onClick={props.onDiscard}
        >
          <ArrowLeft size={17} strokeWidth={1.75} aria-hidden />
        </Button>
        <h2 className="m-0 text-lg font-semibold tracking-tight">{text.sections[section]}</h2>
      </div>

      <div className="min-w-0 flex-1">{editorBody}</div>

      {(invalid || props.refusal) && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {invalid ? invalidText(section) : props.refusal}
        </p>
      )}

      <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-border bg-(--s-card) py-3.5 @3xl/studio:-bottom-6">
        <Button type="button" variant="ghost" disabled={busy} onClick={props.onDiscard}>
          {text.cancel}
        </Button>
        {hasPatchAction ? (
          <Button type="submit" variant="primary" disabled={busy || invalid}>
            <Check size={15} strokeWidth={2} aria-hidden />
            <span>{text.apply}</span>
          </Button>
        ) : (
          <Button type="button" variant="primary" disabled={busy} onClick={props.onDiscard}>
            <Check size={15} strokeWidth={2} aria-hidden />
            <span>{setupText.continue}</span>
          </Button>
        )}
      </div>
    </form>
  )
}
