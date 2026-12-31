import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react'
import { getReferenceLinks, getReferenceTags, type ReferenceTag } from '@/data/gameReference'
import {
  matchesDialogueFilters,
  matchesDialogueScope,
  type DialogueFilter,
  type DialogueScope
} from '@/data/dialogReference'
import { i18n } from '@/i18n'
import { saveTranslations } from '@/features/translate/utils/saveTranslations'
import type { TranslationHistoryEntry, XmlEntry, XmlLoadProgress } from '@/types'
import { normalizeSearchText, stripSearchDiacritics } from '@/utils/search'
import { hasLarianTagMismatch } from '@/utils/larianTags'
import { hasQuoteStyleMismatch } from '@/utils/quoteStyle'
import {
  getUntranslatedEnglishWords,
  isEnglishResidueApproved,
  isFilterWarningApproved
} from '@/features/translate/utils/englishResidue'
import type { GameProfileId } from '@/features/translate/gameProfiles'
import { prepareSessionEntries } from '@/features/translate/utils/prepareSessionEntries'
import { isDeveloperNote } from '../../../shared/developer-notes'
import { useLocation } from 'react-router-dom'

export interface TranslationSessionEntry extends XmlEntry {
  rowId: string
}
export type { TranslationHistoryEntry }
export type GenderVariant = 'default' | 'female' | 'neutral'
export type ReviewStatus = 'untranslated' | 'not-verified' | 'needs-review' | 'verified'

type Phase = 'idle' | 'loading' | 'loaded'

export type FilterMode =
  | 'all'
  | 'untranslated'
  | 'translated'
  | 'dictionary'
  | 'tags'
  | 'brackets'
  | 'needs-review'
  | 'has-notes'
  | 'warnings'
  | 'quote-mismatch'
export interface FilterSpec {
  mode: FilterMode
  notedEntryKeys?: ReadonlySet<string>
  warningSubfilter?: 'all' | 'english-residue' | 'tag-mismatch' | 'capitalization'
  referenceTag: ReferenceTag | 'all'
  dialogueFilters: DialogueFilter[]
  dialogueScope: DialogueScope | null
  search: string
  exactMatch: boolean
  startsWith: boolean
  endsWith?: boolean
  matchCase?: boolean
  wholeWord?: boolean
  allWords?: boolean
  searchField?: 'all' | 'source' | 'target'
  translationSearch?: string
  dualSearch?: boolean
  dualSearchExclude?: boolean
  linkNameDescription: boolean
}
export type SelectionState =
  | { kind: 'explicit'; uids: Set<string> }
  | { kind: 'all-matching'; filter: FilterSpec; excluded: Set<string> }

// private helpers - mirror predicates from TranslationGrid so entryMatchesFilter stays pure
function getCategory(entry: TranslationSessionEntry): 'dictionary' | 'tool' | 'manual' | 'none' {
  if (entry.matchType === 'mod-text' || entry.matchType === 'text') return 'dictionary'
  if (entry.matchType === 'manual') return 'manual'
  if (entry.target.trim()) return 'tool'
  return 'none'
}

function hasXmlTags(entry: TranslationSessionEntry): boolean {
  return /(<[^>]+>|\{[^}]+\})/.test(entry.source)
}

type CachedSearchText = {
  source: string
  sourceCaseSensitive?: string
  target: string
  targetCaseSensitive?: string
  targetRaw: string
}

// Search is run against the complete localization list for every query.
// Compute case-insensitive fields first and lazily populate case-sensitive
// fields only if Match Case is toggled on, cutting work in half.
const searchTextCache = new WeakMap<TranslationSessionEntry, CachedSearchText>()
const sourceNormalizedCache = new Map<string, string>()

function getNormalizedSource(source: string): string {
  const cached = sourceNormalizedCache.get(source)
  if (cached !== undefined) return cached
  const normalized = normalizeSearchText(source)
  if (sourceNormalizedCache.size > 300_000) sourceNormalizedCache.clear()
  sourceNormalizedCache.set(source, normalized)
  return normalized
}

function getCachedSearchText(entry: TranslationSessionEntry, needCaseSensitive = false): CachedSearchText {
  let cached = searchTextCache.get(entry)
  if (!cached || cached.targetRaw !== entry.target) {
    cached = {
      source: getNormalizedSource(entry.source),
      target: normalizeSearchText(entry.target),
      targetRaw: entry.target
    }
    searchTextCache.set(entry, cached)
  }
  if (needCaseSensitive && cached.sourceCaseSensitive === undefined) {
    cached.sourceCaseSensitive = stripSearchDiacritics(entry.source)
    cached.targetCaseSensitive = stripSearchDiacritics(entry.target)
  }
  return cached
}

/** Pre-warm the search cache in small idle slices right after session load so first search is instant. */
function scheduleSearchCacheWarmup(entries: readonly TranslationSessionEntry[]): () => void {
  let cancelled = false
  let index = 0
  let handle = 0
  const CHUNK_SIZE = 10_000

  const runChunk = () => {
    if (cancelled) return
    const end = Math.min(entries.length, index + CHUNK_SIZE)
    for (; index < end; index += 1) {
      getCachedSearchText(entries[index]!, false)
    }
    if (index < entries.length && !cancelled) {
      if (typeof window.requestIdleCallback === 'function') {
        handle = window.requestIdleCallback(runChunk, { timeout: 250 })
      } else {
        handle = window.setTimeout(runChunk, 16)
      }
    }
  }

  handle = window.setTimeout(runChunk, 120)
  return () => {
    cancelled = true
    window.clearTimeout(handle)
    if (typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(handle)
    }
  }
}

export { isDeveloperNote }

