import {
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  ExternalLink,
  Eye,
  Flag,
  Hash,
  Layers,
  LayoutGrid,
  Lightbulb,
  Loader2,
  PanelBottomClose,
  PanelBottomOpen,
  Sparkles,
  Sword,
  WandSparkles,
  X,
  Zap
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { FloatingItemPager } from '@/components/shared/FloatingItemPager'
import { StyledWebview } from '@/components/shared/StyledWebview'
import { TextSearchInput } from '@/components/shared/TextSearchInput'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { AITranslateModal } from '@/components/translation/AITranslateModal'
import { SimilarityExamplesModal } from '@/components/translation/SimilarityExamplesModal'
import { TranslationHistoryDialog } from '@/components/translation/TranslationHistoryDialog'
import {
  useTranslationSession,
  type ReviewStatus,
  type TranslationSessionEntry
} from '@/context/TranslationSession'
import bg3SpellsCatalogRaw from '@/data/bg3SpellsCatalog.json'
import spellsData from '@/data/spells.json'
import { getProviderMeta } from '@/features/settings/aiProviders'
import { Bg3SpellTooltipCard } from '@/features/spells/Bg3SpellTooltipCard'
import { SpellFieldEditor } from '@/features/spells/SpellFieldEditor'
import {
  localizeAttackSave,
  localizeRange,
  localizeSpellDamage,
  localizeSpellMeta,
  localizeTurns
} from '@/features/spells/spellLocalization'
import { buildSpellMetaSummary } from '@/features/spells/spellMetadata'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { useAISettings } from '@/hooks/useAISettings'
import { useRetainedMemo } from '@/hooks/useRetainedMemo'
import {
  getSpellsViewMemory,
  useSpellsRememberedScroll,
  useSpellsRememberedState
} from '@/hooks/useSpellsViewMemory'
import { cn } from '@/lib/utils'
import { renderSource as renderSourceBase } from '@/utils/renderSource'
import { normalizeSearchText, stripSearchDiacritics } from '@/utils/search'
import { createSourceResolver } from '@/utils/sourceResolver'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'

type EntryKind = 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'
type DetailTab = 'translation' | 'variations' | 'conditions'

interface CatalogAppliedStatus {
  id: string
  name: string
  turns: number | null
}

interface CatalogSubEntry {
  id: string
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
  icon?: string
}

interface Bg3CatalogSpellEntry {
  id: string
  kind: EntryKind
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
  school?: string
  level?: string
  spellType?: string
  icon?: string
  useCosts?: string
  flags?: string
  damage?: string
  range?: string
  attackSave?: string
  appliedStatuses?: CatalogAppliedStatus[]
  variants?: CatalogSubEntry[]
  conditions?: CatalogSubEntry[]
}

const bg3SpellsCatalog = bg3SpellsCatalogRaw as Bg3CatalogSpellEntry[]

type SpellsViewMemory = {
  query?: string
  kind?: 'all' | EntryKind
  sort?: 'alpha' | 'complete' | 'incomplete'
  status?: 'all' | ReviewStatus
}
const SPELLS_VIEW_MEMORY_KEY = 'polyhedron.spells-view'

const kindLabel: Record<EntryKind, string> = {
  spell: 'Spells',
  action: 'Actions',
  bonus: 'Bonus actions',
  ritual: 'Rituals',
  monster: 'Monster abilities',
  condition: 'Conditions'
}

const kindTabs: Array<{
  value: 'all' | EntryKind
  label: string
  icon: typeof WandSparkles
}> = [
  { value: 'spell', label: 'Spells', icon: WandSparkles },
  { value: 'action', label: 'Actions', icon: Sword },
  { value: 'bonus', label: 'Bonus Actions', icon: Zap },
  { value: 'ritual', label: 'Rituals', icon: Sparkles },
  { value: 'condition', label: 'Conditions', icon: Circle },
  { value: 'monster', label: 'Monster abilities', icon: Flag },
  { value: 'all', label: 'All', icon: LayoutGrid }
]

const reviewStatusOptions: Array<{
  value: ReviewStatus
  title: string
  icon: typeof CircleX
  active: string
  idle: string
  dot: string
}> = [
  {
    value: 'untranslated',
    title: 'Untranslated',
    icon: CircleDashed,
    active: 'bg-white/[0.11] text-[var(--poly-fg,#f1f1f1)]',
    idle: 'text-[#62646f] hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)]',
    dot: 'bg-[#5d606c]'
  },
  {
    value: 'not-verified',
    title: 'Not verified',
    icon: CircleX,
    active: 'bg-red-500/18 text-red-400',
    idle: 'text-[#62646f] hover:bg-red-500/10 hover:text-red-400',
    dot: 'bg-red-400'
  },
  {
    value: 'needs-review',
    title: 'Needs review',
    icon: CircleAlert,
    active: 'bg-yellow-500/18 text-yellow-400',
    idle: 'text-[#62646f] hover:bg-yellow-500/10 hover:text-yellow-400',
    dot: 'bg-yellow-400'
  },
  {
    value: 'verified',
    title: 'Verified',
    icon: CircleCheck,
    active: 'bg-emerald-500/18 text-emerald-400',
    idle: 'text-[#62646f] hover:bg-emerald-500/10 hover:text-emerald-400',
    dot: 'bg-emerald-400'
  }
]

const spellLevelLabel = (entry: Bg3CatalogSpellEntry): string => {
  if (entry.level === '0') return 'Cantrips'
  if (entry.level) return `Level ${entry.level} Spells`
  return 'Other Spells'
}

const spellLevelRank = (entry: Bg3CatalogSpellEntry): number => {
  if (entry.level === '0') return 0
  if (!(entry.level ?? '').trim()) return 50
  const level = Number(entry.level)
  return Number.isFinite(level) ? level : 50
}

const normalize = (value: string): string =>
  normalizeSearchText(
    value
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?])/g, '$1')
      .trim()
  )

function spellSearchMatches(
  value: string,
  query: string,
  matchCase: boolean,
  wholeWord: boolean
): boolean {
  const needle = query.trim()
  if (!needle) return true
  const cleaned = value.replace(/<[^>]*>/g, '')
  const haystack = matchCase ? stripSearchDiacritics(cleaned) : normalizeSearchText(cleaned)
  const normalizedNeedle = matchCase ? stripSearchDiacritics(needle) : normalizeSearchText(needle)
  if (!wholeWord) return haystack.includes(normalizedNeedle)
  const escaped = normalizedNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\b)${escaped}(?=$|\\b)`).test(haystack)
}

const wikiIconCache = new Map<string, string | null>()
const wikiIconRequests = new Map<string, Promise<string | null>>()

async function fetchWikiIcon(name: string): Promise<string | null> {
  const key = normalize(name)
  const cached = wikiIconCache.get(key)
  if (cached !== undefined) return cached
  const existing = wikiIconRequests.get(key)
  if (existing) return existing

  const request = (async () => {
    try {
      const baseName = name
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/\s+/g, ' ')
      const titles = [
        `File:${baseName}.webp`,
        `File:${baseName} Icon.webp`,
        `File:${baseName} Unfaded Icon.webp`
      ].join('|')
      const params = new URLSearchParams({
        action: 'query',
        titles,
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: '128',
        format: 'json',
        origin: '*'
      })
      const response = await fetch(`https://bg3.wiki/api.php?${params.toString()}`)
      let image: string | undefined
      if (response.ok) {
        const payload = (await response.json()) as {
          query?: {
            pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; url?: string }> }>
          }
        }
        const pages = Object.values(payload.query?.pages ?? {})
        image = pages
          .map((page) => page.imageinfo?.[0]?.thumburl ?? page.imageinfo?.[0]?.url)
          .find((url): url is string => Boolean(url))
      }
      if (!image) {
        const pageUrl = `https://bg3.wiki/wiki/${encodeURIComponent(baseName.replace(/\s+/g, '_'))}`
        const pageResponse = await fetch(pageUrl)
        if (pageResponse.ok) {
          const document = new DOMParser().parseFromString(await pageResponse.text(), 'text/html')
          const pageImages = [...document.querySelectorAll<HTMLImageElement>('img')]
            .map((element) => element.getAttribute('data-src') || element.getAttribute('src') || '')
            .filter(
              (url) => url.includes('/w/images/') && !/Action_Icon|Prerequisite_Icon/i.test(url)
            )
          const pageImage =
            pageImages[0] ||
            document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content ||
            ''
          image = pageImage ? new URL(pageImage, pageUrl).toString() : undefined
        }
      }
      wikiIconCache.set(key, image ?? null)
      return image ?? null
    } catch {
      wikiIconCache.set(key, null)
      return null
    } finally {
      wikiIconRequests.delete(key)
    }
  })()
  wikiIconRequests.set(key, request)
  return request
}

