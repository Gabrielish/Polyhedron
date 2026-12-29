import type { SimilarityRow } from '../database/repositories/dictionary.repo'

export interface SimilarEntry {
  original: string
  translated: string
  score: number
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'you', 'your', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'from', 'they', 'them', 'their',
  'what', 'when', 'where', 'who', 'will', 'would', 'can', 'could', 'into',
  'out', 'about', 'just', 'like', 'all', 'one', 'our', 'her', 'his', 'she',
  'him', 'its', 'then', 'than', 'there', 'here'
])

// Skip ultra-common tokens in huge corpora so lookup stays <10ms on 200k+ strings.
const MAX_POSTING_LIST = 4500
const MAX_CANDIDATES = 400

function normalizeForLookup(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenizeUnique(normalized: string): string[] {
  const matches = normalized.match(/[\p{L}\p{N}]{2,}/gu)
  if (!matches) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (let i = 0; i < matches.length; i += 1) {
    const token = matches[i]!
    if (!seen.has(token)) {
      seen.add(token)
      result.push(token)
    }
  }
  return result
}

export class SimilarityIndex {
  private readonly rows: SimilarityRow[]
  private readonly rowTokens: string[][]
  private readonly exactMap = new Map<string, number[]>()
  private readonly postings = new Map<string, number[]>()

  constructor(corpus: SimilarityRow[]) {
    this.rows = corpus.slice()
    this.rowTokens = new Array(corpus.length)
    for (let i = 0; i < corpus.length; i += 1) {
      this.indexRow(i, corpus[i]!)
    }
  }

  private indexRow(idx: number, row: SimilarityRow): void {
    const norm = normalizeForLookup(row.source)
    if (norm) {
      const exactList = this.exactMap.get(norm)
      if (exactList) exactList.push(idx)
      else this.exactMap.set(norm, [idx])
    }

    const tokens = tokenizeUnique(norm)
    this.rowTokens[idx] = tokens
    for (let t = 0; t < tokens.length; t += 1) {
      const token = tokens[t]!
      if (STOP_WORDS.has(token)) continue
      const list = this.postings.get(token)
      if (list) {
        if (list.length < MAX_POSTING_LIST) list.push(idx)
      } else {
        this.postings.set(token, [idx])
      }
    }
  }

  add(entry: SimilarityRow): void {
    const idx = this.rows.length
    this.rows.push(entry)
    this.rowTokens.push([])
    this.indexRow(idx, entry)
  }

  search(text: string, limit = 5): SimilarEntry[] {
    if (this.rows.length === 0) return []
    const normQuery = normalizeForLookup(text)
    if (!normQuery) return []

    const queryTokens = tokenizeUnique(normQuery)
    const contentTokens = queryTokens.filter((token) => !STOP_WORDS.has(token))
    const lookupTokens = contentTokens.length > 0 ? contentTokens : queryTokens

    // Accumulate weighted overlap counts across matching postings lists (rarest tokens first).
    const hitCounts = new Map<number, number>()

    const exactMatches = this.exactMap.get(normQuery)
    if (exactMatches) {
      for (let i = 0; i < exactMatches.length; i += 1) {
        hitCounts.set(exactMatches[i]!, 1000)
      }
    }

    const rankedTokens = lookupTokens
      .map((token) => ({ token, list: this.postings.get(token) }))
      .filter((item): item is { token: string; list: number[] } => Boolean(item.list && item.list.length > 0))
      .sort((a, b) => a.list.length - b.list.length)

    for (let t = 0; t < rankedTokens.length; t += 1) {
      const list = rankedTokens[t]!.list
      // Rarer tokens carry slightly stronger IDF weight.
      const weight = 1 + Math.min(2, Math.log10(Math.max(10, this.rows.length / list.length)) / 2)
      for (let i = 0; i < list.length; i += 1) {
        const rowIdx = list[i]!
        hitCounts.set(rowIdx, (hitCounts.get(rowIdx) ?? 0) + weight)
      }
    }

    if (hitCounts.size === 0) return []

    // Take top candidates by hit weight and compute accurate Dice token similarity.
    const candidates = Array.from(hitCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_CANDIDATES)

    const querySet = new Set(queryTokens)
    const scored: SimilarEntry[] = []
    const seenPairs = new Set<string>()

    for (let i = 0; i < candidates.length; i += 1) {
      const rowIdx = candidates[i]![0]
      const row = this.rows[rowIdx]!
      const pairKey = `${row.source}\u0000${row.target}`
      if (seenPairs.has(pairKey)) continue
      seenPairs.add(pairKey)

      const normRow = normalizeForLookup(row.source)
      let similarity: number
      if (normRow === normQuery) {
        similarity = 1
      } else {
        const targetTokens = this.rowTokens[rowIdx] ?? []
        if (targetTokens.length === 0 || queryTokens.length === 0) continue
        let overlap = 0
        for (let k = 0; k < targetTokens.length; k += 1) {
          if (querySet.has(targetTokens[k]!)) overlap += 1
        }
        if (overlap === 0) continue
        const dice = (2 * overlap) / (queryTokens.length + targetTokens.length)
        const lengthRatio =
          Math.min(normQuery.length, normRow.length) / Math.max(normQuery.length, normRow.length)
        similarity = Math.min(0.99, dice * 0.85 + lengthRatio * 0.15)
      }

      if (similarity < 0.15) continue
      scored.push({
        original: row.source,
        translated: row.target,
        score: Math.max(0, 1 - similarity)
      })
    }

    scored.sort((a, b) => a.score - b.score)
    return scored.slice(0, limit)
  }
}

export function findSimilar(
  sourceText: string,
  corpus: SimilarityRow[],
  limit = 5
): SimilarEntry[] {
  if (corpus.length === 0) return []
  return new SimilarityIndex(corpus).search(sourceText, limit)
}