export function createEntrySearchMatcher(
  query: string,
  exactMatch: boolean,
  startsWith = false,
  options: {
    matchCase?: boolean
    wholeWord?: boolean
    allWords?: boolean
    endsWith?: boolean
    searchField?: 'all' | 'source' | 'target'
    includeId?: boolean
  } = {}
): (entry: TranslationSessionEntry) => boolean {
  const matchCase = options.matchCase ?? false
  const wholeWord = options.wholeWord ?? false
  const allWords = options.allWords ?? false
  const endsWith = options.endsWith ?? false
  const searchField = options.searchField ?? 'all'
  const includeId = options.includeId ?? false
  const normalizedQuery = matchCase
    ? stripSearchDiacritics(query.trim())
    : normalizeSearchText(query.trim())
  const queryTerms = allWords ? normalizedQuery.split(/\s+/).filter(Boolean) : []
  const wholeWordPattern = wholeWord
    ? new RegExp(
        `(?<![\\p{L}\\p{N}_])${normalizedQuery.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`,
        'u'
      )
    : null
  const matches = (normalizedValue: string): boolean => {
    if (allWords) {
      return queryTerms.length > 0 && queryTerms.every((term) => {
        if (!wholeWord) return normalizedValue.includes(term)
        const pattern = new RegExp(
          `(?<![\\p{L}\\p{N}_])${term.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`,
          'u'
        )
        return pattern.test(normalizedValue)
      })
    }
    if (startsWith) {
      return normalizedValue.startsWith(normalizedQuery)
    }
    if (endsWith) {
      return normalizedValue.endsWith(normalizedQuery)
    }
    if (exactMatch) {
      return normalizedValue === normalizedQuery
    }
    if (!wholeWord) return normalizedValue.includes(normalizedQuery)
    return wholeWordPattern?.test(normalizedValue) ?? false
  }

  return (entry: TranslationSessionEntry): boolean => {
    const cached = getCachedSearchText(entry, matchCase)
    const source = matchCase ? cached.sourceCaseSensitive! : cached.source
    const target = matchCase ? cached.targetCaseSensitive! : cached.target
    if (searchField === 'source') return matches(source)
    if (searchField === 'target') return matches(target)
    return matches(source) || matches(target) || (includeId && matches(matchId(entry.uid, matchCase)))
  }
}

function matchId(value: string, matchCase: boolean): string {
  return matchCase ? stripSearchDiacritics(value) : normalizeSearchText(value)
}

export function entryMatchesSearch(
  entry: TranslationSessionEntry,
  query: string,
  exactMatch: boolean,
  startsWith = false,
  options: {
    matchCase?: boolean
    wholeWord?: boolean
    allWords?: boolean
    endsWith?: boolean
    searchField?: 'all' | 'source' | 'target'
  } = {}
): boolean {
  return createEntrySearchMatcher(query, exactMatch, startsWith, options)(entry)
}

export function entryMatchesFilter(entry: TranslationSessionEntry, filter: FilterSpec): boolean {
  if (filter.mode === 'untranslated' && entry.target.trim()) return false
  if (filter.mode === 'translated' && !entry.target.trim()) return false
  if (filter.mode === 'dictionary' && getCategory(entry) !== 'dictionary') return false
  if (filter.mode === 'tags' && !hasXmlTags(entry)) return false
  if (filter.mode === 'brackets' && !/\[[^\]\r\n]+\]/.test(entry.source)) return false
  if (filter.mode === 'needs-review' && !entry.needsReview) return false
  if (filter.mode === 'has-notes' && !filter.notedEntryKeys?.has(entry.uid || entry.rowId)) return false
  if (filter.mode === 'warnings') {
    if (isFilterWarningApproved(entry, 'danger')) return false
    const hasTagMismatch = hasLarianTagMismatch(entry.source, entry.target)
    const hasCapitalizationProblem = hasCapitalizationMismatch(entry)
    const hasEnglishResidue =
      getUntranslatedEnglishWords(entry).length > 0 && !isEnglishResidueApproved(entry)
    const subfilter = filter.warningSubfilter ?? 'all'
    if (subfilter === 'tag-mismatch' && !hasTagMismatch) return false
    if (subfilter === 'capitalization' && !hasCapitalizationProblem) return false
    if (subfilter === 'english-residue' && !hasEnglishResidue) return false
    if (subfilter === 'all' && !hasTagMismatch && !hasCapitalizationProblem && !hasEnglishResidue)
      return false
  }
  if (
    filter.mode === 'quote-mismatch' &&
    (!hasQuoteStyleMismatch(entry.source, entry.target) ||
      isFilterWarningApproved(entry, 'quote-mismatch'))
  ) return false
  if (
    filter.referenceTag !== 'all' &&
    !getReferenceTags(entry.source).includes(filter.referenceTag)
  ) {
    return false
  }
  if (!matchesDialogueFilters(entry.source, filter.dialogueFilters)) return false
  if (!matchesDialogueScope(entry.source, filter.dialogueScope)) return false
  if (filter.dualSearch) {
    if (filter.search && !entryMatchesSearch(
      entry,
      filter.search,
      filter.exactMatch,
      filter.startsWith,
      { matchCase: filter.matchCase, wholeWord: filter.wholeWord, allWords: filter.allWords, endsWith: filter.endsWith, searchField: 'source' }
    )) return false
    if (filter.dualSearchExclude) {
      const excludedQuery = filter.translationSearch || filter.search
      if (excludedQuery && entryMatchesSearch(
        entry,
        excludedQuery,
        filter.exactMatch,
        filter.startsWith,
        { matchCase: filter.matchCase, wholeWord: filter.wholeWord, allWords: filter.allWords, endsWith: filter.endsWith, searchField: 'target' }
      )) return false
      return true
    }
    if (filter.translationSearch && !entryMatchesSearch(
      entry,
      filter.translationSearch,
      filter.exactMatch,
      filter.startsWith,
      { matchCase: filter.matchCase, wholeWord: filter.wholeWord, allWords: filter.allWords, endsWith: filter.endsWith, searchField: 'target' }
    )) return false
    return true
  }
  if (filter.search) {
    const directMatch = entryMatchesSearch(
      entry,
      filter.search,
      filter.exactMatch,
      filter.startsWith,
      { matchCase: filter.matchCase, wholeWord: filter.wholeWord, allWords: filter.allWords, endsWith: filter.endsWith, searchField: filter.searchField }
    )
    if (directMatch) return true
    if (filter.linkNameDescription) {
      const query = filter.search.toLowerCase()
      return getReferenceLinks(entry.source).some((link) =>
        filter.exactMatch
          ? link.text.toLowerCase() === query
          : link.text.toLowerCase().includes(query)
      )
    }
    return false
  }
  return true
}