function WikiIcon({
  name,
  localIcon,
  className,
  fallbackSize = 16
}: {
  name: string
  localIcon?: string
  className?: string
  fallbackSize?: number
}): React.JSX.Element {
  const key = normalize(name)
  const [source, setSource] = useState(() => localIcon || wikiIconCache.get(key) || '')
  const [directCandidateFailed, setDirectCandidateFailed] = useState(false)

  useEffect(() => {
    setSource(localIcon || wikiIconCache.get(key) || '')
    setDirectCandidateFailed(false)
  }, [key, localIcon])

  useEffect(() => {
    if (source || !directCandidateFailed) return
    let cancelled = false
    void fetchWikiIcon(name).then(async (url) => {
      if (cancelled) return
      if (url) {
        setSource(url)
        return
      }
      const colonIdx = name.indexOf(':')
      if (colonIdx > 0) {
        const parentUrl = await fetchWikiIcon(name.slice(0, colonIdx).trim())
        if (!cancelled && parentUrl) setSource(parentUrl)
      }
    })
    return () => {
      cancelled = true
    }
  }, [directCandidateFailed, key, localIcon, name, source])

  if (source) return <img src={source} alt="" loading="lazy" className={className} />
  if (!directCandidateFailed) {
    const directCandidate = `https://bg3.wiki/wiki/Special:FilePath/${encodeURIComponent(name.trim().replace(/\s+/g, '_') + '.webp')}`
    return (
      <img
        src={directCandidate}
        alt=""
        loading="lazy"
        className={className}
        onError={() => {
          setSource('')
          setDirectCandidateFailed(true)
        }}
      />
    )
  }
  return (
    <span className="flex h-full w-full items-center justify-center">
      <Sparkles className="text-[#7c7e8a]" size={fallbackSize} strokeWidth={1.7} />
    </span>
  )
}

export function SpellsPage(): React.JSX.Element {
  const session = useTranslationSession()
  if (session.phase !== 'loaded') {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div className="rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface,#111115)] px-8 py-7">
          <WandSparkles className="mx-auto mb-3 text-[var(--poly-muted,#83858f)]" size={24} />
          <h1 className="mb-1.5 text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            Spells
          </h1>
          <p className="text-[13px] text-[var(--poly-muted,#83858f)]">
            Load a localization XML in Translate first.
          </p>
        </div>
      </div>
    )
  }
  const memoryKey = `${session.storedPath ?? session.inputPath ?? session.modName}|${session.sourceLang}|${session.targetLang}`
  return <LoadedSpellsPage key={memoryKey} session={session} memoryKey={memoryKey} />
}

