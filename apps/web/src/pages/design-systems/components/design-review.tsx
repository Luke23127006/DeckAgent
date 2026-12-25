import { useId, useState } from 'react'
import {
  decodeDesignReviewPatch,
  designLayoutIds,
  type DesignReviewPatch,
  type DesignSystemProposal,
} from '@deckagent/host-contracts'
import { Button } from '../../../components/ui/button.tsx'
import { designReviewText as text, designSystemSetupText, designSystemsText, reviewMessage } from '../../../text.ts'
import { field } from './setup-classes.ts'
import { SetupToolbar } from './setup-toolbar.tsx'
import { DesignWorkspace } from './design-workspace.tsx'

type Props = {
  readonly proposal: DesignSystemProposal
  readonly busy: boolean
  readonly editing: boolean
  readonly instruction: string
  readonly onInstruction: (value: string) => void
  readonly setEditing: (active: boolean) => void
  readonly onApply: (patch: DesignReviewPatch) => void
  readonly onRefine: (instruction: string) => void
}

type Direction = 'minimal' | 'editorial' | 'modular'
const directions: Direction[] = ['minimal', 'editorial', 'modular']
const components = ['card', 'table', 'chart', 'quote', 'badge', 'callout'] as const
const visuals = ['image', 'icon', 'illustration', 'chart', 'table', 'motion', 'staticFallback'] as const
const colorKeys = Object.keys(text.colors) as (keyof typeof text.colors)[]
const typeKeys = Object.keys(text.type) as (keyof typeof text.type)[]
const tokenKeys = Object.keys(text.tokens) as (keyof typeof text.tokens)[]

