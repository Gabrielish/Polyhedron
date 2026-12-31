import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  ExternalLink,
  Eye,
  Flag,
  Hash,
  Languages,
  Layers,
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
import { useLocation } from 'react-router-dom'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { EmptySessionState } from '@/components/shared/EmptySessionState'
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
import { seedRetainedMemo, useRetainedMemo } from '@/hooks/useRetainedMemo'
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
  kind?: EntryKind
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
  value: EntryKind
  label: string
  icon: typeof WandSparkles
}> = [
  { value: 'spell', label: 'Spells', icon: WandSparkles },
  { value: 'action', label: 'Actions', icon: Sword },
  { value: 'bonus', label: 'Bonus Actions', icon: Zap },
  { value: 'ritual', label: 'Rituals', icon: Sparkles },
  { value: 'condition', label: 'Conditions', icon: Circle },
  { value: 'monster', label: 'Monster abilities', icon: Flag }
]

type SpellStatusCounts = {
  untranslated: number
  'not-verified': number
  'needs-review': number
  verified: number
  total: number
}

const SPELL_STATUS_ITEMS: Array<{
  key: keyof Omit<SpellStatusCounts, 'total'>
  label: string
  color: string
  track: string
}> = [
  { key: 'untranslated', label: 'Untranslated', color: '#9ca3af', track: 'rgba(156,163,175,.2)' },
  { key: 'not-verified', label: 'Not verified', color: '#ef4444', track: 'rgba(239,68,68,.2)' },
  { key: 'needs-review', label: 'Needs Review', color: '#eab308', track: 'rgba(234,179,8,.2)' },
  { key: 'verified', label: 'Verified', color: '#10b981', track: 'rgba(16,185,129,.2)' }
]

function emptySpellStatusCounts(): SpellStatusCounts {
  return { untranslated: 0, 'not-verified': 0, 'needs-review': 0, verified: 0, total: 0 }
}

function addSpellStatusCounts(target: SpellStatusCounts, source: SpellStatusCounts): void {
  target.untranslated += source.untranslated
  target['not-verified'] += source['not-verified']
  target['needs-review'] += source['needs-review']
  target.verified += source.verified
  target.total += source.total
}

function SpellStatusRings({ stats }: { stats: SpellStatusCounts }): React.JSX.Element {
  return (
    <span className="ml-1.5 inline-flex shrink-0 items-center gap-1.5">
      {SPELL_STATUS_ITEMS.map((status) => {
        const translated = status.key === 'untranslated'
        const count = translated ? stats.total - stats.untranslated : stats[status.key]
        const percent = stats.total ? Math.round((count / stats.total) * 100) : 0
        const label = translated ? 'Translated' : status.label
        return (
          <AppTooltip
            key={status.key}
            label={`${label} · ${percent}% · ${count} of ${stats.total}`}
            focusable={false}
          >
            <span
              aria-label={`${label}: ${count} of ${stats.total}`}
              role="img"
              className="relative h-3.5 w-3.5 rounded-full"
              style={{
                background: translated
                  ? `conic-gradient(var(--poly-accent) ${percent}%, color-mix(in srgb, var(--poly-accent) 20%, transparent) ${percent}%)`
                  : `conic-gradient(${status.color} ${percent}%, ${status.track} ${percent}%)`
              }}
            >
              <span className="absolute inset-[2px] rounded-full bg-[var(--poly-bg,#0a0a0d)]" />
            </span>
          </AppTooltip>
        )
      })}
    </span>
  )
}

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

function buildSpellsSessionIndex(entries: TranslationSessionEntry[]) {
  const byUid = new Map<string, TranslationSessionEntry>()
  const bySource = new Map<string, TranslationSessionEntry[]>()
  const fallbackSources = new Map<string, TranslationSessionEntry[]>()
  const normalizedCache = new Map<string, string>()

  for (const entry of entries) {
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
}

function buildSpellsIconMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const spell of spellsData) map.set(normalize(spell.name), spell.icon)
  return map
}

function buildSpellsCatalogMeta() {
  return bg3SpellsCatalog.map((entry) => ({
    entry,
    normName: normalize(entry.name),
    normDesc: normalize(entry.description),
    searchText: `${normalize(entry.name)} ${normalize(entry.description)}`
  }))
}

