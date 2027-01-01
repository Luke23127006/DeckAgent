import type {
  ModelCapabilities,
  ModelDescriptor,
  ModelSelection,
  ProviderSettings,
  ReasoningEffort,
  RuntimeStatusView,
  WebSettings,
} from '@deckagent/host-contracts'
import { QueryClientContext } from '@tanstack/react-query'
import type { CSSProperties, KeyboardEvent } from 'react'
import { useContext, useEffect, useRef, useState } from 'react'
import { modelPickerText } from '../text.ts'
import { ChevronUp, Plus, SlidersHorizontal, Star, TriangleAlert } from 'lucide-react'
import { usePreferences, usePreferencesMutation } from '../hooks/use-preferences.ts'
import { Button } from './ui/button.tsx'

const defaultReasoningOptions: readonly ReasoningEffort[] = ['default', 'low', 'medium', 'high']

function normalizedRuntimeId(runtimeId: string | undefined): string | undefined {
  return runtimeId === 'opencode' ? undefined : runtimeId
}

function optionValue(runtimeId: string | undefined, provider: string, model: string): string {
  const normalized = normalizedRuntimeId(runtimeId)
  return JSON.stringify({
    ...(normalized === undefined ? {} : { runtimeId: normalized }),
    provider,
    model,
  })
}

function selectionValue(selection: ModelSelection | undefined): string {
  if (!selection) return ''
  return optionValue(selection.runtimeId, selection.provider, selection.model)
}

function descriptorFor(provider: ProviderSettings | undefined, model: string | undefined): ModelDescriptor | undefined {
  if (!provider || !model) return undefined
  return provider.modelDescriptors?.find(item => item.id === model)
}

function runtimeDescriptorFor(
  runtime: RuntimeStatusView | undefined,
  model: string | undefined,
): ModelDescriptor | undefined {
  if (!runtime || !model) return undefined
  return runtime.models?.find(item => item.id === model)
}

function hasReasoning(descriptor: ModelDescriptor | undefined): boolean {
  return descriptor?.capabilities?.supportsReasoning === true
}

function sameModel(
  left: { readonly runtimeId?: string; readonly provider: string; readonly model: string },
  right: { readonly runtimeId?: string; readonly provider: string; readonly model: string },
): boolean {
  return (
    (normalizedRuntimeId(left.runtimeId) ?? left.provider) ===
      (normalizedRuntimeId(right.runtimeId) ?? right.provider) && left.model === right.model
  )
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
  readonly runtimeId: string | undefined
  readonly providerId: string
  readonly providerName: string
  readonly subscription: boolean
  readonly model: string
  readonly descriptor: ModelDescriptor | undefined
  readonly favorite: boolean
  readonly disabled: boolean
}

type ModelPickerProps = {
  readonly settings: WebSettings
  readonly selection: ModelSelection | undefined
  readonly disabled: boolean
  readonly running: boolean
  readonly chatId: string | undefined
  readonly onChoose: (selection: ModelSelection) => void
  readonly onManage: () => void
  /** Opens the settings at a new provider. */
  readonly onAdd: () => void
}

interface ModelPickerViewProps extends ModelPickerProps {
  readonly favorites: readonly ModelSelection[]
  readonly onToggleFavorite: ((option: ModelOption) => void) | undefined
  readonly favoritePending: boolean
}

function cliRuntimes(settings: WebSettings): readonly RuntimeStatusView[] {
  return (settings.runtimes ?? []).filter(runtime => runtime.kind === 'cli-subscription')
}

function providerOptions(
  providers: readonly ProviderSettings[],
  favorites: readonly ModelSelection[],
): readonly ModelOption[] {
  return providers.flatMap(provider =>
    provider.models.map(model => ({
      runtimeId: undefined,
      providerId: provider.id,
      providerName: provider.displayName,
      subscription: false,
      model,
      descriptor: descriptorFor(provider, model),
      favorite: favorites.some(
        item =>
          normalizedRuntimeId(item.runtimeId) === undefined && item.provider === provider.id && item.model === model,
      ),
      disabled: false,
    })),
  )
}

