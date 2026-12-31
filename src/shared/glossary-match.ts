import type { AiGlossaryTerm } from '../preload/api-types'

export interface GlossarySourceTerm {
  source: string
  translation: string
}

interface PreparedTerm {
  source: string
  translation: string
  lowerNeedle: string
  length: number
  allowPluralS: boolean
  allowPluralEs: boolean
}

export interface CompiledGlossaryIndex {
  byFirstWord: Map<string, PreparedTerm[]>
  fallback: PreparedTerm[]
}

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u
const FIRST_WORD_RE = /^[\p{L}\p{N}_]+/u
const TEXT_WORDS_RE = /[\p{L}\p{N}_]+/gu
const XML_TAG_RE = /<[^>]+>/g

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && WORD_CHAR_RE.test(ch))
}

function stripXmlTags(text: string): string {
  return text.includes('<') ? text.replace(XML_TAG_RE, ' ') : text
}

function candidateLookupKeys(word: string): string[] {
  const keys = [word]
  if (word.length >= 5 && word.endsWith('s')) {
    keys.push(word.slice(0, -1))
  }
  if (word.length >= 6 && word.endsWith('es')) {
    keys.push(word.slice(0, -2))
  }
  return keys
}

export function compileGlossaryIndex(entries: readonly GlossarySourceTerm[]): CompiledGlossaryIndex {
  const byFirstWord = new Map<string, PreparedTerm[]>()
  const fallback: PreparedTerm[] = []

  const sorted = [...entries].sort((a, b) => b.source.trim().length - a.source.trim().length)

  for (const entry of sorted) {
    const source = entry.source.trim()
    const translation = entry.translation.trim()
    if (!source || !translation) continue

    const lowerNeedle = source.toLowerCase()
    const endsWithLetter = /\p{L}$/u.test(lowerNeedle)
    const allowPluralS = lowerNeedle.length >= 4 && endsWithLetter && !lowerNeedle.endsWith('s')
    const allowPluralEs =
      lowerNeedle.length >= 4 && /(?:s|x|z|ch|sh)$/.test(lowerNeedle)

    const prepared: PreparedTerm = {
      source,
      translation,
      lowerNeedle,
      length: lowerNeedle.length,
      allowPluralS,
      allowPluralEs
    }

    const firstWordMatch = FIRST_WORD_RE.exec(lowerNeedle)
    if (firstWordMatch) {
      const key = firstWordMatch[0]
      const list = byFirstWord.get(key)
      if (list) list.push(prepared)
      else byFirstWord.set(key, [prepared])
    } else {
      fallback.push(prepared)
    }
  }

  return { byFirstWord, fallback }
}

/**
 * Finds only the glossary terms that actually occur in `text` (case-insensitive,
 * Unicode word-boundary aware, ignoring XML/HTML tags, longest-match wins so
 * shorter sub-terms inside a longer matched term are not emitted).
 */
export function matchGlossaryTermsInText(
  text: string,
  glossary: CompiledGlossaryIndex | readonly GlossarySourceTerm[]
): AiGlossaryTerm[] {
  if (!text) return []

  const index = Array.isArray(glossary)
    ? glossary.length === 0
      ? null
      : compileGlossaryIndex(glossary)
    : (glossary as CompiledGlossaryIndex)

  if (!index || (index.byFirstWord.size === 0 && index.fallback.length === 0)) {
    return []
  }

  const plainText = stripXmlTags(text)
  const haystack = plainText.toLowerCase()
  if (!haystack.trim()) return []

  const candidates: PreparedTerm[] = index.fallback.length > 0 ? [...index.fallback] : []
  const seenBuckets = new Set<string>()
  TEXT_WORDS_RE.lastIndex = 0
  let wordMatch: RegExpExecArray | null
  while ((wordMatch = TEXT_WORDS_RE.exec(haystack)) !== null) {
    for (const key of candidateLookupKeys(wordMatch[0])) {
      if (seenBuckets.has(key)) continue
      seenBuckets.add(key)
      const bucket = index.byFirstWord.get(key)
      if (bucket) {
        for (const item of bucket) candidates.push(item)
      }
    }
  }

  if (candidates.length === 0) return []

  // Longest terms first so "Mind Flayer" claims its span before "Mind".
  candidates.sort((a, b) => b.length - a.length)

  const occupied: Array<{ start: number; end: number }> = []
  const hits: Array<{ start: number; src: string; tgt: string }> = []

  const isOverlapping = (start: number, end: number): boolean =>
    occupied.some((range) => start < range.end && end > range.start)

  for (const term of candidates) {
    let from = 0
    while (from < haystack.length) {
      const idx = haystack.indexOf(term.lowerNeedle, from)
      if (idx < 0) break

      let end = idx + term.length
      let matched = false

      if (!isWordChar(haystack[idx - 1])) {
        if (!isWordChar(haystack[end])) {
          matched = true
        } else if (
          term.allowPluralS &&
          haystack[end] === 's' &&
          !isWordChar(haystack[end + 1])
        ) {
          end += 1
          matched = true
        } else if (
          term.allowPluralEs &&
          haystack[end] === 'e' &&
          haystack[end + 1] === 's' &&
          !isWordChar(haystack[end + 2])
        ) {
          end += 2
          matched = true
        }
      }

      if (matched && !isOverlapping(idx, end)) {
        occupied.push({ start: idx, end })
        hits.push({ start: idx, src: term.source, tgt: term.translation })
        from = end
      } else {
        from = idx + 1
      }
    }
  }

  if (hits.length === 0) return []

  // Order by first appearance in the source text and deduplicate.
  hits.sort((a, b) => a.start - b.start)
  const seen = new Set<string>()
  const result: AiGlossaryTerm[] = []
  for (const hit of hits) {
    const dedupeKey = `${hit.src.toLowerCase()}\u0000${hit.tgt.toLowerCase()}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    result.push({ src: hit.src, tgt: hit.tgt })
  }

  return result
}
