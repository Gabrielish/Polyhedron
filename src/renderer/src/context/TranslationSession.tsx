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
  | 'warnings'
  | 'quote-mismatch'
export interface FilterSpec {
  mode: FilterMode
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
  sourceCaseSensitive: string
  target: string
  targetCaseSensitive: string
  targetRaw: string
}

// Search is run against the complete localization list for every deferred
// keystroke. Keep the expensive Unicode/diacritic folding per entry instead of
// repeating it for every search mode and every subsequent query.
const searchTextCache = new WeakMap<TranslationSessionEntry, CachedSearchText>()

function getCachedSearchText(entry: TranslationSessionEntry): CachedSearchText {
  const cached = searchTextCache.get(entry)
  if (cached && cached.targetRaw === entry.target) return cached
  const next: CachedSearchText = {
    source: normalizeSearchText(entry.source),
    sourceCaseSensitive: stripSearchDiacritics(entry.source),
    target: normalizeSearchText(entry.target),
    targetCaseSensitive: stripSearchDiacritics(entry.target),
    targetRaw: entry.target
  }
  searchTextCache.set(entry, next)
  return next
}

export function isDeveloperNote(source: string): boolean {
  const value = source.trim()
  // Larian notes can have XML markup after the closing pipe (for example
  // `|internal note|<br>`), so do not require the string to end with `|`.
  return value.startsWith('%%%') || (value.startsWith('|') && value.indexOf('|', 1) > 0)
}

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
    const cached = getCachedSearchText(entry)
    const source = matchCase ? cached.sourceCaseSensitive : cached.source
    const target = matchCase ? cached.targetCaseSensitive : cached.target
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
  const { selection, entries } = state
  if (selection.kind === 'explicit') {
    return entries.filter((e) => selection.uids.has(e.rowId))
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
  | { type: 'TOGGLE_ENTRY'; rowId: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'SET_MOD_NAME'; name: string }
  | { type: 'SET_GAME_PROFILE'; profile: GameProfileId }
  | { type: 'SET_SOURCE_LANG'; lang: string }
  | { type: 'SET_TARGET_LANG'; lang: string }
  | { type: 'SET_INPUT_PATH'; path: string }
  | { type: 'SET_STORED_PATH'; path: string }
  | { type: 'RESET' }

function reducer(state: TranslationSessionState, action: Action): TranslationSessionState {
  switch (action.type) {
    case 'SET_PHASE':
      return {
        ...state,
        phase: action.phase,
        loadingLabel: action.phase === 'loading' ? (action.loadingLabel ?? state.loadingLabel) : ''
      }
    case 'SET_LOADING_PROGRESS':
      return { ...state, loadingProgress: action.progress }
    case 'SET_ENTRIES': {
      const sourceFrequencies = new Map<string, number>()
      const targetFrequencies = new Map<string, number>()
      for (const entry of action.entries) {
        sourceFrequencies.set(entry.source, (sourceFrequencies.get(entry.source) ?? 0) + 1)
        if (entry.target) {
          targetFrequencies.set(entry.target, (targetFrequencies.get(entry.target) ?? 0) + 1)
        }
      }
      return {
        ...state,
        entries: action.entries,
        sourceFrequencies,
        targetFrequencies,
        selection: EMPTY_EXPLICIT,
        phase: 'loaded',
        loadingLabel: '',
        loadingProgress: null
      }
    }
    case 'UPDATE_ENTRY': {
      const currentEntry = state.entries.find((entry) => entry.rowId === action.rowId)
      if (!currentEntry || currentEntry.target === action.target) return state

      const targetFrequencies = new Map(state.targetFrequencies)
      if (currentEntry.target) {
        const previousCount = targetFrequencies.get(currentEntry.target) ?? 0
        if (previousCount <= 1) targetFrequencies.delete(currentEntry.target)
        else targetFrequencies.set(currentEntry.target, previousCount - 1)
      }
      if (action.target) {
        targetFrequencies.set(action.target, (targetFrequencies.get(action.target) ?? 0) + 1)
      }

      return {
        ...state,
        targetFrequencies,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId
            ? {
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
            : e
        )
      }
    }
    case 'UPDATE_GENDER_VARIANT': {
      const currentEntry = state.entries.find((entry) => entry.rowId === action.rowId)
      if (!currentEntry || currentEntry.genderTargets?.[action.variant] === action.target) return state
      const genderTargets = {
        ...(currentEntry.genderTargets ?? {}),
        [action.variant]: action.target
      }
      return {
        ...state,
        entries: state.entries.map((entry) =>
          entry.rowId === action.rowId
            ? {
                ...entry,
                genderTargets,
                history: action.target.trim()
                  ? appendHistory(entry, {
                      kind: 'gender',
                      variant: action.variant,
                      value: action.target,
                      previousValue: entry.genderTargets?.[action.variant] ?? ''
                    })
                  : entry.history
              }
            : entry
        )
      }
    }
    case 'RESTORE_EDIT': {
      const currentEntry = state.entries.find((entry) => entry.rowId === action.rowId)
      if (!currentEntry) return state
      if (action.field === 'target') {
        if (currentEntry.target === action.value) return state
        const targetFrequencies = new Map(state.targetFrequencies)
        if (currentEntry.target) {
          const count = targetFrequencies.get(currentEntry.target) ?? 0
          if (count <= 1) targetFrequencies.delete(currentEntry.target)
          else targetFrequencies.set(currentEntry.target, count - 1)
        }
        if (action.value) {
          targetFrequencies.set(action.value, (targetFrequencies.get(action.value) ?? 0) + 1)
        }
        return {
          ...state,
          targetFrequencies,
          entries: state.entries.map((entry) =>
            entry.rowId === action.rowId
              ? {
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
              : entry
          )
        }
      }
      const variant = action.field as GenderVariant
      const previousValue = currentEntry.genderTargets?.[variant] ?? ''
      if (previousValue === action.value) return state
      return {
        ...state,
        entries: state.entries.map((entry) =>
          entry.rowId === action.rowId
            ? {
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
            : entry
        )
      }
    }
    case 'MARK_MANUAL':
      return {
        ...state,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId ? { ...e, matchType: 'manual', reviewStatus: 'needs-review' } : e
        )
      }
    case 'SET_REVIEW_STATUS':
      return {
        ...state,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId
            ? {
                ...e,
                reviewStatus: action.status,
                history: appendHistory(e, {
                  kind: 'review',
                  value: action.status,
                  reviewStatus: action.status
                })
              }
            : e
        )
      }
    case 'TOGGLE_NEEDS_REVIEW':
      return {
        ...state,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId
            ? {
                ...e,
                needsReview: !e.needsReview,
                needsReviewReason: e.needsReview ? '' : e.needsReviewReason,
                history: appendHistory(e, { kind: 'needs-review', value: String(!e.needsReview) })
              }
            : e
        )
      }
    case 'SET_NEEDS_REVIEW':
      return {
        ...state,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId
            ? {
                ...e,
                needsReview: action.enabled,
                needsReviewReason: action.enabled ? action.reason : '',
                history: e.needsReview === action.enabled && e.needsReviewReason === action.reason
                  ? e.history
                  : appendHistory(e, { kind: 'needs-review', value: String(action.enabled) })
              }
            : e
        )
      }
    case 'DELETE_HISTORY_ENTRY':
      return {
        ...state,
        entries: state.entries.map((e) =>
          e.rowId === action.rowId
            ? {
                ...e,
                history: (e.history ?? []).filter((change) => change.id !== action.historyId)
              }
            : e
        )
      }
    case 'SELECT_ALL_MATCHING':
      return {
        ...state,
        selection: { kind: 'all-matching', filter: action.filter, excluded: new Set() }
      }
    case 'SELECT_ROWS':
      return { ...state, selection: { kind: 'explicit', uids: new Set(action.rowIds) } }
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

interface TranslationSessionContext extends TranslationSessionState {
  todayProgress: number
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
    options?: { storedPath?: string }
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
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>(readDailyProgress)
  const undoStack = useRef<TranslationEdit[]>([])
  const redoStack = useRef<TranslationEdit[]>([])
  const [editHistoryVersion, setEditHistoryVersion] = useState(0)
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

  // The Translate screen is not always mounted (Game Data, Dialogue Nodes and
  // Spells can be the active tab), so keep the local session cache safe at the
  // provider level. This is the single close handler for every editor tab.
  useEffect(() => {
    const saveOnClose = () => {
      const latest = sessionRef.current
      if (latest.phase !== 'loaded' || latest.entries.length === 0) return
      const key = `${latest.storedPath ?? latest.inputPath ?? latest.modName}|${latest.sourceLang}|${latest.targetLang}`
      void window.api.session.save({
        key,
        entries: latest.entries.map(
          ({ uid, source, target, genderTargets, matchType, needsReview, needsReviewReason, reviewStatus, history }) => ({
            uid,
            source,
            target,
            genderTargets,
            matchType,
            needsReview,
            needsReviewReason,
            reviewStatus,
            history
          })
        )
      })
    }
    window.addEventListener('beforeunload', saveOnClose)
    return () => window.removeEventListener('beforeunload', saveOnClose)
  }, [])

  useEffect(() => {
    window.api.config.getAll().then((cfg) => {
      if (cfg.last_source_lang) dispatch({ type: 'SET_SOURCE_LANG', lang: cfg.last_source_lang })
      if (cfg.last_target_lang === 'pt-BR') {
        dispatch({ type: 'SET_TARGET_LANG', lang: DEFAULT_TARGET })
        void window.api.config.set({ key: 'last_target_lang', value: DEFAULT_TARGET })
      } else if (cfg.last_target_lang) {
        dispatch({ type: 'SET_TARGET_LANG', lang: cfg.last_target_lang })
      }
      if (cfg.last_game_profile === 'bg3' || cfg.last_game_profile === 'dos1' || cfg.last_game_profile === 'dos2') {
        dispatch({ type: 'SET_GAME_PROFILE', profile: cfg.last_game_profile })
      }
    })
  }, [])

  const loadSession = useCallback(
    async (
      inputPath: string,
      sourceLang: string,
      targetLang: string,
      modName: string,
      options?: { storedPath?: string }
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
      const unsub = window.api.xml.onLoadProgress((p) => {
        dispatch({ type: 'SET_LOADING_PROGRESS', progress: p })
      })
      let entries: TranslationSessionEntry[]
      try {
        const [loaded, saved] = await Promise.all([
          window.api.xml.load({ inputPath: storedPath, sourceLang, targetLang, modName }),
          window.api.session.load({ key: `${storedPath}|${sourceLang}|${targetLang}` })
        ])
        entries = prepareSessionEntries(loaded, saved)
      } finally {
        unsub()
      }
      if (modName) {
        dispatch({
          type: 'SET_PHASE',
          phase: 'loading',
          loadingLabel: i18n.t('setup.loadingModData', { ns: 'translate' })
        })
        await window.api.mod.upsert({
          name: modName,
          totalStrings: entries.length > 0 ? entries.length : undefined,
          lastFilePath: storedPath
        })
      }
      dispatch({
        type: 'SET_ENTRIES',
        entries
      })
    },
    [clearEditHistory]
  )

  const updateEntry = useCallback(
    (rowId: string, target: string) => {
      const currentEntry = state.entries.find((entry) => entry.rowId === rowId)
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
      if (currentEntry) recordEdit(rowId, 'target', currentEntry.target, target)
      dispatch({ type: 'UPDATE_ENTRY', rowId, target })
    },
    [recordEdit, state.entries]
  )

  const updateGenderVariant = useCallback(
    (rowId: string, variant: GenderVariant, target: string) => {
      const currentEntry = state.entries.find((entry) => entry.rowId === rowId)
      recordEdit(rowId, variant, currentEntry?.genderTargets?.[variant] ?? '', target)
      dispatch({ type: 'UPDATE_GENDER_VARIANT', rowId, variant, target })
    },
    [recordEdit, state.entries]
  )

  const undo = useCallback(() => {
    const edit = popLatestEditForScope(undoStack.current, activeEditScope.current)
    if (!edit) return
    redoStack.current.push(edit)
    dispatch({ type: 'RESTORE_EDIT', rowId: edit.rowId, field: edit.field, value: edit.before })
    updateEditHistoryState()
  }, [updateEditHistoryState])

  const redo = useCallback(() => {
    const edit = popLatestEditForScope(redoStack.current, activeEditScope.current)
    if (!edit) return
    undoStack.current.push(edit)
    dispatch({ type: 'RESTORE_EDIT', rowId: edit.rowId, field: edit.field, value: edit.after })
    updateEditHistoryState()
  }, [updateEditHistoryState])

  const markManual = useCallback((rowId: string) => {
    dispatch({ type: 'MARK_MANUAL', rowId })
  }, [])

  const toggleNeedsReview = useCallback((rowId: string) => {
    dispatch({ type: 'TOGGLE_NEEDS_REVIEW', rowId })
  }, [])

  const setNeedsReview = useCallback((rowId: string, enabled: boolean, reason: string) => {
    dispatch({ type: 'SET_NEEDS_REVIEW', rowId, enabled, reason })
  }, [])

  const setReviewStatus = useCallback((rowId: string, status: ReviewStatus) => {
    dispatch({ type: 'SET_REVIEW_STATUS', rowId, status })
  }, [])

  const deleteHistoryEntry = useCallback((rowId: string, historyId: string) => {
    dispatch({ type: 'DELETE_HISTORY_ENTRY', rowId, historyId })
  }, [])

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
      const { selection, entries } = state
      if (selection.kind === 'explicit') return selection.uids.has(rowId)
      const entry = entries.find((e) => e.rowId === rowId)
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
  }, [state])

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
  }, [state])

  // compat shim: maps old per-row select to toggleEntry (task 05 removes)
  const selectEntry = useCallback(
    (rowId: string, selected: boolean) => {
      if (isSelected(rowId) !== selected) dispatch({ type: 'TOGGLE_ENTRY', rowId })
    },
    [isSelected]
  )

  // compat shim: maps old bulk select to individual toggles (task 05 removes)
  const selectEntries = useCallback(
    (rowIds: string[], selected: boolean) => {
      for (const rowId of rowIds) {
        if (isSelected(rowId) !== selected) dispatch({ type: 'TOGGLE_ENTRY', rowId })
      }
    },
    [isSelected]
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
    clearEditHistory()
    dispatch({ type: 'RESET' })
  }, [clearEditHistory])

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
        todayProgress: dailyProgress.count,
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