export function hasCapitalizationMismatch(entry: TranslationSessionEntry): boolean {
  if (!entry.target.trim()) return false
  const firstLetter = (value: string): string | undefined =>
    value.replace(/<[^>]*>/g, '').match(/\p{L}/u)?.[0]
  const sourceLetter = firstLetter(entry.source)
  const targetLetter = firstLetter(entry.target)
  if (!sourceLetter || !targetLetter) return false
  return (
    sourceLetter !== sourceLetter.toLocaleLowerCase() &&
    targetLetter !== targetLetter.toLocaleUpperCase() &&
    targetLetter === targetLetter.toLocaleLowerCase()
  )
}

export interface TranslationSessionState {
  phase: Phase
  loadingLabel: string
  loadingProgress: XmlLoadProgress | null
  entries: TranslationSessionEntry[]
  rowIndexById: Map<string, number>
  sourceFrequencies: Map<string, number>
  targetFrequencies: Map<string, number>
  selection: SelectionState
  modName: string
  gameProfile: GameProfileId
  sourceLang: string
  targetLang: string
  inputPath: string | null
  storedPath: string | null
}

export function materializeSelectedEntries(
  state: TranslationSessionState
): TranslationSessionEntry[] {
  const { selection, entries, rowIndexById } = state
  if (selection.kind === 'explicit') {
    if (selection.uids.size === 0) return []
    const indices: number[] = []
    for (const uid of selection.uids) {
      const idx = rowIndexById.get(uid)
      if (idx !== undefined) indices.push(idx)
    }
    indices.sort((a, b) => a - b)
    const result = new Array<TranslationSessionEntry>(indices.length)
    for (let i = 0; i < indices.length; i += 1) {
      result[i] = entries[indices[i]]
    }
    return result
  }
  return entries.filter(
    (e) => entryMatchesFilter(e, selection.filter) && !selection.excluded.has(e.rowId)
  )
}

const EMPTY_EXPLICIT: SelectionState = { kind: 'explicit', uids: new Set() }

function appendHistory(
  entry: TranslationSessionEntry,
  change: Omit<TranslationHistoryEntry, 'id' | 'changedAt'>
): TranslationHistoryEntry[] {
  const next = [
    ...(entry.history ?? []),
    { ...change, id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, changedAt: Date.now() }
  ]
  return next.slice(-50)
}

type Action =
  | { type: 'SET_PHASE'; phase: Phase; loadingLabel?: string }
  | { type: 'SET_LOADING_PROGRESS'; progress: XmlLoadProgress | null }
  | { type: 'SET_ENTRIES'; entries: TranslationSessionEntry[] }
  | { type: 'UPDATE_ENTRY'; rowId: string; target: string }
  | { type: 'UPDATE_GENDER_VARIANT'; rowId: string; variant: GenderVariant; target: string }
  | { type: 'RESTORE_EDIT'; rowId: string; field: 'target' | GenderVariant; value: string }
  | { type: 'MARK_MANUAL'; rowId: string }
  | { type: 'TOGGLE_NEEDS_REVIEW'; rowId: string }
  | { type: 'SET_NEEDS_REVIEW'; rowId: string; enabled: boolean; reason: string }
  | { type: 'SET_REVIEW_STATUS'; rowId: string; status: ReviewStatus }
  | { type: 'DELETE_HISTORY_ENTRY'; rowId: string; historyId: string }
  | { type: 'SELECT_ALL_MATCHING'; filter: FilterSpec }
  | { type: 'SELECT_ROWS'; rowIds: string[] }
  | { type: 'SET_ROWS_SELECTED'; rowIds: string[]; selected: boolean }
  | { type: 'TOGGLE_ENTRY'; rowId: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'SET_MOD_NAME'; name: string }
  | { type: 'SET_GAME_PROFILE'; profile: GameProfileId }
  | { type: 'SET_SOURCE_LANG'; lang: string }
  | { type: 'SET_TARGET_LANG'; lang: string }
  | { type: 'SET_INPUT_PATH'; path: string }
  | { type: 'SET_STORED_PATH'; path: string }
  | { type: 'RESET' }

function updateSingleEntry(
  state: TranslationSessionState,
  rowId: string,
  updater: (entry: TranslationSessionEntry) => TranslationSessionEntry | null
): TranslationSessionState {
  const index = state.rowIndexById.get(rowId)
  if (index === undefined) return state
  const current = state.entries[index]
  if (!current) return state
  const updated = updater(current)
  if (!updated || updated === current) return state
  const nextEntries = state.entries.slice()
  nextEntries[index] = updated
  return { ...state, entries: nextEntries }
}