function runtimeOptions(settings: WebSettings, favorites: readonly ModelSelection[]): readonly ModelOption[] {
  return cliRuntimes(settings).flatMap(runtime => {
    const unavailable = !runtime.available || runtime.authStatus === 'missing'
    return (runtime.models ?? []).map(model => ({
      runtimeId: runtime.id,
      providerId: runtime.id,
      providerName: runtime.label,
      subscription: true,
      model: model.id,
      descriptor: model,
      favorite: favorites.some(
        item => (normalizedRuntimeId(item.runtimeId) ?? item.provider) === runtime.id && item.model === model.id,
      ),
      disabled: unavailable,
    }))
  })
}

function matchesSearch(option: ModelOption, query: string): boolean {
  if (!query) return true
  return (
    option.model.toLowerCase().includes(query) ||
    option.descriptor?.label?.toLowerCase().includes(query) === true ||
    option.providerName.toLowerCase().includes(query)
  )
}

function favoriteOptions(
  favorites: readonly ModelSelection[],
  allOptions: readonly ModelOption[],
): readonly ModelOption[] {
  const result: ModelOption[] = []
  for (const favorite of favorites) {
    const option = allOptions.find(
      item =>
        !item.disabled &&
        (item.runtimeId ?? item.providerId) === (normalizedRuntimeId(favorite.runtimeId) ?? favorite.provider) &&
        item.model === favorite.model,
    )
    if (
      option &&
      !result.some(
        item =>
          (item.runtimeId ?? item.providerId) === (option.runtimeId ?? option.providerId) &&
          item.model === option.model,
      )
    )
      result.push(option)
  }
  return result
}

/**
 * The provider and model popover of the composer. The hidden `select` keeps the saved choice of the chat. A choice
 * saves the model of the chat and never sends a request. Favorites are saved through the preferences mutation.
 */
export function ModelPicker(props: ModelPickerProps) {
  const client = useContext(QueryClientContext)
  if (!client) return <ModelPickerView {...props} favorites={[]} onToggleFavorite={undefined} favoritePending={false} />
  return <ConnectedModelPicker {...props} />
}

function ConnectedModelPicker(props: ModelPickerProps) {
  const preferences = usePreferences()
  const mutation = usePreferencesMutation()
  const favorites = preferences.data?.favoriteModels ?? []

  function toggleFavorite(option: ModelOption) {
    if (!preferences.data) return
    const selection: ModelSelection = {
      ...(option.runtimeId === undefined ? {} : { runtimeId: option.runtimeId }),
      provider: option.providerId,
      model: option.model,
    }
    const exists = favorites.some(item => sameModel(item, selection))
    const next = exists
      ? favorites.filter(item => !sameModel(item, selection))
      : favorites.length >= 50
        ? favorites
        : [...favorites, selection]
    mutation.mutate({ change: { favoriteModels: next }, version: preferences.data.version })
  }

  return (
    <ModelPickerView
      {...props}
      favorites={favorites}
      favoritePending={mutation.isPending || !preferences.data}
      onToggleFavorite={toggleFavorite}
    />
  )
}

