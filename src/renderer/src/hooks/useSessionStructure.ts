import { useMemo } from 'react'
import type { TranslationSessionEntry } from '@/context/TranslationSession'

// Shared canonical source-structure reference so background pre-warming and
// mounted pages (Dialogue Nodes, Game Data) always see identical Object.is
// dependencies across translation/review edits.
let canonicalStructure: TranslationSessionEntry[] = []

export function getSessionStructure(
  entries: TranslationSessionEntry[]
): TranslationSessionEntry[] {
  const previous = canonicalStructure
  if (
    previous !== entries &&
    (previous.length !== entries.length ||
      entries.some(
        (entry, i) =>
          entry.rowId !== previous[i]?.rowId ||
          entry.source !== previous[i]?.source ||
          entry.uid !== previous[i]?.uid
      ))
  ) {
    canonicalStructure = entries
  }
  return canonicalStructure
}

export function clearSessionStructure(): void {
  canonicalStructure = []
}

// Source membership stays stable while targets, review state and history change.
export function useSessionStructure(entries: TranslationSessionEntry[]): TranslationSessionEntry[] {
  return useMemo(() => getSessionStructure(entries), [entries])
}
