import React from 'react'
import { BookText, Check, Copy } from 'lucide-react'
import { GlossaryMark } from '@/components/shared/GlossaryMark'
import type { TermGlossaryEntry } from './termGlossary'
import { normalizeSearchText } from './search'

interface RenderSourceOptions {
  variant?: 'display' | 'editor'
  highlightQuery?: string
  highlightAllWords?: boolean
  highlightWholeWords?: boolean
  searchHighlight?: 'underline' | 'select' | 'warning' | 'off'
  termGlossary?: TermGlossaryEntry[]
  floatingGlossary?: boolean
  whitespaceHighlight?: boolean
}

function GlossaryCopyButton({
  label,
  copyText,
  single = false
}: {
  label: string
  copyText: string
  single?: boolean
}): React.JSX.Element {
  const [copied, setCopied] = React.useState(false)

  const copy = () => {
    void navigator.clipboard?.writeText(copyText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1100)
  }

  return (
    <button
      type="button"
      className={`term-glossary-copy-btn group/copy flex w-full cursor-pointer items-center justify-between gap-2.5 text-left text-[12.5px] font-medium leading-snug transition-colors ${
        single ? 'rounded-full px-3 py-1.5' : 'rounded-lg px-2.5 py-1.5'
      } ${
        copied
          ? 'bg-emerald-500/15 text-emerald-500'
          : 'text-[var(--poly-fg,#f1f1f1)] hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]'
      }`}
      onClick={(event) => {
        event.stopPropagation()
        copy()
      }}
    >
      <span className="flex min-w-0 items-center gap-2">
        <BookText
          size={12}
          strokeWidth={1.9}
          className={`shrink-0 ${copied ? 'text-emerald-400' : 'text-[var(--poly-accent)]'}`}
        />
        <span className="min-w-0 break-words">{label}</span>
      </span>
      {copied ? (
        <Check size={12.5} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
      ) : (
        <Copy
          size={11.5}
          strokeWidth={1.85}
          className="shrink-0 text-[#6e707a] opacity-65 transition-opacity group-hover/copy:text-[var(--poly-fg,#f1f1f1)] group-hover/copy:opacity-100"
        />
      )}
    </button>
  )
}

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u
const FIRST_WORD_RE = /^[\p{L}\p{N}_]+/u
const TEXT_WORDS_RE = /[\p{L}\p{N}_]+/gu

interface PreparedGlossaryTerm {
  source: string
  translation: string
  lowerNeedle: string
  length: number
}

interface GlossaryIndex {
  byFirstWord: Map<string, PreparedGlossaryTerm[]>
  fallback: PreparedGlossaryTerm[]
  matchCache: Map<
    string,
    {
      matches: Array<{ start: number; end: number; source: string; translation: string }>
      termRanges: Array<{ start: number; end: number; source: string; translation: string }>
    }
  >
}

const glossaryIndexCache = new WeakMap<TermGlossaryEntry[], GlossaryIndex>()

function getGlossaryIndex(termGlossary: TermGlossaryEntry[]): GlossaryIndex {
  const existing = glossaryIndexCache.get(termGlossary)
  if (existing) return existing

  const sorted = [...termGlossary].sort((a, b) => b.source.length - a.source.length)
  const byFirstWord = new Map<string, PreparedGlossaryTerm[]>()
  const fallback: PreparedGlossaryTerm[] = []

  for (const term of sorted) {
    const needle = term.source.trim()
    if (!needle) continue
    const lowerNeedle = needle.toLowerCase()
    const prepared: PreparedGlossaryTerm = {
      source: term.source,
      translation: term.translation,
      lowerNeedle,
      length: needle.length
    }
    const firstWordMatch = FIRST_WORD_RE.exec(lowerNeedle)
    if (firstWordMatch) {
      const bucketKey = firstWordMatch[0]
      const list = byFirstWord.get(bucketKey)
      if (list) list.push(prepared)
      else byFirstWord.set(bucketKey, [prepared])
    } else {
      fallback.push(prepared)
    }
  }

  const built: GlossaryIndex = {
    byFirstWord,
    fallback,
    matchCache: new Map()
  }
  glossaryIndexCache.set(termGlossary, built)
  return built
}

