import type { ProviderTemplate } from '@deckagent/host-contracts'

/**
 * Built-in provider presets. IDs are stable across releases; base URLs can be overridden in Settings.
 * Keyless presets are local model services and do not need an API key.
 */
export const builtInProviders: readonly ProviderTemplate[] = [
  {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'responses',
    baseUrl: 'https://api.openai.com/v1',
    needs: ['key'],
  },
  {
    id: 'anthropic',
    displayName: 'Anthropic',
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    needs: ['key'],
  },
  {
    id: 'google',
    displayName: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needs: ['key'],
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    protocol: 'chat-completions',
    baseUrl: 'https://api.deepseek.com',
    needs: ['key'],
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    protocol: 'chat-completions',
    baseUrl: 'https://openrouter.ai/api/v1',
    needs: ['key'],
  },
  {
    id: 'azure',
    displayName: 'Azure OpenAI',
    protocol: 'azure',
    baseUrl: 'https://your-resource.openai.azure.com/openai',
    apiVersion: '2024-10-21',
    needs: ['key', 'baseUrl', 'apiVersion'],
  },
  {
    id: 'ollama',
    displayName: 'Ollama',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:11434/v1',
    needs: [],
    keyless: true,
  },
  {
    id: 'lmstudio',
    displayName: 'LM Studio',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:1234/v1',
    needs: [],
    keyless: true,
  },
  {
    id: 'vllm',
    displayName: 'vLLM',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:8000/v1',
    needs: [],
    keyless: true,
  },
  {
    id: 'xai',
    displayName: 'xAI',
    protocol: 'chat-completions',
    baseUrl: 'https://api.x.ai/v1',
    needs: ['key'],
  },
  {
    id: 'mistral',
    displayName: 'Mistral',
    protocol: 'chat-completions',
    baseUrl: 'https://api.mistral.ai/v1',
    needs: ['key'],
  },
  {
    id: 'groq',
    displayName: 'Groq',
    protocol: 'chat-completions',
    baseUrl: 'https://api.groq.com/openai/v1',
    needs: ['key'],
  },
]
