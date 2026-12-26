import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  CornerDownRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  BookText,
  Flag,
  Hash,
  LayoutGrid,
  List,
  Lightbulb,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Sword,
  WandSparkles,
  X,
  Zap
} from 'lucide-react'
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useRetainedMemo } from '@/hooks/useRetainedMemo'
import {
  getSpellsViewMemory,
  useSpellsRememberedScroll,
  useSpellsRememberedState
} from '@/hooks/useSpellsViewMemory'
import { DeferredSpellCard } from '@/components/shared/DeferredSpellCard'
import { NotesButton } from '@/components/shared/NotesButton'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { createSourceResolver } from '@/utils/sourceResolver'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import spellsData from '@/data/spells.json'
import { useTranslationSession, type ReviewStatus } from '@/context/TranslationSession'
import { normalizeSearchText } from '@/utils/search'
import { getReferenceCatalog } from '@/data/gameReference'
import { HighlightedTextarea } from '@/components/shared/HighlightedTextarea'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { ThemedSelect, type ThemedSelectOption } from '@/components/shared/ThemedSelect'
import { StyledWebview } from '@/components/shared/StyledWebview'
import { renderSource as renderSourceBase } from '@/utils/renderSource'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'

type GameEntry = ReturnType<typeof getReferenceCatalog>[number]
type DisplayEntry = GameEntry & { displayKind?: EntryKind; wikiUrl?: string }
const EMPTY_WIKI_CONDITIONS: DisplayEntry[] = []
type WikiVariant = { name: string; description: string }
type EntryKind = 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'
type SpellsViewMemory = {
  query?: string
  kind?: 'all' | EntryKind
  sort?: 'alpha' | 'level' | 'complete' | 'incomplete'
  view?: 'cards' | 'list'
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
  { value: 'condition', label: 'Conditions', icon: Circle },
  { value: 'monster', label: 'Monster abilities', icon: Flag },
  { value: 'bonus', label: 'Bonus Actions', icon: Zap },
  { value: 'ritual', label: 'Rituals', icon: Sparkles },
  { value: 'all', label: 'All', icon: LayoutGrid }
]

const reviewStatusOptions: Array<{
  value: ReviewStatus
  title: string
  icon: typeof CircleX
  active: string
  idle: string
}> = [
  {
    value: 'untranslated',
    title: 'Untranslated',
    icon: CircleDashed,
    active: 'bg-white/[0.11] text-neutral-100',
    idle: 'text-[#62646f] hover:bg-white/[0.06] hover:text-neutral-200'
  },
  {
    value: 'not-verified',
    title: 'Not verified',
    icon: CircleX,
    active: 'bg-red-500/18 text-red-400',
    idle: 'text-[#62646f] hover:bg-red-500/10 hover:text-red-400'
  },
  {
    value: 'needs-review',
    title: 'Needs review',
    icon: CircleAlert,
    active: 'bg-yellow-500/18 text-yellow-300',
    idle: 'text-[#62646f] hover:bg-yellow-500/10 hover:text-yellow-300'
  },
  {
    value: 'verified',
    title: 'Verified',
    icon: CircleCheck,
    active: 'bg-emerald-500/18 text-emerald-400',
    idle: 'text-[#62646f] hover:bg-emerald-500/10 hover:text-emerald-400'
  }
]

function SpellTooltipButton({
  tooltip,
  onClick,
  className,
  children
}: {
  tooltip: string
  onClick?: () => void
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  const anchor = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLSpanElement>(null)
  const tooltipId = useId()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!open || !anchor.current || !popup.current) return
    const a = anchor.current.getBoundingClientRect()
    const p = popup.current.getBoundingClientRect()
    const margin = 8
    setPosition({
      top:
        a.top - p.height - margin >= margin
          ? a.top - p.height - margin
          : Math.min(a.bottom + margin, innerHeight - p.height - margin),
      left: Math.max(
        margin,
        Math.min(a.left + (a.width - p.width) / 2, innerWidth - p.width - margin)
      )
    })
  }, [open, tooltip])

  useEffect(() => {
    if (!open) return
    const hide = () => setOpen(false)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('blur', hide)
    }
  }, [open])

  const show = () => {
    setPosition(null)
    setOpen(true)
  }
  return (
    <button
      ref={anchor}
      type="button"
      aria-label={tooltip}
      aria-describedby={open ? tooltipId : undefined}
      onClick={onClick}
      onMouseEnter={show}
      onMouseLeave={() => setOpen(false)}
      onFocus={show}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
      className={`group/spell-tooltip relative z-20 hover:z-50 focus:z-50 focus:outline-none ${className}`}
    >
      {children}
      {open &&
        createPortal(
          <span
            ref={popup}
            id={tooltipId}
            role="tooltip"
            className="pointer-events-none fixed z-[10000] w-max max-w-56 whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? 'visible' : 'hidden',
              maxWidth: 'calc(100vw - 16px)'
            }}
          >
            {tooltip}
          </span>,
          document.body
        )}
    </button>
  )
}

const entryLabel = (entry: GameEntry): string => {
  const kind = classifyEntry(entry)
  if (kind === 'action') return 'Action'
  if (kind === 'bonus') return 'Bonus Action'
  if (kind === 'ritual') return 'Ritual'
  if (kind === 'monster') return 'Monster Ability'
  if (entry.level === '0') return 'Cantrip'
  if (entry.level) return `Level ${entry.level} Spell`
  return 'Spell'
}

const EntryIcon = ({ entry }: { entry: DisplayEntry }): React.JSX.Element => {
  const kind = classifyEntry(entry)
  if (kind === 'action') return <Sword size={11} />
  if (kind === 'bonus') return <Zap size={11} />
  if (kind === 'ritual') return <Sparkles size={11} />
  if (kind === 'monster') return <Flag size={11} />
  if (kind === 'condition') return <Circle size={11} />
  return <WandSparkles size={11} />
}

const spellLevelLabel = (entry: GameEntry): string => {
  if (entry.level === '0') return 'Cantrips'
  if (entry.level) return `Level ${entry.level} Spells`
  return 'Other Spells'
}

const spellLevelRank = (entry: GameEntry): number => {
  if (entry.level === '0') return 0
  if (!(entry.level ?? '').trim()) return 50
  const level = Number(entry.level)
  return Number.isFinite(level) ? level : 50
}

const classifyEntry = (entry: DisplayEntry): EntryKind => {
  if (entry.displayKind) return entry.displayKind
  const id = entry.id ?? ''
  const flags = entry.flags ?? ''
  const icon = entry.icon ?? ''
  const useCosts = entry.useCosts ?? ''
  if (/^Chromatic Orb:/i.test(entry.name)) return 'spell'
  if (entry.category === 'Spell' && /(?:IsSpell|SpellSlotsGroup)/i.test(`${flags} ${useCosts}`)) {
    return 'spell'
  }
  if (/IsEnemySpell|Monster|_LOW_/i.test(`${flags} ${id} ${icon}`)) return 'monster'
  if (/ritual/i.test(`${entry.name} ${id} ${flags}`)) return 'ritual'
  if (/BonusActionPoint/i.test(useCosts) && !/^Spell_/i.test(icon)) return 'bonus'
  if (/^Action_|SpellActionType/i.test(`${icon} ${entry.actionType ?? ''}`)) return 'action'
  return 'spell'
}

const normalize = (value: string): string =>
  normalizeSearchText(
    value
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?])/g, '$1')
      .trim()
  )

const isMarkupOnlyDescription = (value: string): boolean => {
  const compact = value.replace(/\s+/g, '').toLocaleLowerCase()
  return !compact || /^(?:<br\s*\/?>(?:<br\s*\/?>)*)$/.test(compact)
}