export function prewarmSpellsIndexes(entries: TranslationSessionEntry[]): void {
  seedRetainedMemo('spells:icons', [], buildSpellsIconMap)
  seedRetainedMemo('spells:catalog-meta', [], buildSpellsCatalogMeta)
  const sessionIndex = seedRetainedMemo('spells:session-index', [entries], () =>
    buildSpellsSessionIndex(entries)
  )
  seedRetainedMemo('spells:resolver', [sessionIndex], () =>
    createSourceResolver(sessionIndex.bySource, normalize, sessionIndex.fallbackSources)
  )
}

export function SpellsPage(): React.JSX.Element {
  const session = useTranslationSession()
  if (session.phase !== 'loaded') {
    return <EmptySessionState title="Spells" />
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
  const [kind, setKind] = useSpellsRememberedState<EntryKind>(
    memory,
    'kind',
    viewMemory.kind && viewMemory.kind in kindLabel ? viewMemory.kind : 'spell'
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
  const location = useLocation()
  const pendingDetailTabRef = useRef<DetailTab | null>(null)
  const lastHandledSpellNavRef = useRef<unknown>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('translation')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [showSpellWiki, setShowSpellWiki] = useSpellsRememberedState(memory, 'wiki-open', false)
  const [collapsedLevels, setCollapsedLevels] = useSpellsRememberedState<Set<string>>(
    memory,
    'levels',
    () => new Set()
  )
  const [showSpellUid, setShowSpellUid] = useSpellsRememberedState(memory, 'uid', false)
  const [showTranslatedTitles, setShowTranslatedTitles] = useSpellsRememberedState(
    memory,
    'translated-titles',
    true
  )
  const [translationFilter, setTranslationFilter] = useSpellsRememberedState<
    'all' | 'untranslated' | 'translated'
  >(memory, 'translation-filter', 'all')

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

  useEffect(() => {
    localStorage.setItem(
      SPELLS_VIEW_MEMORY_KEY,
      JSON.stringify({ query, kind, status: statusFilter } satisfies SpellsViewMemory)
    )
  }, [kind, query, statusFilter])

  // Index session entries BOTH by exact UID (primary, 100% accurate!) and by normalized English source (fallback)
  const sessionIndex = useRetainedMemo(
    'spells:session-index',
    () => buildSpellsSessionIndex(session.entries),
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

  const iconByName = useRetainedMemo('spells:icons', buildSpellsIconMap, [])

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
  const catalogMeta = useRetainedMemo('spells:catalog-meta', buildSpellsCatalogMeta, [])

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
    const counts = new Map<EntryKind, number>()
    for (const entry of bg3SpellsCatalog) {
      counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1)
    }
    return counts
  }, [])

  const spellFilterCounts = useMemo(() => {
    let all = 0
    let translated = 0
    for (const item of catalogMeta) {
      if (item.entry.kind !== kind) continue
      all += 1
      if (getEntryState(item.entry).isComplete) translated += 1
    }
    return { all, translated, untranslated: Math.max(0, all - translated) }
  }, [catalogMeta, getEntryState, kind])

  const filtered = useMemo(() => {
    const trimmed = query.trim()
    return catalogMeta.flatMap((item) => {
      if (item.entry.kind !== kind) return []
      const state = getEntryState(item.entry)
      if (translationFilter === 'untranslated' && state.isComplete) return []
      if (translationFilter === 'translated' && !state.isComplete) return []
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
  }, [catalogMeta, getEntryState, kind, matchCase, query, statusFilter, translationFilter, wholeWord])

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
        return a.name.localeCompare(b.name)
      })
    }
    return [...groups.entries()]
  }, [filtered])

  const orderedSpells = useMemo(() => grouped.flatMap(([, list]) => list), [grouped])

  const { spellStatusById, levelStatusMap } = useMemo(() => {
    const byId = new Map<string, SpellStatusCounts>()
    const byLevel = new Map<string, SpellStatusCounts>()

    const recordRow = (counts: SpellStatusCounts, row: TranslationSessionEntry | undefined) => {
      if (!row) return
      const status: ReviewStatus = !row.target?.trim()
        ? 'untranslated'
        : (row.reviewStatus ?? 'needs-review')
      counts[status] += 1
      counts.total += 1
    }

    for (const entry of orderedSpells) {
      const counts = emptySpellStatusCounts()
      const seen = new Set<string>()
      const add = (row: TranslationSessionEntry | undefined) => {
        if (!row || seen.has(row.rowId)) return
        seen.add(row.rowId)
        recordRow(counts, row)
      }
      add(resolveByUidOrSource(entry.nameUid, entry.name))
      add(resolveByUidOrSource(entry.descUid, entry.description))
      if (entry.extraDescription || entry.extraDescUid) {
        add(resolveByUidOrSource(entry.extraDescUid, entry.extraDescription ?? ''))
      }
      for (const variant of entry.variants ?? []) {
        add(resolveByUidOrSource(variant.nameUid, variant.name))
        add(resolveByUidOrSource(variant.descUid, variant.description))
      }
      byId.set(entry.id, counts)

      if (entry.kind === 'spell' || entry.kind === 'ritual') {
        const levelKey = `${entry.kind}:${entry.level || 'other'}`
        const lvl = byLevel.get(levelKey) ?? emptySpellStatusCounts()
        addSpellStatusCounts(lvl, counts)
        byLevel.set(levelKey, lvl)
      }
    }

    return { spellStatusById: byId, levelStatusMap: byLevel }
  }, [orderedSpells, resolveByUidOrSource])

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
    const navState = (
      location.state as {
        openSpell?: { kind: EntryKind; spellId: string; detailTab?: DetailTab }
      } | null
    )?.openSpell
    if (!navState || lastHandledSpellNavRef.current === navState) return
    lastHandledSpellNavRef.current = navState
    setKind(navState.kind)
    setQuery('')
    setTranslationFilter('all')
    setStatusFilter('all')
    pendingDetailTabRef.current = navState.detailTab ?? 'translation'
    setSelectedSpellKey(navState.spellId)
    const targetSpell = bg3SpellsCatalog.find((entry) => entry.id === navState.spellId)
    if (targetSpell && (targetSpell.kind === 'spell' || targetSpell.kind === 'ritual')) {
      const levelKey = `${targetSpell.kind}:${targetSpell.level || 'other'}`
      setCollapsedLevels((current) => {
        if (!current.has(levelKey)) return current
        const next = new Set(current)
        next.delete(levelKey)
        return next
      })
    }
    if (navState.detailTab) setDetailTab(navState.detailTab)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        catalogScrollRef.current
          ?.querySelector<HTMLElement>('[data-spell-selected="true"]')
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    })
  }, [
    location.state,
    setCollapsedLevels,
    setKind,
    setQuery,
    setSelectedSpellKey,
    setStatusFilter,
    setTranslationFilter
  ])

  useEffect(() => {
    setLivePreviewTitle(null)
    setLivePreviewDescription(null)
    setLivePreviewExtra(null)
    if (pendingDetailTabRef.current) {
      setDetailTab(pendingDetailTabRef.current)
      pendingDetailTabRef.current = null
    } else {
      setDetailTab('translation')
    }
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

  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'
  const sourceLangUpper = session.sourceLang.toUpperCase()
  const targetLangUpper = session.targetLang.toUpperCase()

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
              className="w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0"
            />

            <div className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1">
              <AppTooltip
                label={showTranslatedTitles ? 'Hide translated titles' : 'Show translated titles'}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  onClick={() => setShowTranslatedTitles((current) => !current)}
                  aria-pressed={showTranslatedTitles}
                  aria-label={showTranslatedTitles ? 'Hide translated titles' : 'Show translated titles'}
                  className={cn(
                    'translate-row-ghost-btn inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors',
                    showTranslatedTitles
                      ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                      : 'text-[#838592] hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]'
                  )}
                >
                  <Languages size={13.5} strokeWidth={1.85} />
                </button>
              </AppTooltip>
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
            </div>

            <div
              role="tablist"
              aria-label="Translation filter"
              className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] p-[2px]"
            >
              {(
                [
                  { mode: 'all', label: 'All', count: spellFilterCounts.all },
                  { mode: 'untranslated', label: 'Untranslated', count: spellFilterCounts.untranslated },
                  { mode: 'translated', label: 'Translated', count: spellFilterCounts.translated }
                ] as const
              ).map((tab) => {
                const active = translationFilter === tab.mode
                return (
                  <button
                    key={tab.mode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTranslationFilter(tab.mode)}
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] transition-colors',
                      active
                        ? 'bg-[var(--poly-surface-elevated,#24242a)] font-medium text-[var(--poly-fg,#ffffff)]'
                        : 'text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'font-mono text-[10.5px] tabular-nums',
                        active ? 'text-[var(--poly-fg-soft,#bcbdc5)]' : 'text-[#656772]'
                      )}
                    >
                      {tab.count.toLocaleString()}
                    </span>
                  </button>
                )
              })}
            </div>

            <ThemedSelect
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as 'all' | ReviewStatus)}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'untranslated', label: 'Untranslated' },
                { value: 'not-verified', label: 'Not verified' },
                { value: 'needs-review', label: 'Needs review' },
                { value: 'verified', label: 'Verified' }
              ]}
              className="w-34 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#ffffff)]"
            />

            <div className="ml-auto flex shrink-0 items-center gap-2">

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
          <div className="flex items-center gap-2 border-t border-[var(--poly-border,#17171e)] px-5 py-1.5">
            <nav
              aria-label="Spell categories"
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            <div className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-0.5">
              <AppTooltip
                label={showSpellWiki ? 'Hide BG3 Wiki' : 'Show BG3 Wiki'}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  onClick={() => setShowSpellWiki((current) => !current)}
                  aria-pressed={showSpellWiki}
                  aria-label={showSpellWiki ? 'Hide BG3 Wiki' : 'Show BG3 Wiki'}
                  className={cn(
                    'translate-row-ghost-btn inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors',
                    showSpellWiki
                      ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                      : 'text-[#838592] hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]'
                  )}
                >
                  {showSpellWiki ? (
                    <PanelBottomClose size={13} strokeWidth={1.85} />
                  ) : (
                    <PanelBottomOpen size={13} strokeWidth={1.85} />
                  )}
                </button>
              </AppTooltip>
              {activeDetail && (
                <AppTooltip label="Open on BG3 Wiki" placement="bottom" focusable={false}>
                  <a
                    href={activeDetail.wikiUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open on BG3 Wiki"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#838592] transition-colors hover:bg-[var(--poly-surface-hover,#202026)] hover:text-[var(--poly-fg,#ffffff)]"
                  >
                    <ExternalLink size={12.5} strokeWidth={1.85} />
                  </a>
                </AppTooltip>
              )}
            </div>
          </div>
        </header>

        {/* Master-Detail Split Layout — exact Game Data proportions for seamless tab switching */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)] lg:overflow-hidden">
          {/* Left sidebar: compact grouped spell catalog matching Game Data & Dialogue Nodes */}
          <aside className="flex min-h-[250px] max-h-[46vh] min-w-0 flex-col border-b border-[var(--poly-border,#1b1b22)] md:min-h-0 md:max-h-none md:border-b-0 md:border-r">
            {(() => {
              const visibleLevelKeys = Array.from(
                new Set(
                  grouped
                    .filter(([group]) => group === 'spell' || group === 'ritual')
                    .flatMap(([group, entries]) =>
                      entries.map((entry) => `${group}:${entry.level || 'other'}`)
                    )
                )
              )
              const hasCollapsible = visibleLevelKeys.length > 0
              const anyCollapsed = visibleLevelKeys.some((l) => collapsedLevels.has(l))

              const handleToggleCollapseAll = () => {
                if (anyCollapsed) {
                  setCollapsedLevels(new Set())
                } else {
                  setCollapsedLevels(new Set(visibleLevelKeys))
                }
              }

              return (
                <div
                  ref={catalogScrollRef}
                  className="app-dock-scroll polyhedron-scroll min-h-0 flex-1 overflow-y-auto p-2 pb-20"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 px-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6d6f7b]">
                    <span>{kindLabel[kind]}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] tabular-nums text-[#5c5e69]">
                        {orderedSpells.length.toLocaleString()}
                      </span>
                      {hasCollapsible && (
                        <AppTooltip
                          label={anyCollapsed ? 'Expand all' : 'Collapse all'}
                          placement="bottom"
                          focusable={false}
                        >
                          <button
                            type="button"
                            aria-label={anyCollapsed ? 'Expand all' : 'Collapse all'}
                            onClick={handleToggleCollapseAll}
                            className="translate-row-ghost-btn inline-flex h-5.5 w-5.5 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#ffffff)]"
                          >
                            {anyCollapsed ? (
                              <ChevronsUpDown size={12.5} strokeWidth={1.85} />
                            ) : (
                              <ChevronsDownUp size={12.5} strokeWidth={1.85} />
                            )}
                          </button>
                        </AppTooltip>
                      )}
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    {grouped.map(([group, spells]) => (
                      <section key={group} className="space-y-0.5">
                        <div className="space-y-0.5">
                          {spells.map((spell, index) => {
                            const previous = spells[index - 1]
                            const levelKey = `${group}:${spell.level || 'other'}`
                            const hasLevelGrouping = group === 'spell' || group === 'ritual'
                            const showLevelHeader =
                              hasLevelGrouping &&
                              (index === 0 || previous?.level !== spell.level)
                            const levelOpen = !hasLevelGrouping || !collapsedLevels.has(levelKey)
                            const isSelected = spell.id === activeSpellKey
                            const state = getEntryState(spell)
                            const variantCount = spell.variants?.length ?? 0
                            const conditionCount = spell.conditions?.length ?? 0
                                const icon = resolveLocalIcon(spell.name)
                                const spellStats =
                                  spellStatusById.get(spell.id) ?? emptySpellStatusCounts()
                                const levelStats =
                                  levelStatusMap.get(levelKey) ?? emptySpellStatusCounts()
                                const levelCount = spells.filter(
                                  (item) => (item.level || 'other') === (spell.level || 'other')
                                ).length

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
                                        aria-expanded={levelOpen}
                                        className={cn(
                                          'spell-group-header mt-1 flex w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1 text-left text-[11.5px] transition-colors first:mt-0',
                                          levelOpen
                                            ? 'font-medium text-[var(--poly-fg,#f1f1f1)]'
                                            : 'text-[var(--poly-muted,#9a9ca8)]'
                                        )}
                                      >
                                        {levelOpen ? (
                                          <ChevronDown
                                            size={12}
                                            className="shrink-0 text-[var(--poly-muted,#8b8d98)]"
                                          />
                                        ) : (
                                          <ChevronRight size={12} className="shrink-0 text-[#62646f]" />
                                        )}
                                        <span className="truncate font-medium">
                                          {spellLevelLabel(spell)}
                                        </span>
                                        <span className="ml-auto shrink-0 font-mono text-[10px] font-normal tabular-nums text-[#676974]">
                                          {levelCount}
                                        </span>
                                        <SpellStatusRings stats={levelStats} />
                                      </button>
                                    )}

                                    {levelOpen && (
                                      <div
                                        className={cn(
                                          hasLevelGrouping &&
                                            'ml-2.5 border-l border-[var(--poly-border,#1e1e26)] pl-1.5'
                                        )}
                                      >
                                        <button
                                          type="button"
                                          data-spell-selected={isSelected ? 'true' : undefined}
                                          onClick={() => selectSpell(spell)}
                                          className={cn(
                                            'spell-list-entry group flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1 text-left text-[11.5px] transition-colors focus:outline-none focus-visible:outline-none',
                                            isSelected
                                              ? 'bg-[var(--poly-surface-elevated,#22222b)] font-medium text-[var(--poly-fg,#ffffff)]'
                                              : 'bg-transparent text-[var(--poly-muted,#9a9ca8)] hover:bg-[var(--poly-surface-hover,#1d1d24)] hover:text-[var(--poly-fg,#f1f1f1)]'
                                          )}
                                        >
                                          <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center overflow-hidden rounded">
                                            <WikiIcon
                                              name={spell.name}
                                              localIcon={icon}
                                              className="h-4 w-4 object-contain"
                                              fallbackSize={12}
                                            />
                                          </span>
                                          <span className="min-w-0 flex-1 truncate">
                                            {spell.name}
                                            {showTranslatedTitles && state.translatedName && (
                                              <>
                                                <span className="opacity-50"> · </span>
                                                <span className="text-[var(--poly-accent)]">
                                                  {state.translatedName}
                                                </span>
                                              </>
                                            )}
                                          </span>
                                          {(variantCount > 0 || conditionCount > 0) && (
                                            <span className="inline-flex shrink-0 items-center gap-1">
                                              {variantCount > 0 && (
                                                <AppTooltip
                                                  label={`${variantCount} ${variantCount === 1 ? 'variation' : 'variations'}`}
                                                  focusable={false}
                                                >
                                                  <span className="inline-flex h-[18px] items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2a2a35)] bg-[var(--poly-surface,#15151c)] px-1.5 font-mono text-[9.5px] font-medium leading-none tabular-nums text-[var(--poly-fg-soft,#c8cad4)]">
                                                    <Layers
                                                      size={9.5}
                                                      strokeWidth={2}
                                                      className="shrink-0 opacity-75"
                                                    />
                                                    {variantCount}
                                                  </span>
                                                </AppTooltip>
                                              )}
                                              {conditionCount > 0 && (
                                                <AppTooltip
                                                  label={`${conditionCount} ${conditionCount === 1 ? 'condition' : 'conditions'}`}
                                                  focusable={false}
                                                >
                                                  <span className="inline-flex h-[18px] items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2a2a35)] bg-[var(--poly-surface,#15151c)] px-1.5 font-mono text-[9.5px] font-medium leading-none tabular-nums text-[var(--poly-fg-soft,#c8cad4)]">
                                                    <Sparkles
                                                      size={9.5}
                                                      strokeWidth={2}
                                                      className="shrink-0 opacity-75"
                                                    />
                                                    {conditionCount}
                                                  </span>
                                                </AppTooltip>
                                              )}
                                            </span>
                                          )}
                                          <SpellStatusRings stats={spellStats} />
                                        </button>
                                      </div>
                                    )}
                                  </Fragment>
                                )
                              })}
                        </div>
                      </section>
                    ))}
                  </div>

                  {orderedSpells.length === 0 && (
                    <div className="py-12 text-center text-xs text-[#6d6f7b]">
                      No spells match this filter.
                    </div>
                  )}
                </div>
              )
            })()}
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
            <section className={cn('app-dock-scroll polyhedron-scroll overflow-y-auto px-0.5', showSpellWiki ? 'pb-2' : 'pb-24')}>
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

                    <h2 className="text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
                      {(livePreviewTitle ?? activeDetail.translatedName).trim() ||
                        activeDetail.spell.name}
                    </h2>

                    <span className="inline-flex h-[20px] items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2 text-[10.5px] font-medium leading-none text-[var(--poly-fg-soft,#d2d3dc)]">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                      />
                      {activeDetail.meta.subtitle}
                    </span>

                    {activeDetail.localizedDamage && (
                      <span className="inline-flex h-[20px] items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2 text-[10.5px] font-medium leading-none text-[#8b8d98]">
                        {activeDetail.localizedDamage}
                      </span>
                    )}
                    {activeDetail.localizedRange && (
                      <span className="inline-flex h-[20px] items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2 text-[10.5px] font-medium leading-none text-[#8b8d98]">
                        {activeDetail.localizedRange}
                      </span>
                    )}
                    {activeDetail.localizedAttackSave && (
                      <span className="inline-flex h-[20px] items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2 text-[10.5px] font-medium leading-none text-[#8b8d98]">
                        {activeDetail.localizedAttackSave}
                      </span>
                    )}
                    {activeDetail.meta.costs.map((cost) => (
                      <span
                        key={`${cost.kind}-${cost.label}`}
                        className="inline-flex h-[20px] items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2 text-[10.5px] font-medium leading-none text-[#8b8d98]"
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
                      {activeDetail.variants.map((variant) => (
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
                      ))}
                    </div>
                  )}

                  {/* Tab 3: Spacious Conditions Editor */}
                  {detailTab === 'conditions' && (
                    <div className="space-y-3">
                      {activeDetail.conditions.map((condition) => (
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
                      ))}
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
            <div className="poly-dropdown-in relative w-full max-w-[540px]">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="bg3-preview-label inline-flex items-center gap-1.5 text-[11.5px] font-medium">
                  <Eye size={13} strokeWidth={1.85} />
                  <span>In-game preview</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close preview"
                  className="bg3-preview-close flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors"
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
              />
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
