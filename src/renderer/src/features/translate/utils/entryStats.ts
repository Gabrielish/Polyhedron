import {
  hasCapitalizationMismatch,
  isDeveloperNote,
  type TranslationSessionEntry
} from '@/context/TranslationSession'
import { larianTagSignature } from '@/utils/larianTags'
import { quoteStyleSignature, quoteStyleSignaturesMismatch } from '@/utils/quoteStyle'
import { getUntranslatedEnglishWords } from './englishResidue'

interface SourceFlags {
  devNote: boolean
  tags: boolean
  brackets: boolean
  larianTagSignature: string
  quoteStyleSignature: string
}

interface EntryFlags {
  visible: boolean
  translated: boolean
  untranslated: boolean
  verified: boolean
  dictionary: boolean
  tags: boolean
  brackets: boolean
  needsReview: boolean
  warnings: boolean
  tagMismatchWarnings: boolean
  capitalizationWarnings: boolean
  englishResidueWarnings: boolean
  quoteMismatches: boolean
}

export interface TranslateEntryStats {
  visibleEntries: TranslationSessionEntry[]
  translated: number
  untranslated: number
  verified: number
  dictionary: number
  tags: number
  brackets: number
  needsReview: number
  warnings: number
  tagMismatchWarnings: number
  capitalizationWarnings: number
  englishResidueWarnings: number
  quoteMismatches: number
}

const sourceFlagsCache = new Map<string, SourceFlags>()
const entryFlagsCache = new WeakMap<TranslationSessionEntry, EntryFlags>()

function getSourceFlags(source: string): SourceFlags {
  const cached = sourceFlagsCache.get(source)
  if (cached) return cached
  const flags: SourceFlags = {
    devNote: isDeveloperNote(source),
    tags: /(<[^>]+>|\{[^}]+\})/.test(source.replace(/<\/?(?:i|br|b)\b[^>]*>/gi, '')),
    brackets: /\[[^\]\r\n]+\]/.test(source),
    larianTagSignature: larianTagSignature(source),
    quoteStyleSignature: quoteStyleSignature(source)
  }
  if (sourceFlagsCache.size > 300_000) sourceFlagsCache.clear()
  sourceFlagsCache.set(source, flags)
  return flags
}

function computeEntryFlags(entry: TranslationSessionEntry, hideDeveloperNotes: boolean): EntryFlags {
  const cached = entryFlagsCache.get(entry)
  if (cached && (!hideDeveloperNotes || cached.visible || getSourceFlags(entry.source).devNote)) {
    if (!hideDeveloperNotes ? cached.visible : cached.visible === !getSourceFlags(entry.source).devNote) {
      return cached
    }
  }

  const sf = getSourceFlags(entry.source)
  if (hideDeveloperNotes && sf.devNote) {
    const hiddenFlags: EntryFlags = {
      visible: false,
      translated: false,
      untranslated: false,
      verified: false,
      dictionary: false,
      tags: false,
      brackets: false,
      needsReview: false,
      warnings: false,
      tagMismatchWarnings: false,
      capitalizationWarnings: false,
      englishResidueWarnings: false,
      quoteMismatches: false
    }
    entryFlagsCache.set(entry, hiddenFlags)
    return hiddenFlags
  }

  const hasTarget = entry.target.trim() !== ''
  const translated = hasTarget
  const untranslated = !hasTarget
  const verified = hasTarget && entry.reviewStatus === 'verified'
  const dictionary = entry.matchType === 'mod-text' || entry.matchType === 'text'
  const needsReview = Boolean(entry.needsReview)

  let hasTagMismatch = false
  let hasQuotesMismatch = false
  if (hasTarget) {
    const targetTagSignature = larianTagSignature(entry.target)
    hasTagMismatch =
      (sf.larianTagSignature !== '[]' || targetTagSignature !== '[]') &&
      sf.larianTagSignature !== targetTagSignature
    hasQuotesMismatch = quoteStyleSignaturesMismatch(
      sf.quoteStyleSignature,
      quoteStyleSignature(entry.target)
    )
  }
  const hasCaseMismatch = hasTarget ? hasCapitalizationMismatch(entry) : false
  const hasEnglishResidue = hasTarget ? getUntranslatedEnglishWords(entry).length > 0 : false

  const flags: EntryFlags = {
    visible: true,
    translated,
    untranslated,
    verified,
    dictionary,
    tags: sf.tags,
    brackets: sf.brackets,
    needsReview,
    warnings: hasTagMismatch || hasCaseMismatch || hasEnglishResidue,
    tagMismatchWarnings: hasTagMismatch,
    capitalizationWarnings: hasCaseMismatch,
    englishResidueWarnings: hasEnglishResidue,
    quoteMismatches: hasQuotesMismatch
  }
  entryFlagsCache.set(entry, flags)
  return flags
}

let lastSnapshot: {
  entries: TranslationSessionEntry[]
  hideDeveloperNotes: boolean
  result: TranslateEntryStats
  visibleIndexByEntryIndex: Int32Array | null
} | null = null