function SpellSearchInput({
  initialValue,
  onSearch,
  inputRef,
  kind,
  onKindChange,
  kindOptions
}: {
  initialValue: string
  onSearch: (value: string) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
  kind: 'all' | EntryKind
  onKindChange: (value: string) => void
  kindOptions: ThemedSelectOption[]
}): React.JSX.Element {
  const [value, setValue] = useState(initialValue)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onSearch(value)
      setPending(false)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [onSearch, value])

  return (
    <div className="text-search-input-shell relative flex h-8 w-[clamp(300px,36vw,500px)] min-w-45 max-w-full shrink-0 items-center gap-2 overflow-visible rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
      <SeasonalSearchFrost />
      <Search
        size={13.5}
        className={`relative z-20 shrink-0 transition-colors ${pending ? 'animate-pulse text-[var(--poly-accent)]' : 'text-[#838592]'}`}
      />
      <ThemedSelect
        value={kind}
        onChange={onKindChange}
        options={kindOptions}
        className="relative z-20 w-[7.2rem] shrink-0"
        triggerClassName="h-6 border-0 bg-transparent px-1.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-transparent hover:bg-white/[0.06] hover:text-white"
        menuMinWidth={156}
      />
      <span className="relative z-20 h-4 w-px shrink-0 bg-[var(--poly-border,#22222a)]" />
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setPending(true)
        }}
        placeholder="Search spells, actions, abilities…"
        className="spells-search-input relative z-20 min-w-0 flex-1 border-0 bg-transparent text-xs font-medium text-[var(--poly-fg,#e8e9ef)] outline-none placeholder:text-[#656772] focus:border-0 focus:outline-none focus:ring-0"
      />
      {value && (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setValue('')
            setPending(true)
          }}
          aria-label="Clear search"
          className="relative z-20 shrink-0 cursor-pointer text-[#7c7e8a] transition-colors hover:text-white"
        >
          <X size={13} />
        </button>
      )}
      {pending && (
        <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-[10px] text-amber-300/80">
          Searching…
        </span>
      )}
    </div>
  )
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
        iiurlwidth: '96',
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
  className
}: {
  name: string
  localIcon?: string
  className?: string
}): React.JSX.Element {
  const key = normalize(name)
  const [source, setSource] = useState(() => localIcon || wikiIconCache.get(key) || '')
  const [directCandidateFailed, setDirectCandidateFailed] = useState(false)

  useEffect(() => {
    if (source || !directCandidateFailed) return
    let cancelled = false
    void fetchWikiIcon(name).then((url) => {
      if (!cancelled && url) setSource(url)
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
      <Sparkles className="text-neutral-500" size={20} strokeWidth={1.75} />
    </span>
  )
}

export function SpellsPage(): React.JSX.Element {
  const session = useTranslationSession()
  if (session.phase !== 'loaded') {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div className="rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface,#111115)] px-8 py-7">
          <WandSparkles
            className="mx-auto mb-3 text-[var(--poly-muted,#83858f)]"
            size={24}
          />
          <h1 className="mb-1.5 text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Spells</h1>
          <p className="text-[13px] text-[var(--poly-muted,#83858f)]">Load a localization XML in Translate first.</p>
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
  const navigate = useNavigate()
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
  const [view, setView] = useSpellsRememberedState<'cards' | 'list'>(
    memory,
    'view',
    viewMemory.view ?? 'cards'
  )
  const [statusFilter, setStatusFilter] = useSpellsRememberedState<'all' | ReviewStatus>(
    memory,
    'status',
    viewMemory.status ?? 'all'
  )
  const [editingSpell] = useState<string | null>(null)
  const [selectedSpellKey, setSelectedSpellKey] = useSpellsRememberedState<string | null>(
    memory,
    'selected',
    null
  )
  const [showSpellWiki, setShowSpellWiki] = useSpellsRememberedState(memory, 'wiki-open', false)
  const editorScrollRef = useSpellsRememberedScroll(
    memory,
    `editor:${selectedSpellKey ?? ''}:${showSpellWiki ? 'wiki' : 'translation'}`
  )
  const [expandedVariants, setExpandedVariants] = useSpellsRememberedState<Set<string>>(
    memory,
    'variants-open',
    () => new Set()
  )
  const [expandedConditions, setExpandedConditions] = useSpellsRememberedState<Set<string>>(
    memory,
    'conditions-open',
    () => new Set()
  )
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
  const [wikiConditions, setWikiConditions] = useSpellsRememberedState<Record<string, string[]>>(
    memory,
    'wiki-conditions',
    {}
  )
  const [loadingWikiConditions, setLoadingWikiConditions] = useState<Set<string>>(new Set())
  const [wikiSpellVariants, setWikiSpellVariants] = useSpellsRememberedState<
    Record<string, WikiVariant[]>
  >(memory, 'wiki-variants', {})
  const [wikiSpellDescriptions, setWikiSpellDescriptions] = useSpellsRememberedState<
    Record<string, string>
  >(memory, 'wiki-descriptions', {})
  const [loadingWikiVariants, setLoadingWikiVariants] = useState<Set<string>>(new Set())
  const [wikiConditionEntries, setWikiConditionEntries] = useSpellsRememberedState<DisplayEntry[]>(
    memory,
    'wiki-catalog',
    EMPTY_WIKI_CONDITIONS
  )
  const [wikiCatalogRequested, setWikiCatalogRequested] = useSpellsRememberedState(
    memory,
    'wiki-requested',
    false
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

  const loadSpellSuggestions = () => {
    if (Object.keys(spellSuggestions).length > 0 || spellSuggestionsLoading) return
    setSpellSuggestionsLoading(true)
    void window.api.translationSuggestions
      .load()
      .then(setSpellSuggestions)
      .finally(() => setSpellSuggestionsLoading(false))
  }

  useEffect(() => {
    if (!selectedSpellKey) return
    const handleEscape = (event: KeyboardEvent) => {
      if (!window.location.hash.startsWith('#/spells')) return
      if (event.key === 'Escape') setSelectedSpellKey(null)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [selectedSpellKey])

  useEffect(() => {
    if (!wikiCatalogRequested || wikiConditionEntries.length > 0) return
    let cancelled = false
    const loadConditionCatalog = async () => {
      const pages = ['1-500', '501-1000', '1001-1500']
      try {
        const documents = await Promise.all(
          pages.map(async (page) => {
            const response = await fetch(`https://bg3.wiki/wiki/Conditions/List_%28${page}%29`)
            if (!response.ok) throw new Error(`Conditions request failed: ${response.status}`)
            return new DOMParser().parseFromString(await response.text(), 'text/html')
          })
        )
        const parsed = documents.flatMap((document) =>
          [...document.querySelectorAll('tr[id]')].flatMap((row) => {
            const link = row.querySelector<HTMLAnchorElement>('th a[href*="_(Condition)"]')
            const name = link?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
            if (!name) return []
            const description =
              row.querySelector('td')?.textContent?.replace(/\s+/g, ' ').trim() ||
              'No condition description available.'
            const icon = row.querySelector<HTMLImageElement>('th img')?.src ?? ''
            const href = link?.getAttribute('href') ?? ''
            return [
              {
                name,
                description,
                category: 'Status' as const,
                id: `WIKI_CONDITION_${encodeURIComponent(name)}`,
                icon,
                displayKind: 'condition' as const,
                wikiUrl: href ? new URL(href, 'https://bg3.wiki').toString() : undefined
              }
            ]
          })
        )
        const unique = [...new Map(parsed.map((entry) => [normalize(entry.name), entry])).values()]
        if (!cancelled) setWikiConditionEntries(unique)
      } catch {
        if (!cancelled) setWikiConditionEntries([])
      }
    }
    void loadConditionCatalog()
    return () => {
      cancelled = true
    }
  }, [wikiCatalogRequested])

  const loadWikiConditions = async (name: string) => {
    if (wikiConditions[name] || loadingWikiConditions.has(name)) return
    setLoadingWikiConditions((current) => new Set(current).add(name))
    try {
      const response = await fetch(
        `https://bg3.wiki/wiki/${encodeURIComponent(name.replace(/\s+/g, '_'))}?action=raw`
      )
      const raw = await response.text()
      const conditions = [...raw.matchAll(/^\|\s*condition\d*\s*=\s*(.*?)\s*$/gim)]
        .map((match) => match[1].replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1').trim())
        .filter(Boolean)
      setWikiConditions((current) => ({ ...current, [name]: [...new Set(conditions)] }))
    } catch {
      setWikiConditions((current) => ({ ...current, [name]: [] }))
    } finally {
      setLoadingWikiConditions((current) => {
        const next = new Set(current)
        next.delete(name)
        return next
      })
    }
  }

  const loadWikiVariants = async (name: string) => {
    if (wikiSpellVariants[name] || loadingWikiVariants.has(name)) return
    setLoadingWikiVariants((current) => new Set(current).add(name))
    try {
      const raw = await (
        await fetch(
          `https://bg3.wiki/wiki/${encodeURIComponent(name.replace(/\s+/g, '_'))}?action=raw`
        )
      ).text()
      const variantsLine = raw.match(/^\|\s*variants\s*=\s*(.*?)\s*$/im)?.[1] ?? ''
      const wikiDescription = (
        raw.match(/^\|\s*description\s*=\s*(.*?)\s*$/im)?.[1] ??
        raw.match(/^\|\s*summary\s*=\s*(.*?)\s*$/im)?.[1] ??
        ''
      )
        .replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1')
        .replace(/''+/g, '')
        .replace(/<[^>]*>/g, '')
        .trim()
      if (wikiDescription) {
        setWikiSpellDescriptions((current) => ({ ...current, [name]: wikiDescription }))
      }
      const names = variantsLine
        .split(/[,;]/)
        .map((value) => value.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1').trim())
        .filter(Boolean)
      const variants = await Promise.all(
        names.map(async (variantName) => {
          try {
            const variantRaw = await (
              await fetch(
                `https://bg3.wiki/wiki/${encodeURIComponent(variantName.replace(/\s+/g, '_'))}?action=raw`
              )
            ).text()
            const description = (
              variantRaw.match(/^\|\s*description\s*=\s*(.*?)\s*$/im)?.[1] ??
              variantRaw.match(/^\|\s*summary\s*=\s*(.*?)\s*$/im)?.[1] ??
              ''
            )
              .replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1')
              .replace(/''+/g, '')
              .replace(/<[^>]*>/g, '')
              .trim()
            return { name: variantName, description }
          } catch {
            return { name: variantName, description: '' }
          }
        })
      )
      setWikiSpellVariants((current) => ({ ...current, [name]: variants }))
    } catch {
      setWikiSpellVariants((current) => ({ ...current, [name]: [] }))
    } finally {
      setLoadingWikiVariants((current) => {
        const next = new Set(current)
        next.delete(name)
        return next
      })
    }
  }

  useEffect(() => {
    localStorage.setItem(
      SPELLS_VIEW_MEMORY_KEY,
      JSON.stringify({ query, kind, sort, view, status: statusFilter } satisfies SpellsViewMemory)
    )
  }, [kind, query, sort, statusFilter, view])

  const sourceIndex = useRetainedMemo('spells:matching', () => {
    const bySource = new Map<string, typeof session.entries>()
    const fallbackSources = new Map<string, typeof session.entries>()
    const normalizedSources = new Map<string, string>()
    for (const entry of session.entries) {
      let key = normalizedSources.get(entry.source)
      if (key === undefined) {
        key = normalize(entry.source)
        normalizedSources.set(entry.source, key)
      }
      if (!fallbackSources.has(key)) fallbackSources.set(key, [entry])
      if (!key) continue
      const current = bySource.get(key) ?? []
      current.push(entry)
      bySource.set(key, current)
    }
    return { bySource, fallbackSources }
  }, [session.entries])
  const matchingEntries = sourceIndex.bySource
  const resolveSource = useRetainedMemo(
    'spells:resolver',
    () => createSourceResolver(matchingEntries, normalize, sourceIndex.fallbackSources),
    [sourceIndex]
  )

  const statusCatalog = useRetainedMemo('spells:statuses', () => getReferenceCatalog('Status'), [])
  const spellCatalog = useRetainedMemo('spells:catalog', () => getReferenceCatalog('Spell'), [])
  const referenceCatalog = useRetainedMemo('spells:reference-catalog', () => {
    const localConditions = statusCatalog
      .filter((entry) => entry.id && entry.description.trim())
      .map((entry) => ({ ...entry, displayKind: 'condition' as const }))
    const localByName = new Map(localConditions.map((entry) => [normalize(entry.name), entry]))
    const wikiConditions = wikiConditionEntries.map((entry) => {
      const local = localByName.get(normalize(entry.name))
      return {
        ...local,
        ...entry,
        description:
          entry.description || local?.description || 'No condition description available.',
        icon: entry.icon || local?.icon,
        displayKind: 'condition' as const
      }
    })
    const conditions = wikiConditions.length > 0 ? wikiConditions : localConditions
    return [...spellCatalog, ...conditions.values()]
  }, [spellCatalog, statusCatalog, wikiConditionEntries])

  const variantsBySpellName = useRetainedMemo('spells:variants', () => {
    const byName = new Map<string, GameEntry[]>()
    const spellEntries = spellCatalog.filter(
      (entry) => entry.id && entry.description.trim() && !/%%%/.test(entry.name + entry.description)
    )
    for (const entry of spellEntries) {
      if (!entry.id || !entry.description.trim() || /%%%/.test(entry.name + entry.description)) {
        continue
      }
      const normalizedName = normalize(entry.name)
      const separator = normalizedName.indexOf(':')
      if (separator < 0) continue
      const baseName = normalizedName.slice(0, separator)
      const current = byName.get(baseName) ?? []
      if (!current.some((item) => normalize(item.name) === normalizedName)) {
        current.push(entry)
        byName.set(baseName, current)
      }
    }
    // All prefixes matter: "A: B: C" is a variant of both "A" and "A: B".
    // Preserve catalog order and duplicates from the old full-catalog filter.
    const direct = new Map<string, GameEntry[]>()
    for (const variant of spellEntries) {
      const name = normalize(variant.name)
      for (
        let separator = name.indexOf(':');
        separator >= 0;
        separator = name.indexOf(':', separator + 1)
      ) {
        const prefix = name.slice(0, separator)
        const list = direct.get(prefix)
        if (list) list.push(variant)
        else direct.set(prefix, [variant])
      }
    }
    for (const entry of spellEntries) {
      const name = normalize(entry.name)
      const variants = direct.get(name)
      if (variants?.length) byName.set(name, variants)
    }
    return byName
  }, [spellCatalog])

  const completionByEntryKey = useRetainedMemo('spells:completion', () => {
    const result = new Map<string, boolean>()
    for (const entry of referenceCatalog) {
      const nameMatches = matchingEntries.get(normalize(entry.name)) ?? []
      const descriptionMatches = matchingEntries.get(normalize(entry.description)) ?? []
      result.set(
        entry.id ?? entry.name,
        nameMatches.some((item) => item.target.trim()) &&
          descriptionMatches.some((item) => item.target.trim())
      )
    }
    return result
  }, [matchingEntries, referenceCatalog])

  const isEntryComplete = useCallback(
    (entry: GameEntry): boolean => completionByEntryKey.get(entry.id ?? entry.name) ?? false,
    [completionByEntryKey]
  )
  const statusIndex = useRetainedMemo('spells:status-index', () => {
    const byName = new Map<string, GameEntry>()
    for (const entry of statusCatalog) byName.set(normalize(entry.name), entry)
    const byToken = new Map<string, GameEntry>()
    const tokens = new Set(referenceCatalog.flatMap((entry) => entry.conditions ?? []))
    for (const token of tokens) {
      const normalizedToken = normalize(token)
      if (!normalizedToken) continue
      const match = statusCatalog.find((entry) =>
        normalize(entry.id ?? '').includes(normalizedToken)
      )
      if (match) byToken.set(normalizedToken, match)
    }
    return { byName, byToken }
  }, [referenceCatalog, statusCatalog])
  const iconByName = useRetainedMemo('spells:icons', () => {
    const map = new Map<string, string>()
    for (const spell of spellsData) map.set(normalize(spell.name), spell.icon)
    return map
  }, [])
  const searchableCatalog = useRetainedMemo(
    'spells:searchable',
    () =>
      referenceCatalog.map((entry) => {
        const name = normalize(entry.name)
        const description = normalize(entry.description)
        return {
          entry,
          name,
          description,
          searchText: `${name} ${description}`,
          duplicateKey: `${name}\u0000${description}`,
          kind: classifyEntry(entry),
          valid:
            Boolean(entry.id) &&
            Boolean(entry.description.trim()) &&
            !/%%%/.test(entry.name) &&
            !/%%%/.test(entry.description)
        }
      }),
    [referenceCatalog]
  )
  const sourceMatchInfo = useRetainedMemo('spells:source-info', () => {
    const result = new Map<string, { translated: boolean; reviewStatus?: ReviewStatus }>()
    for (const [key, entries] of matchingEntries) {
      result.set(key, {
        translated: entries.some((item) => item.target.trim()),
        reviewStatus: entries.find((item) => item.reviewStatus)?.reviewStatus
      })
    }
    return result
  }, [matchingEntries])
  const filtered = useMemo(() => {
    const needle = normalize(query)
    const seen = new Set<string>()
    return searchableCatalog.flatMap((item) => {
      if (!item.valid) return []
      if (kind !== 'all' && item.kind !== kind) return []
      if (needle && !item.searchText.includes(needle)) return []
      const nameInfo = sourceMatchInfo.get(item.name)
      const descriptionInfo = sourceMatchInfo.get(item.description)
      const isComplete = Boolean(nameInfo?.translated && descriptionInfo?.translated)
      const status =
        nameInfo?.reviewStatus ??
        descriptionInfo?.reviewStatus ??
        (isComplete ? 'verified' : 'untranslated')
      if (statusFilter !== 'all' && status !== statusFilter) return []
      if (seen.has(item.duplicateKey)) return []
      seen.add(item.duplicateKey)
      return [item.entry]
    })
  }, [kind, query, searchableCatalog, sourceMatchInfo, statusFilter])

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sort === 'complete' || sort === 'incomplete') {
        const aComplete = isEntryComplete(a)
        const bComplete = isEntryComplete(b)
        if (aComplete !== bComplete) {
          return sort === 'complete' ? (aComplete ? -1 : 1) : aComplete ? 1 : -1
        }
      }
      return a.name.localeCompare(b.name)
    })
  }, [filtered, isEntryComplete, sort])

  useEffect(() => {
    const candidates = filtered
      .filter((entry) => {
        const source =
          matchingEntries.get(normalize(entry.description))?.[0]?.source ?? entry.description
        return isMarkupOnlyDescription(source) && !wikiSpellDescriptions[entry.name]
      })
      .slice(0, 24)
    for (const entry of candidates) void loadWikiVariants(entry.name)
  }, [filtered, matchingEntries, wikiSpellDescriptions])

  const grouped = useMemo(() => {
    const groups = new Map<EntryKind, GameEntry[]>()
    for (const spell of sorted) {
      const key = classifyEntry(spell)
      const list = groups.get(key) ?? []
      list.push(spell)
      groups.set(key, list)
    }
    const spells = groups.get('spell')
    if (spells) {
      spells.sort((a, b) => {
        const levelDifference = spellLevelRank(a) - spellLevelRank(b)
        if (levelDifference !== 0) return levelDifference
        if (sort === 'complete' || sort === 'incomplete') {
          const aComplete = isEntryComplete(a)
          const bComplete = isEntryComplete(b)
          if (aComplete !== bComplete) {
            return sort === 'complete' ? (aComplete ? -1 : 1) : aComplete ? 1 : -1
          }
        }
        return a.name.localeCompare(b.name)
      })
    }
    return [...groups.entries()]
  }, [isEntryComplete, sort, sorted])
  const levelStats = useMemo(() => {
    const stats = new Map<string, { total: number; completed: number }>()
    for (const entry of sorted) {
      if (classifyEntry(entry) !== 'spell') continue
      const key = `spell:${entry.level || 'other'}`
      const current = stats.get(key) ?? { total: 0, completed: 0 }
      current.total += 1
      if (isEntryComplete(entry)) current.completed += 1
      stats.set(key, current)
    }
    return stats
  }, [isEntryComplete, sorted])

  const selectedSpell = referenceCatalog.find(
    (spell) => (spell.id ?? spell.name) === selectedSpellKey
  )

  const renderSpellCard = (spell: DisplayEntry, panelOnly = false): React.JSX.Element => {
    const description = spell.description
    const wikiVariants = wikiSpellVariants[spell.name]
    const normalizedSpellName = normalize(spell.name)
    const fallbackVariants = variantsBySpellName.get(normalizedSpellName) ?? []
    const variantSources = (
      fallbackVariants.length > 0 ? fallbackVariants : (wikiVariants ?? [])
    ) as Array<GameEntry | WikiVariant>
    const variants = variantSources.map((entry) => ({
      ...entry,
      cleanName: entry.name.replace(/\*+$/, ''),
      translated:
        matchingEntries.get(normalize(entry.name))?.find((item) => item.target.trim())?.target ??
        '',
      translatedDescription:
        matchingEntries.get(normalize(entry.description))?.find((item) => item.target.trim())
          ?.target ?? ''
    }))
    const conditionTokens = [
      ...[
        ...description.matchAll(/<lstag\b[^>]*tooltip=["']([^"']+)["'][^>]*>([\s\S]*?)<\/lstag>/gi)
      ].map((match) => ({
        token: match[1],
        label: match[2].replace(/<[^>]*>/g, '').trim()
      })),
      ...(spell.conditions ?? [])
        .filter((token) => statusIndex.byToken.has(normalize(token)))
        .map((token) => ({ token, label: token })),
      ...(wikiConditions[spell.name] ?? []).map((token) => ({
        token,
        label: token
      }))
    ].filter(
      ({ token, label }) =>
        label !== token ||
        statusIndex.byName.has(normalize(label)) ||
        statusIndex.byToken.has(normalize(token))
    )
    const wikiConditionsLoaded = Object.prototype.hasOwnProperty.call(wikiConditions, spell.name)
    const conditions = conditionTokens
      .map(({ token, label }) => {
        const status =
          statusIndex.byName.get(normalize(label)) ??
          statusIndex.byName.get(normalize(token)) ??
          statusIndex.byToken.get(normalize(token))
        if (status && /%%%/.test(status.name + status.description)) return null
        const resolvedStatus =
          status ??
          ({
            name: label || token,
            description: '',
            category: 'Status' as const,
            id: token,
            conditions: [],
            hasUnresolvedFields: true
          } satisfies GameEntry)
        const statusNameMatches = matchingEntries.get(normalize(resolvedStatus.name)) ?? []
        const statusDescriptionMatches =
          matchingEntries.get(normalize(resolvedStatus.description)) ?? []
        return {
          ...resolvedStatus,
          translatedName: statusNameMatches.find((entry) => entry.target.trim())?.target ?? '',
          translatedDescription:
            statusDescriptionMatches.find((entry) => entry.target.trim())?.target ?? ''
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
      .filter(
        (entry, index, all) =>
          all.findIndex((item) => normalize(item.name) === normalize(entry.name)) === index
      )
    const hasResolvableGameCondition = (spell.conditions ?? []).some((token) =>
      statusIndex.byToken.has(normalize(token))
    )
    const hasPotentialConditions =
      conditions.length > 0 || (!wikiConditionsLoaded && hasResolvableGameCondition)
    const nameMatches = matchingEntries.get(normalize(spell.name)) ?? []
    const descriptionMatches = matchingEntries.get(normalize(description)) ?? []
    const nameEntry = resolveSource(spell.name)
    const descriptionEntry = resolveSource(description)
    const resolveEntry = (source: string, matches: typeof session.entries) =>
      matches[0] ?? resolveSource(source)
    const rawDescriptionSource = descriptionEntry?.source ?? description
    const wikiDescription = wikiSpellDescriptions[spell.name]
    const displayDescription = isMarkupOnlyDescription(rawDescriptionSource)
      ? wikiDescription || description
      : rawDescriptionSource
    const descriptionSourceLabel =
      isMarkupOnlyDescription(rawDescriptionSource) && wikiDescription
        ? 'Description · Wiki · EN'
        : 'Description · Source · EN'
    const translatedName =
      nameMatches.find((entry) => entry.target.trim())?.target ?? nameEntry?.target ?? ''
    const translatedDescription =
      descriptionMatches.find((entry) => entry.target.trim())?.target ??
      descriptionEntry?.target ??
      ''
    const isTranslated = translatedName.trim() !== '' && translatedDescription.trim() !== ''
    const currentStatus =
      nameEntry?.reviewStatus ??
      descriptionEntry?.reviewStatus ??
      (isTranslated ? 'verified' : 'untranslated')
    const setStatus = (status: ReviewStatus) => {
      if (nameEntry) session.setReviewStatus(nameEntry.rowId, status)
      if (descriptionEntry && descriptionEntry.rowId !== nameEntry?.rowId) {
        session.setReviewStatus(descriptionEntry.rowId, status)
      }
    }
    const matches = nameMatches.length
    const variantsOpen = expandedVariants.has(spell.id ?? spell.name)
    const conditionsOpen = expandedConditions.has(spell.id ?? spell.name)
    const icon = iconByName.get(normalize(spell.name))
    const spellKey = spell.id ?? spell.name

    if (panelOnly)
      return (
        <div
          role="region"
          key={spellKey}
          aria-label={`${spell.name} translation editor`}
          className="spells-edit-panel relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--poly-border-strong,#262630)] bg-[var(--poly-surface,#101014)]"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-[var(--poly-border,#1c1c23)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0a0a0d)]">
                <WikiIcon
                  name={spell.name}
                  localIcon={icon}
                  className="h-full w-full object-contain"
                />
              </div>
              <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">{spell.name}</h2>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={showSpellWiki}
                onClick={() => setShowSpellWiki((current) => !current)}
                className={`translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
                  showSpellWiki
                    ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-white'
                    : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ca8] hover:border-[var(--poly-border-strong,#343440)] hover:text-white'
                }`}
              >
                <BookText size={12.5} />
                {showSpellWiki ? 'Editor' : 'Wiki'}
              </button>
              <button
                type="button"
                onClick={() => setShowSpellUid((current) => !current)}
                className={`translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
                  showSpellUid
                    ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                    : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ca8] hover:border-[var(--poly-border-strong,#343440)] hover:text-white'
                }`}
              >
                <Hash size={12.5} /> UID
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSpellSuggestions((current) => !current)
                  loadSpellSuggestions()
                }}
                className={`translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
                  showSpellSuggestions
                    ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                    : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ca8] hover:border-[var(--poly-border-strong,#343440)] hover:text-white'
                }`}
              >
                <Lightbulb size={12.5} />
                {spellSuggestionsLoading ? 'Loading…' : 'Suggestions'}
              </button>

              <button
                type="button"
                title="Close (Esc)"
                aria-label="Close spell editor"
                onClick={() => setSelectedSpellKey(null)}
                className="translate-row-ghost-btn flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {showSpellWiki ? (
              <div className="min-h-0 flex-1 bg-black/20">
                <StyledWebview
                  title={`${spell.name} on BG3 Wiki`}
                  src={`https://bg3.wiki/wiki/${encodeURIComponent(spell.name.replace(/\s+/g, '_'))}`}
                  allowpopups
                  className="h-full min-h-0 w-full border-0"
                  style={{
                    height: '100%',
                    width: '100%',
                    display: 'flex'
                  }}
                />
              </div>
            ) : (
              <div
                ref={editorScrollRef}
                className="polyhedron-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-5 pb-28"
              >
                <section className="space-y-2">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      Title · Source · EN
                    </span>
                    <div className="spells-edit-source translation-source-text text-sm leading-5 text-neutral-200">
                      {nameEntry?.source ?? spell.name}
                      {showSpellUid && nameEntry?.uid && (
                        <span className="ml-2 text-[10px] text-neutral-500">{nameEntry.uid}</span>
                      )}
                    </div>
                  </div>
                  <label className="block space-y-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      Title · Translation · RO
                    </span>
                    <input
                      defaultValue={translatedName}
                      placeholder="Translation…"
                      disabled={!nameEntry}
                      onBlur={(event) =>
                        nameEntry && session.updateEntry(nameEntry.rowId, event.target.value)
                      }
                      className="block w-full rounded-xl border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] px-3 py-2 text-[13px] text-[var(--poly-fg,#e8e9ef)] outline-none transition-colors placeholder:text-[#656772] focus:border-[var(--poly-border-strong,#3d3d4a)] disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    {showSpellSuggestions && nameEntry?.uid && spellSuggestions[nameEntry.uid] && (
                      <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                        {[spellSuggestions[nameEntry.uid].one, spellSuggestions[nameEntry.uid].two]
                          .filter(Boolean)
                          .map((suggestion, index) => (
                            <div key={`${nameEntry.uid}-title-suggestion-${index}`}>
                              {renderSourceBase(suggestion)}
                            </div>
                          ))}
                      </div>
                    )}
                  </label>
                </section>
                <section className="space-y-2 border-t border-[#2a2f37] pt-3">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      {descriptionSourceLabel}
                    </span>
                    <div className="spells-edit-source translation-source-text text-sm leading-5 text-neutral-300">
                      {renderSource(displayDescription || 'No English description available.')}
                      {showSpellUid && descriptionEntry?.uid && (
                        <span className="ml-2 text-[10px] text-neutral-500">
                          {descriptionEntry.uid}
                        </span>
                      )}
                    </div>
                  </div>
                  <label className="block space-y-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      Description · Translation · RO
                    </span>
                    <HighlightedTextarea
                      value={translatedDescription}
                      disableOverlay
                      focusRing={false}
                      placeholder="Translation…"
                      onBlur={(event) =>
                        descriptionEntry &&
                        session.updateEntry(descriptionEntry.rowId, event.target.value)
                      }
                      rows={1}
                      autoGrow
                      containerClassName="spells-edit-translation rounded-xl border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] transition-colors focus-within:border-[var(--poly-border-strong,#3d3d4a)]"
                      className="px-3 py-2 text-[13px] leading-[1.6]"
                    />
                    {showSpellSuggestions &&
                      descriptionEntry?.uid &&
                      spellSuggestions[descriptionEntry.uid] && (
                        <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                          {[
                            spellSuggestions[descriptionEntry.uid].one,
                            spellSuggestions[descriptionEntry.uid].two
                          ]
                            .filter(Boolean)
                            .map((suggestion, index) => (
                              <div key={`${descriptionEntry.uid}-description-suggestion-${index}`}>
                                {renderSourceBase(suggestion)}
                              </div>
                            ))}
                        </div>
                      )}
                  </label>
                </section>
                {variants.length > 0 && (
                  <div className="space-y-2 border-t border-[#2a2f37] pt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      Variations
                    </h3>
                    {variants.map((variant) => {
                      const variantNameEntry = resolveEntry(
                        variant.name,
                        matchingEntries.get(normalize(variant.name)) ?? []
                      )
                      const variantDescriptionEntry = resolveEntry(
                        variant.description,
                        matchingEntries.get(normalize(variant.description)) ?? []
                      )
                      return (
                        <div
                          key={variant.name}
                          className="space-y-2 rounded-lg border border-[#2a2f37] bg-[#0c0d0f] p-2.5"
                        >
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Title · Source · EN
                            </span>
                            <div className="spells-edit-source translation-source-text text-xs font-medium text-neutral-200">
                              {renderSource(variantNameEntry?.source ?? variant.cleanName)}
                              {showSpellUid && variantNameEntry?.uid && (
                                <span className="ml-2 text-[10px] font-normal text-neutral-500">
                                  {variantNameEntry.uid}
                                </span>
                              )}
                            </div>
                          </div>
                          <label className="block space-y-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Title · Translation · RO
                            </span>
                            <input
                              defaultValue={variant.translated}
                              placeholder="Translation..."
                              disabled={!variantNameEntry}
                              onBlur={(event) =>
                                variantNameEntry &&
                                session.updateEntry(variantNameEntry.rowId, event.target.value)
                              }
                              className="block w-full rounded border border-[#2a2f37] bg-[#11151b] px-2 py-1.5 text-xs text-neutral-200 outline-none focus:border-red-400/60 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            {showSpellSuggestions &&
                              variantNameEntry?.uid &&
                              spellSuggestions[variantNameEntry.uid] && (
                                <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                                  {[
                                    spellSuggestions[variantNameEntry.uid].one,
                                    spellSuggestions[variantNameEntry.uid].two
                                  ]
                                    .filter(Boolean)
                                    .map((suggestion, index) => (
                                      <div
                                        key={`${variantNameEntry.uid}-title-suggestion-${index}`}
                                      >
                                        {renderSourceBase(suggestion)}
                                      </div>
                                    ))}
                                </div>
                              )}
                          </label>
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Description · Source · EN
                            </span>
                            <div className="spells-edit-source translation-source-text text-xs font-medium leading-5 text-neutral-200">
                              {renderSource(
                                variantDescriptionEntry?.source ??
                                  (variant.description || 'No English description available.')
                              )}
                              {showSpellUid && variantDescriptionEntry?.uid && (
                                <span className="ml-2 text-[10px] font-normal text-neutral-500">
                                  {variantDescriptionEntry.uid}
                                </span>
                              )}
                            </div>
                          </div>
                          <label className="block space-y-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Description · Translation · RO
                            </span>
                            <HighlightedTextarea
                              value={variant.translatedDescription}
                              disableOverlay
                              placeholder="Translation..."
                              onBlur={(event) =>
                                variantDescriptionEntry &&
                                session.updateEntry(
                                  variantDescriptionEntry.rowId,
                                  event.target.value
                                )
                              }
                              rows={1}
                              autoGrow
                              containerClassName="spells-edit-translation border-[#2a2f37] bg-[#11151b]"
                              className="text-xs leading-4 !text-neutral-200"
                            />
                            {showSpellSuggestions &&
                              variantDescriptionEntry?.uid &&
                              spellSuggestions[variantDescriptionEntry.uid] && (
                                <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                                  {[
                                    spellSuggestions[variantDescriptionEntry.uid].one,
                                    spellSuggestions[variantDescriptionEntry.uid].two
                                  ]
                                    .filter(Boolean)
                                    .map((suggestion, index) => (
                                      <div
                                        key={`${variantDescriptionEntry.uid}-description-suggestion-${index}`}
                                      >
                                        {renderSourceBase(suggestion)}
                                      </div>
                                    ))}
                                </div>
                              )}
                          </label>
                        </div>
                      )
                    })}
                  </div>
                )}
                {conditions.length > 0 && (
                  <div className="space-y-2 border-t border-[#2a2f37] pt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      Conditions
                    </h3>
                    {conditions.map((condition) => {
                      const conditionNameEntry = resolveEntry(
                        condition.name,
                        matchingEntries.get(normalize(condition.name)) ?? []
                      )
                      const conditionDescriptionEntry = resolveEntry(
                        condition.description,
                        matchingEntries.get(normalize(condition.description)) ?? []
                      )
                      return (
                        <div
                          key={condition.name}
                          className="space-y-2 rounded-lg border border-[#2a2f37] bg-[#0c0d0f] p-2.5"
                        >
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Title · Source · EN
                            </span>
                            <div className="spells-edit-source translation-source-text text-xs font-medium text-neutral-200">
                              {renderSource(conditionNameEntry?.source ?? condition.name)}
                              {showSpellUid && conditionNameEntry?.uid && (
                                <span className="ml-2 text-[10px] font-normal text-neutral-500">
                                  {conditionNameEntry.uid}
                                </span>
                              )}
                            </div>
                          </div>
                          <label className="block space-y-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Title · Translation · RO
                            </span>
                            <input
                              defaultValue={condition.translatedName}
                              placeholder="Translation..."
                              disabled={!conditionNameEntry}
                              onBlur={(event) =>
                                conditionNameEntry &&
                                session.updateEntry(conditionNameEntry.rowId, event.target.value)
                              }
                              className="block w-full rounded border border-[#2a2f37] bg-[#11151b] px-2 py-1.5 text-xs text-neutral-200 outline-none focus:border-red-400/60 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            {showSpellSuggestions &&
                              conditionNameEntry?.uid &&
                              spellSuggestions[conditionNameEntry.uid] && (
                                <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                                  {[
                                    spellSuggestions[conditionNameEntry.uid].one,
                                    spellSuggestions[conditionNameEntry.uid].two
                                  ]
                                    .filter(Boolean)
                                    .map((suggestion, index) => (
                                      <div
                                        key={`${conditionNameEntry.uid}-title-suggestion-${index}`}
                                      >
                                        {renderSourceBase(suggestion)}
                                      </div>
                                    ))}
                                </div>
                              )}
                          </label>
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Description · Source · EN
                            </span>
                            <div className="spells-edit-source translation-source-text text-xs font-medium leading-5 text-neutral-200">
                              {renderSource(
                                conditionDescriptionEntry?.source ??
                                  (condition.description || 'No English description available.')
                              )}
                              {showSpellUid && conditionDescriptionEntry?.uid && (
                                <span className="ml-2 text-[10px] font-normal text-neutral-500">
                                  {conditionDescriptionEntry.uid}
                                </span>
                              )}
                            </div>
                          </div>
                          <label className="block space-y-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                              Description · Translation · RO
                            </span>
                            <HighlightedTextarea
                              value={condition.translatedDescription}
                              disableOverlay
                              placeholder="Translation..."
                              onBlur={(event) =>
                                conditionDescriptionEntry &&
                                session.updateEntry(
                                  conditionDescriptionEntry.rowId,
                                  event.target.value
                                )
                              }
                              rows={1}
                              autoGrow
                              containerClassName="spells-edit-translation border-[#2a2f37] bg-[#11151b]"
                              className="text-xs leading-4 !text-neutral-200"
                            />
                            {showSpellSuggestions &&
                              conditionDescriptionEntry?.uid &&
                              spellSuggestions[conditionDescriptionEntry.uid] && (
                                <div className="space-y-0.5 text-xs leading-5 text-neutral-500">
                                  {[
                                    spellSuggestions[conditionDescriptionEntry.uid].one,
                                    spellSuggestions[conditionDescriptionEntry.uid].two
                                  ]
                                    .filter(Boolean)
                                    .map((suggestion, index) => (
                                      <div
                                        key={`${conditionDescriptionEntry.uid}-description-suggestion-${index}`}
                                      >
                                        {renderSourceBase(suggestion)}
                                      </div>
                                    ))}
                                </div>
                              )}
                          </label>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )
    return (
      <article
        className={`spell-card group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-3.5 transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] ${isTranslated ? 'spell-card-complete' : ''}`}
      >
        <div className="flex min-w-0 gap-3">
          <div className="shrink-0">
            <div className="spell-icon-frame relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0a0a0d)]">
              <WikiIcon
                name={spell.name}
                localIcon={icon}
                className="h-full w-full object-contain"
              />
              {isTranslated && (
                <CircleCheck
                  size={15}
                  strokeWidth={2.4}
                  className="absolute left-1 top-1 z-10 rounded-full bg-[var(--poly-bg,#09090c)] text-emerald-400"
                  aria-label="Complete"
                />
              )}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="break-words text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)] [overflow-wrap:anywhere]">
                  {renderSource(nameEntry?.source ?? spell.name)}
                </h3>
                {editingSpell === spellKey && nameEntry ? (
                  <input
                    defaultValue={translatedName}
                    placeholder="Translation…"
                    onBlur={(event) => session.updateEntry(nameEntry.rowId, event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] px-2 py-1 text-xs font-normal text-[var(--poly-fg)] outline-none focus:border-[var(--poly-border-strong)]"
                  />
                ) : translatedName ? (
                  <div className="mt-0.5 flex items-center gap-1 text-[12px] font-normal text-[#b5b7c2]">
                    <CornerDownRight size={11.5} className="shrink-0 opacity-60" />
                    <span className="break-words [overflow-wrap:anywhere]">{translatedName}</span>
                  </div>
                ) : null}
              </div>
              <div className="flex max-w-full shrink-0 items-center gap-0.5">
                <SpellTooltipButton
                  tooltip={matches ? `${matches} matches` : 'Not linked'}
                  className="translate-row-ghost-btn inline-flex h-[26px] min-w-[26px] cursor-pointer items-center justify-center rounded-lg px-1.5 text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                >
                  <span className="font-mono text-[10.5px] font-medium tabular-nums">{matches}</span>
                </SpellTooltipButton>
                <SpellTooltipButton
                  tooltip="Open in Game Data"
                  onClick={() => navigate(`/game-data?spell=${encodeURIComponent(spell.name)}`)}
                  className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                >
                  <ArrowRight size={13} strokeWidth={1.75} className="shrink-0" />
                </SpellTooltipButton>
                <SpellTooltipButton
                  tooltip="Edit spell"
                  onClick={() => {
                    void loadWikiVariants(spell.name)
                    setShowSpellWiki(false)
                    setSelectedSpellKey(spellKey)
                  }}
                  className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                >
                  <Pencil size={12.5} strokeWidth={1.75} />
                </SpellTooltipButton>
              </div>
            </div>
            <p className="mt-1.5 break-words text-[12px] leading-[1.55] text-[#8b8d98] [overflow-wrap:anywhere]">
              {renderSource(displayDescription || 'No English description available.')}
            </p>
            {editingSpell === spellKey && descriptionEntry ? (
              <HighlightedTextarea
                value={translatedDescription}
                disableOverlay
                focusRing={false}
                placeholder="Translation…"
                onBlur={(event) => session.updateEntry(descriptionEntry.rowId, event.target.value)}
                rows={3}
                autoGrow
                containerClassName="mt-1.5 rounded-xl border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] spells-edit-translation"
                className="text-xs leading-4"
              />
            ) : translatedDescription ? (
              <div className="mt-1.5 flex items-start gap-1 text-[12px] leading-[1.55] text-[#c7c9d4]">
                <CornerDownRight size={11.5} className="mt-0.5 shrink-0 opacity-60" />
                <span className="break-words [overflow-wrap:anywhere]">
                  {renderSourceBase(translatedDescription)}
                </span>
              </div>
            ) : null}
          </div>
        </div>
        {variants.length > 0 && (
          <div className="mt-3 border-t border-[#1f2329] pt-2">
            <button
              type="button"
              onClick={() => {
                void loadWikiVariants(spell.name)
                setExpandedVariants((current) => {
                  const next = new Set(current)
                  const key = spell.id ?? spell.name
                  if (next.has(key)) next.delete(key)
                  else next.add(key)
                  return next
                })
              }}
              className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-600 hover:text-amber-200"
              aria-expanded={variantsOpen}
            >
              <ChevronDown
                size={13}
                className={`transition-transform ${variantsOpen ? 'rotate-180' : ''}`}
              />
              Variations ({variants.length})
            </button>
            {variantsOpen && (
              <div className="min-w-0 space-y-1.5">
                {variants.map((variant) => {
                  const variantNameEntry = resolveEntry(
                    variant.name,
                    matchingEntries.get(normalize(variant.name)) ?? []
                  )
                  const variantDescriptionEntry = resolveEntry(
                    variant.description,
                    matchingEntries.get(normalize(variant.description)) ?? []
                  )
                  return (
                    <div
                      key={variant.name}
                      className="flex min-w-0 items-start gap-2 overflow-hidden rounded border border-[#2a2f37] bg-[#0f1114] px-2 py-1.5 text-[10px] text-neutral-400"
                    >
                      <div className="spell-icon-frame h-7 w-7 shrink-0 overflow-hidden rounded border border-amber-500/20 bg-[#0c0d0f]">
                        <WikiIcon
                          name={variant.cleanName}
                          localIcon={icon}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="break-words font-medium text-neutral-200 [overflow-wrap:anywhere]">
                          {variant.cleanName}
                          {editingSpell === spellKey && variantNameEntry ? (
                            <input
                              defaultValue={variant.translated}
                              placeholder="Translation..."
                              onBlur={(event) =>
                                session.updateEntry(variantNameEntry.rowId, event.target.value)
                              }
                              className="mt-1 block w-full rounded border border-amber-500/25 bg-[#0c0d0f] px-1.5 py-1 text-[10px] font-normal text-amber-200 outline-none focus:border-amber-500/60"
                            />
                          ) : (
                            variant.translated && (
                              <span className="ml-1 font-normal text-neutral-300">
                                — {variant.translated}
                              </span>
                            )
                          )}
                        </div>
                        <div className="mt-0.5 break-words text-neutral-500 [overflow-wrap:anywhere]">
                          {renderSource(variant.description || 'No English description available.')}
                        </div>
                        {editingSpell === spellKey && variantDescriptionEntry ? (
                          <HighlightedTextarea
                            value={variant.translatedDescription}
                            disableOverlay
                            placeholder="Translation..."
                            onBlur={(event) =>
                              session.updateEntry(variantDescriptionEntry.rowId, event.target.value)
                            }
                            rows={2}
                            autoGrow
                            containerClassName="mt-1 border-[#2a2f37] bg-[#0c0d0f] spells-edit-translation"
                            className="px-1.5 text-[10px] leading-4"
                          />
                        ) : (
                          variant.translatedDescription && (
                            <div className="mt-0.5 text-neutral-300/85">
                              {renderSourceBase(variant.translatedDescription)}
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {hasPotentialConditions && (
          <div className="mt-3 border-t border-[#1f2329] pt-2">
            <button
              type="button"
              onClick={() => (
                setWikiCatalogRequested(true),
                loadWikiConditions(spell.name),
                setExpandedConditions((current) => {
                  const next = new Set(current)
                  const key = spell.id ?? spell.name
                  if (next.has(key)) next.delete(key)
                  else next.add(key)
                  return next
                })
              )}
              className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-600 hover:text-amber-200"
              aria-expanded={conditionsOpen}
            >
              <ChevronDown
                size={13}
                className={`transition-transform ${conditionsOpen ? 'rotate-180' : ''}`}
              />
              Conditions (
              {loadingWikiConditions.has(spell.name) ||
              (!wikiConditionsLoaded &&
                conditions.length === 0 &&
                (spell.conditions?.length ?? 0) > 0)
                ? '…'
                : conditions.length}
              )
            </button>
            {conditionsOpen && (
              <div className="space-y-1.5">
                {conditions.map((condition) => {
                  const conditionNameEntry = resolveEntry(
                    condition.name,
                    matchingEntries.get(normalize(condition.name)) ?? []
                  )
                  const conditionDescriptionEntry = resolveEntry(
                    condition.description,
                    matchingEntries.get(normalize(condition.description)) ?? []
                  )
                  return (
                    <div
                      key={condition.name}
                      className="min-w-0 overflow-hidden rounded border border-[#2a2f37] bg-[#0f1114] px-2 py-1.5 text-[10px]"
                    >
                      <div className="break-words font-medium text-amber-200 [overflow-wrap:anywhere]">
                        {condition.name}
                        {editingSpell === spellKey && conditionNameEntry ? (
                          <input
                            defaultValue={condition.translatedName}
                            onBlur={(event) =>
                              session.updateEntry(conditionNameEntry.rowId, event.target.value)
                            }
                            className="mt-1 block w-full rounded border border-amber-500/25 bg-[#0c0d0f] px-1.5 py-1 text-[10px] font-normal text-amber-200 outline-none focus:border-amber-500/60"
                          />
                        ) : condition.translatedName ? (
                          <span className="ml-1 font-normal text-neutral-300/85">
                            — {condition.translatedName}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 break-words text-neutral-500 [overflow-wrap:anywhere]">
                        {renderSource(condition.description)}
                      </div>
                      {editingSpell === spellKey && conditionDescriptionEntry ? (
                        <HighlightedTextarea
                          value={condition.translatedDescription}
                          disableOverlay
                          placeholder="Translation..."
                          onBlur={(event) =>
                            session.updateEntry(conditionDescriptionEntry.rowId, event.target.value)
                          }
                          rows={2}
                          autoGrow
                          containerClassName="mt-1 border-[#2a2f37] bg-[#0c0d0f] spells-edit-translation"
                          className="px-1.5 text-[10px] leading-4"
                        />
                      ) : condition.translatedDescription ? (
                        <div className="mt-0.5 text-neutral-300/85">
                          {renderSourceBase(condition.translatedDescription)}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--poly-border,#1c1c23)] pt-3">
          <div className="inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5">
            {[...reviewStatusOptions].map((option) => {
              const Icon = option.icon
              const isActive = currentStatus === option.value
              return (
                <SpellTooltipButton
                  key={option.value}
                  tooltip={option.title}
                  onClick={() => setStatus(option.value)}
                  className={`translate-status-btn inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 transition-colors ${isActive ? option.active : option.idle}`}
                >
                  <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
                </SpellTooltipButton>
              )
            })}
          </div>
          <div className="ml-auto inline-flex max-w-full items-center gap-1.5">
            <NotesButton scope="spells" entryKey={spellKey} entryLabel={spell.name} />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#a3a5b2]">
              <EntryIcon entry={spell} />
              <span className="whitespace-nowrap">{entryLabel(spell)}</span>
            </span>
          </div>
        </div>
      </article>
    )
  }

  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'

  return (
    <>
      <div className="spells-page flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)] text-[var(--poly-fg,#e8e9ef)]">
        <header className="app-page-header spells-toolbar shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] px-5 py-2.5 select-none">
          <div className="flex flex-wrap items-center gap-2.5">
            <SpellSearchInput
              inputRef={searchInputRef}
              initialValue={query}
              onSearch={setQuery}
              kind={kind}
              onKindChange={(value) => setKind(value as 'all' | EntryKind)}
              kindOptions={kindTabs.map(({ value, label }) => ({ value, label }))}
            />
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
                  setCollapsedGroups(collapse ? new Set(grouped.map(([group]) => group)) : new Set())
                  setCollapsedLevels(
                    collapse
                      ? new Set(
                          grouped
                            .filter(([group]) => group === 'spell')
                            .flatMap(([, entries]) =>
                              entries.map((entry) => `spell:${entry.level || 'other'}`)
                            )
                        )
                      : new Set()
                  )
                }}
                className="translate-batch-pill inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] text-[#838592] transition-colors hover:border-[var(--poly-border-strong,#32323b)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
              >
                {collapsedGroups.size || collapsedLevels.size ? (
                  <ChevronsUpDown size={14} strokeWidth={1.8} />
                ) : (
                  <ChevronsDownUp size={14} strokeWidth={1.8} />
                )}
              </button>
            </AppTooltip>
            <ThemedSelect
              value={sort}
              onChange={(value) => setSort(value as 'alpha' | 'complete' | 'incomplete')}
              options={[
                { value: 'alpha', label: 'Default (A–Z)' },
                { value: 'complete', label: 'Completed first' },
                { value: 'incomplete', label: 'Incomplete first' }
              ]}
              className="w-40 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
            />
            <ThemedSelect
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as 'all' | ReviewStatus)}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'verified', label: 'Verified' },
                { value: 'not-verified', label: 'Not verified' },
                { value: 'needs-review', label: 'Needs review' },
                { value: 'untranslated', label: 'Untranslated' }
              ]}
              className="w-36 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
            />
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="inline-flex h-8 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] p-0.5">
                <AppTooltip label="Cards view" placement="bottom" focusable={false}>
                  <button
                    type="button"
                    onClick={() => setView('cards')}
                    aria-label="Cards view"
                    aria-pressed={view === 'cards'}
                    className={`translate-gender-btn flex h-6.5 w-7 cursor-pointer items-center justify-center rounded-full border-0 transition-colors ${
                      view === 'cards'
                        ? 'bg-[var(--poly-surface-elevated,#24242b)] text-white'
                        : 'bg-transparent text-[#7c7e8a] hover:text-white'
                    }`}
                  >
                    <LayoutGrid size={13.5} strokeWidth={1.85} />
                  </button>
                </AppTooltip>
                <AppTooltip label="List view" placement="bottom" focusable={false}>
                  <button
                    type="button"
                    onClick={() => setView('list')}
                    aria-label="List view"
                    aria-pressed={view === 'list'}
                    className={`translate-gender-btn flex h-6.5 w-7 cursor-pointer items-center justify-center rounded-full border-0 transition-colors ${
                      view === 'list'
                        ? 'bg-[var(--poly-surface-elevated,#24242b)] text-white'
                        : 'bg-transparent text-[#7c7e8a] hover:text-white'
                    }`}
                  >
                    <List size={13.5} strokeWidth={1.85} />
                  </button>
                </AppTooltip>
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
                  className="translate-row-ghost-btn flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#83858f] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white disabled:cursor-wait"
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
        </header>
        <div
          className={`spells-workbench min-h-0 flex-1 ${selectedSpell ? 'spells-workbench-editing' : ''}`}
        >
          <div
            ref={catalogScrollRef}
            className="app-dock-scroll spells-catalog polyhedron-scroll min-h-0 overflow-y-auto p-4 sm:p-6"
          >
            <div className="w-full space-y-7">
              {grouped.map(([group, spells]) => (
                <section key={group}>
                  {(() => {
                    const completed = spells.filter(isEntryComplete).length
                    return (
                      <div className="mb-3 flex items-center gap-3">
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
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-300 hover:text-neutral-100"
                          aria-expanded={!collapsedGroups.has(group)}
                        >
                          <ChevronDown
                            size={14}
                            className={`transition-transform ${collapsedGroups.has(group) ? '-rotate-90' : ''}`}
                          />
                          {kindLabel[group]}
                        </button>
                        <span
                          className="rounded-full border border-[#2a2f37] px-2 py-0.5 font-mono text-[10px] text-neutral-500"
                        >
                          {spells.length}
                        </span>
                        <span className="text-[10px] text-neutral-600">
                          {completed}/{spells.length} complete
                        </span>
                        <div className="h-px flex-1 bg-[#1f2329]" />
                      </div>
                    )
                  })()}
                  {!collapsedGroups.has(group) && (
                    <div
                      className={
                        view === 'cards'
                          ? selectedSpell
                            ? 'spells-card-grid grid grid-cols-1 gap-3 sm:grid-cols-2'
                            : 'spells-card-grid grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
                          : 'grid grid-cols-1 gap-3'
                      }
                    >
                      {spells.map((spell, index) => {
                        const previous = spells[index - 1]
                        const levelKey = `${group}:${spell.level || 'other'}`
                        const showLevelHeader =
                          group === 'spell' && (index === 0 || previous?.level !== spell.level)
                        return (
                          <Fragment key={`${spell.id}-${spell.name}`}>
                            {showLevelHeader && (
                                <div className="col-span-full flex items-center gap-3 pt-2 first:pt-0">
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
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-300 hover:text-neutral-100"
                                  aria-expanded={!collapsedLevels.has(levelKey)}
                                >
                                  <ChevronDown
                                    size={13}
                                    className={`transition-transform ${collapsedLevels.has(levelKey) ? '-rotate-90' : ''}`}
                                  />
                                  {spellLevelLabel(spell)}
                                </button>
                                <span
                                  className="rounded-full border border-[#2a2f37] px-1.5 py-0.5 font-mono text-[10px] text-neutral-500"
                                >
                                  {levelStats.get(levelKey)?.total ?? 0}
                                </span>
                                <span className="text-[10px] text-neutral-600">
                                  {levelStats.get(levelKey)?.completed ?? 0}/
                                  {levelStats.get(levelKey)?.total ?? 0} complete
                                </span>
                                <div className="h-px flex-1 bg-[#1f2329]" />
                              </div>
                            )}
                            {!collapsedLevels.has(levelKey) && (
                              <DeferredSpellCard memoryKey={spell.id ?? spell.name}>
                                {() => renderSpellCard(spell)}
                              </DeferredSpellCard>
                            )}
                          </Fragment>
                        )
                      })}
                    </div>
                  )}
                </section>
              ))}
              {filtered.length === 0 && (
                <div className="py-20 text-center text-sm text-neutral-500">
                  No spells match this search.
                </div>
              )}
            </div>
          </div>
          {selectedSpell && (
            <aside className="spells-editor-slot min-h-0 p-4 sm:p-6 lg:pl-0">
              {renderSpellCard(selectedSpell, true)}
            </aside>
          )}
        </div>
      </div>
    </>
  )
}
