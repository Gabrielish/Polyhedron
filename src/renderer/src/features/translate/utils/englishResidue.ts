import type { TranslationSessionEntry } from '@/context/TranslationSession'
import { normalizeSearchText } from '@/utils/search'

const APPROVED_RESIDUE_STORAGE_KEY = 'polyhedron:translate-approved-english-residue'
const APPROVED_FILTER_WARNING_STORAGE_KEY = 'polyhedron:translate-approved-filter-warnings'

// Common English and Romanian words that can legitimately overlap between a
// source sentence and its Romanian translation. The detector focuses on
// content words copied from the source, rather than trying to spell-check RO.
const ignoredWords = new Set(
  `a an and are as at be been being but by can could did do does for from had has have he her here hers him his how i if in into is it its may me might more most must my no nor not of on once one or our ours out over own she should so some such than that the their theirs them then there these they this those through to too under until up us very was we were what when where which who whom why will with would you your yours
  acel acea acest aceasta acestia aceste acelasi aceea acele acei aici acum ai aia al ale alegem am an ani ar are asa asadar asupra ati au avea avem avem azi ba bine bucata care ce cel cea cei cele chiar ci cinci ca cand cat cate ceva cine circa clar cu cum cumva da daca dar de decat deci desi din dupa ea ei el ele eram era este esti eu face facem faci facut fara fel fiind fie fiindca fost foarte iar ii il in intre isi la le li lor lui mai mare mea mei mele mereu mi mic mine minus meu mie mod multe multi mult nimic noi noastre nostri noua nu o ori oras oricum parte pas pe pentru peste poate pot prea prin pana pe sau se si spre sub sunt suntem sunteti sa te tine tu tot toate toti un una unele unii unul va v-am v-au voi vom vor vremea zi`
    .trim()
    .split(/\s+/)
)

const residueCache = new WeakMap<object, { source: string; target: string; words: string[] }>()
let approvedResidueCache: Record<string, string> | null = null
let approvedFilterWarningsCache: Record<'danger' | 'quote-mismatch', Record<string, string>> | null = null

function comparableTokens(text: string): string[] {
  return (
    normalizeSearchText(text.replace(/<[^>]*>/g, ' ').replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ')).match(
      /[\p{L}\p{N}]+/gu
    ) ?? []
  )
}

export function getUntranslatedEnglishWords(entry: TranslationSessionEntry): string[] {
  if (!entry.target.trim() || !entry.source.trim()) return []
  const cached = residueCache.get(entry)
  if (cached?.source === entry.source && cached.target === entry.target) return cached.words

  const sourceWords = new Set(comparableTokens(entry.source))
  const words = [...new Set(comparableTokens(entry.target))].filter(
    (word) => word.length >= 3 && sourceWords.has(word) && !ignoredWords.has(word)
  )
  residueCache.set(entry, { source: entry.source, target: entry.target, words })
  return words
}

function approvalKey(entry: TranslationSessionEntry): string {
  return `${entry.uid}\u0000${entry.source}`
}

function readApprovedResidue(): Record<string, string> {
  if (approvedResidueCache) return approvedResidueCache
  try {
    const stored = window.localStorage.getItem(APPROVED_RESIDUE_STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : {}
    approvedResidueCache =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, string>)
        : {}
  } catch {
    approvedResidueCache = {}
  }
  return approvedResidueCache
}

export function isEnglishResidueApproved(entry: TranslationSessionEntry): boolean {
  return readApprovedResidue()[approvalKey(entry)] === entry.target
}

export function approveEnglishResidues(entries: readonly TranslationSessionEntry[]): void {
  const approved = readApprovedResidue()
  for (const entry of entries) approved[approvalKey(entry)] = entry.target
  approvedResidueCache = approved
  try {
    window.localStorage.setItem(APPROVED_RESIDUE_STORAGE_KEY, JSON.stringify(approved))
  } catch {
    // Keep the action usable if browser storage is unavailable for any reason.
  }
}

function readApprovedFilterWarnings(): Record<'danger' | 'quote-mismatch', Record<string, string>> {
  if (approvedFilterWarningsCache) return approvedFilterWarningsCache
  try {
    const stored = window.localStorage.getItem(APPROVED_FILTER_WARNING_STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : {}
    const record = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Partial<Record<'danger' | 'quote-mismatch', Record<string, string>>>
      : {}
    approvedFilterWarningsCache = {
      danger: record.danger ?? {},
      'quote-mismatch': record['quote-mismatch'] ?? {}
    }
  } catch {
    approvedFilterWarningsCache = { danger: {}, 'quote-mismatch': {} }
  }
  return approvedFilterWarningsCache
}

export function isFilterWarningApproved(
  entry: TranslationSessionEntry,
  category: 'danger' | 'quote-mismatch'
): boolean {
  return readApprovedFilterWarnings()[category][approvalKey(entry)] === entry.target
}

export function hasAnyApprovedWarnings(): boolean {
  const residue = readApprovedResidue()
  for (const _ in residue) return true
  const warnings = readApprovedFilterWarnings()
  for (const _ in warnings.danger) return true
  for (const _ in warnings['quote-mismatch']) return true
  return false
}

export function approveFilterWarnings(
  entries: readonly TranslationSessionEntry[],
  category: 'danger' | 'quote-mismatch'
): void {
  const approvals = readApprovedFilterWarnings()
  for (const entry of entries) approvals[category][approvalKey(entry)] = entry.target
  approvedFilterWarningsCache = approvals
  try {
    window.localStorage.setItem(APPROVED_FILTER_WARNING_STORAGE_KEY, JSON.stringify(approvals))
  } catch {
    // Keep the action usable if browser storage is unavailable for any reason.
  }
}
