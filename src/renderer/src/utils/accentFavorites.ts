export const ACCENT_FAVORITES_STORAGE_KEY = 'polyhedron-accent-favorites'
export const MAX_ACCENT_FAVORITES = 6

const LEGACY_LOCKED_PREFIX = ['#8C52FF', '#A7F175', '#ED1C24']

function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function parseAccentFavorites(raw: string | null | undefined): Array<string | null> {
  try {
    const values: unknown = JSON.parse(raw ?? '')
    if (!Array.isArray(values)) return []

    // Migrate old fixed 5-slot format ([3 locked defaults, custom1, custom2]) by keeping only user slots.
    const isLegacyLockedTuple =
      values.length === 5 &&
      LEGACY_LOCKED_PREFIX.every(
        (hex, idx) => typeof values[idx] === 'string' && values[idx].toUpperCase() === hex
      )
    const source = isLegacyLockedTuple ? values.slice(3) : values

    const seen = new Set<string>()
    const cleaned: string[] = []
    for (const item of source) {
      if (!isValidHex(item)) continue
      const normalized = item.toUpperCase()
      if (seen.has(normalized)) continue
      seen.add(normalized)
      cleaned.push(normalized)
      if (cleaned.length >= MAX_ACCENT_FAVORITES) break
    }
    return cleaned
  } catch {
    return []
  }
}