export function analyzeTranslateEntries(
  entries: TranslationSessionEntry[],
  hideDeveloperNotes: boolean
): TranslateEntryStats {
  // Fast incremental O(changed) path: editing 1 string on blur updates stats in <0.5ms
  // instead of re-running 1M+ regex & tokenizer passes across 231,054 entries!
  if (
    lastSnapshot &&
    lastSnapshot.hideDeveloperNotes === hideDeveloperNotes &&
    lastSnapshot.entries.length === entries.length
  ) {
    const prevEntries = lastSnapshot.entries
    if (prevEntries === entries) return lastSnapshot.result

    const changedIndices: number[] = []
    for (let i = 0; i < entries.length; i += 1) {
      if (entries[i] !== prevEntries[i]) {
        changedIndices.push(i)
        if (changedIndices.length > 500) break
      }
    }

    if (changedIndices.length === 0) return lastSnapshot.result

    if (changedIndices.length <= 500) {
      const next: TranslateEntryStats = {
        ...lastSnapshot.result,
        visibleEntries: hideDeveloperNotes ? lastSnapshot.result.visibleEntries.slice() : entries
      }
      const visMap = lastSnapshot.visibleIndexByEntryIndex
      let structureValid = true

      for (const idx of changedIndices) {
        const prevEntry = prevEntries[idx]!
        const nextEntry = entries[idx]!
        const oldFlags = computeEntryFlags(prevEntry, hideDeveloperNotes)
        const newFlags = computeEntryFlags(nextEntry, hideDeveloperNotes)

        if (hideDeveloperNotes) {
          if (oldFlags.visible !== newFlags.visible || !visMap) {
            structureValid = false
            break
          }
          const visIdx = visMap[idx]
          if (visIdx >= 0) next.visibleEntries[visIdx] = nextEntry
        }

        if (oldFlags.translated !== newFlags.translated)
          next.translated += newFlags.translated ? 1 : -1
        if (oldFlags.untranslated !== newFlags.untranslated)
          next.untranslated += newFlags.untranslated ? 1 : -1
        if (oldFlags.verified !== newFlags.verified)
          next.verified += newFlags.verified ? 1 : -1
        if (oldFlags.dictionary !== newFlags.dictionary)
          next.dictionary += newFlags.dictionary ? 1 : -1
        if (oldFlags.tags !== newFlags.tags) next.tags += newFlags.tags ? 1 : -1
        if (oldFlags.brackets !== newFlags.brackets)
          next.brackets += newFlags.brackets ? 1 : -1
        if (oldFlags.needsReview !== newFlags.needsReview)
          next.needsReview += newFlags.needsReview ? 1 : -1
        if (oldFlags.warnings !== newFlags.warnings)
          next.warnings += newFlags.warnings ? 1 : -1
        if (oldFlags.tagMismatchWarnings !== newFlags.tagMismatchWarnings)
          next.tagMismatchWarnings += newFlags.tagMismatchWarnings ? 1 : -1
        if (oldFlags.capitalizationWarnings !== newFlags.capitalizationWarnings)
          next.capitalizationWarnings += newFlags.capitalizationWarnings ? 1 : -1
        if (oldFlags.englishResidueWarnings !== newFlags.englishResidueWarnings)
          next.englishResidueWarnings += newFlags.englishResidueWarnings ? 1 : -1
        if (oldFlags.quoteMismatches !== newFlags.quoteMismatches)
          next.quoteMismatches += newFlags.quoteMismatches ? 1 : -1
      }

      if (structureValid) {
        lastSnapshot = {
          entries,
          hideDeveloperNotes,
          result: next,
          visibleIndexByEntryIndex: visMap
        }
        return next
      }
    }
  }

  // Full initial pass (runs once on project load or when hideDeveloperNotes toggles).
  const visibleEntries = hideDeveloperNotes ? ([] as TranslationSessionEntry[]) : entries
  const visibleIndexByEntryIndex = hideDeveloperNotes ? new Int32Array(entries.length).fill(-1) : null
  let translated = 0
  let untranslated = 0
  let verified = 0
  let dictionary = 0
  let tags = 0
  let brackets = 0
  let needsReview = 0
  let warnings = 0
  let tagMismatchWarnings = 0
  let capitalizationWarnings = 0
  let englishResidueWarnings = 0
  let quoteMismatches = 0

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!
    const flags = computeEntryFlags(entry, hideDeveloperNotes)
    if (!flags.visible) continue
    if (hideDeveloperNotes) {
      visibleIndexByEntryIndex![i] = visibleEntries.length
      visibleEntries.push(entry)
    }
    if (flags.translated) translated += 1
    if (flags.untranslated) untranslated += 1
    if (flags.verified) verified += 1
    if (flags.dictionary) dictionary += 1
    if (flags.tags) tags += 1
    if (flags.brackets) brackets += 1
    if (flags.needsReview) needsReview += 1
    if (flags.warnings) warnings += 1
    if (flags.tagMismatchWarnings) tagMismatchWarnings += 1
    if (flags.capitalizationWarnings) capitalizationWarnings += 1
    if (flags.englishResidueWarnings) englishResidueWarnings += 1
    if (flags.quoteMismatches) quoteMismatches += 1
  }

  const result: TranslateEntryStats = {
    visibleEntries,
    translated,
    untranslated,
    verified,
    dictionary,
    tags,
    brackets,
    needsReview,
    warnings,
    tagMismatchWarnings,
    capitalizationWarnings,
    englishResidueWarnings,
    quoteMismatches
  }
  lastSnapshot = { entries, hideDeveloperNotes, result, visibleIndexByEntryIndex }
  return result
}
