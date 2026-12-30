import type { ModelCapabilities, ProviderProtocol, ReasoningEffort } from '@deckagent/host-contracts'

type ResolvedModelCapabilities = Required<
  Pick<ModelCapabilities, 'contextWindow' | 'maxOutputTokens' | 'supportsVision' | 'supportsReasoning'>
> &
  Pick<ModelCapabilities, 'reasoningOptions' | 'costTier'>

const anthropicReasoning: readonly ReasoningEffort[] = ['default', 'off', 'low', 'medium', 'high', 'xhigh']
const openaiReasoning: readonly ReasoningEffort[] = ['default', 'low', 'medium', 'high']
const geminiReasoning: readonly ReasoningEffort[] = ['default', 'off', 'low', 'medium', 'high']
const deepseekReasoning: readonly ReasoningEffort[] = ['default', 'low', 'medium', 'high']

const fallbackCapabilities: ResolvedModelCapabilities = {
  contextWindow: 128_000,
  maxOutputTokens: 16_384,
  supportsVision: false,
  supportsReasoning: false,
}

function anthropicTier(model: string): 'low' | 'medium' | 'high' {
  if (model.includes('haiku')) return 'low'
  if (model.includes('opus')) return 'high'
  return 'medium'
}

function anthropic(model: string, maxOutputTokens: number, reasoning: boolean): ResolvedModelCapabilities {
  return {
    contextWindow: 200_000,
    maxOutputTokens,
    supportsVision: true,
    supportsReasoning: reasoning,
    ...(reasoning ? { reasoningOptions: anthropicReasoning } : {}),
    costTier: anthropicTier(model),
  }
}

function vendoredCapabilities(modelId: string): ResolvedModelCapabilities {
  const model = modelId.toLowerCase()

  if (model.includes('claude-3-5-')) return anthropic(model, 8_192, false)
  if (model.includes('claude-3-7-')) return anthropic(model, 64_000, true)
  if (model.includes('claude-sonnet-4') || model.includes('claude-opus-4') || model.includes('claude-haiku-4'))
    return anthropic(model, 64_000, true)

  if (model.includes('gpt-5'))
    return {
      contextWindow: 400_000,
      maxOutputTokens: 64_000,
      supportsVision: true,
      supportsReasoning: true,
      reasoningOptions: openaiReasoning,
    }
  if (model.includes('o1') || model.includes('o3') || model.includes('o4-mini'))
    return {
      contextWindow: 200_000,
      maxOutputTokens: 100_000,
      supportsVision: true,
      supportsReasoning: true,
      reasoningOptions: openaiReasoning,
    }
  if (model.includes('gpt-4.1'))
    return {
      contextWindow: 1_000_000,
      maxOutputTokens: 32_768,
      supportsVision: true,
      supportsReasoning: false,
    }
  if (model.includes('gpt-4o'))
    return {
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      supportsVision: true,
      supportsReasoning: false,
    }

  if (model.includes('gemini-2.5') || model.includes('gemini-3'))
    return {
      contextWindow: 1_000_000,
      maxOutputTokens: 65_536,
      supportsVision: true,
      supportsReasoning: true,
      reasoningOptions: geminiReasoning,
    }
  if (model.includes('gemini-2.0'))
    return {
      contextWindow: 1_000_000,
      maxOutputTokens: 65_536,
      supportsVision: true,
      supportsReasoning: false,
    }

  if (model.includes('deepseek-reasoner') || model.includes('deepseek-r1') || model.includes('deepseek-v4'))
    return {
      contextWindow: 128_000,
      maxOutputTokens: 64_000,
      supportsVision: false,
      supportsReasoning: true,
      reasoningOptions: deepseekReasoning,
    }
  if (model.includes('deepseek-chat') || model.includes('deepseek-v3'))
    return {
      contextWindow: 128_000,
      maxOutputTokens: 32_768,
      supportsVision: false,
      supportsReasoning: false,
    }

  return fallbackCapabilities
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

export function resolveModelCapabilities(
  _protocol: ProviderProtocol,
  modelId: string,
  discovered: Partial<ModelCapabilities> = {},
): ResolvedModelCapabilities {
  const base = vendoredCapabilities(modelId)
  const supportsReasoning =
    typeof discovered.supportsReasoning === 'boolean' ? discovered.supportsReasoning : base.supportsReasoning
  const reasoningOptions = supportsReasoning ? (discovered.reasoningOptions ?? base.reasoningOptions) : undefined
  const costTier = discovered.costTier ?? base.costTier
  return {
    contextWindow: positiveNumber(discovered.contextWindow) ?? base.contextWindow,
    maxOutputTokens: positiveNumber(discovered.maxOutputTokens) ?? base.maxOutputTokens,
    supportsVision: typeof discovered.supportsVision === 'boolean' ? discovered.supportsVision : base.supportsVision,
    supportsReasoning,
    ...(reasoningOptions !== undefined ? { reasoningOptions } : {}),
    ...(costTier !== undefined ? { costTier } : {}),
  }
}