function ModelPickerView(props: ModelPickerViewProps) {
  const { settings, selection, disabled, favorites } = props
  const providers = settings.providers
  const runtimes = cliRuntimes(settings)
  const value = selectionValue(selection)
  // The popover belongs to the chat that was open when it opened; another chat closes it.
  const [openFor, setOpenFor] = useState<string | false>(false)
  const chatKey = props.chatId ?? ''
  const open = openFor === chatKey
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState<CSSProperties>({})
  const node = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLDivElement>(null)
  const selectedProvider = providers.find(provider =>
    provider.models.some(model => optionValue(undefined, provider.id, model) === value),
  )
  const selectedRuntime = runtimes.find(runtime =>
    (runtime.models ?? []).some(model => optionValue(runtime.id, runtime.id, model.id) === value),
  )
  const selectedModel = selection?.model
  const selectedDescriptor =
    descriptorFor(selectedProvider, selectedModel) ?? runtimeDescriptorFor(selectedRuntime, selectedModel)
  const query = search.trim().toLowerCase()
  const searching = query.length > 0
  const reasoningOptions = [
    ...new Set(
      selectedDescriptor?.capabilities?.reasoningOptions?.length
        ? selectedDescriptor.capabilities.reasoningOptions
        : defaultReasoningOptions,
    ),
  ]
  const allOptions = [...runtimeOptions(settings, favorites), ...providerOptions(providers, favorites)]
  const favoritesSelectable = favoriteOptions(favorites, allOptions)
  const favoriteKeys = new Set(
    favoritesSelectable.map(item => `${item.runtimeId ?? item.providerId}\u0000${item.model}`),
  )
  const notFavorite = (option: ModelOption) =>
    !favoriteKeys.has(`${option.runtimeId ?? option.providerId}\u0000${option.model}`)
  const visible = allOptions.filter(option => matchesSearch(option, query))
  const visibleFavorites = favoritesSelectable.filter(option => matchesSearch(option, query))
  const visibleRuntimeOptions = visible.filter(option => option.subscription && notFavorite(option))
  const visibleProviderOptions = visible.filter(option => !option.subscription && notFavorite(option))
  const favoriteOnlyVisible = visibleFavorites
  const unavailableProviders = providers.filter(provider => provider.hasKey && !provider.keyAvailable)
  const noResults =
    visibleFavorites.length === 0 && visibleRuntimeOptions.length === 0 && visibleProviderOptions.length === 0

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
    if (disabled || option.disabled) return
    close(true)
    const reasoning = hasReasoning(option.descriptor)
    const previous = reasoning ? selection?.reasoningEffort : undefined
    const allowedOptions = option.descriptor?.capabilities?.reasoningOptions
    const keepEffort = previous !== undefined && (allowedOptions === undefined || allowedOptions.includes(previous))
    props.onChoose({
      ...(option.runtimeId === undefined ? {} : { runtimeId: option.runtimeId }),
      provider: option.providerId,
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

    const list = options.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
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
    items[next]?.focus()
  }

  const optionRow = (option: ModelOption, key: string) => {
    const selected =
      (option.runtimeId === undefined
        ? optionValue(undefined, option.providerId, option.model)
        : optionValue(option.runtimeId, option.providerId, option.model)) === value
    const favorite = option.favorite
    return (
      <div key={key} className="flex items-center gap-1 pr-1">
        <Button
          type="button"
          variant="ghost"
          disabled={disabled || option.disabled}
          aria-pressed={selected ? 'true' : 'false'}
          title={option.model}
          className="min-w-0 flex-1 justify-start rounded-sm px-2 py-1.5 text-left text-sm font-normal whitespace-normal"
          onClick={() => chooseModel(option)}
        >
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="flex flex-wrap items-center gap-1">
              <span>{option.model}</span>
              {option.subscription && (
                <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  {modelPickerText.subscription}
                </span>
              )}
            </span>
            {option.descriptor?.label && option.descriptor.label !== option.model && (
              <span className="text-xs text-muted-foreground">{option.descriptor.label}</span>
            )}
            {searching && <span className="text-xs text-muted-foreground">{option.providerName}</span>}
            <CapabilityPills capabilities={option.descriptor?.capabilities} />
          </span>
        </Button>
        {props.onToggleFavorite && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              favorite ? modelPickerText.removeFavorite(option.model) : modelPickerText.addFavorite(option.model)
            }
            aria-pressed={favorite ? 'true' : 'false'}
            title={favorite ? modelPickerText.removeFavorite(option.model) : modelPickerText.addFavorite(option.model)}
            disabled={props.favoritePending}
            onClick={() => props.onToggleFavorite?.(option)}
          >
            <Star
              size={14}
              strokeWidth={1.75}
              aria-hidden
              className={favorite ? 'fill-current text-accent-foreground' : 'text-muted-foreground'}
            />
          </Button>
        )}
      </div>
    )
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
              <option key={model} value={optionValue(undefined, provider.id, model)}>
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
          (providers.some(provider => provider.models.length) ||
          runtimes.some(runtime => (runtime.models?.length ?? 0) > 0)
            ? modelPickerText.choose
            : modelPickerText.none)}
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
          <div className="flex-1" />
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
          role="region"
          aria-label={modelPickerText.providers}
        >
          {visibleFavorites.length > 0 && (
            <section aria-label={modelPickerText.favorites} className="grid gap-0.5">
              <p className="m-0 px-2 py-1 text-xs font-semibold text-muted-foreground">{modelPickerText.favorites}</p>
              {favoriteOnlyVisible.map(option =>
                optionRow(option, `favorite:${option.runtimeId ?? option.providerId}:${option.model}`),
              )}
            </section>
          )}
          {runtimes.length > 0 && (
            <section aria-label={modelPickerText.subscriptionRuntimes} className="grid gap-0.5">
              <p className="m-0 px-2 py-1 text-xs font-semibold text-muted-foreground">
                {modelPickerText.subscriptionRuntimes}
              </p>
              {runtimes.map(runtime => {
                const runtimeVisible = visibleRuntimeOptions.filter(option => option.runtimeId === runtime.id)
                const allRuntimeVisible = runtimeVisible
                const runtimeWarning =
                  runtime.authStatus === 'missing'
                    ? modelPickerText.signInRequired
                    : !runtime.available
                      ? modelPickerText.notInstalled
                      : undefined
                if (searching && allRuntimeVisible.length === 0 && !runtimeWarning) return null
                return (
                  <div key={runtime.id} className="grid gap-0.5" data-runtime-group={runtime.id}>
                    <div className="flex flex-wrap items-center justify-between gap-1 px-2">
                      <span className="text-xs font-medium">{runtime.label}</span>
                      {runtimeWarning && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="note">
                          <TriangleAlert size={12} strokeWidth={1.75} aria-hidden />
                          {runtimeWarning}
                          <Button
                            type="button"
                            variant="link"
                            size="compact"
                            onClick={() => {
                              close(false)
                              props.onManage()
                            }}
                          >
                            {modelPickerText.openSettings}
                          </Button>
                        </span>
                      )}
                    </div>
                    {allRuntimeVisible.map(option => optionRow(option, `runtime:${runtime.id}:${option.model}`))}
                  </div>
                )
              })}
            </section>
          )}
          {providers.length > 0 && (
            <section aria-label={modelPickerText.apiProviders} className="grid gap-0.5">
              <p className="m-0 px-2 py-1 text-xs font-semibold text-muted-foreground">
                {modelPickerText.apiProviders}
              </p>
              {providers.map(provider => {
                const providerVisible = visibleProviderOptions.filter(option => option.providerId === provider.id)
                if (searching && providerVisible.length === 0) return null
                return (
                  <div key={provider.id} className="grid gap-0.5" data-provider-group={provider.id}>
                    <p className="m-0 px-2 text-xs font-medium text-muted-foreground">{provider.displayName}</p>
                    {providerVisible.map(option => optionRow(option, `provider:${provider.id}:${option.model}`))}
                  </div>
                )
              })}
            </section>
          )}
          {noResults && (
            <p className="m-0 px-2 py-2 text-sm text-muted-foreground">
              {searching
                ? modelPickerText.noMatches
                : providers.length || runtimes.length
                  ? modelPickerText.noModelForProvider
                  : modelPickerText.noProvider}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
