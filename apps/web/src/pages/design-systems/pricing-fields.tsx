import type { PricingContent } from '@deckagent/host-contracts'
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { usePricingDraft } from '../../hooks/use-pricing.ts'
import { Button } from '../../components/ui/button.tsx'
import { designSystemsError } from '../../hooks/use-design-systems.ts'
import { useSettings } from '../../hooks/use-settings.ts'
import { pricingText as text, errorText } from '../../text.ts'
import { field } from './components/setup-classes.ts'

interface Props {
  readonly designId: string
  readonly disabled: boolean
  readonly content: PricingContent
  readonly onChange: (content: PricingContent) => void
  readonly onGenerating: (running: boolean) => void
}

export function PricingFields(props: Props) {
  const [show, setShow] = useState(false)
  const [running, setRunning] = useState(false)
  const { content, onChange } = props
  const input = field + ' min-w-0 px-2'
  function planChange(index: number, patch: Partial<PricingContent['plans'][number]>) {
    onChange({ ...content, plans: content.plans.map((plan, i) => (index === i ? { ...plan, ...patch } : plan)) })
  }
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        aria-expanded={show}
        disabled={props.disabled || running}
        onClick={() => setShow(!show)}
      >
        <Sparkles size={16} strokeWidth={1.75} aria-hidden />
        {text.ask}
      </Button>
      {show && (
        <AgentFields
          {...props}
          onGenerating={active => {
            setRunning(active)
            props.onGenerating(active)
          }}
          onChange={value => {
            onChange(value)
            setShow(false)
          }}
        />
      )}
      <fieldset disabled={props.disabled || running} className="m-0 grid min-w-0 gap-3 border-0 p-0">
        <label className="grid gap-1 text-sm font-medium">
          {text.title}
          <input
            className={input}
            required
            maxLength={64}
            value={content.title}
            onChange={e => onChange({ ...content, title: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-[1.3fr_1fr_0.85fr] items-center gap-2 text-xs font-medium text-muted-foreground">
          <span>{text.plans}</span>
          <span>{text.amount}</span>
          <span>{text.unitTitle}</span>
          {content.plans.map((plan, i) => (
            <div key={i} className="contents">
              <input
                className={input}
                required
                maxLength={32}
                aria-label={text.plan(i + 1)}
                value={plan.label}
                onChange={e => planChange(i, { label: e.target.value })}
              />
              <input
                className={input}
                type="number"
                step="0.01"
                min="-999999999"
                max="999999999"
                required
                aria-label={text.price(i + 1)}
                value={Number.isFinite(plan.value) ? plan.value : ''}
                onChange={e => planChange(i, { value: e.target.valueAsNumber })}
              />
              <input
                className={input}
                required
                maxLength={12}
                aria-label={text.unit(i + 1)}
                value={plan.unit}
                onChange={e => planChange(i, { unit: e.target.value })}
              />
            </div>
          ))}
        </div>
        <label className="grid gap-1 text-sm font-medium">
          {text.featured}
          <select
            className={input}
            value={content.featured ?? ''}
            onChange={e => onChange({ ...content, featured: e.target.value === '' ? null : Number(e.target.value) })}
          >
            <option value="">{text.none}</option>
            {content.plans.map((plan, i) => (
              <option key={i} value={i}>
                {plan.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
    </>
  )
}

function AgentFields(props: Props) {
  const settings = useSettings()
  const [chosen, setChosen] = useState('')
  const [prompt, setPrompt] = useState('')
  const models = (settings.data?.providers ?? []).flatMap(provider =>
    provider.models.map(model => ({
      key: JSON.stringify([provider.id, model]),
      label: provider.displayName + ' · ' + model,
      selection: { provider: provider.id, model },
    })),
  )
  const model = models.find(option => option.key === chosen) ?? models[0]
  const { draft, stop } = usePricingDraft(props.designId, props.onChange, props.onGenerating)
  if (settings.isPending) return <p role="status">{text.loadingModels}</p>
  if (settings.error) return <p role="alert">{errorText[designSystemsError(settings.error)]}</p>
  if (!model)
    return (
      <p role="status" className="m-0 text-sm text-muted-foreground">
        {text.noModel}
      </p>
    )
  return (
    <div className="grid gap-2 border-b border-border pb-4">
      <select
        aria-label={text.model}
        className={field}
        value={model.key}
        disabled={draft.isPending}
        onChange={e => setChosen(e.target.value)}
      >
        {models.map(item => (
          <option key={item.key} value={item.key}>
            {item.label}
          </option>
        ))}
      </select>
      <textarea
        aria-label={text.instructions}
        className={field}
        rows={4}
        maxLength={4000}
        placeholder={text.example}
        value={prompt}
        disabled={draft.isPending}
        onChange={e => setPrompt(e.target.value)}
      />
      <p className="m-0 text-xs text-muted-foreground">{text.notice}</p>
      {draft.isPending ? (
        <Button type="button" onClick={stop}>
          {text.stop}
        </Button>
      ) : (
        <Button
          type="button"
          disabled={!prompt.trim() || props.disabled}
          onClick={() => {
            draft.mutate({ prompt, selection: model.selection })
          }}
        >
          {text.generate}
        </Button>
      )}
      {draft.error && (
        <p role="alert" className="text-sm text-(--err)">
          {errorText[designSystemsError(draft.error)]}
        </p>
      )}
    </div>
  )
}
