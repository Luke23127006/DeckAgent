import { randomUUID } from 'node:crypto'
import type { ProviderProtocol, ReasoningEffort } from '@deckagent/host-contracts'
import type { ProviderRunSettings } from '../../runs/ports.ts'

/** Only SDK packages bundled with the pinned CLI. A user-given ID never becomes a package or native provider name. */
const packages: Readonly<Record<ProviderProtocol, string>> = {
  'chat-completions': '@ai-sdk/openai-compatible',
  responses: '@ai-sdk/openai',
  'anthropic-messages': '@ai-sdk/anthropic',
  gemini: '@ai-sdk/google',
  azure: '@ai-sdk/azure',
}

function isBundledProtocol(protocol: ProviderProtocol): boolean {
  return Object.hasOwn(packages, protocol)
}

/** The single provider and model the run may use: `deckagent/selected`. */
export const selector = 'deckagent/selected'
/** Utility model provider block for a different endpoint: `deckagent_small/small`. */
export const smallSelector = 'deckagent_small/small'
/** Environment variable that carries the key into the run; the configuration only refers to it. */
export const keyVariable = 'DECKAGENT_PROVIDER_KEY'
/** Environment variable that carries the utility provider key when it differs from the main provider. */
export const smallKeyVariable = 'DECKAGENT_SMALL_PROVIDER_KEY'
/**
 * Placeholder replaced after encoding with `{env:DECKAGENT_PROVIDER_KEY}`. Random per process, so no value a user
 * gives (such as a model ID) can equal it and be turned into the key reference.
 */
export const keyPlaceholder = `__DECKAGENT_KEY_${randomUUID().replaceAll('-', '')}__`
/** Placeholder replaced after encoding with `{env:DECKAGENT_SMALL_PROVIDER_KEY}`. */
export const keyPlaceholderSmall = `__DECKAGENT_SMALL_KEY_${randomUUID().replaceAll('-', '')}__`

export class UnsupportedProviderError extends Error {
  constructor() {
    super('The selected provider settings are not supported by the pinned OpenCode runtime')
    this.name = 'UnsupportedProviderError'
  }
}

type ActiveReasoningEffort = Exclude<ReasoningEffort, 'default' | 'off'>

const anthropicBudgets: Readonly<Record<ActiveReasoningEffort, number>> = {
  minimal: 2048,
  low: 4096,
  medium: 10240,
  high: 24576,
  xhigh: 32768,
}

const geminiBudgets: Readonly<Record<ActiveReasoningEffort, number>> = {
  minimal: 1024,
  low: 4096,
  medium: 10240,
  high: 24576,
  xhigh: 32768,
}

const reasoningOptionsByProtocol: Readonly<
  Partial<Record<ProviderProtocol, (effort: ActiveReasoningEffort) => Readonly<Record<string, unknown>>>>
> = {
  'anthropic-messages': effort => ({ thinking: { type: 'enabled', budgetTokens: anthropicBudgets[effort] } }),
  responses: effort => ({ store: false, reasoningEffort: effort }),
  azure: effort => ({ reasoningEffort: effort }),
  'chat-completions': effort => ({ reasoningEffort: effort }),
  gemini: effort => ({ thinkingConfig: { thinkingBudget: geminiBudgets[effort] } }),
}

const defaultContextWindow = 128_000
const defaultMaxOutputTokens = 16_384

function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

function activeReasoningEffort(effort: ReasoningEffort | undefined): ActiveReasoningEffort | undefined {
  return effort !== undefined && effort !== 'default' && effort !== 'off' ? effort : undefined
}

/** The provider key of one run, from the discriminated auth seam or the legacy direct field. */
export function providerKey(settings: ProviderRunSettings): string | undefined {
  return settings.auth?.kind === 'api-key' ? settings.auth.key : settings.key
}

function checkedKey(settings: ProviderRunSettings): string | undefined {
  if (!isBundledProtocol(settings.protocol) || !settings.model.trim()) throw new UnsupportedProviderError()
  const key = providerKey(settings)
  // Without a key the SDKs of these protocols refuse to send; a custom API without a key uses Chat Completions.
  if (!key && settings.protocol !== 'chat-completions') throw new UnsupportedProviderError()
  return key
}

/** One model entry of a provider block, with resolved limits, reasoning effort and modalities. */
export function providerModel(settings: ProviderRunSettings, modelKey: string) {
  checkedKey(settings)
  const protocol = settings.protocol
  const contextWindow = positive(settings.capabilities?.contextWindow, defaultContextWindow)
  const maxOutputTokens = positive(settings.capabilities?.maxOutputTokens, defaultMaxOutputTokens)
  const reasoningEnabled = (settings.capabilities?.supportsReasoning ?? false) && settings.reasoningEffort !== 'off'
  const effort = activeReasoningEffort(settings.reasoningEffort)
  const supportsVision = settings.capabilities?.supportsVision ?? true
  const options = reasoningEnabled && effort ? (reasoningOptionsByProtocol[protocol]?.(effort) ?? {}) : {}

  return {
    [modelKey]: {
      id: settings.model,
      name: settings.model,
      tool_call: true,
      modalities: { input: supportsVision ? ['text', 'image'] : ['text'], output: ['text'] },
      temperature: !reasoningEnabled,
      reasoning: reasoningEnabled,
      limit: { context: contextWindow, output: maxOutputTokens },
      options: {
        ...(protocol === 'responses' ? { store: false } : {}),
        ...options,
      },
    },
  }
}

export interface ProviderBlockOptions {
  readonly modelKey: string
  readonly apiKeyPlaceholder: string
  readonly displayName: string
}

/** One OpenCode provider block with its single model. */
export function providerBlock(settings: ProviderRunSettings, options: ProviderBlockOptions) {
  const key = checkedKey(settings)
  const protocol = settings.protocol
  return {
    npm: packages[protocol],
    name: options.displayName,
    env: [],
    whitelist: [options.modelKey],
    options: {
      baseURL: settings.baseUrl.replace(/\/+$/, ''),
      ...(key ? { apiKey: options.apiKeyPlaceholder } : {}),
      ...(protocol === 'azure' && settings.apiVersion ? { apiVersion: settings.apiVersion } : {}),
      timeout: 300000,
      setCacheKey: false,
    },
    models: providerModel(settings, options.modelKey),
  }
}

/**
 * Maps the frozen settings of one request to an OpenCode provider block. An unsupported combination is refused,
 * never replaced by another provider or model.
 */
export function providerConfiguration(settings: ProviderRunSettings) {
  return {
    deckagent: providerBlock(settings, {
      modelKey: 'selected',
      apiKeyPlaceholder: keyPlaceholder,
      displayName: 'DeckAgent selected provider',
    }),
  }
}