function reducer(state: TranslationSessionState, action: Action): TranslationSessionState {
  switch (action.type) {
    case 'SET_PHASE':
      return {
        ...state,
        phase: action.phase,
        loadingLabel: action.phase === 'loading' ? (action.loadingLabel ?? state.loadingLabel) : '',
        loadingProgress: action.phase === 'loading' && !action.loadingLabel ? state.loadingProgress : null
      }
    case 'SET_LOADING_PROGRESS':
      return { ...state, loadingProgress: action.progress }
    case 'SET_ENTRIES': {
      const rowIndexById = new Map<string, number>()
      const sourceFrequencies = new Map<string, number>()
      for (let i = 0; i < action.entries.length; i += 1) {
        const entry = action.entries[i]
        rowIndexById.set(entry.rowId, i)
        sourceFrequencies.set(entry.source, (sourceFrequencies.get(entry.source) ?? 0) + 1)
      }
      return {
        ...state,
        entries: action.entries,
        rowIndexById,
        sourceFrequencies,
        selection: EMPTY_EXPLICIT,
        phase: 'loaded',
        loadingLabel: '',
        loadingProgress: null
      }
    }
    case 'UPDATE_ENTRY':
      return updateSingleEntry(state, action.rowId, (e) => {
        if (e.target === action.target) return null
        return {
          ...e,
          target: action.target,
          history: action.target.trim()
            ? appendHistory(e, {
                kind: 'translation',
                variant: 'default',
                value: action.target,
                previousValue: e.target
              })
            : e.history
        }
      })
    case 'UPDATE_GENDER_VARIANT':
      return updateSingleEntry(state, action.rowId, (entry) => {
        if (entry.genderTargets?.[action.variant] === action.target) return null
        return {
          ...entry,
          genderTargets: {
            ...(entry.genderTargets ?? {}),
            [action.variant]: action.target
          },
          history: action.target.trim()
            ? appendHistory(entry, {
                kind: 'gender',
                variant: action.variant,
                value: action.target,
                previousValue: entry.genderTargets?.[action.variant] ?? ''
              })
            : entry.history
        }
      })
    case 'RESTORE_EDIT':
      return updateSingleEntry(state, action.rowId, (entry) => {
        if (action.field === 'target') {
          if (entry.target === action.value) return null
          return {
            ...entry,
            target: action.value,
            history: action.value.trim()
              ? appendHistory(entry, {
                  kind: 'translation',
                  variant: 'default',
                  value: action.value,
                  previousValue: entry.target
                })
              : entry.history
          }
        }
        const variant = action.field as GenderVariant
        const previousValue = entry.genderTargets?.[variant] ?? ''
        if (previousValue === action.value) return null
        return {
          ...entry,
          genderTargets: { ...(entry.genderTargets ?? {}), [variant]: action.value },
          history: action.value.trim()
            ? appendHistory(entry, {
                kind: 'gender',
                variant,
                value: action.value,
                previousValue
              })
            : entry.history
        }
      })
    case 'MARK_MANUAL':
      return updateSingleEntry(state, action.rowId, (e) =>
        e.matchType === 'manual' && e.reviewStatus === 'needs-review'
          ? null
          : { ...e, matchType: 'manual', reviewStatus: 'needs-review' }
      )
    case 'SET_REVIEW_STATUS':
      return updateSingleEntry(state, action.rowId, (e) =>
        e.reviewStatus === action.status
          ? null
          : {
              ...e,
              reviewStatus: action.status,
              history: appendHistory(e, {
                kind: 'review',
                value: action.status,
                reviewStatus: action.status
              })
            }
      )
    case 'TOGGLE_NEEDS_REVIEW':
      return updateSingleEntry(state, action.rowId, (e) => ({
        ...e,
        needsReview: !e.needsReview,
        needsReviewReason: e.needsReview ? '' : e.needsReviewReason,
        history: appendHistory(e, { kind: 'needs-review', value: String(!e.needsReview) })
      }))
    case 'SET_NEEDS_REVIEW':
      return updateSingleEntry(state, action.rowId, (e) => ({
        ...e,
        needsReview: action.enabled,
        needsReviewReason: action.enabled ? action.reason : '',
        history:
          e.needsReview === action.enabled && e.needsReviewReason === action.reason
            ? e.history
            : appendHistory(e, { kind: 'needs-review', value: String(action.enabled) })
      }))
    case 'DELETE_HISTORY_ENTRY':
      return updateSingleEntry(state, action.rowId, (e) => ({
        ...e,
        history: (e.history ?? []).filter((change) => change.id !== action.historyId)
      }))
    case 'SELECT_ALL_MATCHING':
      return {
        ...state,
        selection: { kind: 'all-matching', filter: action.filter, excluded: new Set() }
      }
    case 'SELECT_ROWS':
      return { ...state, selection: { kind: 'explicit', uids: new Set(action.rowIds) } }
    case 'SET_ROWS_SELECTED': {
      const { selection } = state
      if (selection.kind === 'explicit') {
        const uids = new Set(selection.uids)
        let changed = false
        for (const rowId of action.rowIds) {
          if (action.selected) {
            if (!uids.has(rowId)) {
              uids.add(rowId)
              changed = true
            }
          } else if (uids.delete(rowId)) {
            changed = true
          }
        }
        return changed ? { ...state, selection: { kind: 'explicit', uids } } : state
      }
      const excluded = new Set(selection.excluded)
      let changed = false
      for (const rowId of action.rowIds) {
        if (action.selected) {
          if (excluded.delete(rowId)) changed = true
        } else if (!excluded.has(rowId)) {
          excluded.add(rowId)
          changed = true
        }
      }
      return changed ? { ...state, selection: { ...selection, excluded } } : state
    }
    case 'TOGGLE_ENTRY': {
      const { selection } = state
      if (selection.kind === 'explicit') {
        const uids = new Set(selection.uids)
        if (uids.has(action.rowId)) uids.delete(action.rowId)
        else uids.add(action.rowId)
        return { ...state, selection: { kind: 'explicit', uids } }
      }
      // all-matching: toggle exclusion (excluded = visually unchecked)
      const excluded = new Set(selection.excluded)
      if (excluded.has(action.rowId)) excluded.delete(action.rowId)
      else excluded.add(action.rowId)
      return { ...state, selection: { ...selection, excluded } }
    }
    case 'CLEAR_SELECTION':
      if (state.selection.kind === 'explicit' && state.selection.uids.size === 0) return state
      return { ...state, selection: EMPTY_EXPLICIT }
    case 'SET_MOD_NAME':
      return { ...state, modName: action.name }
    case 'SET_GAME_PROFILE':
      return { ...state, gameProfile: action.profile }
    case 'SET_SOURCE_LANG':
      return { ...state, sourceLang: action.lang }
    case 'SET_TARGET_LANG':
      return { ...state, targetLang: action.lang }
    case 'SET_INPUT_PATH':
      return { ...state, inputPath: action.path }
    case 'SET_STORED_PATH':
      return { ...state, storedPath: action.path }
    case 'RESET':
      return {
        ...state,
        phase: 'idle',
        loadingLabel: '',
        loadingProgress: null,
        entries: [],
        rowIndexById: new Map<string, number>(),
        sourceFrequencies: new Map<string, number>(),
        targetFrequencies: new Map<string, number>(),
        selection: EMPTY_EXPLICIT,
        inputPath: null,
        storedPath: null
      }
    default:
      return state
  }
}

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

