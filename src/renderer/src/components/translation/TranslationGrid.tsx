import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDownAZ,
  ArrowDownNarrowWide,
  ArrowDownUp,
  ArrowDownWideNarrow,
  ArrowLeftToLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpAZ,
  ArrowUpWideNarrow,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Code2,
  Copy,
  Equal,
  Flag,
  GitBranch,
  Hash,
  Highlighter,
  History,
  EqualApproximately,
  Redo2,
  RefreshCw,
  Repeat2,
  Replace,
  ReplaceAll,
  Sparkles,
  SquareDashed,
  Swords,
  Tag,
  Type,
  Undo2,
  WandSparkles,
  X
} from 'lucide-react'
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition
} from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useTranslationSuggestionAvailability } from '@/hooks/useTranslationSuggestionAvailability'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { HighlightedTextarea } from '@/components/shared/HighlightedTextarea'
import { SpecialFiltersDropdown } from './SpecialFiltersDropdown'
import { StyledWebview } from '@/components/shared/StyledWebview'
import { SearchMatchToggles, SearchModeToggle, TextSearchInput } from '@/components/shared/TextSearchInput'
import { ThemedSelect, type ThemedSelectOption } from '@/components/shared/ThemedSelect'
import { AITranslateModal } from '@/components/translation/AITranslateModal'
import { SimilarityExamplesModal } from '@/components/translation/SimilarityExamplesModal'
import { NeedsReviewModalHost, openNeedsReviewModal } from '@/components/translation/NeedsReviewNoteModal'
import { NotesButton } from '@/components/shared/NotesButton'
import {
  TranslationHistoryModalHost,
  openTranslationHistoryModal
} from '@/components/translation/TranslationHistoryDialog'
import {
  createEntrySearchMatcher,
  hasCapitalizationMismatch,
  type GenderVariant,
  materializeSelectedEntries,
  type ReviewStatus,
  type TranslationSessionEntry,
  useTranslationSession
} from '@/context/TranslationSession'
import { getItemTags } from '@/data/armorReference'
import {
  findGameDataCrossLink,
  findSpellCrossLink,
  type GameDataCrossLink,
  type SpellCrossLink
} from '@/data/translateCrossLinks'
import {
  type DialogueFilter,
  type DialogueScope,
  getDialogueFilterTags,
  getDialogueNodes,
  getDialogueGroups as loadDialogueGroups,
  loadDialogueNodeSpeakers,
  matchesDialogueFilters,
  matchesDialogueScope
} from '@/data/dialogReference'
import {
  getReferenceDisplayText,
  getReferenceLinks as loadReferenceLinks,
  getReferenceTags as loadReferenceTags,
  type ReferenceLink,
  type ReferenceTag
} from '@/data/gameReference'
import { getProviderMeta, isAiProvider } from '@/features/settings/aiProviders'
import { useConfig } from '@/hooks/useConfig'
import type { TranslateEntryStats } from '@/features/translate/utils/entryStats'
import {
  approveFilterWarnings,
  getUntranslatedEnglishWords,
  hasAnyApprovedWarnings,
  isFilterWarningApproved,
  isEnglishResidueApproved
} from '@/features/translate/utils/englishResidue'
import {
  readTranslateToolbarCustomization,
  subscribeToTranslateToolbarCustomization,
  type RowToolbarItemId,
  type SearchToolbarItemId
} from '@/features/translate/utils/toolbarCustomization'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'
import {
  extractLarianTags,
  hasLarianTagMismatch,
  type TextSelection,
  wrapSelectionWithTag
} from '@/utils/larianTags'
import { hasQuoteStyleMismatch } from '@/utils/quoteStyle'
import { getNotedEntryKeys, NOTES_CHANGED_EVENT } from '@/utils/notes'
import { renderSource } from '@/utils/renderSource'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { normalizeSearchText } from '@/utils/search'
import { getKnownSpeakers, getSpeakerForDialogue } from '@/utils/speakerMetadata'
import type { TermGlossaryEntry } from '@/utils/termGlossary'

type TranslationCategory = 'dictionary' | 'tool' | 'manual' | 'none'
type FilterMode =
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
type XmlTagFilter = 'all' | 'untranslated' | 'translated'
type BracketFilter = 'all' | 'untranslated' | 'translated'
type SortMode = 'default' | 'most-repeated' | 'least-repeated'
type LengthSortMode = 'default' | 'shortest' | 'longest'
type EdgeSpaceSortMode = 'default' | 'fewest' | 'most'
type WarningSubfilter = 'all' | 'english-residue' | 'tag-mismatch' | 'capitalization'
type OnlineNodeMeta = {
  kind: 'Question' | 'Answer' | 'Cinematic' | 'Technical'
  speaker: string | null
}

function speakerForGroups(groups: Array<{ dialogue: string }>) {
  const speakers = groups
    .map((group) => getSpeakerForDialogue(group.dialogue))
    .filter(
      (speaker): speaker is NonNullable<ReturnType<typeof getSpeakerForDialogue>> =>
        speaker !== null
    )
  const unique = [...new Map(speakers.map((speaker) => [speaker.name, speaker])).values()]
  return unique.length === 1 ? unique[0] : null
}

// These source-derived values are immutable for the lifetime of a loaded XML.
// Cache them so review clicks and saves do not re-parse the same source text
// across the complete translation list.
const referenceLinksCache = new Map<string, ReferenceLink[]>()
const referenceTagsCache = new Map<string, ReferenceTag[]>()
const dialogueGroupsCache = new Map<string, ReturnType<typeof loadDialogueGroups>>()

function getReferenceLinks(source: string): ReferenceLink[] {
  const cached = referenceLinksCache.get(source)
  if (cached) return cached
  const value = loadReferenceLinks(source)
  referenceLinksCache.set(source, value)
  return value
}

function getReferenceTags(source: string): ReferenceTag[] {
  const cached = referenceTagsCache.get(source)
  if (cached) return cached
  const value = loadReferenceTags(source)
  referenceTagsCache.set(source, value)
  return value
}

function getDialogueGroups(source: string): ReturnType<typeof loadDialogueGroups> {
  const cached = dialogueGroupsCache.get(source)
  if (cached) return cached
  const value = loadDialogueGroups(source)
  dialogueGroupsCache.set(source, value)
  return value
}

type ReplaceChange = {
  rowId: string
  variant: GenderVariant
  before: string
  after: string
}

type ReplacementSelection = ReplaceChange & { start: number; end: number }

const TRANSLATE_VIEW_STATE_KEY = 'polyhedron.translate.view'
type TranslateViewState = {
  search?: string
  exactMatch?: boolean
  matchCase?: boolean
  wholeWord?: boolean
  allWords?: boolean
  startsWith?: boolean
  endsWith?: boolean
  searchField?: 'all' | 'source' | 'target'
  translationSearch?: string
  dualSearch?: boolean
  dualSearchExclude?: boolean
  dualSearchPreviousField?: 'all' | 'source' | 'target'
  showId?: boolean
  speakerFilter?: string
  reviewFilter?: ReviewStatus | 'all'
  filter?: FilterMode
  sortMode?: SortMode
  lengthSortMode?: LengthSortMode
  edgeSpaceSortMode?: EdgeSpaceSortMode
  currentPage?: number
  xmlTagFilter?: XmlTagFilter
  bracketFilter?: BracketFilter
  highlightMatches?: boolean
  searchMatchDisplayMode?: SearchMatchDisplayMode
}

type SearchMatchDisplayMode = 'off' | 'underline' | 'select'

function getEdgeWhitespaceCount(value: string): number {
  const leading = value.match(/^\s+/)?.[0].length ?? 0
  const trailing = value.match(/\s+$/)?.[0].length ?? 0
  return leading + trailing
}

function loadTranslateViewState(): TranslateViewState {
  try {
    return JSON.parse(
      window.sessionStorage.getItem(TRANSLATE_VIEW_STATE_KEY) ?? '{}'
    ) as TranslateViewState
  } catch {
    return {}
  }
}

interface TranslationGridProps {
  entries: TranslationSessionEntry[]
  entryStats: TranslateEntryStats
  onEntryChange: (rowId: string, target: string) => void
  onEntryManualEdit: (rowId: string) => void
  viewMode: 'stacked' | 'side'
  selectionActions?: (actions: {
    currentFilterWarningCount: number
    currentFilterWarningCategory: 'danger' | 'quote-mismatch' | null
    onApproveCurrentFilterWarnings: () => void
    onChangeSelectedReviewStatus: (status: ReviewStatus) => void
  }) => React.ReactNode
  termGlossary?: TermGlossaryEntry[]
}

function getCategory(entry: TranslationSessionEntry): TranslationCategory {
  if (entry.matchType === 'mod-text' || entry.matchType === 'text') return 'dictionary'
  if (entry.matchType === 'manual') return 'manual'
  if (entry.target.trim()) return 'tool'
  return 'none'
}

function hasXmlTags(entry: TranslationSessionEntry): boolean {
  const sourceWithoutFormattingTags = entry.source.replace(/<\/?(?:i|br|b)\b[^>]*>/gi, '')
  return /(<[^>]+>|\{[^}]+\})/.test(sourceWithoutFormattingTags)
}

function hasSquareBracketPlaceholder(entry: TranslationSessionEntry): boolean {
  return /\[[^\]\r\n]+\]/.test(entry.source)
}

// Search is deliberately literal: in particular, em dash (—), en dash (–),
// and hyphen-minus (-) remain different characters. Do not normalize or use
// a regex here, since translation strings frequently contain XML and symbols.
function replaceLiteral(value: string, find: string, replacement: string, all: boolean): string {
  if (!find) return value
  const lowerValue = value.toLocaleLowerCase()
  const lowerFind = find.toLocaleLowerCase()
  let from = 0
  let result = ''
  let count = 0
  while (from < value.length) {
    const index = lowerValue.indexOf(lowerFind, from)
    if (index < 0 || (!all && count > 0)) break
    result += value.slice(from, index) + replacement
    from = index + find.length
    count += 1
  }
  return count === 0 ? value : result + value.slice(from)
}

function getDialogueSpeaker(
  source: string,
  node: { details: string[]; next: string[] }
): string | null {
  if (source.trim().startsWith('*') && source.trim().endsWith('*')) return 'Narrator'
  if (/\[GEN_PlayerName_[^\]]+\]/i.test(source)) return 'Tav'
  const metadata = node.details.join(' ')
  const tagMatch = metadata.match(/Tag:\s*([^|<\n-]+?)(?:\s+-\s*\||\s*\|)/i)
  if (tagMatch?.[1]?.trim()) return tagMatch[1].trim()
  const speakerMatch = metadata.match(/speaker:\s*([^<\n]+)/i)
  return speakerMatch?.[1]?.trim() || null
}

function getSpeakerBorderClass(speaker: string | null): string {
  if (!speaker) return 'border-[#1f2329]'
  let hash = 0
  for (const char of speaker.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return [
    'border-cyan-400/55',
    'border-orange-400/55',
    'border-pink-400/55',
    'border-lime-400/55',
    'border-violet-400/55',
    'border-yellow-400/55',
    'border-sky-400/55'
  ][hash % 7]
}

function getDialogueKind(
  source: string,
  node: { details: string[]; next: string[] }
): 'Question' | 'Answer' | 'Cinematic' | 'Technical' {
  const metadata = node.details.join(' ').toLowerCase()
  if (/\[GEN_PlayerName_[^\]]+\]/i.test(source)) return 'Question'
  if (!source.trim()) return /cinematic/.test(metadata) ? 'Cinematic' : 'Technical'
  return source.trim().endsWith('?') ? 'Question' : 'Answer'
}

function SearchFilterSelect({
  value,
  onChange,
  options,
  tooltip,
  className = 'w-40',
  searchable = false,
  searchPlaceholder,
  maxOptionsWithoutQuery,
  maxVisibleOptions,
  virtualized = false
}: {
  value: string
  onChange: (value: string) => void
  options: ThemedSelectOption[]
  tooltip?: string
  className?: string
  searchable?: boolean
  searchPlaceholder?: string
  maxOptionsWithoutQuery?: number
  maxVisibleOptions?: number
  virtualized?: boolean
}): React.JSX.Element {
  return (
    <div className={cn('group relative z-10 shrink-0', className)}>
      <ThemedSelect
        value={value}
        onChange={onChange}
        options={options}
        searchable={searchable}
        searchPlaceholder={searchPlaceholder}
        maxOptionsWithoutQuery={maxOptionsWithoutQuery}
        maxVisibleOptions={maxVisibleOptions}
        virtualized={virtualized}
        className="w-full"
        triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3.5 text-[12px] text-[var(--poly-fg,#d8d9e0)] shadow-none hover:bg-[var(--poly-surface-elevated,#1d1d24)]"
      />
      {tooltip && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-[100] w-max max-w-52 -translate-x-1/2 translate-y-[-2px] whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.28)] transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
        >
          {tooltip}
        </span>
      )}
    </div>
  )
}

function SearchToolbarToggle({
  active,
  tooltip,
  onClick,
  disabled = false,
  className,
  children
}: {
  active: boolean
  tooltip: string
  onClick: () => void
  disabled?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={tooltip}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'translation-toolbar-toggle group/search-toggle relative z-30 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:z-50 hover:!bg-transparent hover:!text-amber-400 focus:z-50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'text-amber-400' : 'text-neutral-500 hover:bg-transparent hover:text-amber-400',
        className
      )}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-[100] w-max max-w-56 -translate-x-1/2 translate-y-[-2px] whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.28)] transition-all duration-150 group-hover/search-toggle:translate-y-0 group-hover/search-toggle:opacity-100 group-focus-visible/search-toggle:translate-y-0 group-focus-visible/search-toggle:opacity-100"
      >
        {tooltip}
      </span>
    </button>
  )
}

function TranslateActionTooltipButton({
  tooltip,
  tooltipClassName,
  onClick,
  className,
  children
}: {
  tooltip: string
  tooltipClassName?: string
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={tooltip}
      onClick={onClick}
      className={cn(
        'group/translate-tooltip relative z-20 focus:outline-none hover:z-50 focus:z-50',
        className
      )}
    >
      {children}
      <span
        role="tooltip"
        className={cn("pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-[100] w-max max-w-56 -translate-x-1/2 translate-y-[2px] whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.28)] transition-all duration-150 group-hover/translate-tooltip:translate-y-0 group-hover/translate-tooltip:opacity-100 group-focus-visible/translate-tooltip:translate-y-0 group-focus-visible/translate-tooltip:opacity-100", tooltipClassName)}
      >
        {tooltip}
      </span>
    </button>
  )
}

function ItemTags({ tags }: { tags: ReturnType<typeof getItemTags> }) {
  if (tags.length === 0) return null

  return (
    <>
      {tags.map((tag) => (
        <span
          key={tag}
          className={cn(
            'inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold',
            tag.startsWith('Armour')
              ? 'bg-emerald-500/12 text-emerald-400'
              : tag.startsWith('Weapon')
                ? 'bg-blue-500/14 text-blue-300'
                : tag.startsWith('Object')
                  ? 'bg-sky-500/14 text-sky-300'
                  : tag.startsWith('Spell')
                    ? 'bg-amber-500/14 text-amber-300'
                    : tag.startsWith('Status')
                      ? 'bg-red-500/14 text-red-300'
                      : tag.startsWith('Passive')
                        ? 'bg-violet-500/14 text-violet-300'
                        : 'bg-orange-500/14 text-orange-300'
          )}
        >
          {tag}
        </span>
      ))}
    </>
  )
}

function DialogueTags({ tags }: { tags: string[] }) {
  const visibleTags = tags.filter((tag) => tag.toLowerCase() !== 'answer')
  if (visibleTags.length === 0) return null
  return (
    <>
      {visibleTags.map((tag) => (
        <span
          key={tag}
          className={cn(
            'inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold',
            tag === 'Narrator'
              ? 'bg-fuchsia-500/12 text-fuchsia-300'
              : tag.startsWith('Act ')
                ? 'bg-cyan-500/12 text-cyan-300'
                : 'bg-teal-500/12 text-teal-300'
          )}
        >
          {tag}
        </span>
      ))}
    </>
  )
}

function ReferenceLinks({ links }: { links: ReferenceLink[] }) {
  const [expanded, setExpanded] = useState(false)
  if (links.length === 0) return null
  const visibleLinks = expanded ? links : links.slice(0, 1)

  return (
    <div className="basis-full font-mono text-[10px] text-neutral-500">
      {visibleLinks.map((link) => (
        <div key={`${link.kind}:${link.text}`}>
          {link.kind === 'Description' ? 'Name' : 'Description'} for{' '}
          {getReferenceDisplayText(link.text)}
        </div>
      ))}
      {links.length > 1 && (
        <button
          type="button"
          className="mt-0.5 inline-flex cursor-pointer items-center gap-1 text-sky-400 hover:text-sky-300"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          {expanded ? 'Show less' : `Show ${links.length - 1} more`}
        </button>
      )}
    </div>
  )
}

const OPEN_AI_MODAL_EVENT = 'polyhedron:open-ai-translate-modal'
const OPEN_SIMILARITY_MODAL_EVENT = 'polyhedron:open-similarity-modal'

function openAiTranslateModal(entry: TranslationSessionEntry): void {
  window.dispatchEvent(new CustomEvent<TranslationSessionEntry>(OPEN_AI_MODAL_EVENT, { detail: entry }))
}

function openSimilarityExamplesModal(entry: TranslationSessionEntry): void {
  window.dispatchEvent(
    new CustomEvent<TranslationSessionEntry>(OPEN_SIMILARITY_MODAL_EVENT, { detail: entry })
  )
}

const RowHelperModalsHost = memo(function RowHelperModalsHost({
  sourceLang,
  targetLang,
  onApplyAi
}: {
  sourceLang: string
  targetLang: string
  onApplyAi: (entry: TranslationSessionEntry, result: string) => void
}): React.JSX.Element | null {
  const [aiEntry, setAiEntry] = useState<TranslationSessionEntry | null>(null)
  const [similarityEntry, setSimilarityEntry] = useState<TranslationSessionEntry | null>(null)
  const onApplyRef = useRef(onApplyAi)
  onApplyRef.current = onApplyAi

  useEffect(() => {
    const onAi = (event: Event) => {
      const detail = (event as CustomEvent<TranslationSessionEntry>).detail
      if (detail) setAiEntry(detail)
    }
    const onSimilarity = (event: Event) => {
      const detail = (event as CustomEvent<TranslationSessionEntry>).detail
      if (detail) setSimilarityEntry(detail)
    }
    window.addEventListener(OPEN_AI_MODAL_EVENT, onAi)
    window.addEventListener(OPEN_SIMILARITY_MODAL_EVENT, onSimilarity)
    return () => {
      window.removeEventListener(OPEN_AI_MODAL_EVENT, onAi)
      window.removeEventListener(OPEN_SIMILARITY_MODAL_EVENT, onSimilarity)
    }
  }, [])

  return (
    <>
      {aiEntry && (
        <AITranslateModal
          open
          source={aiEntry.source}
          currentTranslation={aiEntry.target}
          sourceLang={sourceLang}
          targetLang={targetLang}
          onApply={(result) => onApplyRef.current(aiEntry, result)}
          onClose={() => setAiEntry(null)}
        />
      )}
      {similarityEntry && (
        <SimilarityExamplesModal
          open
          source={similarityEntry.source}
          sourceLang={sourceLang}
          targetLang={targetLang}
          onClose={() => setSimilarityEntry(null)}
        />
      )}
    </>
  )
})

