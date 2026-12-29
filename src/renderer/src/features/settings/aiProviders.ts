import type { AiProviderId, ConfigKey } from '@/types'

export interface AiProviderMeta {
  id: AiProviderId
  name: string
  // Short label for compact spots like the per-row translate button (e.g. "Claude").
  short: string
  // Short monogram shown in the colored badge (matches design/ai.jsx).
  mark: string
  color: string
  models: string[]
  keyConfigKey: ConfigKey
  modelConfigKey: ConfigKey
  keyPlaceholder: string
}

export const AI_PROVIDERS: AiProviderMeta[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    short: 'GPT',
    mark: 'AI',
    color: '#10a37f',
    models: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
    keyConfigKey: 'openai_key',
    modelConfigKey: 'openai_model',
    keyPlaceholder: 'sk-...'
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    short: 'Claude',
    mark: 'AN',
    color: '#d97757',
    models: ['claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'],
    keyConfigKey: 'anthropic_key',
    modelConfigKey: 'anthropic_model',
    keyPlaceholder: 'sk-ant-...'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    short: 'Gemini',
    mark: 'GM',
    color: '#4285f4',
    models: [
      'gemini-4-carbon',
      'gemini-4-neon',
      'gemini-helium',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-pro-preview',
      'gemini-flash-latest'
    ],
    keyConfigKey: 'gemini_key',
    modelConfigKey: 'gemini_model',
    keyPlaceholder: 'AIza... / AQ...'
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    short: 'Grok',
    mark: 'GR',
    color: '#8b8b8b',
    models: [
      'grok-4.7',
      'grok-4.6',
      'grok-4.5',
      'grok-4.3',
      'grok-4.20-0309-reasoning',
      'grok-4.20-0309-non-reasoning'
    ],
    keyConfigKey: 'grok_key',
    modelConfigKey: 'grok_model',
    keyPlaceholder: 'xai-...'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    short: 'DeepSeek',
    mark: 'DS',
    color: '#4d6bfe',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    keyConfigKey: 'deepseek_key',
    modelConfigKey: 'deepseek_model',
    keyPlaceholder: 'sk-...'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    short: 'OpenRouter',
    mark: 'OR',
    color: '#6366f1',
    models: [
      'google/gemini-3.8-flash',
      'anthropic/claude-sonnet-5-6',
      'openai/gpt-6-luna',
      'deepseek/deepseek-flash',
      'x-ai/grok-4.7'
    ],
    keyConfigKey: 'openrouter_key',
    modelConfigKey: 'openrouter_model',
    keyPlaceholder: 'sk-or-...'
  }
]

export const AI_PROVIDER_IDS = AI_PROVIDERS.map((p) => p.id)
export const DEFAULT_AI_PROVIDER: AiProviderId = 'gemini'

export const DEFAULT_MODELS: Record<AiProviderId, string> = {
  openai: 'gpt-6-luna',
  anthropic: 'claude-sonnet-5-6',
  gemini: 'gemini-3.8-flash',
  grok: 'grok-4.7',
  deepseek: 'deepseek-flash',
  openrouter: 'google/gemini-3.8-flash'
}

export function isAiProvider(value: string | undefined | null): value is AiProviderId {
  return !!value && (AI_PROVIDER_IDS as string[]).includes(value)
}

export function getProviderMeta(id: AiProviderId): AiProviderMeta {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0]
}