interface TranslationSessionContext extends TranslationSessionState {
  autoOpening: boolean
  todayProgress: number
  autoSaveStatus: AutoSaveStatus
  saveNow: () => Promise<number>
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  // new selection API
  selectAllMatching: (filter: FilterSpec) => void
  selectRows: (rowIds: string[]) => void
  toggleEntry: (rowId: string) => void
  clearSelection: () => void
  isSelected: (rowId: string) => boolean
  selectedCount: number
  // compat shims - replaced in task 05
  /** @deprecated use isSelected */
  selectedUids: Set<string>
  /** @deprecated use toggleEntry */
  selectEntry: (rowId: string, selected: boolean) => void
  /** @deprecated use selectAllMatching */
  selectEntries: (rowIds: string[], selected: boolean) => void
  // other
  loadSession: (
    inputPath: string,
    sourceLang: string,
    targetLang: string,
    modName: string,
    options?: { storedPath?: string; gameProfile?: GameProfileId }
  ) => Promise<void>
  updateEntry: (rowId: string, target: string) => void
  updateGenderVariant: (rowId: string, variant: GenderVariant, target: string) => void
  markManual: (rowId: string) => void
  toggleNeedsReview: (rowId: string) => void
  setNeedsReview: (rowId: string, enabled: boolean, reason: string) => void
  setReviewStatus: (rowId: string, status: ReviewStatus) => void
  deleteHistoryEntry: (rowId: string, historyId: string) => void
  setModName: (name: string) => void
  setGameProfile: (profile: GameProfileId) => void
  setSourceLang: (lang: string) => void
  setTargetLang: (lang: string) => void
  resetSession: () => void
}

const Context = createContext<TranslationSessionContext | null>(null)

const DEFAULT_SOURCE = 'en'
const DEFAULT_TARGET = 'ro'
const DAILY_PROGRESS_KEY = 'polyhedron.daily-progress'

type DailyProgress = { date: string; count: number; ids: string[] }
type TranslationEdit = {
  rowId: string
  field: 'target' | GenderVariant
  before: string
  after: string
  changedAt: number
  scope: string
}

function popLatestEditForScope(stack: TranslationEdit[], scope: string): TranslationEdit | undefined {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    if (stack[index]?.scope === scope) return stack.splice(index, 1)[0]
  }
  return undefined
}

function readDailyProgress(): DailyProgress {
  const date = new Date().toISOString().slice(0, 10)
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(DAILY_PROGRESS_KEY) ?? ''
    ) as Partial<DailyProgress>
    if (saved.date === date && Array.isArray(saved.ids)) {
      return { date, count: saved.ids.length, ids: saved.ids }
    }
  } catch {
    // Start a clean daily counter when storage is empty or malformed.
  }
  return { date, count: 0, ids: [] }
}