const MemoSourceText = memo(function MemoSourceText({
  source,
  highlightQuery,
  highlightAllWords,
  highlightWholeWords,
  searchHighlight,
  termGlossary
}: {
  source: string
  highlightQuery: string
  highlightAllWords: boolean
  highlightWholeWords: boolean
  searchHighlight: 'underline' | 'select' | 'warning' | 'off'
  termGlossary: TermGlossaryEntry[]
}): React.JSX.Element {
  return (
    <>
      {renderSource(source, {
        highlightQuery,
        highlightAllWords,
        highlightWholeWords,
        searchHighlight,
        termGlossary,
        whitespaceHighlight: true
      })}
    </>
  )
})

const MobilePageSizeMenu = memo(function MobilePageSizeMenu({
  currentPage,
  totalPages,
  pageSize,
  onSelectSize
}: {
  currentPage: number
  totalPages: number
  pageSize: 100 | 250 | 500 | 1000
  onSelectSize: (size: 100 | 250 | 500 | 1000) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="translation-page-menu-trigger relative z-20 font-mono text-[11px] tabular-nums text-neutral-400"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        {currentPage} of {totalPages}
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="translation-page-menu-popover poly-dropdown-in-up" role="menu" aria-label="Rows per page">
          {([100, 250, 500, 1000] as const).map((size) => (
            <button
              key={size}
              type="button"
              role="menuitem"
              className={cn(size === pageSize && 'is-selected')}
              onClick={() => {
                setOpen(false)
                onSelectSize(size)
              }}
            >
              {size}
            </button>
          ))}
        </div>
      )}
    </>
  )
})

const INITIAL_NON_VIRTUAL_ROWS = 20