function EditDesign({ proposal, busy, onApply, setEditing }: Props) {
  const [component, setComponent] = useState<(typeof components)[number]>('card')
  const [visual, setVisual] = useState<(typeof visuals)[number]>('image')
  const [invalid, setInvalid] = useState(false)
  const [draft, setDraft] = useState<DesignReviewPatch>({})
  const { theme, profile } = proposal
  const unit = theme['space.unit']
  const current = profile?.tokens
  const [preset, setPreset] = useState<Direction>()
  const options = {
    minimal: { gap: unit * 2, radius: 0, border: 0 },
    editorial: { gap: unit * 3, radius: 0, border: 1 },
    modular: { gap: unit, radius: unit * 2, border: 1 },
  }
  function change(form: HTMLFormElement) {
    const values = new FormData(form)
    const read = (key: string) => String(values.get(key) ?? '').trim()
    const settings = Object.fromEntries(
      components.flatMap(id => {
        const surface = Object.fromEntries(
          (['radius', 'gap', 'border'] as const).flatMap(key => {
            const v = read(id + '.' + key)
            return v && Number(v) !== profile?.components?.[id]?.[key] ? [[key, Number(v)]] : []
          }),
        )
        return Object.keys(surface).length ? [[id, surface]] : []
      }),
    )
    const guidance = Object.fromEntries(
      visuals.flatMap(id =>
        read('guidance.' + id) && read('guidance.' + id) !== profile?.visual[id] ? [[id, read('guidance.' + id)]] : [],
      ),
    )
    try {
      const patch = decodeDesignReviewPatch({
        ...(read('direction') && read('direction') !== proposal.review?.direction
          ? { direction: read('direction') }
          : {}),
        theme: Object.fromEntries([
          ...colorKeys.filter(k => read(k).toUpperCase() !== theme[k].toUpperCase()).map(k => [k, read(k)]),
          ...typeKeys.filter(k => Number(read(k)) !== theme[k]).map(k => [k, Number(read(k))]),
        ]),
        tokens: Object.fromEntries(
          tokenKeys.filter(k => read(k) && Number(read(k)) !== current?.[k]).map(k => [k, Number(read(k))]),
        ),
        ...(read('layout') ? { layout: read('layout') } : {}),
        ...(read('rule') ? { rule: { text: read('rule'), kind: read('kind') } } : {}),
        ...(Object.keys(settings).length ? { components: settings } : {}),
        ...(Object.keys(guidance).length ? { visual: guidance } : {}),
      })
      setDraft(patch)
      setInvalid(false)
      return patch
    } catch {
      setInvalid(true)
      return null
    }
  }
  const formId = useId()
  const previewTheme = { ...theme }
  for (const [role, value] of Object.entries(draft.theme ?? {}))
    if (value !== undefined) Object.assign(previewTheme, { [role]: value })
  const previewComponents = { ...profile?.components }
  for (const id of components) {
    if (draft.components?.[id]) previewComponents[id] = { ...previewComponents[id], ...draft.components[id] }
  }
  const live: DesignSystemProposal = {
    ...proposal,
    theme: previewTheme,
    profile: {
      layouts: profile?.layouts ?? [],
      ruleKinds: profile?.ruleKinds ?? [],
      visual: profile?.visual ?? {},
      tokens: { ...current, ...draft.tokens },
      components: previewComponents,
    },
  }
  return (
    <form
      id={formId}
      className="grid min-w-0"
      onChange={e => change(e.currentTarget)}
      onSubmit={e => {
        e.preventDefault()
        const patch = change(e.currentTarget)
        if (patch) onApply(patch)
      }}
    >
      <DesignWorkspace design={live} label={designSystemSetupText.editingPreview}>
        <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{text.presets}</strong>
            {directions.map(id => (
              <Button
                type="button"
                key={id}
                aria-pressed={preset === id}
                onClick={e => {
                  const form = e.currentTarget.form
                  if (!form) return
                  const values = options[id]
                  for (const [key, n] of Object.entries(values)) {
                    const control = form.elements.namedItem(key)
                    if (control instanceof HTMLInputElement) control.value = String(Math.min(96, n))
                  }
                  const direction = form.elements.namedItem('direction')
                  if (direction instanceof HTMLInputElement) direction.value = text[id]
                  setPreset(id)
                  change(form)
                }}
              >
                {text[id]}
              </Button>
            ))}
          </div>
          <p className="m-0 text-xs text-(--mut)">{text.presetHint}</p>
          <label>
            {text.direction}
            <input className={field} name="direction" maxLength={200} defaultValue={proposal.review?.direction} />
          </label>
          <div className="grid min-w-0 grid-cols-3 gap-2">
            {colorKeys.map(key => (
              <label className="grid min-w-0 content-between gap-1 text-xs" key={key}>
                {text.colors[key]}
                <input
                  type="color"
                  className="h-9 w-full cursor-pointer rounded-lg border border-(--line)"
                  name={key}
                  defaultValue={theme[key]}
                />
              </label>
            ))}
          </div>
          <details className="border-t border-(--line) pt-3">
            <summary className="cursor-pointer font-medium">{text.typography}</summary>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {typeKeys.map(key => (
                <label key={key}>
                  {text.type[key]}
                  <input
                    required
                    className={field}
                    name={key}
                    type="number"
                    step="any"
                    min="0"
                    defaultValue={theme[key]}
                  />
                </label>
              ))}
              {tokenKeys.map(key => (
                <label key={key}>
                  {text.tokens[key]}
                  <input
                    className={field}
                    name={key}
                    type="number"
                    min={key === 'gridColumns' ? 1 : 0}
                    max={key === 'gridColumns' ? 24 : key === 'border' ? 8 : 96}
                    defaultValue={current?.[key]}
                  />
                </label>
              ))}
            </div>
          </details>
          <details className="border-t border-(--line) pt-3">
            <summary className="cursor-pointer font-medium">{text.layoutRules}</summary>
            <div className="mt-3 grid gap-3">
              <label>
                {text.layout}
                <select className={field} name="layout">
                  <option value="">{text.keep}</option>
                  {designLayoutIds
                    .filter(
                      id =>
                        !profile?.layouts.some(item => item.id === id) &&
                        !proposal.review?.excludedLayouts?.includes(id),
                    )
                    .map(id => (
                      <option key={id} value={id}>
                        {id.replaceAll('-', ' ')}
                      </option>
                    ))}
                </select>
              </label>
              <div className="grid min-w-0 gap-2">
                <label>
                  {text.rule}
                  <input maxLength={200} className={field} name="rule" />
                </label>
                <label>
                  {text.kind}
                  <select className={field} name="kind">
                    {Object.entries(designSystemsText.roles).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </details>
          <details className="grid gap-2 border-t border-(--line) pt-3">
            <summary className="cursor-pointer font-medium">{text.surface}</summary>
            <label>
              {text.group}
              <select
                className={field}
                value={component}
                onChange={e => {
                  const id = components.find(c => c === e.target.value)
                  if (id) setComponent(id)
                }}
              >
                {components.map(key => (
                  <option key={key}>{key}</option>
                ))}
              </select>
            </label>
            {components.map(id => (
              <div hidden={component !== id} key={id}>
                <div className="grid grid-cols-3 gap-2">
                  {(['gap', 'radius', 'border'] as const).map(key => (
                    <label key={key}>
                      {text.tokens[key]}
                      <input
                        type="number"
                        min="0"
                        max={key === 'border' ? 8 : 96}
                        name={id + '.' + key}
                        className={field}
                        defaultValue={profile?.components?.[id]?.[key]}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </details>
          <details className="grid gap-2 border-t border-(--line) pt-3">
            <summary className="cursor-pointer font-medium">{text.visual}</summary>
            <select
              className={field}
              aria-label={text.visual}
              value={visual}
              onChange={e => {
                const id = visuals.find(v => v === e.target.value)
                if (id) setVisual(id)
              }}
            >
              {visuals.map(key => (
                <option key={key}>{key}</option>
              ))}
            </select>
            {visuals.map(id => (
              <label key={id} hidden={id !== visual}>
                {text.visualNote}
                <input className={field} name={'guidance.' + id} defaultValue={profile?.visual[id]} />
              </label>
            ))}
          </details>
          {invalid && <p role="alert">{text.invalid}</p>}
          <SetupToolbar
            title={text.edit}
            lead={
              <Button type="button" disabled={busy} onClick={() => setEditing(false)}>
                {text.cancel}
              </Button>
            }
          >
            <Button type="submit" form={formId} variant="primary" disabled={busy}>
              {text.apply}
            </Button>
          </SetupToolbar>
        </fieldset>
      </DesignWorkspace>
    </form>
  )
}

export function DesignReview(props: Props) {
  const { instruction: words, onInstruction: setWords } = props
  const { review } = props.proposal
  const issues = [...new Set(review?.blocking.map(message => reviewMessage(message, props.editing)))]
  return (
    <section className="grid min-w-0 gap-3 text-(length:--t-sm)">
      {issues.map((msg, i) => (
        <p className="m-0 text-(--err)" role="alert" key={i}>
          {msg}
        </p>
      ))}
      {review?.warnings.map((msg, i) => (
        <p className="m-0 text-(--mut)" key={i}>
          {reviewMessage(msg, props.editing)}
        </p>
      ))}
      {!!review?.questions?.length && (
        <div>
          <strong>{text.questions}</strong>
          <ul>
            {/* The number is the one that a numbered answer uses, as Q1: answer. */}
            {review.questions.map((q, i) => (
              <li key={i}>{`Q${i + 1}: ${q}`}</li>
            ))}
          </ul>
        </div>
      )}
      {review?.needsConfirmation && !props.editing && (
        <Button type="button" disabled={props.busy} onClick={() => props.onApply({ keepBase: true })}>
          {text.keepBase}
        </Button>
      )}
      {props.editing ? (
        <EditDesign {...props} />
      ) : (
        <>
          <div className="grid min-w-0 gap-2">
            <label className="grid min-w-0 gap-2 text-base font-semibold">
              {text.adjust}
              <textarea
                className={`${field} min-h-24 resize-y leading-relaxed font-normal`}
                rows={3}
                value={words}
                maxLength={16000}
                placeholder={text.guidance}
                onChange={e => setWords(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <Button type="button" variant="ghost" disabled={props.busy} onClick={() => props.setEditing(true)}>
                {text.edit}
              </Button>
              <Button type="button" disabled={props.busy || !words.trim()} onClick={() => props.onRefine(words)}>
                {text.send}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
