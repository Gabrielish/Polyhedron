export interface DiffSegment {
  type: 'equal' | 'removed' | 'added'
  text: string
}

export interface WordDiffResult {
  segments: DiffSegment[]
  addedWords: number
  removedWords: number
}

// Tokenize into Larian tags, words (with Unicode letters/digits), whitespace, or punctuation.
const TOKEN_REGEX = /<[^>]+>|[\p{L}\p{N}'’-]+|\s+|[^\s\p{L}\p{N}<>]/gu
const WORD_REGEX = /[\p{L}\p{N}]/u

function tokenize(input: string): string[] {
  if (!input) return []
  return input.match(TOKEN_REGEX) ?? [input]
}

function isCountableToken(token: string): boolean {
  return WORD_REGEX.test(token) || token.startsWith('<')
}

function mergeSegments(raw: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = []
  for (const seg of raw) {
    if (!seg.text) continue
    const last = merged[merged.length - 1]
    if (last && last.type === seg.type) {
      last.text += seg.text
    } else {
      merged.push({ ...seg })
    }
  }
  return merged
}

export function computeWordDiff(beforeText: string, afterText: string): WordDiffResult {
  const a = tokenize(beforeText)
  const b = tokenize(afterText)

  // Fast trim of common prefix & suffix so even huge book strings diff instantly.
  let prefixLen = 0
  const minLen = Math.min(a.length, b.length)
  while (prefixLen < minLen && a[prefixLen] === b[prefixLen]) {
    prefixLen += 1
  }

  let suffixLen = 0
  while (
    suffixLen < minLen - prefixLen &&
    a[a.length - 1 - suffixLen] === b[b.length - 1 - suffixLen]
  ) {
    suffixLen += 1
  }

  const midA = a.slice(prefixLen, a.length - suffixLen)
  const midB = b.slice(prefixLen, b.length - suffixLen)

  const segments: DiffSegment[] = []
  if (prefixLen > 0) {
    segments.push({ type: 'equal', text: a.slice(0, prefixLen).join('') })
  }

  let addedWords = 0
  let removedWords = 0

  if (midA.length === 0 && midB.length === 0) {
    // identical
  } else if (midA.length === 0) {
    for (const token of midB) if (isCountableToken(token)) addedWords += 1
    segments.push({ type: 'added', text: midB.join('') })
  } else if (midB.length === 0) {
    for (const token of midA) if (isCountableToken(token)) removedWords += 1
    segments.push({ type: 'removed', text: midA.join('') })
  } else if (midA.length * midB.length > 160_000) {
    // Guard against quadratic blowup on massive unaligned rewrites.
    for (const token of midA) if (isCountableToken(token)) removedWords += 1
    for (const token of midB) if (isCountableToken(token)) addedWords += 1
    segments.push({ type: 'removed', text: midA.join('') })
    segments.push({ type: 'added', text: midB.join('') })
  } else {
    const n = midA.length
    const m = midB.length
    const stride = m + 1
    const dp = new Uint32Array((n + 1) * stride)

    for (let i = n - 1; i >= 0; i -= 1) {
      const row = i * stride
      const nextRow = (i + 1) * stride
      const tokenA = midA[i]
      for (let j = m - 1; j >= 0; j -= 1) {
        if (tokenA === midB[j]) {
          dp[row + j] = dp[nextRow + j + 1] + 1
        } else {
          const down = dp[nextRow + j]
          const right = dp[row + j + 1]
          dp[row + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        segments.push({ type: 'equal', text: midA[i] })
        i += 1
        j += 1
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        if (isCountableToken(midA[i])) removedWords += 1
        segments.push({ type: 'removed', text: midA[i] })
        i += 1
      } else {
        if (isCountableToken(midB[j])) addedWords += 1
        segments.push({ type: 'added', text: midB[j] })
        j += 1
      }
    }
    while (i < n) {
      if (isCountableToken(midA[i])) removedWords += 1
      segments.push({ type: 'removed', text: midA[i] })
      i += 1
    }
    while (j < m) {
      if (isCountableToken(midB[j])) addedWords += 1
      segments.push({ type: 'added', text: midB[j] })
      j += 1
    }
  }

  if (suffixLen > 0) {
    segments.push({ type: 'equal', text: a.slice(a.length - suffixLen).join('') })
  }

  return {
    segments: mergeSegments(segments),
    addedWords,
    removedWords
  }
}

export type DiffSquareKind = 'added' | 'removed' | 'neutral'

export function computeDiffSquares(added: number, removed: number): DiffSquareKind[] {
  const total = added + removed
  if (total === 0) return ['neutral', 'neutral', 'neutral', 'neutral', 'neutral']
  const filled = Math.min(5, Math.max(1, Math.round((total / Math.max(total, 5)) * 5)))
  const greenCount =
    added > 0 && removed === 0
      ? filled
      : removed > 0 && added === 0
        ? 0
        : Math.min(filled - 1, Math.max(1, Math.round((added / total) * filled)))
  const redCount = filled - greenCount
  const squares: DiffSquareKind[] = []
  for (let i = 0; i < greenCount; i += 1) squares.push('added')
  for (let i = 0; i < redCount; i += 1) squares.push('removed')
  while (squares.length < 5) squares.push('neutral')
  return squares
}