function LoadedSpellsPage({
  session,
  memoryKey
}: {
  session: ReturnType<typeof useTranslationSession>
  memoryKey: string
}): React.JSX.Element {
  const { provider: aiProvider } = useAISettings()
  const aiProviderLabel = getProviderMeta(aiProvider).short
  const memory = useMemo(() => getSpellsViewMemory(memoryKey), [memoryKey])
  const catalogScrollRef = useSpellsRememberedScroll(memory, 'catalog')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [viewMemory] = useState<SpellsViewMemory>(() => {
    try {
      return JSON.parse(localStorage.getItem(SPELLS_VIEW_MEMORY_KEY) ?? '{}') as SpellsViewMemory
    } catch {
      return {}
    }
  })
  const [query, setQuery] = useSpellsRememberedState(memory, 'query', viewMemory.query ?? '')
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [kind, setKind] = useSpellsRememberedState<'all' | EntryKind>(
    memory,
    'kind',
    viewMemory.kind ?? 'spell'
  )
  const [sort, setSort] = useSpellsRememberedState<'alpha' | 'complete' | 'incomplete'>(
    memory,
    'sort',
    viewMemory.sort === 'complete' || viewMemory.sort === 'incomplete' ? viewMemory.sort : 'alpha'
  )
  const [statusFilter, setStatusFilter] = useSpellsRememberedState<'all' | ReviewStatus>(
    memory,
    'status',
    viewMemory.status ?? 'all'
  )
  const [selectedSpellKey, setSelectedSpellKey] = useSpellsRememberedState<string | null>(
    memory,
    'selected',
    null
  )
  const [detailTab, setDetailTab] = useState<DetailTab>('translation')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [showSpellWiki, setShowSpellWiki] = useSpellsRememberedState(memory, 'wiki-open', false)
  const [collapsedGroups, setCollapsedGroups] = useSpellsRememberedState<Set<EntryKind>>(
    memory,
    'groups',
    () => new Set()
  )
  const [collapsedLevels, setCollapsedLevels] = useSpellsRememberedState<Set<string>>(
    memory,
    'levels',
    () => new Set()
  )
  const [showSpellUid, setShowSpellUid] = useSpellsRememberedState(memory, 'uid', false)
  const [showSpellSuggestions, setShowSpellSuggestions] = useSpellsRememberedState(
    memory,
    'suggestions-open',
    false
  )
  const [spellSuggestions, setSpellSuggestions] = useState<
    Record<string, { one: string; two: string }>
  >({})
  const [spellSuggestionsLoading, setSpellSuggestionsLoading] = useState(false)

  // Live preview overrides while typing before blur
  const [livePreviewTitle, setLivePreviewTitle] = useState<string | null>(null)
  const [livePreviewDescription, setLivePreviewDescription] = useState<string | null>(null)
  const [livePreviewExtra, setLivePreviewExtra] = useState<string | null>(null)

  // Per-field modal states
  const [aiEntry, setAiEntry] = useState<TranslationSessionEntry | null>(null)
  const [similarityEntry, setSimilarityEntry] = useState<TranslationSessionEntry | null>(null)
  const [historyEntry, setHistoryEntry] = useState<TranslationSessionEntry | null>(null)

  const termGlossaryProjectKey =
    session.storedPath ?? session.inputPath ?? session.modName ?? 'current'
  const termGlossaryKey = getTermGlossaryStorageKey(
    termGlossaryProjectKey,
    session.sourceLang,
    session.targetLang
  )
  const [termGlossary, setTermGlossary] = useState<TermGlossaryEntry[]>(() =>
    loadTermGlossary(termGlossaryKey)
  )
  const renderSource = useCallback(
    (value: string) => renderSourceBase(value, { termGlossary, floatingGlossary: true }),
    [termGlossary]
  )

  useEffect(() => {
    setTermGlossary(loadTermGlossary(termGlossaryKey))
    const handleSync = () => setTermGlossary(loadTermGlossary(termGlossaryKey))
    window.addEventListener(TERM_GLOSSARY_CHANGED_EVENT, handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener(TERM_GLOSSARY_CHANGED_EVENT, handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [termGlossaryKey])

  useEffect(() => {
    const handleFindShortcut = (event: KeyboardEvent) => {
      if (!window.location.hash.startsWith('#/spells')) return
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    }
    window.addEventListener('keydown', handleFindShortcut)
    return () => window.removeEventListener('keydown', handleFindShortcut)
  }, [])

  const loadSpellSuggestions = useCallback(() => {
    if (Object.keys(spellSuggestions).length > 0 || spellSuggestionsLoading) return
    setSpellSuggestionsLoading(true)
    void window.api.translationSuggestions
      .load()
      .then(setSpellSuggestions)
      .finally(() => setSpellSuggestionsLoading(false))
  }, [spellSuggestions, spellSuggestionsLoading])

  useEffect(() => {
    if (showSpellSuggestions) loadSpellSuggestions()
  }, [showSpellSuggestions, loadSpellSuggestions])

  useEffect(() => {
    localStorage.setItem(
      SPELLS_VIEW_MEMORY_KEY,
      JSON.stringify({ query, kind, sort, status: statusFilter } satisfies SpellsViewMemory)
    )
  }, [kind, query, sort, statusFilter])

  // Index session entries BOTH by exact UID (primary, 100% accurate!) and by normalized English source (fallback)
  const sessionIndex = useRetainedMemo(
    'spells:session-index',
    () => {
      const byUid = new Map<string, TranslationSessionEntry>()
      const bySource = new Map<string, TranslationSessionEntry[]>()
      const fallbackSources = new Map<string, TranslationSessionEntry[]>()
      const normalizedCache = new Map<string, string>()

      for (const entry of session.entries) {
        if (entry.uid) byUid.set(entry.uid, entry)
        let key = normalizedCache.get(entry.source)
        if (key === undefined) {
          key = normalize(entry.source)
          normalizedCache.set(entry.source, key)
        }
        if (!fallbackSources.has(key)) fallbackSources.set(key, [entry])
        if (!key) continue
        const current = bySource.get(key)
        if (current) current.push(entry)
        else bySource.set(key, [entry])
      }
      return { byUid, bySource, fallbackSources }
    },
    [session.entries]
  )

  const resolveSourceFallback = useRetainedMemo(
    'spells:resolver',
    () => createSourceResolver(sessionIndex.bySource, normalize, sessionIndex.fallbackSources),
    [sessionIndex]
  )

  const resolveByUidOrSource = useCallback(
    (uid: string | undefined, sourceText: string): TranslationSessionEntry | undefined => {
      if (uid) {
        const direct = sessionIndex.byUid.get(uid)
        if (direct) return direct
      }
      return resolveSourceFallback(sourceText)
    },
    [resolveSourceFallback, sessionIndex.byUid]
  )

  const iconByName = useRetainedMemo(
    'spells:icons',
    () => {
      const map = new Map<string, string>()
      for (const spell of spellsData) map.set(normalize(spell.name), spell.icon)
      return map
    },
    []
  )

  const resolveLocalIcon = useCallback(
    (name: string): string | undefined => {
      const exact = iconByName.get(normalize(name))
      if (exact) return exact
      const colonIdx = name.indexOf(':')
      if (colonIdx > 0) {
        const parent = iconByName.get(normalize(name.slice(0, colonIdx)))
        if (parent) return parent
      }
      return undefined
    },
    [iconByName]
  )

  // Pre-compute searchable index & status for all real BG3 catalog entries
  const catalogMeta = useRetainedMemo(
    'spells:catalog-meta',
    () =>
      bg3SpellsCatalog.map((entry) => ({
        entry,
        normName: normalize(entry.name),
        normDesc: normalize(entry.description),
        searchText: `${normalize(entry.name)} ${normalize(entry.description)}`
      })),
    []
  )

  const getEntryState = useCallback(
    (entry: Bg3CatalogSpellEntry) => {
      const nameRow = resolveByUidOrSource(entry.nameUid, entry.name)
      const descRow = resolveByUidOrSource(entry.descUid, entry.description)
      const translatedName = nameRow?.target?.trim() ?? ''
      const translatedDesc = descRow?.target?.trim() ?? ''
      const isComplete = Boolean(translatedName && translatedDesc)
      const status: ReviewStatus =
        nameRow?.reviewStatus ??
        descRow?.reviewStatus ??
        (isComplete ? 'verified' : 'untranslated')
      return { nameRow, descRow, translatedName, translatedDesc, isComplete, status }
    },
    [resolveByUidOrSource]
  )

  const categoryCounts = useMemo(() => {
    const counts = new Map<'all' | EntryKind, number>()
    for (const entry of bg3SpellsCatalog) {
      counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1)
    }
    counts.set('all', bg3SpellsCatalog.length)
    return counts
  }, [])

  const filtered = useMemo(() => {
    const trimmed = query.trim()
    return catalogMeta.flatMap((item) => {
      if (kind !== 'all' && item.entry.kind !== kind) return []
      const state = getEntryState(item.entry)
      if (trimmed) {
        const matches =
          spellSearchMatches(item.entry.name, trimmed, matchCase, wholeWord) ||
          spellSearchMatches(item.entry.description, trimmed, matchCase, wholeWord) ||
          (state.translatedName
            ? spellSearchMatches(state.translatedName, trimmed, matchCase, wholeWord)
            : false)
        if (!matches) return []
      }
      if (statusFilter !== 'all' && state.status !== statusFilter) return []
      return [item.entry]
    })
  }, [catalogMeta, getEntryState, kind, matchCase, query, statusFilter, wholeWord])

  const grouped = useMemo(() => {
    const groups = new Map<EntryKind, Bg3CatalogSpellEntry[]>()
    for (const spell of filtered) {
      const list = groups.get(spell.kind) ?? []
      list.push(spell)
      groups.set(spell.kind, list)
    }
    for (const [groupKey, list] of groups) {
      list.sort((a, b) => {
        if (groupKey === 'spell' || groupKey === 'ritual') {
          const levelDiff = spellLevelRank(a) - spellLevelRank(b)
          if (levelDiff !== 0) return levelDiff
        }
        if (sort === 'complete' || sort === 'incomplete') {
          const aComplete = getEntryState(a).isComplete
          const bComplete = getEntryState(b).isComplete
          if (aComplete !== bComplete) {
            return sort === 'complete' ? (aComplete ? -1 : 1) : aComplete ? 1 : -1
          }
        }
        return a.name.localeCompare(b.name)
      })
    }
    return [...groups.entries()]
  }, [filtered, getEntryState, sort])

  const orderedSpells = useMemo(() => grouped.flatMap(([, list]) => list), [grouped])

  const levelStats = useMemo(() => {
    const stats = new Map<string, { total: number; completed: number }>()
    for (const entry of orderedSpells) {
      if (entry.kind !== 'spell' && entry.kind !== 'ritual') continue
      const key = `${entry.kind}:${entry.level || 'other'}`
      const current = stats.get(key) ?? { total: 0, completed: 0 }
      current.total += 1
      if (getEntryState(entry).isComplete) current.completed += 1
      stats.set(key, current)
    }
    return stats
  }, [getEntryState, orderedSpells])

  const activeSpell = useMemo(() => {
    if (orderedSpells.length === 0) return null
    if (selectedSpellKey) {
      const found = orderedSpells.find((entry) => entry.id === selectedSpellKey)
      if (found) return found
    }
    return orderedSpells[0] ?? null
  }, [orderedSpells, selectedSpellKey])

  const activeSpellKey = activeSpell?.id ?? null
  const activeSpellIndex = activeSpell
    ? orderedSpells.findIndex((entry) => entry.id === activeSpellKey)
    : -1

  useEffect(() => {
    setLivePreviewTitle(null)
    setLivePreviewDescription(null)
    setLivePreviewExtra(null)
    setDetailTab('translation')
    setPreviewOpen(false)
  }, [activeSpellKey])

  useEffect(() => {
    if (!previewOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPreviewOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [previewOpen])

  const selectSpell = (spell: Bg3CatalogSpellEntry) => {
    setSelectedSpellKey(spell.id)
    setCollapsedGroups((current) => {
      if (!current.has(spell.kind)) return current
      const next = new Set(current)
      next.delete(spell.kind)
      return next
    })
    if (spell.kind === 'spell' || spell.kind === 'ritual') {
      const levelKey = `${spell.kind}:${spell.level || 'other'}`
      setCollapsedLevels((current) => {
        if (!current.has(levelKey)) return current
        const next = new Set(current)
        next.delete(levelKey)
        return next
      })
    }
    window.requestAnimationFrame(() => {
      catalogScrollRef.current
        ?.querySelector<HTMLElement>('[data-spell-selected="true"]')
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  }

  const goToSpellIndex = (index: number) => {
    if (orderedSpells.length === 0) return
    const clamped = Math.max(0, Math.min(orderedSpells.length - 1, index))
    const next = orderedSpells[clamped]
    if (next) selectSpell(next)
  }

  const commitEntry = useCallback(
    (rowId: string, value: string) => {
      session.updateEntry(rowId, value)
      session.markManual(rowId)
    },
    [session]
  )

  const activeDetail = useMemo(() => {
    if (!activeSpell) return null
    const state = getEntryState(activeSpell)
    const extraEntry = activeSpell.extraDescription
      ? resolveByUidOrSource(activeSpell.extraDescUid, activeSpell.extraDescription)
      : undefined
    const translatedExtra = extraEntry?.target?.trim() ?? ''

    const variants = (activeSpell.variants ?? []).map((variant) => {
      const nameEntry = resolveByUidOrSource(variant.nameUid, variant.name)
      const descriptionEntry = resolveByUidOrSource(variant.descUid, variant.description)
      const varExtraEntry = variant.extraDescription
        ? resolveByUidOrSource(variant.extraDescUid, variant.extraDescription)
        : undefined
      return {
        ...variant,
        nameEntry,
        descriptionEntry,
        extraEntry: varExtraEntry,
        translated: nameEntry?.target?.trim() ?? '',
        translatedDescription: descriptionEntry?.target?.trim() ?? ''
      }
    })

    const conditions = (activeSpell.conditions ?? []).map((condition) => {
      const nameEntry = resolveByUidOrSource(condition.nameUid, condition.name)
      const descriptionEntry = resolveByUidOrSource(condition.descUid, condition.description)
      return {
        ...condition,
        nameEntry,
        descriptionEntry,
        translatedName: nameEntry?.target?.trim() ?? '',
        translatedDescription: descriptionEntry?.target?.trim() ?? ''
      }
    })

    const appliedStatuses = (activeSpell.appliedStatuses ?? []).map((st) => {
      const condMatch = conditions.find((c) => c.id === st.id)
      return {
        id: st.id,
        englishName: st.name,
        name: condMatch?.translatedName || st.name,
        durationLabel:
          st.turns !== null ? localizeTurns(resolveByUidOrSource, st.turns) : undefined
      }
    })

    const rawMeta = buildSpellMetaSummary(
      {
        name: activeSpell.name,
        description: activeSpell.description,
        category: activeSpell.kind === 'condition' ? 'Status' : 'Spell',
        id: activeSpell.id,
        icon: activeSpell.icon,
        flags: activeSpell.flags,
        useCosts: activeSpell.useCosts,
        spellType: activeSpell.spellType,
        level: activeSpell.level
      },
      activeSpell.kind
    )
    // Prefer exact school parsed directly from BG3 SpellSchool field
    if (activeSpell.school) {
      rawMeta.school = activeSpell.school
      if (activeSpell.kind === 'ritual') {
        rawMeta.subtitle =
          activeSpell.level && activeSpell.level !== '0'
            ? `Level ${activeSpell.level} ${activeSpell.school} Ritual`
            : `${activeSpell.school} Ritual`
      } else if (activeSpell.kind === 'spell') {
        rawMeta.subtitle =
          activeSpell.level === '0'
            ? `${activeSpell.school} Cantrip`
            : activeSpell.level
              ? `Level ${activeSpell.level} ${activeSpell.school} Spell`
              : `${activeSpell.school} Spell`
      }
    }

    const localizedMeta = localizeSpellMeta(
      resolveByUidOrSource,
      rawMeta,
      activeSpell.level,
      activeSpell.kind
    )
    const localizedDamage = localizeSpellDamage(resolveByUidOrSource, activeSpell.damage)
    const localizedRange = localizeRange(resolveByUidOrSource, activeSpell.range)
    const localizedAttackSave = localizeAttackSave(resolveByUidOrSource, activeSpell.attackSave)
    const isSave = Boolean(activeSpell.attackSave && /save/i.test(activeSpell.attackSave))

    const icon = resolveLocalIcon(activeSpell.name)
    const wikiUrl = `https://bg3.wiki/wiki/${encodeURIComponent(activeSpell.name.replace(/\s+/g, '_'))}`

    return {
      spell: activeSpell,
      spellKey: activeSpell.id,
      nameEntry: state.nameRow,
      descriptionEntry: state.descRow,
      extraEntry,
      translatedName: state.translatedName,
      translatedDescription: state.translatedDesc,
      translatedExtra,
      currentStatus: state.status,
      icon,
      meta: localizedMeta,
      localizedDamage,
      localizedRange,
      localizedAttackSave,
      isSave,
      appliedStatuses,
      variants,
      conditions,
      wikiUrl
    }
  }, [activeSpell, getEntryState, resolveByUidOrSource, resolveLocalIcon])

  const getSuggestionsFor = (uid?: string): string[] => {
    if (!showSpellSuggestions || !uid || !spellSuggestions[uid]) return []
    return [spellSuggestions[uid].one, spellSuggestions[uid].two].filter(Boolean)
  }

  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'
  const sourceLangUpper = session.sourceLang.toUpperCase()
  const targetLangUpper = session.targetLang.toUpperCase()
  const completedVisibleCount = useMemo(
    () => orderedSpells.filter((s) => getEntryState(s).isComplete).length,
    [getEntryState, orderedSpells]
  )

  return (
    <>
      {aiEntry && (
        <AITranslateModal
          open
          source={aiEntry.source}
          sourceLang={session.sourceLang}
          targetLang={session.targetLang}
          onApply={(result) => {
            session.updateEntry(aiEntry.rowId, result)
            session.markManual(aiEntry.rowId)
            session.setReviewStatus(aiEntry.rowId, 'not-verified')
            setAiEntry(null)
          }}
          onClose={() => setAiEntry(null)}
        />
      )}
      {similarityEntry && (
        <SimilarityExamplesModal
          open
          source={similarityEntry.source}
          sourceLang={session.sourceLang}
          targetLang={session.targetLang}
          onClose={() => setSimilarityEntry(null)}
        />
      )}
      {historyEntry && (
        <TranslationHistoryDialog
          source={historyEntry.source}
          history={historyEntry.history ?? []}
          rowId={historyEntry.rowId}
          uid={historyEntry.uid}
          onDelete={(historyId) => session.deleteHistoryEntry(historyEntry.rowId, historyId)}
          onClose={() => setHistoryEntry(null)}
        />
      )}

      <div className="spells-page flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)] text-[var(--poly-fg,#e8e9ef)]">
        {/* Game Data-style 2-row header */}
        <header className="app-page-header spells-toolbar shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] select-none">
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5">
            <TextSearchInput
              inputRef={searchInputRef}
              value={query}
              onChange={setQuery}
              placeholder="Search spells, actions, abilities…"
              matchCase={matchCase}
              onMatchCaseChange={setMatchCase}
              matchWholeWord={wholeWord}
              onMatchWholeWordChange={setWholeWord}
              className="w-[clamp(260px,32vw,440px)] min-w-[220px] max-w-full flex-none"
            />

            <ThemedSelect
              value={sort}
              onChange={(value) => setSort(value as 'alpha' | 'complete' | 'incomplete')}
              options={[
                { value: 'alpha', label: 'Default (A–Z)' },
                { value: 'complete', label: 'Completed first' },
                { value: 'incomplete', label: 'Incomplete first' }
              ]}
              className="w-38 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#ffffff)]"
            />

            <ThemedSelect
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as 'all' | ReviewStatus)}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'verified', label: 'Verified' },
                { value: 'needs-review', label: 'Needs review' },
                { value: 'not-verified', label: 'Not verified' },
                { value: 'untranslated', label: 'Untranslated' }
              ]}
              className="w-34 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#ffffff)]"
            />

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1">
                <AppTooltip
                  label={showSpellUid ? 'Hide content IDs' : 'Show content IDs'}
                  placement="bottom"
                  focusable={false}
                >
                  <button
                    type="button"
                    onClick={() => setShowSpellUid((current) => !current)}
                    aria-pressed={showSpellUid}
                    aria-label="Toggle content IDs"
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors',
                      showSpellUid
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                        : 'text-[#838592] hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]'
                    )}
                  >
                    <Hash size={13.5} strokeWidth={1.85} />
                  </button>
                </AppTooltip>

                <AppTooltip
                  label={
                    spellSuggestionsLoading
                      ? 'Loading suggestions…'
                      : showSpellSuggestions
                        ? 'Hide suggestions'
                        : 'Show suggestions'
                  }
                  placement="bottom"
                  focusable={false}
                >
                  <button
                    type="button"
                    onClick={() => setShowSpellSuggestions((current) => !current)}
                    aria-pressed={showSpellSuggestions}
                    aria-label="Toggle suggestions"
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors',
                      showSpellSuggestions
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                        : 'text-[#838592] hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]'
                    )}
                  >
                    <Lightbulb size={13.5} strokeWidth={1.85} />
                  </button>
                </AppTooltip>

                <AppTooltip
                  label={showSpellWiki ? 'Hide BG3 Wiki pane' : 'Show BG3 Wiki pane'}
                  placement="bottom"
                  focusable={false}
                >
                  <button
                    type="button"
                    onClick={() => setShowSpellWiki((current) => !current)}
                    aria-pressed={showSpellWiki}
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
                      showSpellWiki
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#f1f1f1)]'
                        : 'text-[#838592] hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]'
                    )}
                  >
                    {showSpellWiki ? (
                      <PanelBottomClose size={13} strokeWidth={1.85} />
                    ) : (
                      <PanelBottomOpen size={13} strokeWidth={1.85} />
                    )}
                    <span className="hidden sm:inline">Wiki</span>
                  </button>
                </AppTooltip>

                {activeDetail && (
                  <AppTooltip label="Open on BG3 Wiki" placement="bottom" focusable={false}>
                    <a
                      href={activeDetail.wikiUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]"
                    >
                      <ExternalLink size={12} strokeWidth={1.85} />
                      <span className="hidden xl:inline">Open online</span>
                    </a>
                  </AppTooltip>
                )}
              </div>

              <AppTooltip
                label={saving ? 'Saving…' : pendingSave ? 'Unsaved · Save' : 'Save now'}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  onClick={() => void session.saveNow()}
                  disabled={saving}
                  className="translate-row-ghost-btn flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#83858f] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-[var(--poly-fg,#ffffff)] disabled:cursor-wait"
                >
                  {saving ? (
                    <>
                      <Loader2 size={12} className="animate-spin text-[#bcbdc5]" />
                      <span>Saving…</span>
                    </>
                  ) : pendingSave ? (
                    <>
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
                      />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Check size={12} strokeWidth={2.2} className="text-emerald-400/85" />
                      <span>Saved</span>
                    </>
                  )}
                </button>
              </AppTooltip>

              <span className="h-4 w-px bg-[var(--poly-border,#22222a)]" aria-hidden="true" />
              <SessionProgressPill />
            </div>
          </div>

          {/* Category pill strip */}
          <nav
            aria-label="Spell categories"
            className="flex items-center gap-1 overflow-x-auto border-t border-[var(--poly-border,#17171e)] px-5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {kindTabs.map((tab) => {
              const TabIcon = tab.icon
              const active = kind === tab.value
              const count = categoryCounts.get(tab.value) ?? 0
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setKind(tab.value)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                    active
                      ? 'border-[var(--poly-border-strong,#2e303a)] bg-[var(--poly-surface-elevated,#1f2028)] text-[var(--poly-fg,#f3f4f8)]'
                      : 'border-transparent bg-transparent text-[#8b8d98] hover:bg-[var(--poly-surface,#141419)] hover:text-[var(--poly-fg-soft,#dcdde6)]'
                  )}
                >
                  <TabIcon
                    size={12.5}
                    strokeWidth={active ? 2 : 1.75}
                    className={active ? 'text-[var(--poly-accent)]' : 'text-[#737582]'}
                  />
                  <span>{tab.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        'font-mono text-[10px] tabular-nums',
                        active ? 'text-[var(--poly-fg-soft,#c6c7d2)]' : 'text-[#5f616d]'
                      )}
                    >
                      {count.toLocaleString()}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </header>

        {/* Master-Detail Split Layout — exact Game Data proportions for seamless tab switching */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)] lg:overflow-hidden">
          {/* Left sidebar: compact grouped spell catalog */}
          <aside className="flex min-h-[250px] max-h-[46vh] min-w-0 flex-col border-b border-[var(--poly-border,#1b1b22)] md:min-h-0 md:max-h-none md:border-b-0 md:border-r">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--poly-border,#17171e)] px-3.5 py-2 text-[11px] text-[#7c7e8a]">
              <span className="font-mono tabular-nums">
                {completedVisibleCount.toLocaleString()} / {orderedSpells.length.toLocaleString()} complete
              </span>
              <AppTooltip
                label={collapsedGroups.size || collapsedLevels.size ? 'Expand all' : 'Collapse all'}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  aria-label={
                    collapsedGroups.size || collapsedLevels.size ? 'Expand all' : 'Collapse all'
                  }
                  onClick={() => {
                    const collapse = collapsedGroups.size === 0 && collapsedLevels.size === 0
                    setCollapsedGroups(collapse ? new Set(grouped.map(([g]) => g)) : new Set())
                    setCollapsedLevels(
                      collapse
                        ? new Set(
                            grouped
                              .filter(([g]) => g === 'spell' || g === 'ritual')
                              .flatMap(([g, entries]) =>
                                entries.map((entry) => `${g}:${entry.level || 'other'}`)
                              )
                          )
                        : new Set()
                    )
                  }}
                  className="translate-row-ghost-btn flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#ffffff)]"
                >
                  {collapsedGroups.size || collapsedLevels.size ? (
                    <ChevronsUpDown size={13.5} strokeWidth={1.8} />
                  ) : (
                    <ChevronsDownUp size={13.5} strokeWidth={1.8} />
                  )}
                </button>
              </AppTooltip>
            </div>

            <div
              ref={catalogScrollRef}
              className="app-dock-scroll polyhedron-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5 pb-20"
            >
              {grouped.map(([group, spells]) => {
                const groupCompleted = spells.filter((s) => getEntryState(s).isComplete).length
                const showGroupHeader = kind === 'all' || (group !== 'spell' && group !== 'ritual')
                return (
                  <section key={group} className="space-y-1">
                    {showGroupHeader && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((current) => {
                            const next = new Set(current)
                            if (next.has(group)) next.delete(group)
                            else next.add(group)
                            return next
                          })
                        }
                        className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11.5px] font-semibold text-[#9a9ca8] transition-colors hover:bg-[var(--poly-surface-hover,#1a1a22)] hover:text-[var(--poly-fg,#f1f1f1)]"
                        aria-expanded={!collapsedGroups.has(group)}
                      >
                        <ChevronDown
                          size={13}
                          className={`shrink-0 transition-transform ${collapsedGroups.has(group) ? '-rotate-90' : ''}`}
                        />
                        <span>{kindLabel[group]}</span>
                        <span className="ml-auto font-mono text-[10px] font-normal tabular-nums text-[#6d6f7c]">
                          {groupCompleted}/{spells.length}
                        </span>
                      </button>
                    )}

                    {!collapsedGroups.has(group) && (
                      <div className="space-y-0.5">
                        {spells.map((spell, index) => {
                          const previous = spells[index - 1]
                          const levelKey = `${group}:${spell.level || 'other'}`
                          const showLevelHeader =
                            (group === 'spell' || group === 'ritual') &&
                            (index === 0 || previous?.level !== spell.level)
                          const isSelected = spell.id === activeSpellKey
                          const state = getEntryState(spell)
                          const statusMeta =
                            reviewStatusOptions.find((o) => o.value === state.status) ??
                            reviewStatusOptions[0]
                          const variantCount = spell.variants?.length ?? 0
                          const icon = resolveLocalIcon(spell.name)

                          return (
                            <Fragment key={spell.id}>
                              {showLevelHeader && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedLevels((current) => {
                                      const next = new Set(current)
                                      if (next.has(levelKey)) next.delete(levelKey)
                                      else next.add(levelKey)
                                      return next
                                    })
                                  }
                                  className="mt-1.5 flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[#838592] transition-colors first:mt-0 hover:bg-[var(--poly-surface-hover,#1a1a22)] hover:text-[var(--poly-fg,#f1f1f1)]"
                                  aria-expanded={!collapsedLevels.has(levelKey)}
                                >
                                  <ChevronDown
                                    size={12.5}
                                    className={`shrink-0 transition-transform ${collapsedLevels.has(levelKey) ? '-rotate-90' : ''}`}
                                  />
                                  <span>{spellLevelLabel(spell)}</span>
                                  <span className="ml-auto font-mono text-[10px] font-normal tabular-nums text-[#6d6f7c]">
                                    {levelStats.get(levelKey)?.completed ?? 0}/
                                    {levelStats.get(levelKey)?.total ?? 0}
                                  </span>
                                </button>
                              )}

                              {!collapsedLevels.has(levelKey) && (
                                <button
                                  type="button"
                                  data-spell-selected={isSelected ? 'true' : undefined}
                                  onClick={() => selectSpell(spell)}
                                  className={cn(
                                    'group flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors',
                                    isSelected
                                      ? 'border-[var(--poly-border-strong,#2e303b)] bg-[var(--poly-surface-elevated,#1d1e26)] text-[var(--poly-fg,#ffffff)]'
                                      : 'border-transparent bg-transparent text-[var(--poly-fg-soft,#d4d5df)] hover:bg-[var(--poly-surface,#131318)]'
                                  )}
                                >
                                  <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0a0a0d)] p-0.5">
                                    <WikiIcon
                                      name={spell.name}
                                      localIcon={icon}
                                      className="h-full w-full object-contain"
                                      fallbackSize={14}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[12.5px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)]">
                                      {spell.name}
                                    </div>
                                    {state.translatedName ? (
                                      <div className="mt-0.5 truncate text-[11px] leading-tight text-[#838592]">
                                        {state.translatedName}
                                      </div>
                                    ) : (
                                      <div className="mt-0.5 truncate text-[10.5px] italic leading-tight text-[#5b5d69]">
                                        Untranslated
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {variantCount > 0 && (
                                      <span className="rounded-full border border-[var(--poly-border,#262630)] bg-[var(--poly-surface-deep,#0d0d12)] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums text-[#838592]">
                                        {variantCount}v
                                      </span>
                                    )}
                                    <span
                                      className={cn('h-2 w-2 rounded-full', statusMeta.dot)}
                                      title={statusMeta.title}
                                    />
                                  </div>
                                </button>
                              )}
                            </Fragment>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )
              })}

              {orderedSpells.length === 0 && (
                <div className="py-16 text-center text-[13px] text-[#7c7e8a]">
                  No spells match this filter.
                </div>
              )}
            </div>
          </aside>

          {/* Right workspace: Antigravity Side-by-Side Editor + Optional Wiki Pane */}
          <main
            className={cn(
              'grid min-h-[680px] min-w-0 gap-3 p-3.5 sm:min-h-[720px] sm:p-4 md:min-h-0',
              showSpellWiki
                ? 'grid-rows-[minmax(260px,auto)_minmax(320px,1fr)] md:grid-rows-[minmax(300px,0.5fr)_minmax(0,0.5fr)]'
                : 'grid-rows-[minmax(0,1fr)]'
            )}
          >
            <section className="app-dock-scroll polyhedron-scroll overflow-y-auto rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4.5 pb-24">
              {activeDetail ? (
                <div className="w-full space-y-3">
                  {/* Compact Game Data-style Spell Header */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0a0a0d)] p-0.5">
                      <WikiIcon
                        name={activeDetail.spell.name}
                        localIcon={activeDetail.icon}
                        className="h-full w-full object-contain"
                        fallbackSize={15}
                      />
                    </div>

                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
                      {(livePreviewTitle ?? activeDetail.translatedName).trim() ||
                        activeDetail.spell.name}
                    </h2>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-0.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                      />
                      {activeDetail.meta.subtitle}
                    </span>

                    {activeDetail.localizedDamage && (
                      <span className="inline-flex items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#8b8d98]">
                        {activeDetail.localizedDamage}
                      </span>
                    )}
                    {activeDetail.localizedRange && (
                      <span className="inline-flex items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#8b8d98]">
                        {activeDetail.localizedRange}
                      </span>
                    )}
                    {activeDetail.localizedAttackSave && (
                      <span className="inline-flex items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#8b8d98]">
                        {activeDetail.localizedAttackSave}
                      </span>
                    )}
                    {activeDetail.meta.costs.map((cost) => (
                      <span
                        key={`${cost.kind}-${cost.label}`}
                        className="inline-flex items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#8b8d98]"
                      >
                        {cost.label}
                      </span>
                    ))}

                    <div className="ml-auto flex shrink-0 items-center gap-2">
                      <AppTooltip label="Preview in-game BG3 tooltip" placement="bottom" focusable={false}>
                        <button
                          type="button"
                          onClick={() => setPreviewOpen(true)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#262630)] bg-[var(--poly-surface-deep,#0c0c10)] px-3 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:border-[var(--poly-border-strong,#3a3a48)] hover:bg-[var(--poly-surface-hover,#1e1e26)] hover:text-[var(--poly-fg,#ffffff)]"
                        >
                          <Eye size={13} strokeWidth={1.85} />
                          <span>Preview</span>
                        </button>
                      </AppTooltip>
                    </div>
                  </div>

                  {/* Clean Segmented Tabs for Translation / Variations / Conditions */}
                  {(activeDetail.variants.length > 0 || activeDetail.conditions.length > 0) && (
                    <div
                      role="tablist"
                      aria-label="Spell sections"
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={detailTab === 'translation'}
                        onClick={() => setDetailTab('translation')}
                        className={cn(
                          'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors',
                          detailTab === 'translation'
                            ? 'bg-[var(--poly-surface-elevated,#23242d)] text-[var(--poly-fg,#ffffff)]'
                            : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                        )}
                      >
                        <span>Translation</span>
                      </button>

                      {activeDetail.variants.length > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={detailTab === 'variations'}
                          onClick={() => setDetailTab('variations')}
                          className={cn(
                            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors',
                            detailTab === 'variations'
                              ? 'bg-[var(--poly-surface-elevated,#23242d)] text-[var(--poly-fg,#ffffff)]'
                              : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                          )}
                        >
                          <Layers size={12.5} />
                          <span>Variations</span>
                          <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                            {activeDetail.variants.length}
                          </span>
                        </button>
                      )}

                      {activeDetail.conditions.length > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={detailTab === 'conditions'}
                          onClick={() => setDetailTab('conditions')}
                          className={cn(
                            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors',
                            detailTab === 'conditions'
                              ? 'bg-[var(--poly-surface-elevated,#23242d)] text-[var(--poly-fg,#ffffff)]'
                              : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                          )}
                        >
                          <Sparkles size={12.5} />
                          <span>Conditions</span>
                          <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                            {activeDetail.conditions.length}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Tab 1: Main Title, Description & Extra Description Editors */}
                  {detailTab === 'translation' && (
                    <div className="space-y-3">
                      <SpellFieldEditor
                        key={`${activeDetail.spellKey}:title`}
                        label="Title"
                        source={activeDetail.nameEntry?.source ?? activeDetail.spell.name}
                        sourceLang={sourceLangUpper}
                        targetLang={targetLangUpper}
                        entry={activeDetail.nameEntry}
                        fallbackTarget={activeDetail.translatedName}
                        showUid={showSpellUid}
                        suggestions={getSuggestionsFor(activeDetail.nameEntry?.uid)}
                        renderSource={renderSource}
                        aiProviderLabel={aiProviderLabel}
                        onLiveChange={setLivePreviewTitle}
                        onCommit={commitEntry}
                        onSetReviewStatus={session.setReviewStatus}
                        onToggleNeedsReview={session.toggleNeedsReview}
                        onAskAI={setAiEntry}
                        onSimilarity={setSimilarityEntry}
                        onHistory={setHistoryEntry}
                      />
                      <SpellFieldEditor
                        key={`${activeDetail.spellKey}:description`}
                        label="Description"
                        source={
                          activeDetail.descriptionEntry?.source ?? activeDetail.spell.description
                        }
                        sourceLang={sourceLangUpper}
                        targetLang={targetLangUpper}
                        entry={activeDetail.descriptionEntry}
                        fallbackTarget={activeDetail.translatedDescription}
                        multiline
                        showUid={showSpellUid}
                        suggestions={getSuggestionsFor(activeDetail.descriptionEntry?.uid)}
                        renderSource={renderSource}
                        aiProviderLabel={aiProviderLabel}
                        onLiveChange={setLivePreviewDescription}
                        onCommit={commitEntry}
                        onSetReviewStatus={session.setReviewStatus}
                        onToggleNeedsReview={session.toggleNeedsReview}
                        onAskAI={setAiEntry}
                        onSimilarity={setSimilarityEntry}
                        onHistory={setHistoryEntry}
                      />
                      {activeDetail.spell.extraDescription && (
                        <SpellFieldEditor
                          key={`${activeDetail.spellKey}:extra`}
                          label="Extra Description"
                          source={
                            activeDetail.extraEntry?.source ?? activeDetail.spell.extraDescription
                          }
                          sourceLang={sourceLangUpper}
                          targetLang={targetLangUpper}
                          entry={activeDetail.extraEntry}
                          fallbackTarget={activeDetail.translatedExtra}
                          multiline
                          showUid={showSpellUid}
                          suggestions={getSuggestionsFor(activeDetail.extraEntry?.uid)}
                          renderSource={renderSource}
                          aiProviderLabel={aiProviderLabel}
                          onLiveChange={setLivePreviewExtra}
                          onCommit={commitEntry}
                          onSetReviewStatus={session.setReviewStatus}
                          onToggleNeedsReview={session.toggleNeedsReview}
                          onAskAI={setAiEntry}
                          onSimilarity={setSimilarityEntry}
                          onHistory={setHistoryEntry}
                        />
                      )}
                    </div>
                  )}

                  {/* Tab 2: Spacious Variations Editor */}
                  {detailTab === 'variations' && (
                    <div className="space-y-3">
                      {activeDetail.variants.map((variant) => {
                        const variantComplete =
                          Boolean(variant.translated.trim()) &&
                          Boolean(variant.translatedDescription.trim())
                        return (
                          <div
                            key={variant.id}
                            className="space-y-3 rounded-2xl border border-[var(--poly-border,#22222b)] bg-[var(--poly-surface,#121217)] p-3.5"
                          >
                            <div className="flex items-center gap-3">
                              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[var(--poly-border,#272732)] bg-[var(--poly-surface-deep,#0a0a0d)] p-0.5">
                                <WikiIcon
                                  name={variant.name}
                                  localIcon={resolveLocalIcon(variant.name) ?? activeDetail.icon}
                                  className="h-full w-full object-contain"
                                  fallbackSize={16}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                  {variant.translated.trim() || variant.name}
                                </div>
                                {variant.translated.trim() && (
                                  <div className="truncate text-[11.5px] text-[#838592]">
                                    {variant.name}
                                  </div>
                                )}
                              </div>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                                  variantComplete
                                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                                    : 'border-[var(--poly-border,#262630)] bg-[var(--poly-surface-deep,#0d0d12)] text-[#838592]'
                                )}
                              >
                                {variantComplete ? 'Translated' : 'Incomplete'}
                              </span>
                            </div>

                            <div className="space-y-2.5">
                              <SpellFieldEditor
                                key={`${activeDetail.spellKey}:var-title:${variant.id}`}
                                label="Variation Title"
                                source={variant.nameEntry?.source ?? variant.name}
                                sourceLang={sourceLangUpper}
                                targetLang={targetLangUpper}
                                entry={variant.nameEntry}
                                fallbackTarget={variant.translated}
                                showUid={showSpellUid}
                                suggestions={getSuggestionsFor(variant.nameEntry?.uid)}
                                renderSource={renderSource}
                                aiProviderLabel={aiProviderLabel}
                                onCommit={commitEntry}
                                onSetReviewStatus={session.setReviewStatus}
                                onToggleNeedsReview={session.toggleNeedsReview}
                                onAskAI={setAiEntry}
                                onSimilarity={setSimilarityEntry}
                                onHistory={setHistoryEntry}
                              />
                              <SpellFieldEditor
                                key={`${activeDetail.spellKey}:var-desc:${variant.id}`}
                                label="Variation Description"
                                source={variant.descriptionEntry?.source ?? variant.description}
                                sourceLang={sourceLangUpper}
                                targetLang={targetLangUpper}
                                entry={variant.descriptionEntry}
                                fallbackTarget={variant.translatedDescription}
                                multiline
                                showUid={showSpellUid}
                                suggestions={getSuggestionsFor(variant.descriptionEntry?.uid)}
                                renderSource={renderSource}
                                aiProviderLabel={aiProviderLabel}
                                onCommit={commitEntry}
                                onSetReviewStatus={session.setReviewStatus}
                                onToggleNeedsReview={session.toggleNeedsReview}
                                onAskAI={setAiEntry}
                                onSimilarity={setSimilarityEntry}
                                onHistory={setHistoryEntry}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Tab 3: Spacious Conditions Editor */}
                  {detailTab === 'conditions' && (
                    <div className="space-y-3">
                      {activeDetail.conditions.map((condition) => {
                        const condComplete =
                          Boolean(condition.translatedName.trim()) &&
                          Boolean(condition.translatedDescription.trim())
                        return (
                          <div
                            key={condition.id}
                            className="space-y-3 rounded-2xl border border-[var(--poly-border,#22222b)] bg-[var(--poly-surface,#121217)] p-3.5"
                          >
                            <div className="flex items-center gap-3">
                              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-[var(--poly-border,#272732)] bg-[var(--poly-surface-deep,#0a0a0d)] p-0.5">
                                <WikiIcon
                                  name={condition.name}
                                  localIcon={resolveLocalIcon(condition.name) ?? activeDetail.icon}
                                  className="h-full w-full object-contain"
                                  fallbackSize={15}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                  {condition.translatedName.trim() || condition.name}
                                </div>
                                {condition.translatedName.trim() && (
                                  <div className="truncate text-[11.5px] text-[#838592]">
                                    {condition.name}
                                  </div>
                                )}
                              </div>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                                  condComplete
                                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                                    : 'border-[var(--poly-border,#262630)] bg-[var(--poly-surface-deep,#0d0d12)] text-[#838592]'
                                )}
                              >
                                {condComplete ? 'Translated' : 'Incomplete'}
                              </span>
                            </div>

                            <div className="space-y-2.5">
                              <SpellFieldEditor
                                key={`${activeDetail.spellKey}:cond-title:${condition.id}`}
                                label="Condition Title"
                                source={condition.nameEntry?.source ?? condition.name}
                                sourceLang={sourceLangUpper}
                                targetLang={targetLangUpper}
                                entry={condition.nameEntry}
                                fallbackTarget={condition.translatedName}
                                showUid={showSpellUid}
                                suggestions={getSuggestionsFor(condition.nameEntry?.uid)}
                                renderSource={renderSource}
                                aiProviderLabel={aiProviderLabel}
                                onCommit={commitEntry}
                                onSetReviewStatus={session.setReviewStatus}
                                onToggleNeedsReview={session.toggleNeedsReview}
                                onAskAI={setAiEntry}
                                onSimilarity={setSimilarityEntry}
                                onHistory={setHistoryEntry}
                              />
                              <SpellFieldEditor
                                key={`${activeDetail.spellKey}:cond-desc:${condition.id}`}
                                label="Condition Description"
                                source={condition.descriptionEntry?.source ?? condition.description}
                                sourceLang={sourceLangUpper}
                                targetLang={targetLangUpper}
                                entry={condition.descriptionEntry}
                                fallbackTarget={condition.translatedDescription}
                                multiline
                                showUid={showSpellUid}
                                suggestions={getSuggestionsFor(condition.descriptionEntry?.uid)}
                                renderSource={renderSource}
                                aiProviderLabel={aiProviderLabel}
                                onCommit={commitEntry}
                                onSetReviewStatus={session.setReviewStatus}
                                onToggleNeedsReview={session.toggleNeedsReview}
                                onAskAI={setAiEntry}
                                onSimilarity={setSimilarityEntry}
                                onHistory={setHistoryEntry}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-[13px] text-[#7c7e8a]">
                  Select a spell from the list to inspect and translate it.
                </div>
              )}
            </section>

            {/* Optional Bottom BG3 Wiki Pane */}
            {showSpellWiki && activeDetail && (
              <section className="overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)]">
                <StyledWebview
                  title={`${activeDetail.spell.name} on BG3 Wiki`}
                  src={activeDetail.wikiUrl}
                  allowpopups
                  className="h-full min-h-0 w-full border-0"
                  style={{ height: '100%', width: '100%', display: 'flex' }}
                />
              </section>
            )}
          </main>
        </div>
      </div>

      <FloatingItemPager
        activePath="/spells"
        current={activeSpellIndex + 1}
        total={orderedSpells.length}
        onFirst={() => goToSpellIndex(0)}
        onPrev={() => goToSpellIndex(activeSpellIndex - 1)}
        onNext={() => goToSpellIndex(activeSpellIndex + 1)}
        onLast={() => goToSpellIndex(orderedSpells.length - 1)}
      />

      {previewOpen &&
        activeDetail &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="In-game BG3 tooltip preview"
            className="fixed inset-0 z-[5000] flex items-center justify-center bg-black/65 p-6 backdrop-blur-[3px]"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setPreviewOpen(false)
            }}
          >
            <div className="relative w-full max-w-[540px]">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#b6b8c4]">
                  <Eye size={13} strokeWidth={1.85} />
                  <span>In-game preview</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close preview"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#141418]/90 text-[#b6b8c4] transition-colors hover:bg-[#23232c] hover:text-white"
                >
                  <X size={14} strokeWidth={2} />
                </button>
              </div>

              <Bg3SpellTooltipCard
                englishName={activeDetail.nameEntry?.source ?? activeDetail.spell.name}
                translatedName={livePreviewTitle ?? activeDetail.translatedName}
                englishDescription={
                  activeDetail.descriptionEntry?.source ?? activeDetail.spell.description
                }
                translatedDescription={
                  livePreviewDescription ?? activeDetail.translatedDescription
                }
                englishExtraDescription={
                  activeDetail.extraEntry?.source ?? activeDetail.spell.extraDescription
                }
                translatedExtraDescription={livePreviewExtra ?? activeDetail.translatedExtra}
                damage={activeDetail.localizedDamage}
                range={activeDetail.localizedRange}
                attackSave={activeDetail.localizedAttackSave}
                isSave={activeDetail.isSave}
                appliedStatuses={activeDetail.appliedStatuses.map((st) => ({
                  id: st.id,
                  name: st.name,
                  durationLabel: st.durationLabel,
                  icon: (
                    <WikiIcon
                      name={st.englishName}
                      localIcon={resolveLocalIcon(st.englishName) ?? activeDetail.icon}
                      className="h-full w-full object-contain"
                      fallbackSize={10}
                    />
                  )
                }))}
                meta={activeDetail.meta}
                icon={
                  <WikiIcon
                    name={activeDetail.spell.name}
                    localIcon={activeDetail.icon}
                    className="h-full w-full object-contain"
                    fallbackSize={34}
                  />
                }
                renderText={renderSource}
              />
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