export function TranslationSessionProvider({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const location = useLocation()
  const [state, dispatch] = useReducer(reducer, {
    phase: 'idle',
    loadingLabel: '',
    loadingProgress: null,
    entries: [],
    rowIndexById: new Map<string, number>(),
    sourceFrequencies: new Map<string, number>(),
    targetFrequencies: new Map<string, number>(),
    selection: EMPTY_EXPLICIT,
    modName: '',
    gameProfile: 'bg3',
    sourceLang: DEFAULT_SOURCE,
    targetLang: DEFAULT_TARGET,
    inputPath: null,
    storedPath: null
  })
  const targetFrequenciesRef = useRef<Map<string, number>>(new Map())
  const updateTargetFrequency = useCallback((previousTarget: string, nextTarget: string) => {
    if (previousTarget === nextTarget) return
    const map = targetFrequenciesRef.current
    if (previousTarget) {
      const count = map.get(previousTarget) ?? 0
      if (count <= 1) map.delete(previousTarget)
      else map.set(previousTarget, count - 1)
    }
    if (nextTarget) {
      map.set(nextTarget, (map.get(nextTarget) ?? 0) + 1)
    }
  }, [])
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>(readDailyProgress)
  const [autoOpening, setAutoOpening] = useState(true)
  const undoStack = useRef<TranslationEdit[]>([])
  const redoStack = useRef<TranslationEdit[]>([])
  const [editHistoryVersion, setEditHistoryVersion] = useState(0)
  const [editVersion, setEditVersion] = useState(0)
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('idle')
  const autoSaveTimerRef = useRef<number | null>(null)
  const autoSaveIdleRef = useRef<number | null>(null)
  const autoSaveInFlightRef = useRef(false)
  const savedEditVersionRef = useRef(0)
  const latestEditVersionRef = useRef(0)
  const dirtyRowVersionsRef = useRef<Map<string, number>>(new Map())
  const markDirty = useCallback((rowId: string) => {
    latestEditVersionRef.current += 1
    dirtyRowVersionsRef.current.set(rowId, latestEditVersionRef.current)
    setEditVersion(latestEditVersionRef.current)
    setAutoSaveStatus('pending')
  }, [])
  const activeEditScope = useRef(location.pathname)
  activeEditScope.current = location.pathname
  const updateEditHistoryState = useCallback(() => {
    setEditHistoryVersion((version) => version + 1)
  }, [])
  const clearEditHistory = useCallback(() => {
    undoStack.current = []
    redoStack.current = []
    updateEditHistoryState()
  }, [updateEditHistoryState])
  const recordEdit = useCallback((rowId: string, field: TranslationEdit['field'], before: string, after: string) => {
    if (before === after) return
    const now = Date.now()
    const previous = undoStack.current.at(-1)
    const scope = activeEditScope.current
    if (previous && previous.scope === scope && previous.rowId === rowId && previous.field === field && now - previous.changedAt < 800) {
      previous.after = after
      previous.changedAt = now
    } else {
      undoStack.current.push({ rowId, field, before, after, changedAt: now, scope })
    }
    if (undoStack.current.length > 500) undoStack.current.shift()
    redoStack.current = []
    updateEditHistoryState()
  }, [updateEditHistoryState])
  const sessionRef = useRef(state)
  sessionRef.current = state

  const clearAutoSaveTimers = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
    if (autoSaveIdleRef.current !== null) {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(autoSaveIdleRef.current)
      } else {
        window.clearTimeout(autoSaveIdleRef.current)
      }
      autoSaveIdleRef.current = null
    }
  }, [])

  const runPersist = useCallback(async (fromManual = false): Promise<number> => {
    const latest = sessionRef.current
    if (latest.phase !== 'loaded' || latest.entries.length === 0) return 0
    if (autoSaveInFlightRef.current) return 0
    const dirtySnapshot = Array.from(dirtyRowVersionsRef.current.entries())
    if (dirtySnapshot.length === 0 && !fromManual) {
      setAutoSaveStatus('saved')
      return 0
    }
    clearAutoSaveTimers()
    autoSaveInFlightRef.current = true
    setAutoSaveStatus('saving')
    const versionAtStart = latestEditVersionRef.current
    try {
      if (fromManual) {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      }
      const snapshot = sessionRef.current
      if (snapshot.phase !== 'loaded' || snapshot.entries.length === 0) return 0
      const dirtyRowIds = dirtySnapshot.map(([rowId]) => rowId)
      const count = await saveTranslations(
        snapshot as unknown as Parameters<typeof saveTranslations>[0],
        dirtyRowIds
      )
      for (const [rowId, ver] of dirtySnapshot) {
        if ((dirtyRowVersionsRef.current.get(rowId) ?? 0) <= ver) {
          dirtyRowVersionsRef.current.delete(rowId)
        }
      }
      savedEditVersionRef.current = Math.max(savedEditVersionRef.current, versionAtStart)
      if (dirtyRowVersionsRef.current.size > 0 || latestEditVersionRef.current > savedEditVersionRef.current) {
        setAutoSaveStatus('pending')
        setEditVersion((v) => v + 1)
      } else {
        setAutoSaveStatus('saved')
      }
      return count
    } catch (error) {
      setAutoSaveStatus('error')
      if (fromManual) throw error
      return 0
    } finally {
      autoSaveInFlightRef.current = false
    }
  }, [clearAutoSaveTimers])

  const saveNow = useCallback(() => runPersist(true), [runPersist])

  // Fast debounced background auto-save: delta patch + targeted SQLite upsert
  // takes ~1.5ms, so a 150ms debounce coalesces batch edits while feeling instant on blur.
  useEffect(() => {
    if (state.phase !== 'loaded' || editVersion === 0) return
    if (dirtyRowVersionsRef.current.size === 0 && latestEditVersionRef.current <= savedEditVersionRef.current) return
    clearAutoSaveTimers()
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null
      if (
        (dirtyRowVersionsRef.current.size > 0 || latestEditVersionRef.current > savedEditVersionRef.current) &&
        !autoSaveInFlightRef.current
      ) {
        void runPersist(false)
      }
    }, 150)
    return clearAutoSaveTimers
  }, [clearAutoSaveTimers, editVersion, runPersist, state.phase])

  // Flush only unsaved dirty rows on window close so exit stays instantaneous.
  useEffect(() => {
    const saveOnClose = () => {
      const latest = sessionRef.current
      if (latest.phase !== 'loaded' || latest.entries.length === 0) return
      if (dirtyRowVersionsRef.current.size === 0) return
      const key = `${latest.storedPath ?? latest.inputPath ?? latest.modName}|${latest.sourceLang}|${latest.targetLang}`
      const dirtyEntries: Array<{
        uid: string
        version?: string
        source?: string
        target: string
        genderVariant?: 'default' | 'female' | 'neutral'
        genderTargets?: Partial<Record<'default' | 'female' | 'neutral', string>>
        matchType: TranslationSessionEntry['matchType']
        needsReview: boolean
        needsReviewReason?: string
        reviewStatus?: TranslationSessionEntry['reviewStatus']
        history?: TranslationSessionEntry['history']
      }> = []
      for (const rowId of dirtyRowVersionsRef.current.keys()) {
        const idx = latest.rowIndexById.get(rowId)
        const entry = idx !== undefined ? latest.entries[idx] : undefined
        if (!entry) continue
        dirtyEntries.push({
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
        })
      }
      if (dirtyEntries.length > 0) {
        void window.api.session.patch({ key, entries: dirtyEntries })
      }
    }
    window.addEventListener('beforeunload', saveOnClose)
    return () => window.removeEventListener('beforeunload', saveOnClose)
  }, [])

  const loadSession = useCallback(
    async (
      inputPath: string,
      sourceLang: string,
      targetLang: string,
      modName: string,
      options?: { storedPath?: string; gameProfile?: GameProfileId }
    ) => {
      clearEditHistory()
      dispatch({
        type: 'SET_PHASE',
        phase: 'loading',
        loadingLabel: i18n.t('setup.loadingPreparingSession', { ns: 'translate' })
      })
      dispatch({ type: 'SET_INPUT_PATH', path: inputPath })
      dispatch({ type: 'SET_MOD_NAME', name: modName })
      const storedPath =
        options?.storedPath ??
        (await window.api.mod.storeFile({ modName, filePath: inputPath })).storedPath
      dispatch({ type: 'SET_STORED_PATH', path: storedPath })
      dispatch({
        type: 'SET_PHASE',
        phase: 'loading',
        loadingLabel: i18n.t('setup.loadingEntries', { ns: 'translate' })
      })
      const sessionKey = `${storedPath}|${sourceLang}|${targetLang}`
      const unsub = window.api.xml.onLoadProgress((p) => {
        dispatch({ type: 'SET_LOADING_PROGRESS', progress: p })
      })
      let entries: TranslationSessionEntry[]
      let usedFastPath = false
      try {
        const fastResult = await window.api.session.loadFast({
          key: sessionKey,
          sourcePath: storedPath
        })
        if (fastResult.fast && fastResult.entries) {
          usedFastPath = true
          unsub()
          entries = fastResult.entries.map((savedEntry, index) => {
            const target = savedEntry.target ?? ''
            const hasSavedTarget = target.trim() !== ''
            return {
              uid: savedEntry.uid,
              version: savedEntry.version ?? '1',
              source: savedEntry.source ?? '',
              target,
              genderVariant: savedEntry.genderVariant,
              genderTargets: savedEntry.genderTargets,
              matchType: savedEntry.matchType ?? 'none',
              needsReview: savedEntry.needsReview === true,
              needsReviewReason: savedEntry.needsReviewReason,
              reviewStatus:
                savedEntry.reviewStatus ?? (hasSavedTarget ? 'needs-review' : 'untranslated'),
              history: savedEntry.history,
              rowId: `row-${index}`
            }
          })
        } else {
          const loaded = await window.api.xml.load({
            inputPath: storedPath,
            sourceLang,
            targetLang,
            modName
          })
          unsub()
          dispatch({
            type: 'SET_PHASE',
            phase: 'loading',
            loadingLabel: i18n.t('setup.loadingModData', { ns: 'translate' })
          })
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          entries = prepareSessionEntries(loaded, fastResult.entries)
        }
      } finally {
        unsub()
      }
      if (!usedFastPath && entries.length > 0) {
        // Persist a stamped snapshot in the background so subsequent opens hit the fast path.
        void window.api.session
          .save({
            key: sessionKey,
            sourcePath: storedPath,
            entries: entries.map((entry) => ({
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
            }))
          })
          .catch(() => undefined)
      }
      if (modName) {
        const activeProfile = options?.gameProfile ?? sessionRef.current.gameProfile ?? 'bg3'
        dispatch({
          type: 'SET_PHASE',
          phase: 'loading',
          loadingLabel: i18n.t('setup.loadingModData', { ns: 'translate' })
        })
        await window.api.mod.upsert({
          name: modName,
          totalStrings: entries.length > 0 ? entries.length : undefined,
          lastFilePath: storedPath,
          gameProfile: activeProfile
        })
        void window.api.config.set({
          key: `last_project_${activeProfile}` as
            | 'last_project_bg3'
            | 'last_project_dos1'
            | 'last_project_dos2',
          value: modName
        })
        window.dispatchEvent(new Event('polyhedron:projects-changed'))
      }
      const nextTargetFreq = new Map<string, number>()
      for (const entry of entries) {
        if (entry.target) {
          nextTargetFreq.set(entry.target, (nextTargetFreq.get(entry.target) ?? 0) + 1)
        }
      }
      targetFrequenciesRef.current = nextTargetFreq
      dirtyRowVersionsRef.current.clear()
      dispatch({
        type: 'SET_ENTRIES',
        entries
      })
      scheduleSearchCacheWarmup(entries)
      clearAutoSaveTimers()
      latestEditVersionRef.current = 0
      savedEditVersionRef.current = 0
      setEditVersion(0)
      setAutoSaveStatus('saved')
    },
    [clearAutoSaveTimers, clearEditHistory]
  )

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        if (sessionRef.current.phase !== 'idle') return
        const cfg = await window.api.config.getAll()
        if (!active) return
        const sourceLang = cfg.last_source_lang || DEFAULT_SOURCE
        let targetLang = cfg.last_target_lang || DEFAULT_TARGET
        if (targetLang === 'pt-BR') {
          targetLang = DEFAULT_TARGET
          void window.api.config.set({ key: 'last_target_lang', value: DEFAULT_TARGET })
        }
        const gameProfile: GameProfileId =
          cfg.last_game_profile === 'bg3' ||
          cfg.last_game_profile === 'dos1' ||
          cfg.last_game_profile === 'dos2'
            ? cfg.last_game_profile
            : 'bg3'

        dispatch({ type: 'SET_SOURCE_LANG', lang: sourceLang })
        dispatch({ type: 'SET_TARGET_LANG', lang: targetLang })
        dispatch({ type: 'SET_GAME_PROFILE', profile: gameProfile })

        if (cfg.auto_open_last_project === 'false') return

        // Fast SQLite-only lookup (no lang params = skips counting session files)
        const mods = await window.api.mod.getAll()
        if (!active || mods.length === 0) return

        const rememberedName =
          gameProfile === 'bg3'
            ? cfg.last_project_bg3
            : gameProfile === 'dos1'
              ? cfg.last_project_dos1
              : cfg.last_project_dos2
        const rememberedMod = rememberedName
          ? mods.find((m) => m.name === rememberedName && Boolean(m.lastFilePath))
          : undefined
        const targetMod = rememberedMod ?? mods.find((m) => Boolean(m.lastFilePath))
        if (!targetMod?.lastFilePath) return

        try {
          await loadSession(targetMod.lastFilePath, sourceLang, targetLang, targetMod.name, {
            storedPath: targetMod.lastFilePath,
            gameProfile
          })
        } catch {
          if (active) dispatch({ type: 'RESET' })
        }
      } catch {
        // Ignore boot config errors and leave session idle.
      } finally {
        if (active) setAutoOpening(false)
      }
    })()
    return () => {
      active = false
    }
  }, [loadSession])

  const updateEntry = useCallback(
    (rowId: string, target: string) => {
      const current = sessionRef.current
      const idx = current.rowIndexById.get(rowId)
      const currentEntry = idx !== undefined ? current.entries[idx] : undefined
      if (currentEntry && currentEntry.target === target) return
      if (currentEntry && !currentEntry.target.trim() && target.trim()) {
        const currentDaily = readDailyProgress()
        const id = currentEntry.uid || rowId
        if (!currentDaily.ids.includes(id)) {
          const nextDaily = {
            date: currentDaily.date,
            ids: [...currentDaily.ids, id],
            count: currentDaily.count + 1
          }
          window.localStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(nextDaily))
          setDailyProgress(nextDaily)
        }
      }
      if (currentEntry) {
        updateTargetFrequency(currentEntry.target, target)
        recordEdit(rowId, 'target', currentEntry.target, target)
      }
      dispatch({ type: 'UPDATE_ENTRY', rowId, target })
      markDirty(rowId)
    },
    [markDirty, recordEdit, updateTargetFrequency]
  )

  const updateGenderVariant = useCallback(
    (rowId: string, variant: GenderVariant, target: string) => {
      const current = sessionRef.current
      const idx = current.rowIndexById.get(rowId)
      const currentEntry = idx !== undefined ? current.entries[idx] : undefined
      const prevTarget = currentEntry?.genderTargets?.[variant] ?? ''
      if (prevTarget === target) return
      recordEdit(rowId, variant, prevTarget, target)
      dispatch({ type: 'UPDATE_GENDER_VARIANT', rowId, variant, target })
      markDirty(rowId)
    },
    [markDirty, recordEdit]
  )

  const undo = useCallback(() => {
    const edit = popLatestEditForScope(undoStack.current, activeEditScope.current)
    if (!edit) return
    redoStack.current.push(edit)
    if (edit.field === 'target') {
      const current = sessionRef.current
      const idx = current.rowIndexById.get(edit.rowId)
      const currentEntry = idx !== undefined ? current.entries[idx] : undefined
      if (currentEntry) updateTargetFrequency(currentEntry.target, edit.before)
    }
    dispatch({ type: 'RESTORE_EDIT', rowId: edit.rowId, field: edit.field, value: edit.before })
    updateEditHistoryState()
    markDirty(edit.rowId)
  }, [markDirty, updateEditHistoryState, updateTargetFrequency])

  const redo = useCallback(() => {
    const edit = popLatestEditForScope(redoStack.current, activeEditScope.current)
    if (!edit) return
    undoStack.current.push(edit)
    if (edit.field === 'target') {
      const current = sessionRef.current
      const idx = current.rowIndexById.get(edit.rowId)
      const currentEntry = idx !== undefined ? current.entries[idx] : undefined
      if (currentEntry) updateTargetFrequency(currentEntry.target, edit.after)
    }
    dispatch({ type: 'RESTORE_EDIT', rowId: edit.rowId, field: edit.field, value: edit.after })
    updateEditHistoryState()
    markDirty(edit.rowId)
  }, [markDirty, updateEditHistoryState, updateTargetFrequency])

  const markManual = useCallback((rowId: string) => {
    dispatch({ type: 'MARK_MANUAL', rowId })
    markDirty(rowId)
  }, [markDirty])

  const toggleNeedsReview = useCallback((rowId: string) => {
    dispatch({ type: 'TOGGLE_NEEDS_REVIEW', rowId })
    markDirty(rowId)
  }, [markDirty])

  const setNeedsReview = useCallback((rowId: string, enabled: boolean, reason: string) => {
    dispatch({ type: 'SET_NEEDS_REVIEW', rowId, enabled, reason })
    markDirty(rowId)
  }, [markDirty])

  const setReviewStatus = useCallback((rowId: string, status: ReviewStatus) => {
    dispatch({ type: 'SET_REVIEW_STATUS', rowId, status })
    markDirty(rowId)
  }, [markDirty])

  const deleteHistoryEntry = useCallback((rowId: string, historyId: string) => {
    dispatch({ type: 'DELETE_HISTORY_ENTRY', rowId, historyId })
    markDirty(rowId)
  }, [markDirty])

  const selectAllMatching = useCallback((filter: FilterSpec) => {
    dispatch({ type: 'SELECT_ALL_MATCHING', filter })
  }, [])

  const selectRows = useCallback((rowIds: string[]) => {
    dispatch({ type: 'SELECT_ROWS', rowIds })
  }, [])

  const toggleEntry = useCallback((rowId: string) => {
    dispatch({ type: 'TOGGLE_ENTRY', rowId })
  }, [])

  const clearSelection = useCallback(() => {
    dispatch({ type: 'CLEAR_SELECTION' })
  }, [])

  const isSelected = useCallback(
    (rowId: string): boolean => {
      const { selection, entries, rowIndexById } = state
      if (selection.kind === 'explicit') return selection.uids.has(rowId)
      const idx = rowIndexById.get(rowId)
      const entry = idx !== undefined ? entries[idx] : undefined
      if (!entry) return false
      return entryMatchesFilter(entry, selection.filter) && !selection.excluded.has(rowId)
    },
    [state]
  )

  const selectedCount = useMemo(() => {
    const { selection, entries } = state
    if (selection.kind === 'explicit') return selection.uids.size
    let count = 0
    for (const entry of entries) {
      if (entryMatchesFilter(entry, selection.filter) && !selection.excluded.has(entry.rowId)) {
        count++
      }
    }
    return count
  }, [state.selection, state.entries])

  // compat shim: materializes Set<string> for legacy consumers (task 05 removes)
  const selectedUids = useMemo(() => {
    const { selection, entries } = state
    if (selection.kind === 'explicit') return selection.uids
    const result = new Set<string>()
    for (const entry of entries) {
      if (entryMatchesFilter(entry, selection.filter) && !selection.excluded.has(entry.rowId)) {
        result.add(entry.rowId)
      }
    }
    return result
  }, [state.selection, state.entries])

  // compat shim: maps old per-row select to toggleEntry (task 05 removes)
  const selectEntry = useCallback(
    (rowId: string, selected: boolean) => {
      dispatch({ type: 'SET_ROWS_SELECTED', rowIds: [rowId], selected })
    },
    []
  )

  // compat shim: maps old bulk select to single batch dispatch
  const selectEntries = useCallback(
    (rowIds: string[], selected: boolean) => {
      if (rowIds.length === 0) return
      dispatch({ type: 'SET_ROWS_SELECTED', rowIds, selected })
    },
    []
  )

  const setModName = useCallback((name: string) => {
    dispatch({ type: 'SET_MOD_NAME', name })
  }, [])

  const setGameProfile = useCallback((profile: GameProfileId) => {
    dispatch({ type: 'SET_GAME_PROFILE', profile })
  }, [])

  const setSourceLang = useCallback((lang: string) => {
    dispatch({ type: 'SET_SOURCE_LANG', lang })
  }, [])

  const setTargetLang = useCallback((lang: string) => {
    dispatch({ type: 'SET_TARGET_LANG', lang })
  }, [])

  const resetSession = useCallback(() => {
    clearAutoSaveTimers()
    clearEditHistory()
    targetFrequenciesRef.current = new Map()
    dirtyRowVersionsRef.current.clear()
    latestEditVersionRef.current = 0
    savedEditVersionRef.current = 0
    setEditVersion(0)
    setAutoSaveStatus('idle')
    dispatch({ type: 'RESET' })
  }, [clearAutoSaveTimers, clearEditHistory])

  const canUndo = useMemo(
    () => undoStack.current.some((edit) => edit.scope === location.pathname),
    [editHistoryVersion, location.pathname]
  )
  const canRedo = useMemo(
    () => redoStack.current.some((edit) => edit.scope === location.pathname),
    [editHistoryVersion, location.pathname]
  )

  return (
    <Context.Provider
      value={{
        ...state,
        autoOpening,
        targetFrequencies: targetFrequenciesRef.current,
        todayProgress: dailyProgress.count,
        autoSaveStatus,
        saveNow,
        canUndo,
        canRedo,
        undo,
        redo,
        selectAllMatching,
        selectRows,
        toggleEntry,
        clearSelection,
        isSelected,
        selectedCount,
        selectedUids,
        selectEntry,
        selectEntries,
        loadSession,
        updateEntry,
        updateGenderVariant,
        markManual,
        toggleNeedsReview,
        setNeedsReview,
        setReviewStatus,
        deleteHistoryEntry,
        setModName,
        setGameProfile,
        setSourceLang,
        setTargetLang,
        resetSession
      }}
    >
      {children}
    </Context.Provider>
  )
}

export function useTranslationSession(): TranslationSessionContext {
  const ctx = useContext(Context)
  if (!ctx) throw new Error('useTranslationSession must be used inside TranslationSessionProvider')
  return ctx
}