function findGlossaryMatchesForText(
  text: string,
  termGlossary: TermGlossaryEntry[]
): {
  matches: Array<{ start: number; end: number; source: string; translation: string }>
  termRanges: Array<{ start: number; end: number; source: string; translation: string }>
} {
  if (termGlossary.length === 0 || !text) {
    return { matches: [], termRanges: [] }
  }
  const index = getGlossaryIndex(termGlossary)
  const cached = index.matchCache.get(text)
  if (cached) return cached

  const haystack = text.toLowerCase()
  const candidateTerms: PreparedGlossaryTerm[] = index.fallback.length > 0 ? [...index.fallback] : []
  const seenWords = new Set<string>()
  TEXT_WORDS_RE.lastIndex = 0
  let wordMatch: RegExpExecArray | null
  while ((wordMatch = TEXT_WORDS_RE.exec(haystack)) !== null) {
    const word = wordMatch[0]
    if (seenWords.has(word)) continue
    seenWords.add(word)
    const bucket = index.byFirstWord.get(word)
    if (bucket) {
      for (const item of bucket) candidateTerms.push(item)
    }
  }

  if (candidateTerms.length > 1) {
    candidateTerms.sort((a, b) => b.length - a.length)
  }

  const matches: Array<{ start: number; end: number; source: string; translation: string }> = []
  for (const term of candidateTerms) {
    let from = 0
    while (from < haystack.length) {
      const pos = haystack.indexOf(term.lowerNeedle, from)
      if (pos < 0) break
      const end = pos + term.length
      const before = pos > 0 ? text[pos - 1] : undefined
      const after = end < text.length ? text[end] : undefined
      if (
        (before !== undefined && WORD_CHAR_RE.test(before)) ||
        (after !== undefined && WORD_CHAR_RE.test(after))
      ) {
        from = pos + 1
        continue
      }
      matches.push({
        start: pos,
        end,
        source: term.source,
        translation: term.translation
      })
      from = end
    }
  }

  const termRanges = matches.filter((range) => {
    const previous = matches.find(
      (candidate) =>
        candidate !== range &&
        candidate.start <= range.start &&
        candidate.end >= range.end &&
        candidate.source.length > range.source.length
    )
    return !previous
  })

  if (index.matchCache.size > 4000) {
    index.matchCache.clear()
  }
  const result = { matches, termRanges }
  index.matchCache.set(text, result)
  return result
}

