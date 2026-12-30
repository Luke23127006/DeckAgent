import type {
  ModelCapabilities,
  ModelDescriptor,
  ModelSelection,
  ProviderSettings,
  ReasoningEffort,
  WebSettings,
} from '@deckagent/host-contracts'
import type { CSSProperties, KeyboardEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { modelPickerText } from '../text.ts'
import { ChevronUp, Plus, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { Button } from './ui/button.tsx'

const defaultReasoningOptions: readonly ReasoningEffort[] = ['default', 'low', 'medium', 'high']

function optionValue(provider: string, model: string): string {
  return JSON.stringify({ provider, model })
}

function descriptorFor(provider: ProviderSettings | undefined, model: string | undefined): ModelDescriptor | undefined {
  if (!provider || !model) return undefined
  return provider.modelDescriptors?.find(item => item.id === model)
}

function hasReasoning(descriptor: ModelDescriptor | undefined): boolean {
  return descriptor?.capabilities?.supportsReasoning === true
}

function selectionWithoutEffort(selection: ModelSelection): ModelSelection {
  return {
    ...(selection.runtimeId === undefined ? {} : { runtimeId: selection.runtimeId }),
    provider: selection.provider,
    model: selection.model,
  }
}

function selectionWithEffort(selection: ModelSelection, effort: ReasoningEffort | undefined): ModelSelection {
  const base = selectionWithoutEffort(selection)
  return effort === undefined ? base : { ...base, reasoningEffort: effort }
}

function CapabilityPills({ capabilities }: { readonly capabilities: ModelCapabilities | undefined }) {
  if (!capabilities) return null
  const pills: string[] = []
  if (capabilities.contextWindow !== undefined)
    pills.push(modelPickerText.capabilities.context(capabilities.contextWindow))
  if (capabilities.supportsVision === true) pills.push(modelPickerText.capabilities.vision)
  if (capabilities.supportsReasoning === true) pills.push(modelPickerText.capabilities.reasoning)
  if (!pills.length) return null
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-1">
      {pills.map(pill => (
        <span
          key={pill}
          className="inline-flex items-center rounded-full border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
        >
          {pill}
        </span>
      ))}
    </span>
  )
}

interface ModelOption {
  readonly provider: ProviderSettings
  readonly model: string
  readonly descriptor: ModelDescriptor | undefined
}

/**
 * The provider and model popover of the composer. The hidden `select` keeps the saved choice of the chat. A choice
 * saves the model of the chat and never sends a request.
 */
export function ModelPicker(props: {
  readonly settings: WebSettings
  readonly selection: ModelSelection | undefined
  readonly disabled: boolean
  readonly running: boolean
  readonly chatId: string | undefined
  readonly onChoose: (selection: ModelSelection) => void
  readonly onManage: () => void
  /** Opens the settings at a new provider. */
  readonly onAdd: () => void
}) {
  const { settings, selection, disabled } = props
  const providers = settings.providers
  const value = selection ? optionValue(selection.provider, selection.model) : ''
  // The popover belongs to the chat that was open when it opened; another chat closes it.
  const [openFor, setOpenFor] = useState<string | false>(false)
  const chatKey = props.chatId ?? ''
  const open = openFor === chatKey
  const [tab, setTab] = useState('')
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState<CSSProperties>({})
  const node = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const selectedProvider = providers.find(provider =>
    provider.models.some(model => optionValue(provider.id, model) === value),
  )
  const active = providers.some(provider => provider.id === tab)
    ? tab
    : (selectedProvider?.id ?? providers[0]?.id ?? '')
  const selectedModel = selectedProvider ? selection?.model : undefined
  const selectedDescriptor = descriptorFor(selectedProvider, selectedModel)
  const query = search.trim().toLowerCase()
  const searching = query.length > 0
  const reasoningOptions = [
    ...new Set(
      selectedDescriptor?.capabilities?.reasoningOptions?.length
        ? selectedDescriptor.capabilities.reasoningOptions
        : defaultReasoningOptions,
    ),
  ]
  const results: readonly ModelOption[] = searching
    ? providers.flatMap(provider =>
        provider.models
          .map(model => ({ provider, model, descriptor: descriptorFor(provider, model) }))
          .filter(
            option =>
              option.descriptor?.label?.toLowerCase().includes(query) === true ||
              option.model.toLowerCase().includes(query),
          ),
      )
    : providers
        .filter(provider => provider.id === active)
        .flatMap(provider =>
          provider.models.map(model => ({ provider, model, descriptor: descriptorFor(provider, model) })),
        )
  const unavailableProviders = providers.filter(provider => provider.hasKey && !provider.keyAvailable)

  const close = (focus: boolean) => {
    setOpenFor(false)
    setSearch('')
    if (focus) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !node.current?.contains(event.target)) {
        setOpenFor(false)
        setSearch('')
      }
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpenFor(false)
        setSearch('')
        trigger.current?.focus()
      }
    }
    const onResize = () => {
      setOpenFor(false)
      setSearch('')
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    options.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()

    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const show = () => {
    const box = trigger.current?.getBoundingClientRect()
    if (box) {
      const width = Math.min(310, innerWidth - 24)
      setPosition({
        width: `${width}px`,
        left: `${Math.max(12, Math.min(box.right - width, innerWidth - 322))}px`,
        bottom: `${innerHeight - box.top + 8}px`,
      })
    }
    setSearch('')
    setOpenFor(chatKey)
  }

  const chooseModel = (option: ModelOption) => {
    if (disabled) return
    close(true)
    const reasoning = hasReasoning(option.descriptor)
    const previous = reasoning ? selection?.reasoningEffort : undefined
    const allowedOptions = option.descriptor?.capabilities?.reasoningOptions
    const keepEffort = previous !== undefined && (allowedOptions === undefined || allowedOptions.includes(previous))
    props.onChoose({
      provider: option.provider.id,
      model: option.model,
      ...(keepEffort && previous !== undefined ? { reasoningEffort: previous } : {}),
    })
  }

  const changeEffort = (next: string) => {
    if (!selection) return
    const effort = reasoningOptions.find(option => option === next)
    if (!effort) return
    props.onChoose(selectionWithEffort(selection, effort === 'default' ? undefined : effort))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown' && event.target === trigger.current && !open) {
      event.preventDefault()
      show()
      return
    }

    if (!open || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return

    if (event.target instanceof HTMLInputElement && event.target.type === 'search') {
      if (event.key !== 'ArrowDown') return
      event.preventDefault()
      options.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
      return
    }

    const inTabs = !!tabs.current?.contains(document.activeElement)
    const list = (inTabs ? tabs.current : options.current)?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    const items = [...(list ?? [])]
    const current = document.activeElement
    if (!(current instanceof HTMLButtonElement)) return

    const index = items.indexOf(current)
    if (index < 0) return

    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (index + (event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1) + items.length) % items.length
    if (inTabs) items[next]?.click()
    else items[next]?.focus()
  }

  return (
    <div className="model-picker" ref={node} onKeyDown={onKeyDown}>
      <select
        hidden
        aria-label={modelPickerText.selected}
        value={value}
        disabled={disabled}
        onChange={event => {
          if (event.target.value === '__settings') props.onManage()
        }}
      >
        <option value="">{modelPickerText.choose}</option>
        {/* The options show with the choice of an open chat, never before it. */}
        {(props.chatId ? providers : []).map(provider => (
          <optgroup key={provider.id} label={provider.displayName}>
            {provider.models.map(model => (
              <option key={model} value={optionValue(provider.id, model)}>
                {model}
              </option>
            ))}
          </optgroup>
        ))}
        <option value="__settings">{modelPickerText.manageOption}</option>
      </select>
      <button
        ref={trigger}
        type="button"
        aria-label={modelPickerText.choose}
        aria-haspopup="dialog"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls="model-popover"
        disabled={disabled}
        onClick={() => (open ? close(true) : show())}
      >
        {selectedModel ??
          (providers.some(provider => provider.models.length) ? modelPickerText.choose : modelPickerText.none)}
        <ChevronUp size={12} strokeWidth={1.75} aria-hidden className="ml-1 shrink-0" />
      </button>
      {selection && selectedModel && hasReasoning(selectedDescriptor) && (
        <select
          aria-label={modelPickerText.reasoningEffort}
          value={selection.reasoningEffort ?? 'default'}
          disabled={disabled}
          className="ml-1 h-6 rounded-sm border border-border bg-card px-1.5 text-xs text-muted-foreground"
          onChange={event => changeEffort(event.target.value)}
        >
          {reasoningOptions.map(effort => (
            <option key={effort} value={effort}>
              {modelPickerText.reasoningEfforts[effort]}
            </option>
          ))}
        </select>
      )}
      <div
        id="model-popover"
        className="model-popover"
        role="dialog"
        aria-label={modelPickerText.panel}
        hidden={!open}
        style={position}
      >
        <div className="border-b border-border p-2.5">
          <input
            type="search"
            aria-label={modelPickerText.search}
            placeholder={modelPickerText.search}
            value={search}
            className="w-full rounded-sm border border-border bg-card px-2 py-1 text-sm text-foreground"
            onChange={event => setSearch(event.target.value)}
          />
        </div>
        <header>
          <div ref={tabs} className="model-tabs" role="tablist" aria-label={modelPickerText.providers}>
            {providers.map(provider => (
              <button
                key={provider.id}
                id={`model-tab-${provider.id}`}
                type="button"
                role="tab"
                aria-controls="model-options"
                aria-selected={provider.id === active ? 'true' : 'false'}
                tabIndex={provider.id === active ? 0 : -1}
                onClick={() => {
                  setTab(provider.id)
                  setSearch('')
                }}
              >
                {provider.displayName}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={modelPickerText.add}
            title={modelPickerText.add}
            onClick={() => {
              close(false)
              props.onAdd()
            }}
          >
            <Plus size={18} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="model-manage"
            aria-label={modelPickerText.manage}
            title={modelPickerText.manage}
            onClick={() => {
              close(false)
              props.onManage()
            }}
          >
            <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden />
          </button>
        </header>
        {unavailableProviders.length > 0 && (
          <div className="flex flex-col gap-1 px-2.5 py-2">
            {unavailableProviders.map(provider => (
              <div
                key={provider.id}
                className="flex items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground"
                role="note"
              >
                <TriangleAlert size={12} strokeWidth={1.75} aria-hidden className="shrink-0" />
                <span className="min-w-0 flex-1">
                  {provider.displayName}: {modelPickerText.keyUnavailable}
                </span>
                <Button
                  type="button"
                  variant="link"
                  size="compact"
                  onClick={() => {
                    close(false)
                    props.onManage()
                  }}
                >
                  {modelPickerText.fixKey}
                </Button>
              </div>
            ))}
          </div>
        )}
        <p className="model-note" hidden={!props.running}>
          {modelPickerText.running}
        </p>
        <div
          ref={options}
          id="model-options"
          className="model-options"
          role="tabpanel"
          aria-labelledby={`model-tab-${active}`}
        >
          {results.map(option => (
            <button
              key={`${option.provider.id}:${option.model}`}
              type="button"
              disabled={disabled}
              aria-pressed={optionValue(option.provider.id, option.model) === value ? 'true' : 'false'}
              title={option.model}
              onClick={() => chooseModel(option)}
            >
              <span className="flex flex-col items-start gap-0.5">
                <span>{option.model}</span>
                {option.descriptor?.label && option.descriptor.label !== option.model && (
                  <span className="text-xs text-muted-foreground">{option.descriptor.label}</span>
                )}
                {searching && <span className="text-xs text-muted-foreground">{option.provider.displayName}</span>}
                <CapabilityPills capabilities={option.descriptor?.capabilities} />
              </span>
            </button>
          ))}
          {!results.length && (
            <p>
              {searching
                ? modelPickerText.noMatches
                : providers.length
                  ? modelPickerText.noModelForProvider
                  : modelPickerText.noProvider}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
