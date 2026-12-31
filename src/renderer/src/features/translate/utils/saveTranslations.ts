import { encodeEntities } from '@/lib/xmlEntities'
import type { TranslationSession } from '../types'

export class DatabaseSaveError extends Error {
  constructor(cause: unknown) {
    super('Session saved, but reusable translations could not be saved.', { cause })
    this.name = 'DatabaseSaveError'
  }
}

type SessionEntryItem = TranslationSession['entries'][number]

function toSessionPayload(entry: SessionEntryItem) {
  return {
    uid: entry.uid,
    version: entry.version,
    source: entry.source,
    target: entry.target,
    genderVariant: entry.genderVariant,
    genderTargets: entry.genderTargets,
    matchType: entry.matchType,
    needsReview: entry.needsReview,
    needsReviewReason: entry.needsReviewReason,
    reviewStatus: entry.reviewStatus,
    history: entry.history
  }
}

export async function saveTranslations(
  session: TranslationSession,
  dirtyRowIds?: readonly string[]
): Promise<number> {
  const { entries, sourceLang, targetLang, modName, rowIndexById } = session
  const key = `${session.storedPath ?? session.inputPath ?? modName}|${sourceLang}|${targetLang}`

  // Fast incremental path: only serialize and persist the rows that actually changed.
  if (dirtyRowIds !== undefined) {
    const dirtyEntries: SessionEntryItem[] = []
    const seen = new Set<string>()
    for (const rowId of dirtyRowIds) {
      if (seen.has(rowId)) continue
      seen.add(rowId)
      const idx = rowIndexById?.get(rowId)
      const entry = idx !== undefined ? entries[idx] : entries.find((e) => e.rowId === rowId)
      if (entry) dirtyEntries.push(entry)
    }

    const patchResult = await window.api.session.patch({
      key,
      entries: dirtyEntries.map(toSessionPayload)
    })

    // First-ever save for a brand-new session without an existing .json snapshot:
    // write the base snapshot once, then all future saves use <1ms delta patches.
    if (patchResult.needsFullSave) {
      await window.api.session.save({
        key,
        sourcePath: session.storedPath ?? session.inputPath ?? undefined,
        entries: entries.map(toSessionPayload)
      })
    }

    const dirtyTranslated = dirtyEntries.filter((entry) => entry.target.trim() !== '')
    if (dirtyTranslated.length > 0) {
      try {
        await window.api.dictionary.bulkUpsert(
          dirtyTranslated.map((entry) => ({
            language1: sourceLang,
            language2: targetLang,
            textLanguage1: encodeEntities(entry.source),
            textLanguage2: encodeEntities(entry.target),
            modName: modName || null,
            uid: entry.uid || null
          }))
        )
      } catch (error) {
        throw new DatabaseSaveError(error)
      }
    }

    return dirtyTranslated.length
  }

  // Fallback full-session save (used only if caller explicitly omits dirtyRowIds).
  await window.api.session.save({
    key,
    sourcePath: session.storedPath ?? session.inputPath ?? undefined,
    entries: entries.map(toSessionPayload)
  })
  const translated = entries.filter((entry) => entry.target.trim() !== '')
  if (translated.length === 0) return 0
  try {
    await window.api.dictionary.bulkUpsert(
      translated.map((entry) => ({
        language1: sourceLang,
        language2: targetLang,
        textLanguage1: encodeEntities(entry.source),
        textLanguage2: encodeEntities(entry.target),
        modName: modName || null,
        uid: entry.uid || null
      }))
    )
  } catch (error) {
    throw new DatabaseSaveError(error)
  }
  return translated.length
}
