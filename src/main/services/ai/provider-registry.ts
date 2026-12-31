import type { AiProviderId, ConfigKey } from '../../../preload/api-types'
import { isUsefulChatModel } from '../../../shared/ai-model-filter'
import type { AiProvider } from './ai-provider'
import { AnthropicProvider } from './anthropic.provider'
import { OpenAICompatibleProvider } from './openai-compatible.provider'

interface ProviderConfig {
  label: string
  keyConfigName: ConfigKey
  modelConfigName: ConfigKey
  defaultModel: string
  // Present for OpenAI-compatible providers; absent for the Anthropic adapter.
  baseUrl?: string
}

// Base URLs: OpenAI, Gemini (OpenAI-compat endpoint), Grok, DeepSeek and OpenRouter
// all speak the chat-completions shape; Anthropic uses its own Messages adapter.
export const PROVIDER_CONFIG: Record<AiProviderId, ProviderConfig> = {
  openai: {
    label: 'OpenAI',
    keyConfigName: 'openai_key',
    modelConfigName: 'openai_model',
    defaultModel: 'gpt-6-luna',
    baseUrl: 'https://api.openai.com/v1'
  },
  gemini: {
    label: 'Google Gemini',
    keyConfigName: 'gemini_key',
    modelConfigName: 'gemini_model',
    defaultModel: 'gemini-3.8-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai'
  },
  grok: {
    label: 'xAI Grok',
    keyConfigName: 'grok_key',
    modelConfigName: 'grok_model',
    defaultModel: 'grok-4.7',
    baseUrl: 'https://api.x.ai/v1'
  },
  anthropic: {
    label: 'Anthropic',
    keyConfigName: 'anthropic_key',
    modelConfigName: 'anthropic_model',
    defaultModel: 'claude-sonnet-5-6'
  },
  deepseek: {
    label: 'DeepSeek',
    keyConfigName: 'deepseek_key',
    modelConfigName: 'deepseek_model',
    defaultModel: 'deepseek-flash',
    baseUrl: 'https://api.deepseek.com/v1'
  },
  openrouter: {
    label: 'OpenRouter',
    keyConfigName: 'openrouter_key',
    modelConfigName: 'openrouter_model',
    defaultModel: 'google/gemini-3.8-flash',
    baseUrl: 'https://openrouter.ai/api/v1'
  }
}

export function isAiProvider(value: string): value is AiProviderId {
  return value in PROVIDER_CONFIG
}

export function createAiProvider(id: AiProviderId, apiKey: string): AiProvider {
  const config = PROVIDER_CONFIG[id]
  if (config.baseUrl) {
    return new OpenAICompatibleProvider(id, config.baseUrl, apiKey, config.label)
  }
  return new AnthropicProvider(apiKey)
}

interface ListedModelEntry {
  id?: string
  name?: string
  architecture?: {
    output_modalities?: string[]
  }
}

function hasOnlyTextOutput(entry: ListedModelEntry): boolean {
  const outputs = entry.architecture?.output_modalities
  if (!Array.isArray(outputs) || outputs.length === 0) return true
  const lower = outputs.map((m) => String(m).toLowerCase())
  if (!lower.includes('text')) return false
  return !lower.some((m) => m === 'image' || m === 'video' || m === 'audio')
}

export async function listProviderModels(id: AiProviderId, apiKey: string): Promise<string[]> {
  const config = PROVIDER_CONFIG[id]
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)

  try {
    const url = config.baseUrl ? `${config.baseUrl}/models` : 'https://api.anthropic.com/v1/models'
    const headers: Record<string, string> = config.baseUrl
      ? {
          Authorization: `Bearer ${apiKey}`,
          ...(id === 'openrouter'
            ? {
                'HTTP-Referer': 'https://gabrielish.github.io/Polyhedron/',
                'X-Title': 'Polyhedron'
              }
            : {})
        }
      : {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        }

    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) {
      const detail = await response.text().catch(() => response.statusText)
      throw new Error(`${config.label} API error ${response.status}: ${detail}`)
    }

    const payload = (await response.json()) as {
      data?: ListedModelEntry[]
      models?: ListedModelEntry[]
    }
    const rawEntries = [...(payload.data ?? []), ...(payload.models ?? [])]

    const cleaned = new Set<string>()
    for (const entry of rawEntries) {
      if (!hasOnlyTextOutput(entry)) continue
      const raw = entry.id ?? entry.name ?? ''
      const normalized = raw.replace(/^models\//i, '').trim()
      if (isUsefulChatModel(id, normalized)) cleaned.add(normalized)
    }

    return [...cleaned].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  } finally {
    clearTimeout(timeout)
  }
}
