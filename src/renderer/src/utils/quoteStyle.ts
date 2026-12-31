const BR_TAG_PATTERN = /<br\s*\/?>/gi
const MARKUP_TAG_PATTERN = /<\/?[A-Za-z][A-Za-z0-9:_-]*(?:\s[^<>]*)?\/?>/g
const ANY_QUOTE_CHAR_PATTERN = /['"“”„‘’«»]/

const QUOTED_SEGMENT_PATTERN =
  /(?<![\p{L}\p{N}])'(?=[^\s'])(?:[^'\r\n]|'(?=[\p{L}\p{N}]))+?(?<!\s)'(?=$|[\s.,!?;:…)\]}—–\-/*_"”»])|"[^"\r\n]+"|“[^“”\r\n]+”|„[^„”\r\n]+”|‘(?=[^\s’])(?:[^‘’\r\n]|’(?=[\p{L}\p{N}]))+?(?<!\s)’|«[^«»\r\n]+»/gmu

const QUOTE_STYLES = [
  'single-straight',
  'double-straight',
  'curly-double',
  'romanian-double',
  'curly-single',
  'guillemets'
] as const

function normalizeForQuoteCheck(value: string): string {
  if (!value.includes('<')) return value
  return value.replace(BR_TAG_PATTERN, ' ').replace(MARKUP_TAG_PATTERN, '')
}

export function quoteStyleSignature(value: string): string {
  if (!ANY_QUOTE_CHAR_PATTERN.test(value)) return '[]'
  const text = normalizeForQuoteCheck(value)
  if (!ANY_QUOTE_CHAR_PATTERN.test(text)) return '[]'

  const counts = new Map<string, number>()
  for (const match of text.matchAll(QUOTED_SEGMENT_PATTERN)) {
    const first = match[0][0]
    const style =
      first === "'"
        ? QUOTE_STYLES[0]
        : first === '"'
          ? QUOTE_STYLES[1]
          : first === '“'
            ? QUOTE_STYLES[2]
            : first === '„'
              ? QUOTE_STYLES[3]
              : first === '‘'
                ? QUOTE_STYLES[4]
                : QUOTE_STYLES[5]
    counts.set(style, (counts.get(style) ?? 0) + 1)
  }
  return JSON.stringify(
    QUOTE_STYLES.flatMap((style) => {
      const count = counts.get(style)
      return count ? [[style, count]] : []
    })
  )
}

export function quoteStyleSignaturesMismatch(
  sourceSignature: string,
  targetSignature: string
): boolean {
  return (sourceSignature !== '[]' || targetSignature !== '[]') && sourceSignature !== targetSignature
}

export function hasQuoteStyleMismatch(source: string, target: string): boolean {
  if (!target.trim()) return false
  return quoteStyleSignaturesMismatch(quoteStyleSignature(source), quoteStyleSignature(target))
}