export function TranslationGrid({
  entries,
  entryStats,
  onEntryChange,
  onEntryManualEdit,
  viewMode,
  selectionActions,
  termGlossary = []
}: TranslationGridProps): React.JSX.Element {
  const { t } = useAppTranslation(['translate', 'common', 'toasts', 'ai'])
  const session = useTranslationSession()
  const navigate = useNavigate()
  const { config } = useConfig()
  const [toolbarCustomization, setToolbarCustomization] = useState(readTranslateToolbarCustomization)
  useEffect(() => subscribeToTranslateToolbarCustomization(() => {
    setToolbarCustomization(readTranslateToolbarCustomization())
  }), [])
  const showTranslationCounters = config['show_translation_counters'] === 'true'
  const {
    isSelected,
    toggleEntry,
    clearSelection,
    sourceLang,
    targetLang,
    sourceFrequencies,
    setReviewStatus
  } = session
  const initialViewState = useRef<TranslateViewState | null>(null)
  if (!initialViewState.current) initialViewState.current = loadTranslateViewState()
  const savedViewState = initialViewState.current
  const [search, setSearch] = useState(savedViewState.search ?? '')
  const [translationSearch, setTranslationSearch] = useState(savedViewState.translationSearch ?? '')
  const [dualSearchEnabled, setDualSearchEnabled] = useState(savedViewState.dualSearch ?? false)
  const [dualSearchExclude, setDualSearchExclude] = useState(savedViewState.dualSearchExclude ?? false)
  const previousSearchFieldRef = useRef<'all' | 'source' | 'target'>(
    savedViewState.dualSearchPreviousField ?? savedViewState.searchField ?? 'all'
  )
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [replaceFind, setReplaceFind] = useState('')
  const [replaceWith, setReplaceWith] = useState('')
  const [replaceUndo, setReplaceUndo] = useState<ReplaceChange[][]>([])
  const [replaceRedo, setReplaceRedo] = useState<ReplaceChange[][]>([])
  const [replacementSelection, setReplacementSelection] = useState<ReplacementSelection | null>(null)
  const [approvedEnglishResidueVersion, setApprovedEnglishResidueVersion] = useState(0)
  const [warningSubfilter, setWarningSubfilter] = useState<WarningSubfilter>('all')
  const [exactMatch, setExactMatch] = useState(savedViewState.exactMatch ?? false)
  const [matchCase, setMatchCase] = useState(savedViewState.matchCase ?? false)
  const [wholeWord, setWholeWord] = useState(savedViewState.wholeWord ?? false)
  const [allWords, setAllWords] = useState(savedViewState.allWords ?? false)
  const [searchField, setSearchField] = useState<'all' | 'source' | 'target'>(
    savedViewState.searchField ?? 'all'
  )
  const [startsWith, setStartsWith] = useState(savedViewState.startsWith ?? false)
  const [endsWith, setEndsWith] = useState(savedViewState.endsWith ?? false)
  const [linkNameDescription] = useState(false)
  const [showId, setShowId] = useState(savedViewState.showId ?? false)
  const [showContextTags, setShowContextTags] = useState(() => {
    try {
      return window.localStorage.getItem('polyhedron:translate:show-context-tags') !== 'false'
    } catch {
      return true
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem('polyhedron:translate:show-context-tags', String(showContextTags))
    } catch {
      // Ignore storage errors.
    }
  }, [showContextTags])
  const [searchMatchDisplayMode, setSearchMatchDisplayMode] = useState<SearchMatchDisplayMode>(
    savedViewState.searchMatchDisplayMode ??
      (savedViewState.highlightMatches === false ? 'select' : 'underline')
  )
  const [referenceTag] = useState<ReferenceTag | 'all'>('all')
  const [dialogueFilters] = useState<DialogueFilter[]>([])
  const [dialogueScope, setDialogueScope] = useState<DialogueScope | null>(null)
  const [speakerFilter, setSpeakerFilter] = useState(savedViewState.speakerFilter ?? 'all')
  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewStatus>(
    savedViewState.reviewFilter ?? 'all'
  )
  const speakerCacheRef = useRef<Map<string, ReturnType<typeof speakerForGroups>>>(new Map())
  const [dialogueNodeMetadata, setDialogueNodeMetadata] = useState<
    Map<string, Map<string, { speaker?: string; category?: string }>>
  >(new Map())
  const [apiSpeakers, setApiSpeakers] = useState<string[]>([])
  const [filter, setFilter] = useState<FilterMode>(savedViewState.filter ?? 'all')
  const [xmlTagFilter, setXmlTagFilter] = useState<XmlTagFilter>(
    savedViewState.xmlTagFilter ?? 'all'
  )
  const [bracketFilter, setBracketFilter] = useState<BracketFilter>(
    savedViewState.bracketFilter ?? 'all'
  )
  const [sortMode, setSortMode] = useState<SortMode>(savedViewState.sortMode ?? 'default')
  const [lengthSortMode, setLengthSortMode] = useState<LengthSortMode>(
    savedViewState.lengthSortMode ?? 'default'
  )
  const [edgeSpaceSortMode, setEdgeSpaceSortMode] = useState<EdgeSpaceSortMode>(
    savedViewState.edgeSpaceSortMode ?? 'default'
  )
  useEffect(() => {
    if (sortMode !== 'default' && lengthSortMode !== 'default') {
      setLengthSortMode('default')
    }
    if (sortMode !== 'default' && edgeSpaceSortMode !== 'default') {
      setEdgeSpaceSortMode('default')
    }
    if (lengthSortMode !== 'default' && edgeSpaceSortMode !== 'default') {
      setEdgeSpaceSortMode('default')
    }
  }, [edgeSpaceSortMode, lengthSortMode, sortMode])
  const [currentPage, setCurrentPage] = useState(savedViewState.currentPage ?? 1)
  const [statusTabsTarget, setStatusTabsTarget] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? document.getElementById('translation-status-tabs') : null
  )
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const [debouncedTranslationSearch, setDebouncedTranslationSearch] = useState(translationSearch)
  useEffect(() => {
    if (search === debouncedSearch) return
    const delay = search === '' ? 0 : 90
    const timer = window.setTimeout(() => setDebouncedSearch(search), delay)
    return () => window.clearTimeout(timer)
  }, [search, debouncedSearch])
  useEffect(() => {
    if (translationSearch === debouncedTranslationSearch) return
    const delay = translationSearch === '' ? 0 : 90
    const timer = window.setTimeout(() => setDebouncedTranslationSearch(translationSearch), delay)
    return () => window.clearTimeout(timer)
  }, [translationSearch, debouncedTranslationSearch])
  useEffect(() => {
    window.sessionStorage.setItem(
      TRANSLATE_VIEW_STATE_KEY,
      JSON.stringify({
        search: debouncedSearch,
        translationSearch: debouncedTranslationSearch,
        dualSearch: dualSearchEnabled,
        dualSearchExclude,
        dualSearchPreviousField: previousSearchFieldRef.current,
        exactMatch,
        matchCase,
        wholeWord,
        allWords,
        startsWith,
        endsWith,
        searchField,
        showId,
        speakerFilter,
        reviewFilter,
        filter,
        xmlTagFilter,
        bracketFilter,
        sortMode,
        lengthSortMode,
        edgeSpaceSortMode,
        currentPage,
        searchMatchDisplayMode
      } satisfies TranslateViewState)
    )
  }, [
    debouncedSearch,
    debouncedTranslationSearch,
    dualSearchEnabled,
    dualSearchExclude,
    exactMatch,
    matchCase,
    wholeWord,
    allWords,
    startsWith,
    endsWith,
    searchField,
    showId,
    speakerFilter,
    reviewFilter,
    filter,
    xmlTagFilter,
    bracketFilter,
    sortMode,
    lengthSortMode,
    edgeSpaceSortMode,
    currentPage,
    searchMatchDisplayMode
  ])
  useLayoutEffect(() => {
    const findStatusTabsTarget = () => {
      const next = document.getElementById('translation-status-tabs')
      setStatusTabsTarget((prev) => (prev === next ? prev : next))
      return next
    }
    const found = findStatusTabsTarget()
    const frame = found ? null : window.requestAnimationFrame(findStatusTabsTarget)
    window.addEventListener('polyhedron:status-tabs-host-ready', findStatusTabsTarget)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      window.removeEventListener('polyhedron:status-tabs-host-ready', findStatusTabsTarget)
    }
  }, [])
  useEffect(() => {
    type RevealSearchRequest = {
      query: string
      wholeWord?: boolean
      searchField?: 'all' | 'source' | 'target'
    }
    const applyRequestedSearch = (request: RevealSearchRequest) => {
      setSearch(request.query)
      if (request.wholeWord !== undefined) setWholeWord(request.wholeWord)
      if (request.searchField) setSearchField(request.searchField)
      setExactMatch(false)
      setStartsWith(false)
      setFilter('all')
      setXmlTagFilter('all')
      setBracketFilter('all')
      setReviewFilter('all')
      setSpeakerFilter('all')
      setDialogueScope(null)
      window.setTimeout(() => searchInputRef.current?.focus(), 0)
    }

    const pendingSearch = window.sessionStorage.getItem('polyhedron:reveal-search')
    if (pendingSearch) {
      window.sessionStorage.removeItem('polyhedron:reveal-search')
      const pendingOptions = window.sessionStorage.getItem('polyhedron:reveal-search-options')
      window.sessionStorage.removeItem('polyhedron:reveal-search-options')
      if (pendingOptions) {
        try {
          applyRequestedSearch({ query: pendingSearch, ...JSON.parse(pendingOptions) })
        } catch {
          setSearch(pendingSearch)
          window.setTimeout(() => searchInputRef.current?.focus(), 0)
        }
      } else {
        setSearch(pendingSearch)
        window.setTimeout(() => searchInputRef.current?.focus(), 0)
      }
    }
    const pendingUid = window.sessionStorage.getItem('polyhedron:reveal-uid')
    if (pendingUid) {
      window.sessionStorage.removeItem('polyhedron:reveal-uid')
      setSearch(pendingUid)
    }
    const reveal = (event: Event) => {
      const uid = (event as CustomEvent<{ uid?: string }>).detail?.uid
      if (!uid) return
      setFilter('all')
      setReviewFilter('all')
      setSpeakerFilter('all')
      setSearch(uid)
      window.setTimeout(() => searchInputRef.current?.focus(), 0)
    }
    const revealSearchWithOptions = (event: Event) => {
      const request = (event as CustomEvent<RevealSearchRequest>).detail
      if (!request?.query) return
      window.sessionStorage.removeItem('polyhedron:reveal-search')
      window.sessionStorage.removeItem('polyhedron:reveal-search-options')
      applyRequestedSearch(request)
    }
    window.addEventListener('polyhedron:reveal-translation', reveal)
    window.addEventListener('polyhedron:reveal-search-with-options', revealSearchWithOptions)
    return () => {
      window.removeEventListener('polyhedron:reveal-translation', reveal)
      window.removeEventListener('polyhedron:reveal-search-with-options', revealSearchWithOptions)
    }
  }, [])
  const effectiveSearch = useDeferredValue(debouncedSearch)
  const effectiveTranslationSearch = useDeferredValue(debouncedTranslationSearch)
  const deferredDualSearchEnabled = useDeferredValue(dualSearchEnabled)
  const deferredDualSearchExclude = useDeferredValue(dualSearchExclude)
  const deferredExactMatch = useDeferredValue(exactMatch)
  const deferredMatchCase = useDeferredValue(matchCase)
  const deferredWholeWord = useDeferredValue(wholeWord)
  const deferredAllWords = useDeferredValue(allWords)
  const deferredSearchField = useDeferredValue(searchField)
  const deferredStartsWith = useDeferredValue(startsWith)
  const deferredEndsWith = useDeferredValue(endsWith)
  const deferredLinkNameDescription = useDeferredValue(linkNameDescription)
  const deferredReferenceTag = useDeferredValue(referenceTag)
  const deferredDialogueFilters = useDeferredValue(dialogueFilters)
  const deferredFilter = useDeferredValue(filter)
  const deferredWarningSubfilter = useDeferredValue(warningSubfilter)
  const highlightEnglishResidue =
    deferredFilter === 'warnings' && deferredWarningSubfilter === 'english-residue'
  const [isPending, startFilterTransition] = useTransition()
  const [pageSize, setPageSize] = useState<100 | 250 | 500 | 1000>(250)
  useEffect(() => {
    const configured = Number(config['translation_page_size'])
    if (configured === 100 || configured === 250 || configured === 500 || configured === 1000) {
      setPageSize(configured)
    }
  }, [config])
  const [stickyRowIds, setStickyRowIds] = useState<Set<string>>(() => new Set())
  const [editingRowId, setEditingRowId] = useState<string | null>(null)
  const [genderVariants, setGenderVariants] = useState<Record<string, GenderVariant>>({})
  // Row the per-line "Translate with AI" modal is open for (null = closed).
  const [dialogueKey, setDialogueKey] = useState<{ file: string; dialogue: string } | null>(null)
  const [dialogueChoices] = useState<Array<{ file: string; dialogue: string }>>([])
  const [showLiveGraph, setShowLiveGraph] = useState(true)
  const [onlineNodeMeta, setOnlineNodeMeta] = useState<Record<string, OnlineNodeMeta>>({})
  const [showTranslationSuggestions, setShowTranslationSuggestions] = useState(false)
  const hasAvailableSuggestions = useTranslationSuggestionAvailability()
  const [translationSuggestions, setTranslationSuggestions] = useState<
    Awaited<ReturnType<typeof window.api.translationSuggestions.load>>
  >({})
  const [translationSuggestionsLoading, setTranslationSuggestionsLoading] = useState(false)
  const [translationSuggestionsLoaded, setTranslationSuggestionsLoaded] = useState(false)
  const suggestionRequestRef = useRef(0)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const textareaRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const tagSelections = useRef<Map<string, TextSelection>>(new Map())
  const tagProgress = useRef<Map<string, number>>(new Map())
  const savedByEnterRef = useRef<Set<string>>(new Set())
  const sideParentRef = useRef<HTMLDivElement>(null)
  const stackedParentRef = useRef<HTMLDivElement>(null)
  const liveGraphWebviewRef = useRef<HTMLElement | null>(null)
  const [isAtTop, setIsAtTop] = useState(true)

  useEffect(() => {
    const scrollElement = viewMode === 'side' ? sideParentRef.current : stackedParentRef.current
    if (!scrollElement) return

    const updateScrollState = () => setIsAtTop(scrollElement.scrollTop <= 1)
    updateScrollState()
    scrollElement.addEventListener('scroll', updateScrollState, { passive: true })
    return () => scrollElement.removeEventListener('scroll', updateScrollState)
  }, [viewMode])

  useEffect(() => {
    if (!dialogueKey) return
    const handleEscape = (event: KeyboardEvent) => {
      if (!window.location.hash.startsWith('#/translate')) return
      if (event.key === 'Escape') setDialogueKey(null)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [dialogueKey])

  const reloadSuggestions = (): void => {
    const request = ++suggestionRequestRef.current
    setTranslationSuggestionsLoading(true)
    void window.api.translationSuggestions
      .load()
      .then((suggestions) => {
        if (request !== suggestionRequestRef.current) return
        setTranslationSuggestions(suggestions)
        setTranslationSuggestionsLoaded(true)
      })
      .catch(() => {
        if (request === suggestionRequestRef.current) toast.error('Could not load translation suggestions.')
      })
      .finally(() => { if (request === suggestionRequestRef.current) setTranslationSuggestionsLoading(false) })
  }

  useEffect(() => window.api.translationSuggestions.onChanged(() => {
    ++suggestionRequestRef.current
    setTranslationSuggestions({})
    setTranslationSuggestionsLoaded(false)
    setTranslationSuggestionsLoading(false)
    if (showTranslationSuggestions) reloadSuggestions()
  }), [showTranslationSuggestions])

  const handleSuggestionsToggle = (checked: boolean): void => {
    if (checked && !hasAvailableSuggestions) return
    setShowTranslationSuggestions(checked)
    if (checked && !translationSuggestionsLoaded && !translationSuggestionsLoading) reloadSuggestions()
  }

  useEffect(() => {
    if (hasAvailableSuggestions) return
    ++suggestionRequestRef.current
    setShowTranslationSuggestions(false)
    setTranslationSuggestions({})
    setTranslationSuggestionsLoaded(false)
    setTranslationSuggestionsLoading(false)
  }, [hasAvailableSuggestions])

  const renderTranslationSuggestions = (
    entry: TranslationSessionEntry
  ): React.JSX.Element | null => {
    if (!showTranslationSuggestions) return null
    const pair = translationSuggestions[entry.uid]
    if (!pair || (!pair.one && !pair.two)) return null

    return (
      <div className="mt-1 space-y-0.5 text-[12px] leading-[1.5] text-neutral-600">
        {pair.items.map(({ text, sourceName }, index) =>
          text ? (
            <div
              key={`${entry.uid}-suggestion-${index}`}
              title={sourceName}
              className="min-w-0 wrap-break-word whitespace-pre-wrap"
            >
              {renderSource(text, { highlightQuery: '' })}
            </div>
          ) : null
        )}
      </div>
    )
  }

  const counts = entryStats
  // Check approval status BEFORE running regex/NLP checks (and skip the 231k loop
  // completely when no warning approvals exist — cuts blur latency by >1,200ms!).
  const approvedWarningCounts = useMemo(() => {
    const total = { danger: 0, english: 0, tags: 0, capitalization: 0, quotes: 0 }
    if (!hasAnyApprovedWarnings()) return total
    for (const entry of entries) {
      const dangerApproved = isFilterWarningApproved(entry, 'danger')
      const englishApproved = isEnglishResidueApproved(entry)
      const quoteApproved = isFilterWarningApproved(entry, 'quote-mismatch')
      if (!dangerApproved && !englishApproved && !quoteApproved) continue
      if (dangerApproved || englishApproved) {
        const hasTagMismatch = hasLarianTagMismatch(entry.source, entry.target)
        const hasCapitalizationProblem = hasCapitalizationMismatch(entry)
        const hasEnglishResidue = getUntranslatedEnglishWords(entry).length > 0
        if (dangerApproved && (hasTagMismatch || hasCapitalizationProblem || hasEnglishResidue)) {
          total.danger++
          if (hasTagMismatch) total.tags++
          if (hasCapitalizationProblem) total.capitalization++
        } else if (
          !dangerApproved && englishApproved && hasEnglishResidue &&
          !hasTagMismatch && !hasCapitalizationProblem
        ) total.danger++
        if (hasEnglishResidue && (dangerApproved || englishApproved)) total.english++
      }
      if (quoteApproved && hasQuoteStyleMismatch(entry.source, entry.target)) total.quotes++
    }
    return total
  }, [entries, approvedEnglishResidueVersion])
  const warningCount = Math.max(0, (counts.warnings ?? entries.reduce(
    (total, entry) => total + (
      hasLarianTagMismatch(entry.source, entry.target) ||
      hasCapitalizationMismatch(entry) ||
      getUntranslatedEnglishWords(entry).length > 0
        ? 1
        : 0
    ),
    0
  )) - approvedWarningCounts.danger)
  const warningSubfilterCounts = {
    all: warningCount,
    'english-residue': Math.max(0, (counts.englishResidueWarnings ?? entries.reduce(
      (total, entry) => total + (getUntranslatedEnglishWords(entry).length > 0 ? 1 : 0),
      0
    )) - approvedWarningCounts.english),
    'tag-mismatch': Math.max(0, (counts.tagMismatchWarnings ?? entries.reduce(
      (total, entry) => total + (hasLarianTagMismatch(entry.source, entry.target) ? 1 : 0),
      0
    )) - approvedWarningCounts.tags),
    capitalization: Math.max(0, (counts.capitalizationWarnings ?? entries.reduce(
      (total, entry) => total + (hasCapitalizationMismatch(entry) ? 1 : 0),
      0
    )) - approvedWarningCounts.capitalization)
  }
  const quoteMismatchCount = useMemo(
    () => Math.max(0, (counts.quoteMismatches ?? entries.reduce(
      (total, entry) => total + (hasQuoteStyleMismatch(entry.source, entry.target) ? 1 : 0),
      0
    )) - approvedWarningCounts.quotes),
    [counts.quoteMismatches, entries, approvedWarningCounts.quotes]
  )

  const [notesVersion, setNotesVersion] = useState(0)
  useEffect(() => {
    const bump = () => setNotesVersion((v) => v + 1)
    window.addEventListener(NOTES_CHANGED_EVENT, bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener(NOTES_CHANGED_EVENT, bump)
      window.removeEventListener('storage', bump)
    }
  }, [])

  const rowNoteScope = `translate:${session.modName || 'current'}:${session.sourceLang}:${session.targetLang}`
  const legacyRowNoteScope = `translate:${session.storedPath ?? session.inputPath ?? session.modName}:${session.sourceLang}:${session.targetLang}`
  const notedEntryKeys = useMemo(
    () => getNotedEntryKeys([rowNoteScope, legacyRowNoteScope]),
    [rowNoteScope, legacyRowNoteScope, notesVersion]
  )
  const notedCount = useMemo(() => {
    if (notedEntryKeys.size === 0) return 0
    let count = 0
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!
      if (notedEntryKeys.has(entry.uid || entry.rowId)) count += 1
    }
    return count
  }, [entries, notedEntryKeys])

  // Metadata is only relevant while a concrete speaker filter is active. Keep
  // the normal "All speakers" path independent from asynchronous metadata
  // hydration so loading labels cannot re-filter the entire localization file.
  const activeSpeakerMetadata = speakerFilter === 'all' || speakerFilter === 'none'
    ? null
    : dialogueNodeMetadata

  const filteredEntries = useMemo(() => {
    // Fast-paths for the primary status tabs (All / Untranslated / Translated)
    // when no secondary filters or sorts are active: avoids per-entry closures
    // and redundant checks across 230k+ strings.
    const hasOnlyPrimaryFilter =
      !effectiveSearch &&
      !effectiveTranslationSearch &&
      deferredReferenceTag === 'all' &&
      deferredDialogueFilters.length === 0 &&
      !dialogueScope &&
      speakerFilter === 'all' &&
      reviewFilter === 'all' &&
      edgeSpaceSortMode === 'default' &&
      lengthSortMode === 'default' &&
      sortMode === 'default' &&
      editingRowId === null &&
      stickyRowIds.size === 0
    if (hasOnlyPrimaryFilter) {
      if (deferredFilter === 'all') return entries
      if (deferredFilter === 'untranslated') {
        const result: TranslationSessionEntry[] = []
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i]
          if (!entry.target || !entry.target.trim()) result.push(entry)
        }
        return result
      }
      if (deferredFilter === 'translated') {
        const result: TranslationSessionEntry[] = []
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i]
          if (entry.target && entry.target.trim()) result.push(entry)
        }
        return result
      }
    }
    const looksLikeContentId = /^h[0-9a-f]{8}g[0-9a-f]{4}g[0-9a-f]{4}g[0-9a-f]{4}g[0-9a-f]{12}$/i.test(
      effectiveSearch.trim()
    )
    const searchMatcher = effectiveSearch
      ? createEntrySearchMatcher(effectiveSearch, deferredExactMatch, deferredStartsWith, {
          matchCase: deferredMatchCase,
          wholeWord: deferredWholeWord,
          allWords: deferredAllWords,
          endsWith: deferredEndsWith,
          searchField: deferredDualSearchEnabled ? 'source' : deferredSearchField,
          includeId: showId || looksLikeContentId
        })
      : null
    const translationSearchMatcher = effectiveTranslationSearch
      ? createEntrySearchMatcher(effectiveTranslationSearch, deferredExactMatch, deferredStartsWith, {
          matchCase: deferredMatchCase,
          wholeWord: deferredWholeWord,
          allWords: deferredAllWords,
          endsWith: deferredEndsWith,
          searchField: 'target'
        })
      : deferredDualSearchEnabled && deferredDualSearchExclude && effectiveSearch
        ? createEntrySearchMatcher(effectiveSearch, deferredExactMatch, deferredStartsWith, {
            matchCase: deferredMatchCase,
            wholeWord: deferredWholeWord,
            allWords: deferredAllWords,
            endsWith: deferredEndsWith,
            searchField: 'target'
          })
        : null
    const matchingEntries = entries.filter((entry) => {
      // Keep the row being edited mounted until blur/Enter commits the value.
      // Otherwise Exact Match can remove its textarea on the first keystroke.
      if (editingRowId === entry.rowId) return true
      if (stickyRowIds.has(entry.rowId)) return true
      if (deferredDualSearchEnabled) {
        if (effectiveSearch && !(searchMatcher?.(entry) ?? false)) return false
        if (deferredDualSearchExclude) {
          if (translationSearchMatcher?.(entry)) return false
        } else if (effectiveTranslationSearch && !(translationSearchMatcher?.(entry) ?? false)) {
          return false
        }
      } else if (effectiveSearch) {
        const directMatch = searchMatcher?.(entry) ?? false
        if (!directMatch && !deferredLinkNameDescription) return false
        if (!directMatch && deferredLinkNameDescription) {
          const query = normalizeSearchText(effectiveSearch)
          const linkMatch = getReferenceLinks(entry.source).some((link) =>
            deferredExactMatch
              ? normalizeSearchText(link.text) === query
              : normalizeSearchText(link.text).includes(query)
          )
          if (!linkMatch) return false
        }
      }
      if (deferredFilter === 'untranslated' && entry.target.trim()) return false
      if (deferredFilter === 'translated' && !entry.target.trim()) return false
      if (deferredFilter === 'dictionary' && getCategory(entry) !== 'dictionary') return false
      if (deferredFilter === 'tags' && !hasXmlTags(entry)) return false
      if (deferredFilter === 'tags' && xmlTagFilter === 'untranslated' && entry.target.trim())
        return false
      if (deferredFilter === 'tags' && xmlTagFilter === 'translated' && !entry.target.trim())
        return false
      if (deferredFilter === 'brackets' && !hasSquareBracketPlaceholder(entry)) return false
      if (deferredFilter === 'brackets' && bracketFilter === 'untranslated' && entry.target.trim())
        return false
      if (deferredFilter === 'brackets' && bracketFilter === 'translated' && !entry.target.trim())
        return false
      if (deferredFilter === 'needs-review' && !entry.needsReview) return false
      if (deferredFilter === 'has-notes' && !notedEntryKeys.has(entry.uid || entry.rowId)) return false
      if (
        deferredFilter === 'warnings'
      ) {
        if (isFilterWarningApproved(entry, 'danger')) return false
        const hasTagMismatch = hasLarianTagMismatch(entry.source, entry.target)
        const hasCapitalizationProblem = hasCapitalizationMismatch(entry)
        const hasEnglishResidue =
          getUntranslatedEnglishWords(entry).length > 0 && !isEnglishResidueApproved(entry)
        if (deferredWarningSubfilter === 'tag-mismatch' && !hasTagMismatch) return false
        if (deferredWarningSubfilter === 'capitalization' && !hasCapitalizationProblem) return false
        if (deferredWarningSubfilter === 'english-residue' && !hasEnglishResidue) return false
        if (
          deferredWarningSubfilter === 'all' &&
          !hasTagMismatch && !hasCapitalizationProblem && !hasEnglishResidue
        ) return false
      }
      if (deferredFilter === 'quote-mismatch' && (
        !hasQuoteStyleMismatch(entry.source, entry.target) ||
        isFilterWarningApproved(entry, 'quote-mismatch')
      )) return false
      if (
        deferredReferenceTag !== 'all' &&
        !getReferenceTags(entry.source).includes(deferredReferenceTag)
      ) {
        return false
      }
      if (!matchesDialogueFilters(entry.source, deferredDialogueFilters)) return false
      if (!matchesDialogueScope(entry.source, dialogueScope)) return false
      if (speakerFilter === 'none') {
        if (getDialogueGroups(entry.source).length > 0) return false
      } else if (speakerFilter !== 'all') {
        const groups = getDialogueGroups(entry.source)
        const metadataSpeaker = groups
          .map((group) => activeSpeakerMetadata?.get(group.dialogue)?.get(group.node)?.speaker)
          .find(Boolean)
        if (metadataSpeaker) {
          if (metadataSpeaker !== speakerFilter) return false
        } else {
          let speaker = speakerCacheRef.current.get(entry.source)
          if (speaker === undefined) {
            speaker = speakerForGroups(groups)
            speakerCacheRef.current.set(entry.source, speaker)
          }
          if (!speaker || speaker.name !== speakerFilter) return false
        }
      }
      const entryReviewStatus: ReviewStatus = !entry.target.trim()
        ? 'untranslated'
        : (entry.reviewStatus ?? 'needs-review')
      if (reviewFilter !== 'all' && entryReviewStatus !== reviewFilter) return false
      return true
    })
    if (edgeSpaceSortMode !== 'default') {
      const ordered = matchingEntries
        .map((entry, index) => ({ entry, index, spaces: getEdgeWhitespaceCount(entry.source) }))
        .filter((item) => item.spaces > 0)
        .sort((a, b) => {
          const spaceOrder =
            edgeSpaceSortMode === 'fewest' ? a.spaces - b.spaces : b.spaces - a.spaces
          if (spaceOrder !== 0) return spaceOrder
          const keyOrder = a.entry.source.localeCompare(b.entry.source)
          return keyOrder !== 0 ? keyOrder : a.index - b.index
        })
      return ordered.map((item) => item.entry)
    }
    if (lengthSortMode !== 'default') {
      const buckets = new Map<
        number,
        Array<{ entry: TranslationSessionEntry; index: number; key: string }>
      >()
      matchingEntries.forEach((entry, index) => {
        const bucket = buckets.get(entry.source.length)
        const item = { entry, index, key: entry.source.toLocaleLowerCase() }
        if (bucket) bucket.push(item)
        else buckets.set(entry.source.length, [item])
      })
      const lengths = Array.from(buckets.keys()).sort((a, b) =>
        lengthSortMode === 'shortest' ? a - b : b - a
      )
      const ordered: TranslationSessionEntry[] = []
      for (const length of lengths) {
        const bucket = buckets.get(length) ?? []
        bucket.sort((a, b) => {
          if (a.key < b.key) return -1
          if (a.key > b.key) return 1
          return a.index - b.index
        })
        for (const item of bucket) ordered.push(item.entry)
      }
      return ordered
    }
    if (sortMode === 'default') return matchingEntries

    // Group identical source strings first, then sort the groups. Sorting every
    // row individually is needlessly expensive for large localization files.
    const groups = new Map<
      string,
      { source: string; entries: TranslationSessionEntry[]; firstIndex: number; count: number }
    >()
    matchingEntries.forEach((entry, index) => {
      const existing = groups.get(entry.source)
      if (existing) existing.entries.push(entry)
      else
        groups.set(entry.source, {
          source: entry.source,
          entries: [entry],
          firstIndex: index,
          count: sourceFrequencies.get(entry.source) ?? 1
        })
    })
    return Array.from(groups.values())
      .sort((a, b) => {
        const countOrder = sortMode === 'most-repeated' ? b.count - a.count : a.count - b.count
        if (countOrder !== 0) return countOrder
        if (a.source < b.source) return -1
        if (a.source > b.source) return 1
        return a.firstIndex - b.firstIndex
      })
      .flatMap((group) => group.entries)
  }, [
    sortMode,
    lengthSortMode,
    edgeSpaceSortMode,
    sourceFrequencies,
    deferredExactMatch,
    deferredStartsWith,
    deferredEndsWith,
    deferredMatchCase,
    deferredWholeWord,
    deferredAllWords,
    deferredSearchField,
    effectiveTranslationSearch,
    deferredDualSearchEnabled,
    deferredDualSearchExclude,
    deferredFilter,
    deferredWarningSubfilter,
    xmlTagFilter,
    bracketFilter,
    deferredLinkNameDescription,
    deferredReferenceTag,
    deferredDialogueFilters,
    dialogueScope,
    speakerFilter,
    activeSpeakerMetadata,
    reviewFilter,
    effectiveSearch,
    entries,
    notedEntryKeys,
    approvedEnglishResidueVersion,
    stickyRowIds,
    editingRowId
  ])

  useEffect(() => {
    setCurrentPage(1)
  }, [
    sortMode,
    edgeSpaceSortMode,
    deferredExactMatch,
    deferredStartsWith,
    deferredEndsWith,
    deferredFilter,
    deferredWarningSubfilter,
    deferredLinkNameDescription,
    deferredReferenceTag,
    deferredDialogueFilters,
    dialogueScope,
    speakerFilter,
    reviewFilter,
    effectiveSearch,
    effectiveTranslationSearch,
    deferredDualSearchEnabled,
    deferredDualSearchExclude,
    xmlTagFilter,
    bracketFilter
  ])

  // clear selection and sticky rows when filter or search changes
  useEffect(() => {
    clearSelection()
    setStickyRowIds((prev) => (prev.size === 0 ? prev : new Set()))
  }, [
    sortMode,
    deferredExactMatch,
    deferredStartsWith,
    deferredEndsWith,
    deferredFilter,
    deferredWarningSubfilter,
    deferredLinkNameDescription,
    deferredReferenceTag,
    deferredDialogueFilters,
    dialogueScope,
    speakerFilter,
    reviewFilter,
    effectiveSearch,
    effectiveTranslationSearch,
    deferredDualSearchEnabled,
    deferredDualSearchExclude,
    xmlTagFilter,
    bracketFilter,
    clearSelection
  ])

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize))

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const pageEntries = useMemo(
    () => filteredEntries.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredEntries, currentPage, pageSize]
  )

  const allEntryDialogueKey = useMemo(() => {
    if (speakerFilter === 'all' || speakerFilter === 'none') return ''
    const dialogues = new Set<string>()
    for (const entry of entries) {
      for (const group of getDialogueGroups(entry.source)) dialogues.add(group.dialogue)
    }
    return [...dialogues].sort().join('\u0000')
  }, [entries, speakerFilter])

  const metadataDialogueKey = useMemo(() => {
    if (speakerFilter === 'none') return ''
    if (speakerFilter !== 'all') return allEntryDialogueKey
    const dialogues = new Set<string>()
    for (const entry of pageEntries) {
      for (const group of getDialogueGroups(entry.source)) dialogues.add(group.dialogue)
    }
    return [...dialogues].sort().join('\u0000')
  }, [allEntryDialogueKey, pageEntries, speakerFilter])

  useEffect(() => {
    let active = true
    void window.api.dialogue
      .allSpeakers()
      .then((speakers) => {
        if (active) setApiSpeakers(speakers)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    // When a speaker is selected, resolve metadata for every referenced dialogue
    // rather than only the visible page; otherwise a speaker that is not present
    // on page 1 could never produce any matches.
    const dialogues = metadataDialogueKey ? metadataDialogueKey.split('\u0000') : []
    if (dialogues.length === 0) {
      setDialogueNodeMetadata((prev) => (prev.size === 0 ? prev : new Map()))
      return () => {
        active = false
      }
    }
    if (speakerFilter !== 'all') {
      void window.api.dialogue.speakersBatch(dialogues, speakerFilter).then((payload) => {
        if (active) {
          setDialogueNodeMetadata(
            new Map(
              Object.entries(payload).map(([dialogue, nodes]) => [
                dialogue,
                new Map(Object.entries(nodes))
              ])
            )
          )
        }
      })
      return () => {
        active = false
      }
    }
    void Promise.all(
      dialogues.map(
        async (dialogue) => [dialogue, await loadDialogueNodeSpeakers(dialogue)] as const
      )
    ).then((results) => {
      if (active) setDialogueNodeMetadata(new Map(results))
    })
    return () => {
      active = false
    }
  }, [metadataDialogueKey, speakerFilter])

  // The editor keeps the current virtualized rows mounted while deferred filtering
  // catches up, then fades them slightly instead of collapsing the list.
  const listIsStale =
    search !== effectiveSearch ||
    translationSearch !== effectiveTranslationSearch ||
    dualSearchEnabled !== deferredDualSearchEnabled ||
    dualSearchExclude !== deferredDualSearchExclude ||
    exactMatch !== deferredExactMatch ||
    startsWith !== deferredStartsWith ||
    endsWith !== deferredEndsWith ||
    matchCase !== deferredMatchCase ||
    wholeWord !== deferredWholeWord ||
    allWords !== deferredAllWords ||
    searchField !== deferredSearchField ||
    filter !== deferredFilter

  const getVirtualEntryKey = useCallback(
    (index: number) => pageEntries[index]?.rowId ?? index,
    [pageEntries]
  )

  const useVirtualization = pageEntries.length > 250

  // For pages <= 250 rows we render real DOM nodes (so fast scrolling can never
  // outrun a virtualizer and flash blank), while progressively hydrating beyond
  // the first 20 rows over the next few animation frames so filter & page switches
  // respond immediately (~20ms) instead of mounting 250 heavy rows synchronously.
  const pageSignature = `${pageEntries.length}:${pageEntries[0]?.rowId ?? ''}:${pageEntries[pageEntries.length - 1]?.rowId ?? ''}:${viewMode}`
  const [hydratedBatch, setHydratedBatch] = useState<{ sig: string; count: number }>(() => ({
    sig: pageSignature,
    count: INITIAL_NON_VIRTUAL_ROWS
  }))
  const nonVirtualVisibleCount = useVirtualization
    ? pageEntries.length
    : hydratedBatch.sig === pageSignature
      ? Math.min(pageEntries.length, hydratedBatch.count)
      : Math.min(pageEntries.length, INITIAL_NON_VIRTUAL_ROWS)

  useEffect(() => {
    if (useVirtualization || nonVirtualVisibleCount >= pageEntries.length) return
    const raf = window.requestAnimationFrame(() => {
      startFilterTransition(() => {
        setHydratedBatch({
          sig: pageSignature,
          count: Math.min(pageEntries.length, nonVirtualVisibleCount + 60)
        })
      })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [useVirtualization, pageSignature, nonVirtualVisibleCount, pageEntries.length])

  useEffect(() => {
    sideParentRef.current?.scrollTo({ top: 0 })
    stackedParentRef.current?.scrollTo({ top: 0 })
  }, [deferredFilter, currentPage])

  const sideVirtualizer = useVirtualizer({
    count: useVirtualization && viewMode === 'side' ? pageEntries.length : 0,
    getScrollElement: () => sideParentRef.current,
    getItemKey: getVirtualEntryKey,
    estimateSize: () => (showTranslationSuggestions ? 190 : 124),
    overscan: 14,
    useAnimationFrameWithResizeObserver: true
  })

  const stackedVirtualizer = useVirtualizer({
    count: useVirtualization && viewMode === 'stacked' ? pageEntries.length : 0,
    getScrollElement: () => stackedParentRef.current,
    getItemKey: getVirtualEntryKey,
    estimateSize: () => (showTranslationSuggestions ? 300 : 210),
    overscan: 12,
    useAnimationFrameWithResizeObserver: true
  })

  const selectedEntries = useMemo(
    () => materializeSelectedEntries(session),
    [session.selection, session.entries]
  )
  const selectedFilterWarningEntries = useMemo(() => {
    if (deferredFilter === 'warnings') {
      return selectedEntries.filter((entry) => {
        if (isFilterWarningApproved(entry, 'danger')) return false
        const hasTagMismatch = hasLarianTagMismatch(entry.source, entry.target)
        const hasCapitalizationProblem = hasCapitalizationMismatch(entry)
        const hasEnglishResidue = getUntranslatedEnglishWords(entry).length > 0 && !isEnglishResidueApproved(entry)
        if (deferredWarningSubfilter === 'english-residue') return hasEnglishResidue
        if (deferredWarningSubfilter === 'tag-mismatch') return hasTagMismatch
        if (deferredWarningSubfilter === 'capitalization') return hasCapitalizationProblem
        return hasTagMismatch || hasCapitalizationProblem || hasEnglishResidue
      })
    }
    if (deferredFilter === 'quote-mismatch') {
      return selectedEntries.filter((entry) =>
        hasQuoteStyleMismatch(entry.source, entry.target) &&
        !isFilterWarningApproved(entry, 'quote-mismatch')
      )
    }
    return []
  }, [selectedEntries, deferredFilter, deferredWarningSubfilter, approvedEnglishResidueVersion])
  const selectedStats = useMemo(() => {
    if (session.selection.kind === 'explicit' && session.selection.uids.size === 0) {
      return { selectedStrings: 0, selectedCharacters: 0 }
    }
    return {
      selectedStrings: selectedEntries.length,
      selectedCharacters: selectedEntries.reduce((sum, e) => sum + e.source.length, 0)
    }
  }, [selectedEntries, session.selection])

  const applyBulkReviewStatus = (status: ReviewStatus) => {
    const selectedEntries = materializeSelectedEntries(session)
    for (const entry of selectedEntries) session.setReviewStatus(entry.rowId, status)
  }

  const approveSelectedFilterWarnings = () => {
    if (deferredFilter !== 'warnings' && deferredFilter !== 'quote-mismatch') return
    approveFilterWarnings(
      selectedFilterWarningEntries,
      deferredFilter === 'warnings' ? 'danger' : 'quote-mismatch'
    )
    setApprovedEnglishResidueVersion((version) => version + 1)
  }

  const allPageSelected =
    pageEntries.length > 0 && pageEntries.every((entry) => isSelected(entry.rowId))

  const toggleFindReplace = useCallback(() => {
    setReplaceOpen((open) => !open)
    window.setTimeout(() => searchInputRef.current?.focus(), 0)
  }, [])

  useEffect(() => {
    const handleFindShortcut = (event: KeyboardEvent) => {
      if (!window.location.hash.startsWith('#/translate')) return
      if ((!event.ctrlKey && !event.metaKey) || event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      toggleFindReplace()
      searchInputRef.current?.select()
    }

    const handleToggleFindReplace = () => {
      if (!window.location.hash.startsWith('#/translate')) return
      toggleFindReplace()
    }

    window.addEventListener('keydown', handleFindShortcut)
    window.addEventListener('polyhedron:toggle-find-replace', handleToggleFindReplace)
    return () => {
      window.removeEventListener('keydown', handleFindShortcut)
      window.removeEventListener('polyhedron:toggle-find-replace', handleToggleFindReplace)
    }
  }, [toggleFindReplace])

  const replaceMatches = (all: boolean) => {
    const find = replaceFind
    if (!find) return
    setReplacementSelection(null)
    let changed = 0
    let done = false
    const changes: ReplaceChange[] = []
    // Single replacement follows the currently visible page; Replace All uses
    // the complete filtered result set, while never touching the English source.
    const replacementEntries = all ? filteredEntries : pageEntries
    for (const entry of replacementEntries) {
      const target = replaceLiteral(entry.target, find, replaceWith, all)
      if (target !== entry.target) {
        changes.push({
          rowId: entry.rowId,
          variant: 'default',
          before: entry.target,
          after: target
        })
        updateEntryTarget(entry, target)
        changed += 1
        if (!all) {
          done = true
          break
        }
      }
      if (entry.genderTargets) {
        for (const variant of ['female', 'neutral'] as const) {
          const previous = entry.genderTargets[variant] ?? ''
          const next = replaceLiteral(previous, find, replaceWith, all)
          if (next !== previous) {
            changes.push({ rowId: entry.rowId, variant, before: previous, after: next })
            session.updateGenderVariant(entry.rowId, variant, next)
            onEntryManualEdit(entry.rowId)
            changed += 1
            if (!all) {
              done = true
              break
            }
          }
        }
      }
      if (done) break
    }
    if (changed > 0) {
      if (!all) {
        const change = changes[0]
        const start = change.before.toLocaleLowerCase().indexOf(find.toLocaleLowerCase())
        markSticky(change.rowId)
        setGenderVariants(previous => ({ ...previous, [change.rowId]: change.variant }))
        setReplacementSelection({ ...change, start, end: start + replaceWith.length })
      }
      setReplaceUndo((history) => [...history, changes])
      setReplaceRedo([])
      toast.success(
        `${all ? 'Replaced in' : 'Replaced'} ${changed} ${changed === 1 ? 'translation' : 'translations'}`
      )
    } else toast.info('No matching text found in translations')
  }

  useEffect(() => {
    if (!replacementSelection) return
    const index = filteredEntries.findIndex(entry => entry.rowId === replacementSelection.rowId)
    if (index < 0) return
    const page = Math.floor(index / pageSize) + 1
    if (page !== currentPage) {
      setCurrentPage(page)
      return
    }
    const pageIndex = index % pageSize
    if (useVirtualization) {
      const virtualizer = viewMode === 'side' ? sideVirtualizer : stackedVirtualizer
      virtualizer.scrollToIndex(pageIndex, { align: 'auto' })
    } else {
      if (pageIndex >= nonVirtualVisibleCount) {
        setHydratedBatch({ sig: pageSignature, count: pageEntries.length })
        return
      }
      const container = viewMode === 'side' ? sideParentRef.current : stackedParentRef.current
      container
        ?.querySelector<HTMLElement>(`[data-index="${pageIndex}"]`)
        ?.scrollIntoView({ block: 'nearest' })
    }
    let frame = 0
    let attempts = 0
    const selectReplacement = () => {
      const textarea = textareaRefs.current.get(replacementSelection.rowId)
      // The controlled editor's draft and virtualized row may settle a frame later.
      if (!textarea || textarea.value !== replacementSelection.after) {
        if (++attempts < 30) frame = requestAnimationFrame(selectReplacement)
        return
      }
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(replacementSelection.start, replacementSelection.end)
      setReplacementSelection(null)
    }
    frame = requestAnimationFrame(selectReplacement)
    return () => cancelAnimationFrame(frame)
  }, [replacementSelection, filteredEntries, currentPage, pageSize, viewMode, sideVirtualizer, stackedVirtualizer, useVirtualization, nonVirtualVisibleCount, pageSignature, pageEntries.length])

  const applyReplaceChanges = (changes: ReplaceChange[], useAfter: boolean) => {
    setReplacementSelection(null)
    for (const change of changes) {
      const value = useAfter ? change.after : change.before
      if (change.variant === 'default') {
        onEntryChange(change.rowId, value)
        onEntryManualEdit(change.rowId)
      } else {
        session.updateGenderVariant(change.rowId, change.variant, value)
        onEntryManualEdit(change.rowId)
      }
    }
  }

  const undoReplace = () => {
    const changes = replaceUndo.at(-1)
    if (!changes) return
    applyReplaceChanges(changes, false)
    setReplaceUndo((history) => history.slice(0, -1))
    setReplaceRedo((history) => [...history, changes])
  }

  const redoReplace = () => {
    const changes = replaceRedo.at(-1)
    if (!changes) return
    applyReplaceChanges(changes, true)
    setReplaceRedo((history) => history.slice(0, -1))
    setReplaceUndo((history) => [...history, changes])
  }

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      session.selectRows(pageEntries.map((entry) => entry.rowId))
    } else {
      clearSelection()
    }
  }

  const focusEntry = (rowId: string) => {
    textareaRefs.current.get(rowId)?.focus()
  }

  const [copiedUid, setCopiedUid] = useState<string | null>(null)
  const copiedUidTimerRef = useRef<number | null>(null)
  const handleCopyUid = (event: React.MouseEvent, uid: string) => {
    event.stopPropagation()
    if (!uid) return
    void navigator.clipboard.writeText(uid)
    setCopiedUid(uid)
    if (copiedUidTimerRef.current !== null) window.clearTimeout(copiedUidTimerRef.current)
    copiedUidTimerRef.current = window.setTimeout(
      () => setCopiedUid((current) => (current === uid ? null : current)),
      1400
    )
  }

  const [copiedSourceKey, setCopiedSourceKey] = useState<string | null>(null)
  const copiedSourceTimerRef = useRef<number | null>(null)
  const handleCopySource = async (event: React.MouseEvent, source: string, key?: string) => {
    event.stopPropagation()
    try {
      await navigator.clipboard.writeText(source)
      const feedbackKey = key ?? source
      setCopiedSourceKey(feedbackKey)
      if (copiedSourceTimerRef.current !== null) window.clearTimeout(copiedSourceTimerRef.current)
      copiedSourceTimerRef.current = window.setTimeout(
        () => setCopiedSourceKey((current) => (current === feedbackKey ? null : current)),
        1400
      )
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const handleContentIdClick = () => setShowId(value => !value)

  const updateEntryTarget = (entry: TranslationSessionEntry, value: string) => {
    if (value !== entry.target) {
      onEntryChange(entry.rowId, value)
      // A user edit in Translate must always override a dictionary suggestion.
      // Previously dictionary-backed rows kept their matchType, so a later reload
      // could apply the old dictionary value over the user's translation.
      onEntryManualEdit(entry.rowId)
    }
  }

  const markSticky = (rowId: string) => {
    setStickyRowIds((prev) => {
      if (prev.has(rowId)) return prev
      const next = new Set(prev)
      next.add(rowId)
      return next
    })
  }

  const selectedGenderVariant = (entry: TranslationSessionEntry): GenderVariant =>
    genderVariants[entry.rowId] ?? entry.genderVariant ?? 'default'

  const genderValue = (entry: TranslationSessionEntry): string => {
    const variant = selectedGenderVariant(entry)
    return variant === 'default' || entry.genderVariant === variant
      ? entry.target
      : (entry.genderTargets?.[variant] ?? '')
  }

  const updateGenderValue = (entry: TranslationSessionEntry, value: string) => {
    const variant = selectedGenderVariant(entry)
    if (variant === 'default' || entry.genderVariant === variant) updateEntryTarget(entry, value)
    else if (value !== (entry.genderTargets?.[variant] ?? '')) {
      session.updateGenderVariant(entry.rowId, variant, value)
      onEntryManualEdit(entry.rowId)
    }
  }

  const applyNextSourceTag = (entry: TranslationSessionEntry) => {
    const textarea = textareaRefs.current.get(entry.rowId)
    const selection = tagSelections.current.get(entry.rowId)
    if (!textarea || !selection) return

    const value = genderValue(entry)
    const tags = extractLarianTags(entry.source)
    let tagIndex = tagProgress.current.get(entry.rowId) ?? 0
    if (tagIndex > 0 && extractLarianTags(value).length === 0) {
      tagIndex = 0
      tagProgress.current.delete(entry.rowId)
    }
    const tag = tags[tagIndex]
    if (!tag) return

    const wrapped = wrapSelectionWithTag(value, selection, tag)
    if (!wrapped) return

    const variant = selectedGenderVariant(entry)
    if (variant === 'default' || entry.genderVariant === variant)
      updateEntryTarget(entry, wrapped.value)
    else {
      session.updateGenderVariant(entry.rowId, variant, wrapped.value)
      onEntryManualEdit(entry.rowId)
    }
    tagProgress.current.set(entry.rowId, tagIndex + 1)

    window.requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(wrapped.cursor, wrapped.cursor)
    })
  }

  const reviewStatus = (entry: TranslationSessionEntry): ReviewStatus =>
    !entry.target.trim() ? 'untranslated' : (entry.reviewStatus ?? 'needs-review')

  const renderReviewStatusControls = (entry: TranslationSessionEntry, selected?: ReviewStatus) => {
    const status = reviewStatus(entry)
    const options: Array<{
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
    return (
      <div className="contents">
        {options.filter(option => !selected || option.value === selected).map((option) => {
          const Icon = option.icon
          const isActive = status === option.value
          return (
            <TranslateActionTooltipButton
              key={option.value}
              tooltip={option.title}
              onClick={(event) => {
                event.stopPropagation()
                setReviewStatus(entry.rowId, option.value)
              }}
              className={cn(
                'translate-status-btn inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 transition-colors',
                isActive ? option.active : option.idle
              )}
            >
              <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
            </TranslateActionTooltipButton>
          )
        })}
      </div>
    )
  }

  const renderGenderControls = (entry: TranslationSessionEntry, selected?: GenderVariant) => {
    const variant = selectedGenderVariant(entry)
    const labels: Record<GenderVariant, string> = {
      default: 'Default',
      female: 'Female',
      neutral: 'Neutral'
    }
    return (
      <div className="contents">
        {(['default', 'female', 'neutral'] as GenderVariant[]).filter(item => !selected || item === selected).map((item) => {
          const value =
            item === 'default' || entry.genderVariant === item
              ? entry.target
              : (entry.genderTargets?.[item] ?? '')
          const isSelected = variant === item
          const hasValue = value.trim().length > 0
          return (
            <button
              key={item}
              type="button"
              onClick={() =>
                setGenderVariants((previous) => ({ ...previous, [entry.rowId]: item }))
              }
              className={cn(
                'translate-gender-btn inline-flex h-[22px] cursor-pointer items-center gap-1.5 rounded-full border-0 px-2.5 text-[10.5px] font-medium transition-colors',
                isSelected
                  ? 'bg-[var(--poly-surface-elevated,#24242b)] text-[var(--poly-fg,#f1f1f1)]'
                  : 'bg-transparent text-[#6f717c] hover:text-[var(--poly-fg-soft,#d4d4d8)]'
              )}
            >
              {hasValue && (
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    isSelected ? 'bg-emerald-400' : 'bg-emerald-400/55'
                  )}
                />
              )}
              {labels[item]}
            </button>
          )
        })}
      </div>
    )
  }

  // Per-row translation helpers use whichever AI provider is active in Settings.
  const activeAiProviderId = isAiProvider(config['ai_provider']) ? config['ai_provider'] : 'gemini'
  const askAiTooltip = `Ask ${getProviderMeta(activeAiProviderId).short}`
  const renderAiButton = (entry: TranslationSessionEntry) => (
      <TranslateActionTooltipButton
        tooltip={askAiTooltip}
        onClick={(event) => {
          event.stopPropagation()
          openAiTranslateModal(entry)
        }}
        className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
      >
        <Sparkles size={13.5} strokeWidth={1.75} />
      </TranslateActionTooltipButton>
  )

  const renderSimilarityButton = (entry: TranslationSessionEntry) => (
      <TranslateActionTooltipButton
        tooltip="Show similarity examples"
        onClick={(event) => {
          event.stopPropagation()
          openSimilarityExamplesModal(entry)
        }}
        className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
      >
        <BookOpen size={13.5} strokeWidth={1.75} />
      </TranslateActionTooltipButton>
  )

  const renderReviewButton = (entry: TranslationSessionEntry) => (
    <TranslateActionTooltipButton
      tooltip={entry.needsReview && deferredFilter === 'needs-review' && entry.needsReviewReason?.trim()
        ? entry.needsReviewReason
        : t('grid.needsReviewToggle', { ns: 'translate' })}
      tooltipClassName={entry.needsReview && deferredFilter === 'needs-review' && entry.needsReviewReason?.trim()
        ? 'max-w-80 whitespace-normal text-left'
        : undefined}
      onClick={(event) => {
        event.stopPropagation()
        openNeedsReviewModal(entry)
      }}
      className={cn(
        'translate-row-ghost-btn inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors',
        entry.needsReview
          ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/22'
          : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-rose-300'
      )}
    >
      <Flag size={13} strokeWidth={1.75} />
    </TranslateActionTooltipButton>
  )

  const renderHistoryButton = (entry: TranslationSessionEntry) => (
    <TranslateActionTooltipButton
      tooltip="String History"
      onClick={(event) => {
        event.stopPropagation()
        openTranslationHistoryModal(entry)
      }}
      className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
    >
      <History size={13} strokeWidth={1.75} />
    </TranslateActionTooltipButton>
  )

  const renderApplyTagButton = (entry: TranslationSessionEntry) => extractLarianTags(entry.source).length > 0 ? (
    <TranslateActionTooltipButton
      tooltip="Apply next source tag"
      onClick={(event) => {
        event.stopPropagation()
        applyNextSourceTag(entry)
      }}
      className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
    >
      <Code2 size={13.5} strokeWidth={1.75} />
    </TranslateActionTooltipButton>
  ) : null

  const renderRowToolbar = (entry: TranslationSessionEntry) => {
    const renderers: Record<RowToolbarItemId, React.ReactNode> = {
      'reveal-in-translate': null,
      'gender-default': renderGenderControls(entry, 'default'),
      'gender-female': renderGenderControls(entry, 'female'),
      'gender-neutral': renderGenderControls(entry, 'neutral'),
      ai: renderAiButton(entry),
      similarity: renderSimilarityButton(entry),
      history: renderHistoryButton(entry),
      'apply-tag': renderApplyTagButton(entry),
      'review-note': renderReviewButton(entry),
      notes: <NotesButton
        scope={`translate:${session.modName || 'current'}:${session.sourceLang}:${session.targetLang}`}
        entryKey={entry.uid || entry.rowId}
        entryLabel={entry.source}
        legacyScopes={[`translate:${session.storedPath ?? session.inputPath ?? session.modName}:${session.sourceLang}:${session.targetLang}`]}
      />,
      'status-untranslated': renderReviewStatusControls(entry, 'untranslated'),
      'status-not-verified': renderReviewStatusControls(entry, 'not-verified'),
      'status-needs-review': renderReviewStatusControls(entry, 'needs-review'),
      'status-verified': renderReviewStatusControls(entry, 'verified')
    }
    const section = (id: RowToolbarItemId): 'gender' | 'statuses' | 'actions' => id.startsWith('gender-')
      ? 'gender'
      : id.startsWith('status-')
        ? 'statuses'
        : 'actions'
    const rows = toolbarCustomization.row.order
      .filter(id => !toolbarCustomization.row.hidden.includes(id))
      .map(id => ({ id, section: section(id), content: renderers[id] }))
      .filter(item => item.content !== null)

    const groups: Array<{
      key: string
      section: 'gender' | 'statuses' | 'actions'
      items: typeof rows
    }> = []
    for (const item of rows) {
      const prev = groups[groups.length - 1]
      if (prev && prev.section === item.section) {
        prev.items.push(item)
      } else {
        groups.push({ key: `${entry.rowId}-${item.section}-${item.id}`, section: item.section, items: [item] })
      }
    }

    return groups.map((group, groupIndex) => {
      if (group.section === 'gender') {
        return (
          <div
            key={group.key}
            className="translate-gender-group inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5"
          >
            {group.items.map((item) => (
              <span key={`${entry.rowId}-${item.id}`} className="contents">
                {item.content}
              </span>
            ))}
          </div>
        )
      }
      if (group.section === 'statuses') {
        const isLastGroup = groupIndex === groups.length - 1
        return (
          <div
            key={group.key}
            className={cn(
              'translate-status-group inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5',
              isLastGroup && 'ml-auto'
            )}
          >
            {group.items.map((item) => (
              <span key={`${entry.rowId}-${item.id}`} className="contents">
                {item.content}
              </span>
            ))}
          </div>
        )
      }
      return (
        <div key={group.key} className="inline-flex items-center gap-0.5">
          {group.items.map((item) => (
            <span key={`${entry.rowId}-${item.id}`} className="contents">
              {item.content}
            </span>
          ))}
        </div>
      )
    })
  }

  const aiModal = (
    <RowHelperModalsHost
      sourceLang={sourceLang}
      targetLang={targetLang}
      onApplyAi={(entry, result) => {
        updateEntryTarget(entry, result)
        setReviewStatus(entry.rowId, 'not-verified')
        markSticky(entry.rowId)
      }}
    />
  )
  const similarityModal = null
  const historyModal = <TranslationHistoryModalHost />

  const needsReviewModal = <NeedsReviewModalHost />

  const dialogueEntries = useMemo(() => {
    if (!dialogueKey) return []
    return entries.filter((entry) =>
      getDialogueGroups(entry.source).some(
        (group) => group.file === dialogueKey.file && group.dialogue === dialogueKey.dialogue
      )
    )
  }, [dialogueKey, entries])

  const dialogueNodes = useMemo(
    () => (dialogueKey ? getDialogueNodes(dialogueKey.dialogue) : []),
    [dialogueKey]
  )

  const openDialogueForEntry = (entry: TranslationSessionEntry) => {
    const group = getDialogueGroups(entry.source)[0]
    if (!group) return
    navigate('/dialogues', {
      state: {
        category: group.category,
        file: group.file,
        dialogue: group.dialogue,
        node: group.node,
        source: entry.source,
        uid: entry.uid
      }
    })
  }

  const openSpellForLink = (link: SpellCrossLink) => {
    navigate('/spells', {
      state: {
        openSpell: {
          kind: link.kind,
          spellId: link.spellId,
          detailTab: link.detailTab
        }
      }
    })
  }

  const openGameDataForLink = (link: GameDataCrossLink, uid?: string) => {
    navigate('/game-data', {
      state: {
        openGameData: {
          category: link.category,
          entryName: link.entryName,
          uid
        }
      }
    })
  }

  const updateDialogueTarget = (entry: TranslationSessionEntry, value: string) => {
    for (const sibling of dialogueEntries) {
      if (sibling.source === entry.source) updateEntryTarget(sibling, value)
    }
  }

  const selectOnlineGraphTab = () => {
    const webview = liveGraphWebviewRef.current as unknown as {
      executeJavaScript?: (code: string) => Promise<unknown>
      setZoomFactor?: (factor: number) => Promise<void>
    } | null
    try {
      const resetZoom = webview?.setZoomFactor?.(1)
      void resetZoom?.catch(() => undefined)
    } catch {
      // The embedded page can still be used if native page zoom is unavailable.
    }
    void webview?.executeJavaScript?.(`
      (() => {
        const candidates = [...document.querySelectorAll('button, a, [role="tab"]')]
        const graph = candidates.find((element) => element.textContent?.trim().toLowerCase() === 'graph')
        if (graph instanceof HTMLElement) graph.click()
      })()
    `)
  }

  const collectOnlineNodeMeta = async () => {
    const webview = liveGraphWebviewRef.current as unknown as {
      executeJavaScript?: (code: string) => Promise<unknown>
    } | null
    const result = await webview?.executeJavaScript?.(`
      (() => {
        const kinds = new Set(['Question', 'Answer', 'Cinematic', 'Technical'])
        const output = []
        const getId = (element) => {
          const ownId = element.getAttribute('data-node-id') || element.getAttribute('data-uuid') || element.getAttribute('data-id') || element.id
          if (ownId && /^[0-9a-f-]{36}$/i.test(ownId)) return ownId
          const link = element.closest('a[href*="#"]')
          const fragment = link?.getAttribute('href')?.split('#').pop()
          return fragment && /^[0-9a-f-]{36}$/i.test(fragment) ? fragment : null
        }
        for (const element of document.querySelectorAll('body *')) {
          const labels = [...element.querySelectorAll('*')]
            .map((child) => child.textContent?.trim() ?? '')
            .filter((text) => text.length < 80)
          const kind = labels.find((text) => kinds.has(text))
          if (!kind) continue
          const owner = element.closest('[data-node-id], [data-uuid], [data-id], [id], .node, [class*="node"]') || element
          const nodeId = getId(owner) || getId(element)
          if (!nodeId) continue
          const speakerText = labels.find((text) => /^Speakers*:/i.test(text))
          output.push({ nodeId, kind, speaker: speakerText ? speakerText.replace(/^Speakers*:s*/i, '').trim() : null })
        }
        return output
      })()
    `)
    if (!Array.isArray(result)) return
    const next: Record<string, OnlineNodeMeta> = {}
    for (const item of result as Array<{ nodeId?: unknown; kind?: unknown; speaker?: unknown }>) {
      if (
        !item.nodeId ||
        !['Question', 'Answer', 'Cinematic', 'Technical'].includes(String(item.kind))
      )
        continue
      next[String(item.nodeId)] = {
        kind: String(item.kind) as OnlineNodeMeta['kind'],
        speaker: typeof item.speaker === 'string' && item.speaker ? item.speaker : null
      }
    }
    setOnlineNodeMeta(next)
  }

  const focusOnlineNode = (nodeId: string, source: string) => {
    setShowLiveGraph(true)
    if (!liveGraphWebviewRef.current) {
      window.setTimeout(() => focusOnlineNode(nodeId, source), 250)
      return
    }
    const webview = liveGraphWebviewRef.current as unknown as {
      executeJavaScript?: (code: string) => Promise<unknown>
    } | null
    const serializedNode = JSON.stringify(nodeId)
    const serializedSource = JSON.stringify(source.replace(/<[^>]*>/g, '').trim())
    const execution = webview?.executeJavaScript?.(`
      (() => {
        const nodeId = ${serializedNode}
        const source = ${serializedSource}
        const wanted = source.replace(/<[^>]*>/g, '').replace(/s+/g, ' ').trim().toLowerCase()
        const findTarget = () => {
          let target = document.getElementById(nodeId)
          if (!target) target = document.querySelector('[data-node-id="' + nodeId + '"], [data-uuid="' + nodeId + '"], [data-id="' + nodeId + '"]')
          if (!target) target = document.querySelector('a[href$="#' + nodeId + '"], a[href*="#' + nodeId + '"]')
          if (!target && wanted) {
            const candidates = [...document.querySelectorAll('.react-flow__node, [data-node-id], [data-uuid], [data-id], a, button, [role="button"], [role="treeitem"], li, tr, td, text, p, div')]
            target = candidates
              .map((element) => ({ element, text: (element.textContent ?? '').replace(/s+/g, ' ').trim().toLowerCase() }))
              .filter(({ text }) => text.includes(wanted))
              .sort((a, b) => a.text.length - b.text.length)[0]?.element ?? null
          }
          return target
        }
        let cameraReset = false
        const resetCamera = () => {
          const fitView = document.querySelector('.react-flow__controls-fitview, [aria-label*="fit" i], [title*="fit" i]')
          if (fitView instanceof HTMLElement) {
            fitView.click()
            return
          }
          const pane = document.querySelector('.react-flow__pane, .react-flow__renderer, .react-flow__viewport')
          if (pane instanceof HTMLElement || pane instanceof SVGElement) {
            for (let index = 0; index < 5; index += 1) {
              pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 500, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }))
            }
          }
        }
        const tryFind = (attempts) => {
          const target = findTarget()
          if (!target) {
            if (attempts > 0) window.setTimeout(() => tryFind(attempts - 1), 350)
            return false
          }
          if (!cameraReset) {
            cameraReset = true
            resetCamera()
            window.setTimeout(() => tryFind(8), 250)
            return true
          }
          const highlight = target.closest('[data-node], .node, [role="treeitem"], li, tr, section, article') ?? target
          highlight.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
          const targetRect = target.getBoundingClientRect()
          const centerX = targetRect.left + targetRect.width / 2
          const centerY = targetRect.top + targetRect.height / 2
          const graphSurface = document.querySelector('.react-flow__pane, .react-flow__renderer, .react-flow__viewport') ?? target.closest('svg, canvas') ?? target
          if (graphSurface instanceof HTMLElement || graphSurface instanceof SVGElement) {
            for (let index = 0; index < 6; index += 1) {
              graphSurface.dispatchEvent(new WheelEvent('wheel', {
                bubbles: true,
                cancelable: true,
                deltaY: -420,
                clientX: centerX,
                clientY: centerY
              }))
            }
          }
          highlight.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
          const oldOutline = highlight.style.outline
          const oldBackground = highlight.style.backgroundColor
          highlight.style.outline = '3px solid #22d3ee'
          highlight.style.backgroundColor = 'rgba(34, 211, 238, 0.18)'
          window.setTimeout(() => {
            highlight.style.outline = oldOutline
            highlight.style.backgroundColor = oldBackground
          }, 2200)
          return true
        }
        return tryFind(8)
      })()
    `)
    void execution?.catch(() => undefined)
  }

  useEffect(() => {
    const webview = liveGraphWebviewRef.current
    if (!webview || !showLiveGraph || !dialogueKey) return
    const handleLoaded = () => {
      void collectOnlineNodeMeta().finally(() => selectOnlineGraphTab())
    }
    webview.addEventListener('did-finish-load', handleLoaded)
    const retry = window.setTimeout(handleLoaded, 900)
    return () => {
      window.clearTimeout(retry)
      webview.removeEventListener('did-finish-load', handleLoaded)
    }
  }, [dialogueKey, showLiveGraph])

  const dialogueModal = dialogueKey && (
    <div
      className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div role="dialog" aria-modal="true" aria-label="Dialogue graph" className="app-modal-panel flex h-[88vh] max-h-[920px] w-full max-w-[1500px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong)] bg-[var(--poly-bg)] shadow-[0_24px_80px_rgba(0,0,0,0.68)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--poly-border)] px-5 py-3.5">
          <GitBranch size={16} className="shrink-0 text-[var(--poly-muted)]" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--poly-fg)]">
              {dialogueKey.dialogue}
            </div>
            <div className="truncate font-mono text-[11px] text-[var(--poly-muted)]">
              {dialogueKey.file}
            </div>
          </div>
          <span className="rounded-full border border-[var(--poly-border)] bg-[var(--poly-surface)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--poly-muted)]">
            {dialogueEntries.length} strings
          </span>
          <button
            type="button"
            className="inline-flex h-8 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:bg-[var(--poly-surface-elevated)] hover:text-[var(--poly-fg)]"
            onClick={() => setShowLiveGraph((visible) => !visible)}
          >
            {showLiveGraph ? 'Local graph' : 'Live graph'}
          </button>
          <a
            href={`https://bg3.game-script.com/files/${encodeURIComponent(dialogueKey.dialogue)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center rounded-full border border-[var(--poly-border)] bg-transparent px-3 text-[12px] font-medium text-[var(--poly-muted)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
          >
            Open online
          </a>
          <button
            type="button"
            className="inline-flex h-8 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-3 text-[12px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)]"
            onClick={() => {
              setDialogueScope(dialogueKey)
              setDialogueKey(null)
            }}
          >
            Show in strings
          </button>
          <button
            type="button"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--poly-muted)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
            aria-label="Close"
            onClick={() => setDialogueKey(null)}
          >
            <X size={16} />
          </button>
        </div>
        <div
          className={cn(
            'grid min-h-0 flex-1',
            showLiveGraph ? 'grid-cols-1 gap-3 p-3 xl:grid-cols-2' : 'grid-cols-1'
          )}
        >
          {showLiveGraph && (
            <div className="min-h-0 overflow-hidden rounded-lg border border-[#1f2329] bg-[#0c0d0f]">
              <StyledWebview
                ref={liveGraphWebviewRef}
                title="BG3 dialogue graph"
                src={`https://bg3.game-script.com/files/${encodeURIComponent(dialogueKey.dialogue)}`}
                allowpopups
                className="h-full min-h-0 w-full border-0 bg-white"
              />
            </div>
          )}
          <div className="polyhedron-scroll min-h-0 overflow-y-auto p-3">
            {dialogueChoices.length > 1 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1f2329] bg-[#131518] p-2">
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-600">
                  Related dialogues
                </span>
                {dialogueChoices.map((choice) => (
                  <button
                    key={`${choice.file}:${choice.dialogue}`}
                    type="button"
                    onClick={() => setDialogueKey(choice)}
                    className={cn(
                      'cursor-pointer rounded px-2 py-1 font-mono text-[10px] transition-colors',
                      choice.dialogue === dialogueKey.dialogue
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-[#0c0d0f] text-neutral-500 hover:text-neutral-200'
                    )}
                  >
                    {choice.dialogue}
                  </button>
                ))}
              </div>
            )}
            <div className="space-y-3">
              {dialogueNodes.map((node, index) => {
                const nodeEntries = dialogueEntries.filter((entry) =>
                  getDialogueGroups(entry.source).some(
                    (group) =>
                      group.file === dialogueKey.file &&
                      group.dialogue === dialogueKey.dialogue &&
                      group.node === node.node
                  )
                )
                const uniqueNodeEntries = [
                  ...new Map(nodeEntries.map((entry) => [entry.source, entry])).values()
                ]
                const representativeSource = uniqueNodeEntries[0]?.source ?? ''
                const nodeKind = uniqueNodeEntries.some(
                  (entry) => getDialogueKind(entry.source, node) === 'Question'
                )
                  ? 'Question'
                  : uniqueNodeEntries.some(
                        (entry) => getDialogueKind(entry.source, node) === 'Cinematic'
                      )
                    ? 'Cinematic'
                    : uniqueNodeEntries.some(
                          (entry) => getDialogueKind(entry.source, node) === 'Answer'
                        )
                      ? 'Answer'
                      : getDialogueKind(representativeSource, node)
                const nodeSpeaker =
                  uniqueNodeEntries
                    .map((entry) => getDialogueSpeaker(entry.source, node))
                    .find(Boolean) ?? null
                const onlineMeta = onlineNodeMeta[node.node]
                const representativeHasText = Boolean(representativeSource.trim())
                const trustedOnlineMeta =
                  onlineMeta &&
                  (!representativeHasText ||
                    (onlineMeta.kind !== 'Cinematic' && onlineMeta.kind !== 'Technical'))
                    ? onlineMeta
                    : undefined
                const resolvedNodeKind = trustedOnlineMeta?.kind ?? nodeKind
                const resolvedNodeSpeaker = trustedOnlineMeta?.speaker ?? nodeSpeaker
                return (
                  <div
                    id={`dialogue-node-${node.node}`}
                    key={node.node}
                    className={cn(
                      'rounded-lg border bg-[#131518] p-3',
                      getSpeakerBorderClass(resolvedNodeSpeaker),
                      resolvedNodeKind === 'Question'
                        ? 'shadow-[inset_3px_0_0_rgba(96,165,250,0.7)]'
                        : resolvedNodeKind === 'Answer'
                          ? 'shadow-[inset_3px_0_0_rgba(74,222,128,0.7)]'
                          : resolvedNodeKind === 'Cinematic'
                            ? 'shadow-[inset_3px_0_0_rgba(192,132,252,0.7)]'
                            : 'shadow-[inset_3px_0_0_rgba(75,85,99,0.9)]'
                    )}
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-neutral-500">
                      <span className="text-cyan-300">Node {index + 1}</span>
                      <span>{node.node}</span>
                      {node.next.length > 0 && (
                        <span className="flex flex-wrap items-center gap-1 text-neutral-600">
                          →
                          {node.next.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() =>
                                document
                                  .getElementById(`dialogue-node-${id}`)
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                              }
                              className="cursor-pointer rounded bg-cyan-500/10 px-1.5 py-0.5 text-cyan-300 hover:bg-cyan-500/20"
                            >
                              {id.slice(0, 8)}
                            </button>
                          ))}
                        </span>
                      )}
                    </div>
                    {node.details.length > 0 && (
                      <div className="mb-2 space-y-1 rounded border border-[#1f2329] bg-[#0c0d0f] px-2 py-1.5 font-mono text-[10px] leading-4 text-neutral-500">
                        {node.details.map((detail, detailIndex) => (
                          <div key={`${node.node}:detail:${detailIndex}`}>{detail}</div>
                        ))}
                      </div>
                    )}
                    {nodeEntries.length === 0 ? (
                      <div className="text-xs italic text-neutral-600">
                        No matching localization string
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {uniqueNodeEntries.map((entry) => (
                          <div
                            key={entry.rowId}
                            className="grid grid-cols-1 gap-3 p-2 md:grid-cols-2"
                          >
                            <div>
                              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                                    (trustedOnlineMeta?.kind ??
                                      getDialogueKind(entry.source, node)) === 'Question'
                                      ? 'border-blue-400/30 bg-blue-500/15 text-blue-300'
                                      : (trustedOnlineMeta?.kind ??
                                            getDialogueKind(entry.source, node)) === 'Cinematic'
                                        ? 'border-purple-400/30 bg-purple-500/15 text-purple-300'
                                        : (trustedOnlineMeta?.kind ??
                                              getDialogueKind(entry.source, node)) === 'Technical'
                                          ? 'border-neutral-700 bg-neutral-800 text-neutral-400'
                                          : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                                  )}
                                >
                                  {trustedOnlineMeta?.kind ?? getDialogueKind(entry.source, node)}
                                </span>
                                {(trustedOnlineMeta?.speaker ??
                                  getDialogueSpeaker(entry.source, node)) && (
                                  <span className="inline-flex rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                                    Speaker:{' '}
                                    {trustedOnlineMeta?.speaker ??
                                      getDialogueSpeaker(entry.source, node)}
                                  </span>
                                )}
                              </div>
                              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-600">
                                Source
                                <TranslateActionTooltipButton
                                  tooltip={copiedSourceKey === `dlg:${entry.rowId}` ? 'Copied!' : 'Copy source'}
                                  onClick={(event) => handleCopySource(event, entry.source, `dlg:${entry.rowId}`)}
                                  className={cn(
                                    'translate-row-ghost-btn inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-colors',
                                    copiedSourceKey === `dlg:${entry.rowId}`
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'text-[#838592] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                                  )}
                                >
                                  {copiedSourceKey === `dlg:${entry.rowId}` ? <Check size={11} strokeWidth={2.4} /> : <Copy size={11} />}
                                </TranslateActionTooltipButton>
                              </div>
                              <div className="text-xs leading-5 text-neutral-200">
                                {entry.source}
                              </div>
                              <button
                                type="button"
                                onClick={() => focusOnlineNode(node.node, entry.source)}
                                className="mt-1.5 inline-flex h-6 cursor-pointer items-center rounded border border-cyan-500/20 bg-cyan-500/8 px-2 text-[10px] font-medium text-cyan-300 transition-colors hover:bg-cyan-500/15"
                              >
                                Show in graph
                              </button>
                            </div>
                            <div>
                              <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-500/70">
                                Translation
                              </div>
                              <textarea
                                defaultValue={entry.target}
                                onBlur={(event) =>
                                  updateDialogueTarget(entry, event.currentTarget.value)
                                }
                                placeholder="Translate here..."
                                rows={2}
                                className="min-h-14 w-full resize-y rounded border border-[#2a2f37] bg-[#0c0d0f] px-2 py-1.5 text-xs leading-5 text-amber-200 outline-none transition-colors focus:border-amber-500/60"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  void dialogueModal

  const handleEnterKey = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
    entry: TranslationSessionEntry
  ) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()

    const value = event.currentTarget.value
    updateEntryTarget(entry, value)
    markSticky(entry.rowId)
    setEditingRowId(null)
    savedByEnterRef.current.add(entry.rowId)

    const nextIndex = pageEntries.findIndex((item) => item.rowId === entry.rowId) + 1
    const nextEntry = pageEntries[nextIndex]
    if (!nextEntry) return

    const nextTextarea = textareaRefs.current.get(nextEntry.rowId)
    if (!nextTextarea) return
    nextTextarea.focus()
    nextTextarea.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  const btnBase =
    'inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40'

  const handleSelectMobilePageSize = useCallback((size: 100 | 250 | 500 | 1000) => {
    setPageSize(size)
    setCurrentPage(1)
  }, [])

  const PaginationFooter = (
    <div className="translation-pagination-footer flex shrink-0 items-center justify-between gap-4">
      <div className="translation-pagination-controls relative flex items-center gap-2">
        <SeasonalSearchFrost frostOnly pillInset />
        <span className="translation-page-indicator relative z-20 font-mono text-[11px] tabular-nums text-neutral-400">
          {currentPage} of {totalPages}
        </span>
        <MobilePageSizeMenu
          currentPage={currentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          onSelectSize={handleSelectMobilePageSize}
        />
        <div className="relative z-20 flex items-center gap-1">
          <button
            type="button"
            className={btnBase}
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(1)}
          >
            <ChevronsLeft size={15} strokeWidth={1.65} aria-hidden="true" />
            {t('grid.pagination.first', { ns: 'translate' })}
          </button>
          <button
            type="button"
            className={btnBase}
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => p - 1)}
          >
            <ChevronLeft size={15} strokeWidth={1.65} aria-hidden="true" />
            {t('grid.pagination.prev', { ns: 'translate' })}
          </button>
          <button
            type="button"
            className={btnBase}
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            {t('grid.pagination.next', { ns: 'translate' })}
            <ChevronRight size={15} strokeWidth={1.65} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={btnBase}
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(totalPages)}
          >
            {t('grid.pagination.last', { ns: 'translate' })}
            <ChevronsRight size={15} strokeWidth={1.65} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )

  const filterItems = useMemo<
    Array<{
      mode: FilterMode
      label: string
      count: number
      dot?: string
    }>
  >(
    () => [
      {
        mode: 'untranslated',
        label: t('grid.untranslated', { ns: 'translate' }),
        count: counts.untranslated,
        dot: 'bg-emerald-400'
      },
      {
        mode: 'translated',
        label: t('grid.translated', { ns: 'translate' }),
        count: counts.translated,
        dot: 'bg-blue-400'
      },
      {
        mode: 'tags',
        label: t('grid.tags', { ns: 'translate' }),
        count: counts.tags,
        dot: 'bg-purple-400'
      },
      {
        mode: 'brackets',
        label: 'Placeholders',
        count: counts.brackets,
        dot: 'bg-cyan-400'
      },
      {
        mode: 'needs-review',
        label: 'Flagged strings',
        count: counts.needsReview,
        dot: 'bg-orange-400'
      },
      {
        mode: 'warnings',
        label: 'Warnings',
        count: warningCount,
        dot: 'bg-yellow-400'
      },
      {
        mode: 'quote-mismatch',
        label: 'Quote mismatch',
        count: quoteMismatchCount,
        dot: 'bg-fuchsia-400'
      }
    ],
    [counts, entries, t, warningCount, quoteMismatchCount]
  )

  const isSpecialFilterActive =
    filter === 'tags' ||
    filter === 'brackets' ||
    filter === 'needs-review' ||
    filter === 'has-notes' ||
    filter === 'warnings' ||
    filter === 'quote-mismatch'

  const warningOptionLabels: Record<WarningSubfilter, string> = {
    all: 'Warnings',
    'english-residue': 'EN overlap',
    'tag-mismatch': 'Tag mismatch',
    capitalization: 'Capitalization'
  }

  const activeSpecialChip = (() => {
    if (filter === 'tags') {
      const suffix = xmlTagFilter === 'all' ? '' : ` · ${xmlTagFilter}`
      return { label: `</> XML tags${suffix}`, count: counts.tags }
    }
    if (filter === 'brackets') {
      const suffix = bracketFilter === 'all' ? '' : ` · ${bracketFilter}`
      return { label: `[...] Placeholders${suffix}`, count: counts.brackets }
    }
    if (filter === 'needs-review') {
      return { label: 'Flagged', count: counts.needsReview }
    }
    if (filter === 'has-notes') {
      return { label: 'With notes', count: notedCount }
    }
    if (filter === 'warnings') {
      return {
        label: warningOptionLabels[warningSubfilter],
        count: warningSubfilterCounts[warningSubfilter]
      }
    }
    if (filter === 'quote-mismatch') {
      return { label: 'Quote mismatch', count: quoteMismatchCount }
    }
    return null
  })()

  const statusTabs = (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {dialogueScope && (
        <button
          type="button"
          title="Clear dialogue scope"
          onClick={() => setDialogueScope(null)}
          className="inline-flex h-7.5 max-w-56 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 text-[11.5px] font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
        >
          <GitBranch size={11} className="shrink-0" />
          <span className="truncate">{dialogueScope.dialogue}</span>
          <X size={11} className="shrink-0" />
        </button>
      )}

      {/* Primary segmented filter pill: All | Untranslated | Translated */}
      <div
        role="tablist"
        aria-label="Translation filter"
        className="inline-flex h-7.5 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] p-[2px]"
      >
        {(
          [
            { mode: 'all', label: 'All', count: entries.length },
            { mode: 'untranslated', label: t('grid.untranslated', { ns: 'translate' }), count: counts.untranslated },
            { mode: 'translated', label: t('grid.translated', { ns: 'translate' }), count: counts.translated }
          ] as Array<{ mode: FilterMode; label: string; count: number }>
        ).map((tab) => {
          const active = filter === tab.mode
          return (
            <button
              key={tab.mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (filter === tab.mode) return
                startFilterTransition(() => {
                  setFilter(tab.mode)
                  setCurrentPage(1)
                })
              }}
              className={cn(
                'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] transition-colors',
                active
                  ? 'bg-[var(--poly-surface-elevated,#24242a)] font-medium text-white'
                  : 'text-[#8b8d98] hover:text-white'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'font-mono text-[10.5px] tabular-nums',
                  active ? 'text-[#bcbdc5]' : 'text-[#656772]'
                )}
              >
                {tab.count.toLocaleString()}
              </span>
            </button>
          )
        })}
      </div>

      {/* Unified Filters popover button (isolated component so opening never re-renders TranslationGrid) */}
      <SpecialFiltersDropdown
        filter={filter}
        isSpecialFilterActive={isSpecialFilterActive}
        tagsCount={counts.tags}
        bracketsCount={counts.brackets}
        needsReviewCount={counts.needsReview}
        notesCount={notedCount}
        warningCount={warningCount}
        quoteMismatchCount={quoteMismatchCount}
        xmlTagFilter={xmlTagFilter}
        bracketFilter={bracketFilter}
        warningSubfilter={warningSubfilter}
        onSelectFilter={(mode) => startFilterTransition(() => setFilter(mode))}
        onSelectXmlTagFilter={(sub) =>
          startFilterTransition(() => {
            setXmlTagFilter(sub)
            setFilter('tags')
          })
        }
        onSelectBracketFilter={(sub) =>
          startFilterTransition(() => {
            setBracketFilter(sub)
            setFilter('brackets')
          })
        }
        onSelectWarningSubfilter={(sub) => {
          setWarningSubfilter(sub)
          startFilterTransition(() => setFilter('warnings'))
        }}
      />

      {/* Active special filter chip (1-click clear) */}
      {activeSpecialChip && (
        <button
          type="button"
          onClick={() => startFilterTransition(() => setFilter('all'))}
          title="Clear filter"
          className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface,#17171c)] px-2.5 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
        >
          <span>{activeSpecialChip.label}</span>
          <span className="font-mono text-[10.5px] text-[#8b8d98] tabular-nums">
            {activeSpecialChip.count.toLocaleString()}
          </span>
          <X size={11} className="text-[#8b8d98]" />
        </button>
      )}

      {stickyRowIds.size > 0 && (
        <button
          type="button"
          aria-label={t('grid.refreshView', { ns: 'translate' })}
          title={t('grid.refreshView', { ns: 'translate' })}
          onClick={() => setStickyRowIds(new Set())}
          className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#141418)] px-2.5 text-[11.5px] font-medium text-[#bcbdc5] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
        >
          <RefreshCw size={11.5} />
          <span className="font-mono text-[10.5px] tabular-nums">
            {t('grid.refreshViewHidden', { ns: 'translate', count: stickyRowIds.size })}
          </span>
        </button>
      )}

      {isPending && (
        <span className="rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#141418)] px-2.5 py-0.5 font-mono text-[10.5px] text-[#9a9ba6]">
          {t('status.updating', { ns: 'common' })}
        </span>
      )}
    </div>
  )

  const searchFieldOptions = useMemo<ThemedSelectOption[]>(
    () => [
      { value: 'all', label: 'Everything' },
      { value: 'source', label: 'Source' },
      { value: 'target', label: 'Target' }
    ],
    []
  )
  const speakerOptions = useMemo<ThemedSelectOption[]>(() => {
    const known = getKnownSpeakers().map((speaker) => speaker.name)
    const online = [...dialogueNodeMetadata.values()].flatMap((nodes) =>
      [...nodes.values()].flatMap((metadata) => (metadata.speaker ? [metadata.speaker] : []))
    )
    const names = [...new Set([...known, ...apiSpeakers, ...online])].sort((a, b) =>
      a.localeCompare(b)
    )
    return [
      { value: 'all', label: 'All speakers' },
      { value: 'none', label: 'No speakers' },
      ...names.map((name) => ({ value: name, label: name }))
    ]
  }, [apiSpeakers, dialogueNodeMetadata])
  const reviewOptions = useMemo<ThemedSelectOption[]>(
    () => [
      { value: 'all', label: 'All statuses' },
      { value: 'untranslated', label: 'Untranslated' },
      { value: 'not-verified', label: 'Not verified' },
      { value: 'needs-review', label: 'Needs review' },
      { value: 'verified', label: 'Verified' }
    ],
    []
  )
  const searchToolbarItems: Record<SearchToolbarItemId, React.ReactNode> = {
    match: (
      <SearchToolbarToggle
        active={exactMatch || allWords}
        tooltip={allWords ? 'Unordered match' : 'Exact match'}
        onClick={() => startFilterTransition(() => {
          if (exactMatch) {
            setExactMatch(false)
            setAllWords(true)
            setStartsWith(false)
            setEndsWith(false)
          } else if (allWords) {
            setAllWords(false)
          } else {
            setExactMatch(true)
            setAllWords(false)
            setStartsWith(false)
            setEndsWith(false)
          }
        })}
      >
        {allWords ? <EqualApproximately size={15} /> : <Equal size={15} />}
      </SearchToolbarToggle>
    ),
    'starts-ends': (
      <SearchToolbarToggle
        active={startsWith || endsWith}
        tooltip={endsWith ? 'Ends with' : 'Starts with'}
        onClick={() => startFilterTransition(() => {
          if (startsWith) {
            setStartsWith(false)
            setEndsWith(true)
            setExactMatch(false)
            setAllWords(false)
          } else if (endsWith) {
            setEndsWith(false)
          } else {
            setStartsWith(true)
            setEndsWith(false)
            setExactMatch(false)
            setAllWords(false)
          }
        })}
      >
        {endsWith ? <ArrowLeftToLine size={14} /> : <ArrowRightToLine size={14} />}
      </SearchToolbarToggle>
    ),
    repeat: (
      <SearchToolbarToggle
        active={sortMode !== 'default'}
        tooltip={sortMode === 'most-repeated' ? 'Most repeated first' : sortMode === 'least-repeated' ? 'Least repeated first' : 'Repeated strings'}
        onClick={() => {
          const nextMode = sortMode === 'default' ? 'most-repeated' : sortMode === 'most-repeated' ? 'least-repeated' : 'default'
          startFilterTransition(() => {
            setSortMode(nextMode)
            if (nextMode !== 'default') {
              setLengthSortMode('default')
              setEdgeSpaceSortMode('default')
            }
          })
        }}
      >
        {sortMode === 'most-repeated' ? <ArrowDownAZ size={14} /> : sortMode === 'least-repeated' ? <ArrowUpAZ size={14} /> : <ArrowDownUp size={14} />}
      </SearchToolbarToggle>
    ),
    length: (
      <SearchToolbarToggle
        active={lengthSortMode !== 'default'}
        tooltip={lengthSortMode === 'shortest' ? 'Shortest strings first' : lengthSortMode === 'longest' ? 'Longest strings first' : 'String length'}
        onClick={() => {
          const nextMode = lengthSortMode === 'default' ? 'shortest' : lengthSortMode === 'shortest' ? 'longest' : 'default'
          startFilterTransition(() => {
            setLengthSortMode(nextMode)
            if (nextMode !== 'default') {
              setSortMode('default')
              setEdgeSpaceSortMode('default')
            }
          })
        }}
      >
        {lengthSortMode === 'shortest' ? <ArrowDownNarrowWide size={14} /> : lengthSortMode === 'longest' ? <ArrowUpWideNarrow size={14} /> : <ArrowDownWideNarrow size={14} />}
      </SearchToolbarToggle>
    ),
    'edge-spaces': (
      <SearchToolbarToggle
        active={edgeSpaceSortMode !== 'default'}
        tooltip={edgeSpaceSortMode === 'fewest' ? 'Fewest edge spaces' : edgeSpaceSortMode === 'most' ? 'Most edge spaces' : 'Edge spaces'}
        onClick={() => {
          const nextMode = edgeSpaceSortMode === 'default' ? 'fewest' : edgeSpaceSortMode === 'fewest' ? 'most' : 'default'
          startFilterTransition(() => {
            setEdgeSpaceSortMode(nextMode)
            if (nextMode !== 'default') {
              setSortMode('default')
              setLengthSortMode('default')
            }
          })
        }}
      >
        <SquareDashed size={14} />
      </SearchToolbarToggle>
    ),
    'content-id': (
      <SearchToolbarToggle active={showId} tooltip={showId ? 'Hide content ID' : 'Show content ID'} onClick={handleContentIdClick}>
        <Hash size={14} />
      </SearchToolbarToggle>
    ),
    'context-tags': (
      <SearchToolbarToggle
        active={showContextTags}
        tooltip={showContextTags ? 'Hide context tags' : 'Show context tags'}
        onClick={() => {
          setShowContextTags((prev) => {
            const next = !prev
            if (!next) setSpeakerFilter('all')
            return next
          })
        }}
      >
        <Tag size={14} />
      </SearchToolbarToggle>
    ),
    highlight: (
      <SearchToolbarToggle
        active={searchMatchDisplayMode !== 'off'}
        tooltip={searchMatchDisplayMode === 'underline' ? 'Underline matches' : searchMatchDisplayMode === 'select' ? 'Select matches' : 'Highlighting off'}
        onClick={() => setSearchMatchDisplayMode(mode => mode === 'underline' ? 'select' : mode === 'select' ? 'off' : 'underline')}
      >
        <Highlighter size={14} />
      </SearchToolbarToggle>
    ),
    suggestions: hasAvailableSuggestions ? (
      <SearchToolbarToggle active={showTranslationSuggestions} tooltip="Show suggestions" onClick={() => handleSuggestionsToggle(!showTranslationSuggestions)}>
        <Sparkles size={14} className={translationSuggestionsLoading ? 'animate-pulse' : ''} />
      </SearchToolbarToggle>
    ) : null,
    replace: (
      <SearchToolbarToggle active={replaceOpen} tooltip="Find & replace" onClick={toggleFindReplace}>
        <Replace size={14} />
      </SearchToolbarToggle>
    )
  }
  const primarySearchInput = (
    <TextSearchInput
      value={search}
      onChange={setSearch}
      placeholder={t('grid.searchPlaceholder', { ns: 'translate' })}
      matchCase={matchCase}
      onMatchCaseChange={setMatchCase}
      matchWholeWord={wholeWord}
      onMatchWholeWordChange={setWholeWord}
      inputRef={searchInputRef}
      className="w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0"
      scopeValue={searchField}
      onScopeChange={(value) => setSearchField(value as 'all' | 'source' | 'target')}
      scopeOptions={searchFieldOptions}
      searchToggle={{
        active: false,
        label: 'Search both',
        onClick: () => {
          previousSearchFieldRef.current = searchField
          setSearchField('source')
          setDualSearchEnabled(true)
        }
      }}
    />
  )

  const searchBar = (
    <div className="translation-search-bar flex min-w-0 shrink-0 flex-col gap-1.5 overflow-visible border-b border-[var(--poly-border,#19191f)] bg-[var(--poly-bg,#070708)] px-5 py-2">
      <div className="translation-search-controls relative z-40 flex min-w-0 flex-wrap items-center gap-2.5 overflow-visible">
        {dualSearchEnabled ? (
          <div className="text-search-input-shell relative flex h-8 w-[clamp(560px,52vw,760px)] min-w-0 max-w-full shrink-0 items-center overflow-visible rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
            <SeasonalSearchFrost />
            <div className="flex h-full shrink-0 items-center gap-2 px-3">
              <SearchModeToggle
                active
                label="Search both"
                onClick={() => {
                  setDualSearchEnabled(false)
                  setSearchField(previousSearchFieldRef.current)
                }}
              />
              <ThemedSelect
                value={dualSearchExclude ? 'exclude' : 'both'}
                onChange={(val) => setDualSearchExclude(val === 'exclude')}
                options={[
                  { value: 'both', label: 'Both' },
                  { value: 'exclude', label: 'Exclude' }
                ]}
                className="w-[88px] shrink-0"
                triggerClassName="h-6 border-0 bg-transparent px-1.5 text-[11px] shadow-none hover:border-transparent hover:bg-[#1c1f24]"
                menuMinWidth={112}
              />
            </div>
            <span className="h-4 w-px shrink-0 bg-[#1f2329]" />
            <div className="flex min-w-0 flex-1 items-center px-3">
              <input
                ref={searchInputRef}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search source..."
                aria-label="Search source"
                className="translation-search-input min-w-0 flex-1 border-0 bg-transparent text-xs font-medium text-neutral-300 placeholder:text-neutral-600 outline-none focus:border-0 focus:outline-none focus:ring-0"
              />
              {search && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setSearch('')}
                  aria-label="Clear source search"
                  className="shrink-0 cursor-pointer text-neutral-500 transition-colors hover:text-neutral-300"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <span className="h-4 w-px shrink-0 bg-[#1f2329]" />
            <div className="flex min-w-0 flex-1 items-center px-3">
              {dualSearchExclude && (
                <span
                  aria-hidden="true"
                  title="Exclude matching translations"
                  className="mr-1.5 shrink-0 font-mono text-[12px] font-semibold text-red-400/85"
                >
                  ≠
                </span>
              )}
              <input
                value={translationSearch}
                onChange={(event) => setTranslationSearch(event.target.value)}
                placeholder={
                  dualSearchExclude
                    ? search
                      ? `Without "${search}"...`
                      : 'Exclude in translation...'
                    : 'Search translation...'
                }
                aria-label={dualSearchExclude ? 'Exclude in translation' : 'Search translation'}
                className="translation-search-input min-w-0 flex-1 border-0 bg-transparent text-xs font-medium text-neutral-300 placeholder:text-neutral-600 outline-none focus:border-0 focus:outline-none focus:ring-0"
              />
              {translationSearch && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setTranslationSearch('')}
                  aria-label="Clear translation search"
                  className="shrink-0 cursor-pointer text-neutral-500 transition-colors hover:text-neutral-300"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <SearchMatchToggles
              matchCase={matchCase}
              onMatchCaseChange={setMatchCase}
              matchWholeWord={wholeWord}
              onMatchWholeWordChange={setWholeWord}
              className="px-2"
            />
          </div>
        ) : primarySearchInput}

        <div className="inline-flex h-8 w-fit max-w-full shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1.5">
          {toolbarCustomization.search.order.map(id => toolbarCustomization.search.hidden.includes(id)
            ? null
            : <span key={id} className="contents">{searchToolbarItems[id]}</span>)}
        </div>

        {showContextTags && (
          <SearchFilterSelect
            value={speakerFilter}
            onChange={setSpeakerFilter}
            options={speakerOptions}
            className="w-48"
            searchable
            searchPlaceholder="Search speaker..."
            maxVisibleOptions={7}
            maxOptionsWithoutQuery={100}
            virtualized
          />
        )}
        <SearchFilterSelect
          value={reviewFilter}
          onChange={(value) => setReviewFilter(value as 'all' | ReviewStatus)}
          options={reviewOptions}
          className="w-36"
        />

        <SearchToolbarToggle
          active={false}
          disabled={isAtTop}
          tooltip="Back to top"
          className="ml-auto !rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] hover:border-[var(--poly-border-strong,#32323b)]"
          onClick={() => {
            const scrollElement =
              viewMode === 'side' ? sideParentRef.current : stackedParentRef.current
            if (!scrollElement) return
            scrollElement.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <ArrowUp size={14} />
        </SearchToolbarToggle>
      </div>

      {replaceOpen && (
        <div className="translation-replace-controls relative z-10 flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex w-[clamp(360px,38vw,560px)] max-w-full min-w-0 shrink-0 items-center gap-2">
            <div className="text-search-input-shell relative flex h-8 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
              <SeasonalSearchFrost frostOnly />
              <Replace size={13} className="relative z-20 shrink-0 text-[#8b8d98]" />
              <input
                value={replaceFind}
                onChange={(event) => setReplaceFind(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') replaceMatches(false)
                  if (event.key === 'Escape') setReplaceOpen(false)
                }}
                placeholder="Find"
                aria-label="Find text to replace"
                className="translation-replace-input relative z-20 min-w-0 flex-1 bg-transparent text-xs font-medium text-[var(--poly-fg,#e4e5ec)] placeholder:text-[#656772] focus:outline-none"
              />
              {replaceFind && (
                <button
                  type="button"
                  aria-label="Clear find text"
                  title="Clear find text"
                  onClick={() => setReplaceFind('')}
                  className="relative z-20 inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <ArrowRight size={13} className="shrink-0 text-[#656772]" />
            <div className="text-search-input-shell relative flex h-8 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
              <SeasonalSearchFrost frostOnly />
              <input
                value={replaceWith}
                onChange={(event) => setReplaceWith(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') replaceMatches(false)
                  if (event.key === 'Escape') setReplaceOpen(false)
                }}
                placeholder="Replace"
                aria-label="Replace text"
                className="translation-replace-input relative z-20 min-w-0 flex-1 bg-transparent text-xs font-medium text-[var(--poly-fg,#e4e5ec)] placeholder:text-[#656772] focus:outline-none"
              />
              {replaceWith && (
                <button
                  type="button"
                  aria-label="Clear replacement text"
                  title="Clear replacement text"
                  onClick={() => setReplaceWith('')}
                  className="relative z-20 inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
          <div className="translation-replace-actions inline-flex h-8 w-fit max-w-full shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1.5">
            <SearchToolbarToggle
              active={false}
              disabled={!replaceFind}
              onClick={() => replaceMatches(false)}
              tooltip="Replace first match"
            >
              <Replace size={14} />
            </SearchToolbarToggle>
            <SearchToolbarToggle
              active={false}
              disabled={!replaceFind}
              onClick={() => replaceMatches(true)}
              tooltip="Replace all matches"
            >
              <ReplaceAll size={14} />
            </SearchToolbarToggle>
            <span className="mx-1 h-4 w-px bg-[var(--poly-border,#22222a)]" />
            <SearchToolbarToggle
              active={false}
              disabled={replaceUndo.length === 0}
              onClick={undoReplace}
              tooltip="Undo replace"
            >
              <Undo2 size={14} />
            </SearchToolbarToggle>
            <SearchToolbarToggle
              active={false}
              disabled={replaceRedo.length === 0}
              onClick={redoReplace}
              tooltip="Redo replace"
            >
              <Redo2 size={14} />
            </SearchToolbarToggle>
          </div>
        </div>
      )}

      <div className="hidden">
        {dialogueScope && (
          <button
            type="button"
            title="Clear dialogue scope"
            onClick={() => setDialogueScope(null)}
            className="inline-flex h-8 max-w-72 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
          >
            <GitBranch size={12} />
            <span className="truncate">{dialogueScope.dialogue}</span>
            <X size={12} />
          </button>
        )}
        <button
          type="button"
          onClick={() => startFilterTransition(() => setFilter('all'))}
          className={cn(
            'flex h-8 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors focus:outline-none focus-visible:border-[#2a2f37] focus-visible:bg-[#181b1f] focus-visible:text-neutral-100',
            filter === 'all'
              ? 'border-[#2a2f37] bg-[#181b1f] text-neutral-100'
              : 'border-transparent text-neutral-400 hover:border-[#2a2f37] hover:bg-[#181b1f] hover:text-neutral-200'
          )}
        >
          {t('grid.all', { ns: 'translate' })}
          <span className="rounded-full bg-[#181b1f] px-1.5 py-0.5 text-[11px] tabular-nums text-neutral-500">
            {entries.length}
          </span>
        </button>

        {filterItems.map((item) => {
          const active = filter === item.mode
          return (
            <button
              key={item.mode}
              type="button"
              onClick={() => startFilterTransition(() => setFilter(item.mode))}
              className={cn(
                'flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2 text-xs font-semibold transition-colors focus:outline-none focus-visible:border-[#2a2f37] focus-visible:bg-[#181b1f] focus-visible:text-neutral-100',
                active
                  ? 'border-[#2a2f37] bg-[#181b1f] text-neutral-100'
                  : 'border-transparent text-neutral-400 hover:border-[#2a2f37] hover:bg-[#181b1f] hover:text-neutral-200'
              )}
            >
              <span className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', item.dot)} />
              {item.label}
              <span className="rounded-full bg-[#181b1f] px-1.5 py-0.5 text-[11px] tabular-nums text-neutral-600">
                {item.count}
              </span>
            </button>
          )
        })}

        <button
          type="button"
          aria-label={t('grid.refreshView', { ns: 'translate' })}
          title={t('grid.refreshView', { ns: 'translate' })}
          disabled={stickyRowIds.size === 0}
          onClick={() => setStickyRowIds(new Set())}
          className={cn(btnBase, 'gap-1.5 disabled:cursor-not-allowed disabled:opacity-40')}
        >
          <RefreshCw size={12} />
          {stickyRowIds.size > 0 && (
            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-400">
              {t('grid.refreshViewHidden', { ns: 'translate', count: stickyRowIds.size })}
            </span>
          )}
        </button>
      </div>

      <div className="hidden">
        {isPending && (
          <span className="rounded-full border border-[#2a2f37] bg-[#181b1f] px-2 py-0.5 text-[10px] font-mono text-amber-400">
            {t('status.updating', { ns: 'common' })}
          </span>
        )}
        {showTranslationCounters && (
          <span className="font-mono tabular-nums text-neutral-500">
            {t('grid.selectedStats', {
              ns: 'translate',
              strings: selectedStats.selectedStrings,
              characters: selectedStats.selectedCharacters
            })}
          </span>
        )}
      </div>
    </div>
  )

  const selectionActionsContent = selectionActions?.({
    currentFilterWarningCount: selectedFilterWarningEntries.length,
    currentFilterWarningCategory: deferredFilter === 'quote-mismatch'
      ? 'quote-mismatch'
      : deferredFilter === 'warnings'
        ? 'danger'
        : null,
    onApproveCurrentFilterWarnings: approveSelectedFilterWarnings,
    onChangeSelectedReviewStatus: applyBulkReviewStatus
  })
  const statusTabsPortal = statusTabsTarget ? createPortal(statusTabs, statusTabsTarget) : null
  if (viewMode === 'side') {
    const sideRows = useVirtualization
      ? sideVirtualizer.getVirtualItems().map((item) => ({ index: item.index, start: item.start }))
      : pageEntries.slice(0, nonVirtualVisibleCount).map((_, index) => ({ index, start: null as number | null }))

    return (
      <div className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden">
        {searchBar}
        {selectionActionsContent}
        {statusTabsPortal}

        <div
          className="translate-grid-header relative z-20 grid shrink-0 select-none overflow-hidden border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)]"
          style={{ gridTemplateColumns: '52px 1fr 1fr' }}
        >
          <SeasonalSearchFrost frostOnly />
          <div className="relative z-20 flex items-center justify-center border-r border-[var(--poly-border,#1b1b22)]/70 px-2.5 py-2">
            <input
              type="checkbox"
              checked={allPageSelected}
              onChange={(event) => handleSelectAll(event.target.checked)}
              title={`Select all ${pageEntries.length} strings on this page`}
              className="translation-selection-checkbox"
            />
          </div>
          <div className="relative z-20 px-4 py-2 text-[10.5px] font-semibold tracking-[0.08em] text-[#7c7e8a] uppercase">
            {t('grid.sourceHeader', {
              ns: 'translate',
              language: sourceLang.toUpperCase()
            })}
          </div>
          <div className="relative z-20 border-l border-[var(--poly-border,#1b1b22)]/70 px-4 py-2 text-[10.5px] font-semibold tracking-[0.08em] text-[#7c7e8a] uppercase">
            {t('grid.translationHeader', {
              ns: 'translate',
              language: targetLang.toUpperCase()
            })}
          </div>
        </div>

        <div
          ref={sideParentRef}
          className={cn(
            'translate-grid-scroll polyhedron-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [overflow-anchor:none]',
            listIsStale && 'opacity-70'
          )}
        >
          <div
            style={
              useVirtualization
                ? {
                    height: `calc(${sideVirtualizer.getTotalSize()}px + var(--app-dock-clearance, 0px))`,
                    position: 'relative'
                  }
                : { paddingBottom: 'var(--app-dock-clearance, 0px)' }
            }
          >
            {sideRows.map((virtualItem) => {
              const entry = pageEntries[virtualItem.index]
              const isDone = entry.target.trim() !== ''
              const isRowSelected = isSelected(entry.rowId)
              const occurrenceCount = session.sourceFrequencies.get(entry.source) ?? 0
              const targetOccurrenceCount = session.targetFrequencies.get(entry.target) ?? 0
              const itemTags = getItemTags(entry.source)
              const dialogueGroups = showContextTags ? getDialogueGroups(entry.source) : []
              const spellCrossLink =
                showContextTags && session.gameProfile === 'bg3'
                  ? findSpellCrossLink(entry.uid, entry.source)
                  : null
              const gameDataCrossLink =
                showContextTags && session.gameProfile === 'bg3'
                  ? findGameDataCrossLink(entry.uid, entry.source)
                  : null
              const fallbackSpeaker = speakerForGroups(dialogueGroups)
              const onlineSpeaker = dialogueGroups
                .map((group) => dialogueNodeMetadata.get(group.dialogue)?.get(group.node)?.speaker)
                .find(Boolean)
              const speaker = onlineSpeaker
                ? { name: onlineSpeaker, gender: 'male' as const }
                : fallbackSpeaker
              const linkedReferences = deferredLinkNameDescription
                ? getReferenceLinks(entry.source)
                : []
              const highlightQuery = highlightEnglishResidue
                ? getUntranslatedEnglishWords(entry).join(' ')
                : effectiveSearch
              const sourceHighlightQuery = deferredDualSearchEnabled ? effectiveSearch : highlightQuery
              const translationHighlightQuery = deferredDualSearchEnabled
                ? deferredDualSearchExclude
                  ? ''
                  : effectiveTranslationSearch
                : highlightQuery
              const highlightAllWords = highlightEnglishResidue || deferredAllWords
              const highlightMode = highlightEnglishResidue ? 'warning' as const : searchMatchDisplayMode
              const globalIndex = (currentPage - 1) * pageSize + virtualItem.index

              return (
                <div
                  key={entry.rowId}
                  data-index={virtualItem.index}
                  ref={useVirtualization ? sideVirtualizer.measureElement : undefined}
                  className={cn(
                    'translate-entry-row group grid transition-colors',
                    isRowSelected && 'translate-entry-selected'
                  )}
                  style={
                    virtualItem.start !== null
                      ? {
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualItem.start}px)`,
                          gridTemplateColumns: '52px 1fr 1fr'
                        }
                      : { gridTemplateColumns: '52px 1fr 1fr' }
                  }
                >
                  <div
                    className="translate-index-cell flex cursor-pointer flex-col items-center gap-2 border-r border-[var(--poly-border,#19191f)]/70 bg-transparent px-2.5 py-3.5"
                    onClick={() => focusEntry(entry.rowId)}
                  >
                    <input
                      type="checkbox"
                      checked={isRowSelected}
                      onChange={() => toggleEntry(entry.rowId)}
                      onClick={(event) => event.stopPropagation()}
                      className="translation-selection-checkbox opacity-55 transition-opacity group-hover:opacity-100 checked:opacity-100"
                    />
                    <span className="font-mono text-[10.5px] tabular-nums text-[#5c5e69]">
                      {String(globalIndex + 1).padStart(3, '0')}
                    </span>
                    <span
                      className={cn(
                        'mt-auto h-1.5 w-1.5 rounded-full transition-colors',
                        isDone ? 'bg-emerald-400/80' : 'bg-[#2e3038]'
                      )}
                    />
                  </div>

                  <div className="translate-source-cell flex min-w-0 cursor-text flex-col justify-between gap-2.5 px-4 py-3.5">
                    <div className="flex min-w-0 items-start gap-2">
                      <div className="translation-source-text min-w-0 flex-1 wrap-break-word text-[13.5px] leading-[1.65] text-[var(--poly-fg,#e8e9ef)] whitespace-pre-wrap">
                        {entry.source ? (
                          <MemoSourceText
                            source={entry.source}
                            highlightQuery={sourceHighlightQuery}
                            highlightAllWords={highlightAllWords}
                            highlightWholeWords={highlightEnglishResidue}
                            searchHighlight={highlightMode}
                            termGlossary={termGlossary}
                          />
                        ) : (
                          <span className="italic text-[#62646f]">
                            {t('grid.emptySource', { ns: 'translate' })}
                          </span>
                        )}
                      </div>
                    </div>
                    {renderTranslationSuggestions(entry)}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {showId && (
                        <button
                          type="button"
                          onClick={(event) => handleCopyUid(event, entry.uid)}
                          title={copiedUid === entry.uid ? 'Copied!' : 'Click to copy ID'}
                          className={cn(
                            'translate-uid-pill inline-flex h-[22px] max-w-full cursor-pointer select-none items-center gap-1.5 rounded-full border px-2 font-mono text-[10.5px] transition-colors',
                            copiedUid === entry.uid
                              ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                              : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-[var(--poly-fg,#f1f1f1)]'
                          )}
                        >
                          {copiedUid === entry.uid ? (
                            <Check size={10.5} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
                          ) : (
                            <Hash size={10.5} strokeWidth={2} className="shrink-0 opacity-60" />
                          )}
                          <span className="truncate">{copiedUid === entry.uid ? 'Copied ID' : entry.uid}</span>
                        </button>
                      )}
                      <ItemTags tags={itemTags} />
                      <DialogueTags tags={getDialogueFilterTags(entry.source)} />
                      <ReferenceLinks links={linkedReferences} />
                      {showTranslationCounters && (
                        <AppTooltip label="Source length" focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Type size={10.5} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{entry.source.length} chars</span>
                          </span>
                        </AppTooltip>
                      )}
                      {occurrenceCount > 1 && (
                        <AppTooltip label={`Appears ${occurrenceCount} times`} focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Repeat2 size={11} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{occurrenceCount}×</span>
                          </span>
                        </AppTooltip>
                      )}
                      <span className="ml-auto inline-flex flex-wrap items-center justify-end gap-1">
                        {spellCrossLink && (
                          <AppTooltip
                            label={`Open in Spells · ${spellCrossLink.spellName}`}
                            placement="top"
                            focusable={false}
                          >
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openSpellForLink(spellCrossLink)
                              }}
                              aria-label={`${spellCrossLink.label} — Open in Spells`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{spellCrossLink.label}</span>
                              <WandSparkles size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        )}
                        {gameDataCrossLink && (
                          <AppTooltip
                            label={`Open in Game Data · ${gameDataCrossLink.entryName}`}
                            placement="top"
                            focusable={false}
                          >
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openGameDataForLink(gameDataCrossLink, entry.uid)
                              }}
                              aria-label={`${gameDataCrossLink.label} — Open in Game Data`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{gameDataCrossLink.label}</span>
                              <Swords size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        )}
                        {speaker && dialogueGroups.length > 0 ? (
                          <AppTooltip label="Open in Dialogue Nodes" placement="top" focusable={false}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openDialogueForEntry(entry)
                              }}
                              aria-label={`${speaker.name} — Open in Dialogue Nodes`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{speaker.name}</span>
                              <GitBranch size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        ) : (
                          <>
                            {speaker && (
                              <span className="mr-0.5 inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                                />
                                {speaker.name}
                              </span>
                            )}
                            {dialogueGroups.length > 0 && (
                              <TranslateActionTooltipButton
                                tooltip="Open in Dialogue Nodes"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  openDialogueForEntry(entry)
                                }}
                                className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                              >
                                <GitBranch size={13} strokeWidth={1.75} />
                              </TranslateActionTooltipButton>
                            )}
                          </>
                        )}
                        <TranslateActionTooltipButton
                          tooltip={copiedSourceKey === entry.rowId ? 'Copied!' : t('grid.copySource', { ns: 'translate' })}
                          className={cn(
                            'translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors',
                            copiedSourceKey === entry.rowId
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                          )}
                          onClick={(event) => handleCopySource(event, entry.source, entry.rowId)}
                        >
                          {copiedSourceKey === entry.rowId ? (
                            <Check size={13} strokeWidth={2.4} />
                          ) : (
                            <Copy size={13} strokeWidth={1.75} />
                          )}
                        </TranslateActionTooltipButton>
                      </span>
                    </div>
                  </div>

                  <div
                    className="translate-target-cell flex min-h-0 min-w-0 flex-col justify-between gap-2.5 border-l border-[var(--poly-border,#19191f)]/70 px-4 py-3.5"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <HighlightedTextarea
                      ref={(element) => {
                        if (element) textareaRefs.current.set(entry.rowId, element)
                        else textareaRefs.current.delete(entry.rowId)
                      }}
                      value={genderValue(entry)}
                      onSelect={(event) =>
                        tagSelections.current.set(entry.rowId, {
                          start: event.currentTarget.selectionStart,
                          end: event.currentTarget.selectionEnd
                        })
                      }
                      highlightQuery={translationHighlightQuery}
                      highlightAllWords={highlightAllWords}
                      highlightWholeWords={highlightEnglishResidue}
                      searchHighlight={highlightMode}
                      onFocus={() => setEditingRowId(entry.rowId)}
                      onBlur={(event) => {
                        updateGenderValue(entry, event.target.value)
                        const hasActiveFilter =
                          Boolean(effectiveSearch || effectiveTranslationSearch) ||
                          deferredFilter !== 'all' ||
                          reviewFilter !== 'all' ||
                          speakerFilter !== 'all' ||
                          deferredReferenceTag !== 'all' ||
                          deferredDialogueFilters.length > 0 ||
                          Boolean(dialogueScope)
                        if (hasActiveFilter) markSticky(entry.rowId)
                        setEditingRowId(null)
                      }}
                      onKeyDown={(event) => handleEnterKey(event, entry)}
                      rows={1}
                      placeholder={t('grid.translationPlaceholder', { ns: 'translate' })}
                      focusRing={false}
                      containerClassName="min-h-0 flex-1 rounded-xl border-[var(--poly-border,#1e1e25)] bg-[var(--poly-surface,#101014)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] focus-within:border-[var(--poly-border-strong,#3d3d4a)] focus-within:bg-[var(--poly-bg,#0b0b0e)]"
                      overlayClassName="px-3 py-2 text-[13.5px] leading-[1.6]"
                      className="field-sizing-content px-3 py-2 text-[13.5px] leading-[1.6]"
                    />
                    <div className="mt-auto flex flex-wrap items-center gap-2">
                      {entry.target && targetOccurrenceCount > 1 && (
                        <AppTooltip label={`Used ${targetOccurrenceCount} times`} focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Repeat2 size={11} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{targetOccurrenceCount}×</span>
                          </span>
                        </AppTooltip>
                      )}
                      {renderRowToolbar(entry)}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {PaginationFooter}
        {aiModal}
        {similarityModal}
        {historyModal}
        {needsReviewModal}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden">
      {searchBar}
      {selectionActionsContent}
      {statusTabsPortal}

      <div className="flex shrink-0 select-none items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-bg,#070708)] px-7 py-2.5">
        <div className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={allPageSelected}
            onChange={(event) => handleSelectAll(event.target.checked)}
            title={`Select all ${pageEntries.length} strings on this page`}
            className="translation-selection-checkbox"
          />
          <span className="font-mono text-[11px] font-medium tabular-nums text-[#7c7e8a]">
            {filteredEntries.length.toLocaleString()} {filteredEntries.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#7c7e8a]">
          <span>{sourceLang}</span>
          <ArrowRight size={11} className="opacity-60" aria-hidden="true" />
          <span style={{ color: 'var(--poly-accent, #2F71E3)' }}>{targetLang}</span>
        </div>
      </div>

      <div
        ref={stackedParentRef}
        className={cn(
          'translate-grid-scroll polyhedron-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [overflow-anchor:none]',
          listIsStale && 'opacity-70'
        )}
      >
        <div
          style={
            useVirtualization
              ? {
                  height: `calc(${stackedVirtualizer.getTotalSize()}px + var(--app-dock-clearance, 0px))`,
                  position: 'relative'
                }
              : { paddingTop: '20px', paddingBottom: 'var(--app-dock-clearance, 0px)' }
          }
        >
          {(useVirtualization
            ? stackedVirtualizer.getVirtualItems().map((item) => ({ index: item.index, start: item.start }))
            : pageEntries.slice(0, nonVirtualVisibleCount).map((_, index) => ({ index, start: null as number | null }))
          ).map((virtualItem) => {
            const entry = pageEntries[virtualItem.index]
            const category = getCategory(entry)
            const isDone = entry.target.trim() !== ''
            const isRowSelected = isSelected(entry.rowId)
            const isDictionary = category === 'dictionary'
            const occurrenceCount = session.sourceFrequencies.get(entry.source) ?? 0
            const targetOccurrenceCount = session.targetFrequencies.get(entry.target) ?? 0
            const itemTags = getItemTags(entry.source)
            const dialogueGroups = showContextTags ? getDialogueGroups(entry.source) : []
            const spellCrossLink =
              showContextTags && session.gameProfile === 'bg3'
                ? findSpellCrossLink(entry.uid, entry.source)
                : null
            const gameDataCrossLink =
              showContextTags && session.gameProfile === 'bg3'
                ? findGameDataCrossLink(entry.uid, entry.source)
                : null
            const fallbackSpeaker = speakerForGroups(dialogueGroups)
            const onlineSpeaker = dialogueGroups
              .map((group) => dialogueNodeMetadata.get(group.dialogue)?.get(group.node)?.speaker)
              .find(Boolean)
            const speaker = onlineSpeaker
              ? { name: onlineSpeaker, gender: 'male' as const }
              : fallbackSpeaker
            const linkedReferences = deferredLinkNameDescription
              ? getReferenceLinks(entry.source)
              : []
            const highlightQuery = highlightEnglishResidue
              ? getUntranslatedEnglishWords(entry).join(' ')
              : effectiveSearch
            const sourceHighlightQuery = deferredDualSearchEnabled ? effectiveSearch : highlightQuery
            const translationHighlightQuery = deferredDualSearchEnabled
              ? effectiveTranslationSearch
              : highlightQuery
            const highlightAllWords = highlightEnglishResidue || deferredAllWords
            const highlightMode = highlightEnglishResidue ? 'warning' as const : searchMatchDisplayMode
            const globalIndex = (currentPage - 1) * pageSize + virtualItem.index

            return (
              <div
                key={entry.rowId}
                data-index={virtualItem.index}
                ref={useVirtualization ? stackedVirtualizer.measureElement : undefined}
                style={
                  virtualItem.start !== null
                    ? {
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        // 20px offset = pt-5 top padding
                        transform: `translateY(${virtualItem.start + 20}px)`,
                        paddingLeft: '28px',
                        paddingRight: '28px',
                        paddingBottom: '14px'
                      }
                    : {
                        paddingLeft: '28px',
                        paddingRight: '28px',
                        paddingBottom: '14px'
                      }
                }
              >
                <div className="mx-auto max-w-[980px]">
                  <div
                    className={cn(
                      'translate-entry-card group flex cursor-pointer flex-col overflow-hidden rounded-2xl border transition-colors duration-120',
                      'border-[var(--poly-border,#1e1e25)] bg-[var(--poly-surface-deep,#0c0c10)]',
                      'hover:border-[var(--poly-border-strong,#2b2b34)]',
                      'focus-within:border-[var(--poly-border-strong,#3d3d4a)]',
                      isRowSelected && 'translate-entry-selected'
                    )}
                    onClick={() => focusEntry(entry.rowId)}
                  >
                    {/* Card Header: Index, status, metadata pills, speaker & quick actions */}
                    <div
                      className="translate-card-header flex flex-wrap items-center gap-2 border-b border-[var(--poly-border,#1a1a21)] bg-[var(--poly-surface,#111116)]/60 px-4 py-2"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isRowSelected}
                        onChange={() => toggleEntry(entry.rowId)}
                        className="translation-selection-checkbox"
                      />
                      <span
                        className={cn(
                          'h-1.5 w-1.5 shrink-0 rounded-full transition-colors',
                          isDone ? 'bg-emerald-400/85' : 'bg-[#363844]'
                        )}
                      />
                      <span className="cursor-default select-none font-mono text-[10.5px] tabular-nums text-[#7c7e8a]">
                        {String(globalIndex + 1).padStart(3, '0')}
                      </span>

                      {showId && (
                        <button
                          type="button"
                          onClick={(event) => handleCopyUid(event, entry.uid)}
                          title={copiedUid === entry.uid ? 'Copied!' : 'Click to copy ID'}
                          className={cn(
                            'translate-uid-pill inline-flex h-[22px] max-w-[260px] cursor-pointer select-none items-center gap-1.5 rounded-full border px-2 font-mono text-[10.5px] transition-colors',
                            copiedUid === entry.uid
                              ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                              : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-[var(--poly-fg,#f1f1f1)]'
                          )}
                        >
                          {copiedUid === entry.uid ? (
                            <Check size={10.5} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
                          ) : (
                            <Hash size={10.5} strokeWidth={2} className="shrink-0 opacity-60" />
                          )}
                          <span className="truncate">{copiedUid === entry.uid ? 'Copied ID' : entry.uid}</span>
                        </button>
                      )}

                      {showTranslationCounters && (
                        <AppTooltip label="Source length" focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Type size={10.5} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{entry.source.length} chars</span>
                          </span>
                        </AppTooltip>
                      )}

                      {occurrenceCount > 1 && (
                        <AppTooltip label={`Appears ${occurrenceCount} times`} focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Repeat2 size={11} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{occurrenceCount}×</span>
                          </span>
                        </AppTooltip>
                      )}

                      <ItemTags tags={itemTags} />
                      <DialogueTags tags={getDialogueFilterTags(entry.source)} />
                      <ReferenceLinks links={linkedReferences} />

                      <span className="ml-auto inline-flex flex-wrap items-center justify-end gap-1">
                        {spellCrossLink && (
                          <AppTooltip
                            label={`Open in Spells · ${spellCrossLink.spellName}`}
                            placement="top"
                            focusable={false}
                          >
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openSpellForLink(spellCrossLink)
                              }}
                              aria-label={`${spellCrossLink.label} — Open in Spells`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{spellCrossLink.label}</span>
                              <WandSparkles size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        )}
                        {gameDataCrossLink && (
                          <AppTooltip
                            label={`Open in Game Data · ${gameDataCrossLink.entryName}`}
                            placement="top"
                            focusable={false}
                          >
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openGameDataForLink(gameDataCrossLink, entry.uid)
                              }}
                              aria-label={`${gameDataCrossLink.label} — Open in Game Data`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{gameDataCrossLink.label}</span>
                              <Swords size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        )}
                        {speaker && dialogueGroups.length > 0 ? (
                          <AppTooltip label="Open in Dialogue Nodes" placement="top" focusable={false}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openDialogueForEntry(entry)
                              }}
                              aria-label={`${speaker.name} — Open in Dialogue Nodes`}
                              className="mr-0.5 inline-flex h-[22px] cursor-pointer select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)] transition-colors hover:border-[var(--poly-border-strong,#3a3c48)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                              />
                              <span>{speaker.name}</span>
                              <GitBranch size={10.5} strokeWidth={1.9} className="shrink-0 opacity-65" />
                            </button>
                          </AppTooltip>
                        ) : (
                          <>
                            {speaker && (
                              <span className="mr-0.5 inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface,#141419)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                                />
                                {speaker.name}
                              </span>
                            )}
                            {dialogueGroups.length > 0 && (
                              <TranslateActionTooltipButton
                                tooltip="Open in Dialogue Nodes"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  openDialogueForEntry(entry)
                                }}
                                className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                              >
                                <GitBranch size={13} strokeWidth={1.75} />
                              </TranslateActionTooltipButton>
                            )}
                          </>
                        )}
                        <TranslateActionTooltipButton
                          tooltip={copiedSourceKey === entry.rowId ? 'Copied!' : t('grid.copySource', { ns: 'translate' })}
                          className={cn(
                            'translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors',
                            copiedSourceKey === entry.rowId
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                          )}
                          onClick={(event) => handleCopySource(event, entry.source, entry.rowId)}
                        >
                          {copiedSourceKey === entry.rowId ? (
                            <Check size={13} strokeWidth={2.4} />
                          ) : (
                            <Copy size={13} strokeWidth={1.75} />
                          )}
                        </TranslateActionTooltipButton>
                      </span>
                    </div>

                    {/* Card Body: Source + Translation */}
                    <div
                      className="translate-card-body flex flex-col gap-3 px-4 py-3.5"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <div className="translation-source-text min-w-0 wrap-break-word text-[14px] leading-[1.65] text-[var(--poly-fg,#e5e5e8)] whitespace-pre-wrap">
                        {entry.source ? (
                          <MemoSourceText
                            source={entry.source}
                            highlightQuery={sourceHighlightQuery}
                            highlightAllWords={highlightAllWords}
                            highlightWholeWords={highlightEnglishResidue}
                            searchHighlight={highlightMode}
                            termGlossary={termGlossary}
                          />
                        ) : (
                          <span className="italic text-[#7c7e8a]">
                            {t('grid.emptySource', { ns: 'translate' })}
                          </span>
                        )}
                      </div>

                      <HighlightedTextarea
                        ref={(element) => {
                          if (element) textareaRefs.current.set(entry.rowId, element)
                          else textareaRefs.current.delete(entry.rowId)
                        }}
                        value={genderValue(entry)}
                        onSelect={(event) =>
                          tagSelections.current.set(entry.rowId, {
                            start: event.currentTarget.selectionStart,
                            end: event.currentTarget.selectionEnd
                          })
                        }
                        highlightQuery={translationHighlightQuery}
                        highlightAllWords={highlightAllWords}
                        highlightWholeWords={highlightEnglishResidue}
                        searchHighlight={highlightMode}
                        onFocus={() => setEditingRowId(entry.rowId)}
                        onBlur={(event) => {
                          updateGenderValue(entry, event.target.value)
                          const hasActiveFilter =
                            Boolean(effectiveSearch || effectiveTranslationSearch) ||
                            deferredFilter !== 'all' ||
                            reviewFilter !== 'all' ||
                            speakerFilter !== 'all' ||
                            deferredReferenceTag !== 'all' ||
                            deferredDialogueFilters.length > 0 ||
                            Boolean(dialogueScope)
                          if (hasActiveFilter) markSticky(entry.rowId)
                          setEditingRowId(null)
                        }}
                        onKeyDown={(event) => handleEnterKey(event, entry)}
                        rows={1}
                        placeholder={isDone ? '' : t('grid.startTyping', { ns: 'translate' })}
                        focusRing={false}
                        containerClassName="min-h-10 rounded-xl border-[var(--poly-border,#1e1e25)] bg-[var(--poly-surface,#101014)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] focus-within:border-[var(--poly-border-strong,#3d3d4a)] focus-within:bg-[var(--poly-bg,#0b0b0e)]"
                        overlayClassName="px-3.5 py-2 text-[13.5px] leading-[1.6]"
                        className="field-sizing-content px-3.5 py-2 text-[13.5px] leading-[1.6]"
                      />

                      {renderTranslationSuggestions(entry)}

                      {isDictionary && (
                        <div className="hidden flex-wrap items-center gap-2 rounded-lg border border-dashed border-[var(--poly-border-strong,#2a2f37)] bg-[var(--poly-surface,#111116)] px-3 py-2 group-focus-within:flex">
                          <span className="text-[11px] font-semibold tracking-[0.08em] text-[#7c7e8a] uppercase">
                            {t('grid.dictionarySuggestion', { ns: 'translate' })}
                          </span>
                          <button
                            type="button"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-0.5 text-[12px] transition-colors hover:border-[var(--poly-border-strong,#3a3a46)]"
                            onClick={() => {
                              onEntryChange(entry.rowId, entry.target)
                            }}
                          >
                            <span className="font-mono text-[#83858f]">
                              {entry.source.slice(0, 24)}
                              {entry.source.length > 24 ? '...' : ''}
                            </span>
                            <span className="text-[#6d6f7a]">→</span>
                            <span className="font-medium text-[var(--poly-fg,#e5e5e8)]">
                              {entry.target || '-'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Card Footer: Target occurrences + row action toolbar */}
                    <div
                      className="translate-card-footer flex flex-wrap items-center gap-2 border-t border-[var(--poly-border,#1a1a21)]/80 px-4 py-2"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {entry.target && targetOccurrenceCount > 1 && (
                        <AppTooltip label={`Used ${targetOccurrenceCount} times`} focusable={false}>
                          <span className="inline-flex h-[22px] cursor-default select-none items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 font-mono text-[10.5px] tabular-nums text-[#838592]">
                            <Repeat2 size={11} strokeWidth={2} className="shrink-0 opacity-60" />
                            <span>{targetOccurrenceCount}×</span>
                          </span>
                        </AppTooltip>
                      )}
                      {renderRowToolbar(entry)}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {PaginationFooter}
      {aiModal}
      {similarityModal}
      {historyModal}
      {needsReviewModal}
    </div>
  )
}
