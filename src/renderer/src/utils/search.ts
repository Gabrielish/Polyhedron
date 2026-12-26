const NON_ASCII_RE = /[^\x00-\x7F]/
const DIACRITICS_RE = /[\u0300-\u036f]/g

/** Remove accents while preserving case for case-sensitive matching. */
export function stripSearchDiacritics(value: string): string {
  if (!NON_ASCII_RE.test(value)) return value
  return value.normalize('NFD').replace(DIACRITICS_RE, '')
}

/** Normalize user-entered search text so Romanian diacritics are optional. */
export function normalizeSearchText(value: string): string {
  if (!NON_ASCII_RE.test(value)) return value.toLowerCase()
  return value.normalize('NFD').replace(DIACRITICS_RE, '').toLowerCase()
}