export function renderSource(
  text: string,
  {
    variant = 'display',
    highlightQuery = '',
    highlightAllWords = false,
    highlightWholeWords = false,
    searchHighlight = 'select',
    termGlossary = [],
    floatingGlossary = false,
    whitespaceHighlight = false
  }: RenderSourceOptions = {}
): React.ReactNode {
  const query = highlightQuery.trim()
  // Compute matches against the complete string so a query can cross a
  // rendered Larian tag boundary (plain text + <LSTag> + plain text).
  const matchRanges: Array<[number, number]> = []
  if (query) {
    let foldedText = ''
    const foldedStarts: number[] = []
    const foldedEnds: number[] = []
    let originalOffset = 0
    for (const character of text) {
      const foldedCharacter = normalizeSearchText(character)
      for (let index = 0; index < foldedCharacter.length; index += 1) {
        foldedText += foldedCharacter[index]
        foldedStarts.push(originalOffset)
        foldedEnds.push(originalOffset + character.length)
      }
      originalOffset += character.length
    }
    const foldedQuery = normalizeSearchText(query)
    const highlightTerms = highlightAllWords ? foldedQuery.split(/\s+/).filter(Boolean) : [foldedQuery]
    for (const term of highlightTerms) {
      let from = 0
      while (term && from < foldedText.length) {
        const index = foldedText.indexOf(term, from)
        if (index < 0) break
        const end = index + term.length
        const isWordCharacter = (character: string | undefined) =>
          Boolean(character && /[\p{L}\p{N}_]/u.test(character))
        if (
          highlightWholeWords &&
          (isWordCharacter(foldedText[index - 1]) || isWordCharacter(foldedText[end]))
        ) {
          from = index + 1
          continue
        }
        const startOffset = foldedStarts[index]
        const endOffset = foldedEnds[end - 1]
        if (startOffset !== undefined && endOffset !== undefined) {
          matchRanges.push([startOffset, endOffset])
        }
        from = index + Math.max(1, term.length)
      }
    }
  }
  const { matches: glossaryMatches, termRanges } = findGlossaryMatchesForText(text, termGlossary)
  const whitespaceRanges: Array<[number, number]> = []
  if (whitespaceHighlight) {
    const leading = text.match(/^[ \t]+/)
    const trailing = text.match(/[ \t]+$/)
    if (leading) whitespaceRanges.push([0, leading[0].length])
    if (trailing) whitespaceRanges.push([text.length - trailing[0].length, text.length])
  }
  const highlightText = (
    value: string,
    keyPrefix: string,
    offset: number,
    includeTerms = true
  ): React.ReactNode => {
    const ranges = matchRanges
      .map(
        ([start, end]) =>
          [Math.max(start, offset), Math.min(end, offset + value.length)] as [number, number]
      )
      .filter(([start, end]) => end > start)
    const terms = (includeTerms ? termRanges : [])
      .map((term) => ({
        ...term,
        start: Math.max(term.start, offset),
        end: Math.min(term.end, offset + value.length)
      }))
      .filter((term) => term.end > term.start)
    const hasWhitespace = whitespaceRanges.some(
      ([start, end]) => start < offset + value.length && end > offset
    )
    if (ranges.length === 0 && terms.length === 0 && !hasWhitespace) return value
    const children: React.ReactNode[] = []
    const boundaries = new Set<number>([0, value.length])
    ranges.forEach(([start, end]) => {
      boundaries.add(start - offset)
      boundaries.add(end - offset)
    })
    terms.forEach(({ start, end }) => {
      boundaries.add(start - offset)
      boundaries.add(end - offset)
    })
    whitespaceRanges.forEach(([start, end]) => {
      boundaries.add(start - offset)
      boundaries.add(end - offset)
    })
    const sortedBoundaries = [...boundaries].sort((a, b) => a - b)
    for (let index = 0; index < sortedBoundaries.length - 1; index += 1) {
      const localStart = sortedBoundaries[index]
      const localEnd = sortedBoundaries[index + 1]
      if (localEnd <= localStart) continue
      const absoluteStart = offset + localStart
      const term = termRanges.find(
        ({ start, end }) => absoluteStart >= start && absoluteStart < end
      )
      const tooltipTerms = glossaryMatches.filter(
        ({ start, end }) => absoluteStart < end && offset + localEnd > start
      )
      const tooltipTranslations = tooltipTerms.flatMap((match) =>
        match.translation
          .split(',')
          .map((translation) => translation.trim())
          .filter(Boolean)
          .map((translation) => ({ source: match.source, translation }))
      )
      const isSearchMatch = ranges.some(
        ([start, end]) => absoluteStart < end && offset + localEnd > start
      )
      const isWhitespaceMatch = whitespaceRanges.some(
        ([start, end]) => absoluteStart < end && offset + localEnd > start
      )
      let node: React.ReactNode = value.slice(localStart, localEnd)
      if (isSearchMatch && searchHighlight !== 'off') {
        node = (
          <mark
            className={
              searchHighlight === 'underline'
                ? 'search-text-underline'
                : searchHighlight === 'warning'
                  ? 'search-text-warning-highlight'
                  : 'search-text-highlight'
            }
          >
            {node}
          </mark>
        )
      }
      if (term && tooltipTerms.length > 0) {
        const isSingle = tooltipTranslations.length === 1
        node = (
          <GlossaryMark floating={floatingGlossary}>
            {node}
            <span
              className={`term-glossary-tooltip absolute z-[5000] max-w-68 text-left opacity-0 transition-opacity duration-200 group-hover/term:opacity-100 group-hover/term:duration-120 ${
                isSingle ? 'term-glossary-tooltip-pill' : ''
              }`}
            >
              <span className="flex flex-col gap-0.5 whitespace-normal break-words">
                {isSingle ? (
                  <GlossaryCopyButton
                    single
                    copyText={tooltipTranslations[0].translation}
                    label={
                      tooltipTerms.length === 2
                        ? `${tooltipTranslations[0].source} → ${tooltipTranslations[0].translation}`
                        : tooltipTranslations[0].translation
                    }
                  />
                ) : (
                  tooltipTranslations.map((match, matchIndex) => (
                    <GlossaryCopyButton
                      key={`${match.source}-${match.translation}-${matchIndex}`}
                      copyText={match.translation}
                      label={
                        tooltipTerms.length === 2
                          ? `${match.source} → ${match.translation}`
                          : match.translation
                      }
                    />
                  ))
                )}
              </span>
            </span>
          </GlossaryMark>
        )
      }
      if (isWhitespaceMatch) {
        node = (
          <span className={`whitespace-selection-highlight whitespace-selection-${variant}`}>
            {node}
          </span>
        )
      }
      children.push(<React.Fragment key={`${keyPrefix}-text-${localStart}`}>{node}</React.Fragment>)
    }
    return children
  }
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  const re = /(<[^>]+>|\{[^}]+\}|\[\d+\])/g
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`t${lastIndex}`}>
          {highlightText(text.slice(lastIndex, match.index), `t${lastIndex}`, lastIndex)}
        </span>
      )
    }
    const isTag = match[0].startsWith('<')
    const highlightClass =
      variant === 'editor'
        ? isTag
          ? 'poly-larian-tag rounded-sm'
          : 'poly-placeholder-tag rounded-sm'
        : isTag
          ? 'poly-larian-tag px-1 py-px rounded-sm text-[0.92em]'
          : 'poly-placeholder-tag px-1 py-px rounded-sm font-mono text-[0.9em]'
    parts.push(
      <span
        key={`m${match.index}`}
        className={`${highlightClass}${searchHighlight !== 'off' && matchRanges.some(([start, end]) => end > match!.index && start < match!.index + match![0].length) ? (searchHighlight === 'underline' ? ' search-tag-underline' : ' search-tag-highlight') : ''}`}
      >
        {highlightText(match[0], `m${match.index}`, match.index, false)}
      </span>
    )
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) {
    parts.push(
      <span key={`t${lastIndex}`}>
        {highlightText(text.slice(lastIndex), `t${lastIndex}`, lastIndex)}
      </span>
    )
  }
  return parts.length > 0 ? parts : text
}
