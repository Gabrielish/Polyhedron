import type { AiProviderId } from '../preload/api-types'

// Delimiter-anchored tokens for non-text / non-chat-translation model families
// across Gemini, OpenAI, Anthropic, Grok, DeepSeek, and OpenRouter.
const NON_TEXT_MODEL_RE =
  /(?:^|[-/:_.])(?:nano-banana|gemini-omni|imagen\d*|veo\d*|lyria\d*|genie\d*|dall-e\d*|sora\d*|imagine|images?|videos?|audio|voice|speech|music|tts|stt|whisper|transcribe|diarize|realtime|live|duplex|embed|embeddings?|rerank|moderation|aqa|babbage|davinci|curie|ada|computer-use|robotics|deep-research|search-preview|search-api|codex|flux|midjourney|stable-diffusion|sdxl|ideogram|recraft|seedream|seedance|riverflow|kling|runway|luma|pika|hailuo)(?:$|[-/:_.])/i

const OPENAI_NON_CHAT_RE = /(?:^|[-/:_.])instruct(?:$|[-/:_.])/i

export function isUsefulChatModel(providerId: AiProviderId, id: string): boolean {
  const normalized = id.trim()
  if (!normalized || NON_TEXT_MODEL_RE.test(normalized)) return false
  if (providerId === 'gemini') return /^(?:gemini|gemma)-/i.test(normalized)
  if (providerId === 'openai') {
    return /^(?:gpt-|o[1-9]|chatgpt-)/i.test(normalized) && !OPENAI_NON_CHAT_RE.test(normalized)
  }
  if (providerId === 'anthropic') return /^claude-/i.test(normalized)
  if (providerId === 'grok') return /^grok-/i.test(normalized)
  if (providerId === 'deepseek') return /^deepseek-/i.test(normalized)
  return true
}
