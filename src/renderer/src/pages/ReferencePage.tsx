import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowRight,
  BookOpen,
  BookText,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  ClipboardPaste,
  Code2,
  Copy,
  CirclePlus,
  FolderPlus,
  ExternalLink,
  Eye,
  Flag,
  FlaskConical,
  GraduationCap,
  Hash,
  History,
  Languages,
  LayoutGrid,
  Loader2,
  MapPin,
  Package,
  PanelBottomClose,
  PanelBottomOpen,
  Pencil,
  ScrollText,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  UserCog,
  UsersRound,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { GameDataFolderModal } from '@/components/reference/GameDataFolderModal'
import characterCreationSourceIndex from '@/data/characterCreationSources.json'
import { GameDataSourceModal } from '@/components/reference/GameDataSourceModal'
import { ModalShell } from '@/components/shared/ModalShell'
import { HighlightedTextarea } from '@/components/shared/HighlightedTextarea'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { FloatingItemPager } from '@/components/shared/FloatingItemPager'
import { StyledWebview } from '@/components/shared/StyledWebview'
import { TextSearchInput } from '@/components/shared/TextSearchInput'
import { AITranslateModal } from '@/components/translation/AITranslateModal'
import { SimilarityExamplesModal } from '@/components/translation/SimilarityExamplesModal'
import { TranslationHistoryDialog } from '@/components/translation/TranslationHistoryDialog'
import { NeedsReviewNoteModal } from '@/components/translation/NeedsReviewNoteModal'
import { NotesButton } from '@/components/shared/NotesButton'
import {
  type ReviewStatus,
  type TranslationSessionEntry,
  useTranslationSession
} from '@/context/TranslationSession'
import {
  getReferenceCatalog,
  type ReferenceCatalogEntry,
  type ReferenceCategory,
  type ReferenceQuestObjective
} from '@/data/gameReference'
import {
  loadGameDataOverrides,
  mergeGameDataEntries,
  referenceEntryKey,
  saveGameDataOverrides
} from '@/data/gameDataOverrides'
import { useRetainedMemo } from '@/hooks/useRetainedMemo'
import { useSessionStructure } from '@/hooks/useSessionStructure'
import { cn } from '@/lib/utils'
import { extractLarianTags, type TextSelection, wrapSelectionWithTag } from '@/utils/larianTags'
import { renderSource } from '@/utils/renderSource'
import { normalizeSearchText, stripSearchDiacritics } from '@/utils/search'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'
import { useTranslateToolbarCustomization, type RowToolbarItemId } from '@/features/translate/utils/toolbarCustomization'

const CATEGORIES: Array<{ label: string; value: ReferenceCategory; group: 'world' | 'systems' }> = [
  { label: 'Quests', value: 'Quest', group: 'world' },
  { label: 'Locations', value: 'Location', group: 'world' },
  { label: 'Books', value: 'Book', group: 'world' },
  { label: 'Items', value: 'Item', group: 'world' },
  { label: 'Alchemy', value: 'Alchemy', group: 'world' },
  { label: 'NPCs', value: 'NPC', group: 'world' },
  { label: 'Char. Creation', value: 'Character Creation', group: 'world' },
  { label: 'Tutorials', value: 'Tutorial', group: 'world' },
  { label: 'Inspiration', value: 'Inspiration', group: 'world' },
  { label: 'Mechanics', value: 'Mechanics', group: 'systems' },
  { label: 'Interface', value: 'Interface', group: 'systems' },
  { label: 'Photo Mode', value: 'Photo Mode', group: 'systems' }
]
const TITLE_TRANSLATION_PREFERENCE = 'polyhedron:game-data:show-translated-item-titles'
const CHARACTER_CREATION_UNCOMPLETED_ONLY_PREFERENCE = 'polyhedron:game-data:character-creation-uncompleted-only'
const WIKI_PANE_PREFERENCE = 'polyhedron:game-data:show-wiki-pane'
const GAME_DATA_STATE_KEY = 'polyhedron:game-data:ui-state'

interface GameDataUiState {
  category?: ReferenceCategory
  query?: string
  matchCase?: boolean
  wholeWord?: boolean
  untranslatedOnly?: boolean
  showContentUid?: boolean
  selectedByCategory?: Partial<Record<ReferenceCategory, string>>
}

function readGameDataUiState(): GameDataUiState {
  try {
    return JSON.parse(window.sessionStorage.getItem(GAME_DATA_STATE_KEY) ?? '{}') as GameDataUiState
  } catch {
    return {}
  }
}

function usePersistedSet(key: string, initial: Set<string>): [Set<string>, React.Dispatch<React.SetStateAction<Set<string>>>, boolean] {
  const [hasSavedState] = useState(() => {
    try {
      return window.localStorage.getItem(key) !== null
    } catch {
      return false
    }
  })
  const [value, setValue] = useState<Set<string>>(() => {
    try {
      const saved = window.localStorage.getItem(key)
      return saved ? new Set(JSON.parse(saved) as string[]) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify([...value]))
    } catch {
      // Preserve the state for this mounted route when local storage is unavailable.
    }
  }, [key, value])
  return [value, setValue, hasSavedState]
}

function useScrollSelectedEntry(
  listRef: React.RefObject<HTMLElement | null>,
  selectedName: string | undefined,
  layoutKey = ''
): void {
  const hasRevealedSelection = useRef(false)
  useEffect(() => {
    if (!selectedName || hasRevealedSelection.current) return
    let frame = 0
    let attempts = 0
    const scrollSelectedIntoView = () => {
      const list = listRef.current
      const selected = list?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
      if (list && selected) {
        const listBounds = list.getBoundingClientRect()
        const selectedBounds = selected.getBoundingClientRect()
        const listCenter = listBounds.top + list.clientHeight / 2
        const selectedCenter = selectedBounds.top + selectedBounds.height / 2
        const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight)
        list.scrollTop = Math.min(maxScroll, Math.max(0, list.scrollTop + selectedCenter - listCenter))
        hasRevealedSelection.current = true
        return
      }
      if (attempts++ < 12) frame = window.requestAnimationFrame(scrollSelectedIntoView)
      else hasRevealedSelection.current = true
    }
    frame = window.requestAnimationFrame(scrollSelectedIntoView)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [layoutKey, listRef, selectedName])
}

function iconFor(category: string): typeof Swords {
  if (category === 'Quest') return ScrollText
  if (category === 'Book') return BookOpen
  if (category === 'Item') return Package
  if (category === 'Alchemy') return FlaskConical
  if (category === 'NPC') return UsersRound
  if (category === 'Location') return MapPin
  if (category === 'Character Creation') return UserCog
  if (category === 'Tutorial') return GraduationCap
  if (category === 'Inspiration') return Sparkles
  if (category === 'Mechanics') return SlidersHorizontal
  if (category === 'Interface') return LayoutGrid
  if (category === 'Photo Mode') return Camera
  if (category === 'Armour') return Shield
  if (category === 'Spell' || category === 'Status') return Sparkles
  if (category === 'Object') return FlaskConical
  if (category === 'Passive') return BookOpen
  return Swords
}
function wikiPath(category: ReferenceCategory, name?: string): string {
  const names: Record<ReferenceCategory, string> = {
    Weapon: 'Weapons',
    Armour: 'Armour',
    Object: 'Objects',
    Passive: 'Passives',
    Spell: 'Spells',
    Status: 'Statuses',
    Interrupt: 'Interrupts',
    Quest: 'Quests',
    Book: 'Books',
    Item: 'Items',
    Alchemy: 'Alchemy',
    NPC: 'List_of_characters',
    Location: 'Locations',
    'Character Creation': 'Character_creation',
    Tutorial: 'Tutorials',
    Inspiration: 'Background_goals',
    Mechanics: 'Feats',
    Interface: 'User_interface',
    'Photo Mode': 'Photo_Mode'
  }
  if (!name) return `/wiki/${names[category]}`
  const [title, section] = name.split('#', 2)
  const pagePath = `/wiki/${encodeURIComponent(title.trim().replace(/\s+/g, '_'))}`
  return section ? `${pagePath}#${encodeURIComponent(section.replace(/\s+/g, '_'))}` : pagePath
}
function QuestTreeList({
  stateKey,
  entries,
  allEntries,
  current,
  onSelect,
  statusByEntry,
  rowsBySource,
  sourceKeysByPrefix,
  showTranslatedTitles,
  selectedObjective,
  onSelectObjective,
  collapseSectionsByDefault = false,
  searching = false,
  onAddToSection
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  allEntries: ReferenceCatalogEntry[]
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  statusByEntry: Map<string, ReferenceStatusCounts>
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  selectedObjective: { questName: string; objective: FlattenedQuestObjective } | null
  onSelectObjective: (entry: ReferenceCatalogEntry, objective: FlattenedQuestObjective) => void
  collapseSectionsByDefault?: boolean
  searching?: boolean
  onAddToSection?: (section: string) => void
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  const hasAutoExpanded = useRef(false)
  const [expanded, setExpanded] = usePersistedSet(`polyhedron:game-data:${stateKey}:expanded`, new Set())
  const [expandedObjectives, setExpandedObjectives] = usePersistedSet(`polyhedron:game-data:${stateKey}:objectives-expanded`, new Set())
  const [expandedSections, setExpandedSections, expandedSectionsWereSaved] = usePersistedSet(`polyhedron:game-data:${stateKey}:expanded-sections`, new Set())
  const [collapsedSections, setCollapsedSections, collapsedSectionsWereSaved] = usePersistedSet(`polyhedron:game-data:${stateKey}:collapsed-sections`, new Set())
  const byName = useMemo(() => new Map(allEntries.map((entry) => [entry.name, entry])), [allEntries])
  const referenced = useMemo(
    () => new Set(entries.flatMap((entry) => entry.category === 'Location' ? entry.subLocations ?? [] : entry.subquests ?? [])),
    [entries]
  )
  const roots = entries.filter((entry) => !referenced.has(entry.name))
  useEffect(() => {
    if (!current || hasAutoExpanded.current) return
    hasAutoExpanded.current = true
    if (collapseSectionsByDefault ? expandedSectionsWereSaved : collapsedSectionsWereSaved) return
    const allReferenced = new Set(allEntries.flatMap((entry) => entry.category === 'Location' ? entry.subLocations ?? [] : entry.subquests ?? []))
    const allRoots = allEntries.filter((entry) => !allReferenced.has(entry.name))
    const findPath = (entry: ReferenceCatalogEntry, ancestors: Set<string>): string[] | null => {
      if (entry.name === current.name) return [entry.name]
      if (ancestors.has(entry.name)) return null
      const nextAncestors = new Set(ancestors).add(entry.name)
      const childNames = entry.category === 'Location' ? entry.subLocations ?? [] : entry.subquests ?? []
      for (const childName of childNames) {
        const child = byName.get(childName)
        const childPath = child ? findPath(child, nextAncestors) : null
        if (childPath) return [entry.name, ...childPath]
      }
      return null
    }
    const path = allRoots.map((entry) => findPath(entry, new Set())).find((candidate) => candidate !== null)
    if (!path) return
    setExpanded((previous) => new Set([...previous, ...path.slice(0, -1)]))
    const section = byName.get(path[0]!)?.section || 'Other quests'
    if (collapseSectionsByDefault) {
      setExpandedSections((previous) => new Set(previous).add(section))
    } else {
      setCollapsedSections((previous) => {
        if (!previous.has(section)) return previous
        const next = new Set(previous)
        next.delete(section)
        return next
      })
    }
  }, [allEntries, byName, collapseSectionsByDefault, current?.name, collapsedSectionsWereSaved, expandedSectionsWereSaved, setCollapsedSections, setExpanded, setExpandedSections])
  useScrollSelectedEntry(listRef, current?.name, `${[...expanded].join('|')}:${[...expandedObjectives].join('|')}:${[...expandedSections].join('|')}:${[...collapsedSections].join('|')}`)
  const sections = useMemo(() => {
    const groups = new Map<string, ReferenceCatalogEntry[]>()
    for (const entry of roots) {
      const section = entry.section || 'Other quests'
      const group = groups.get(section)
      if (group) group.push(entry)
      else groups.set(section, [entry])
    }
    return [...groups]
  }, [roots])
  const toggleSection = (section: string) => {
    const setSections = collapseSectionsByDefault ? setExpandedSections : setCollapsedSections
    setSections((previous) => {
      const next = new Set(previous)
      if (next.has(section)) next.delete(section)
      else next.add(section)
      return next
    })
  }

  const renderQuest = (entry: ReferenceCatalogEntry, depth = 0, ancestors = new Set<string>()): React.JSX.Element => {
    const childNames = entry.category === 'Location' ? entry.subLocations ?? [] : entry.subquests ?? []
    const childEntries = childNames
      .map((name) => byName.get(name))
      .filter((child): child is ReferenceCatalogEntry => child !== undefined && !ancestors.has(child.name))
    const hasChildren = childEntries.length > 0
    const selected = current?.name === entry.name
    const objectiveNodes = entry.category === 'Quest' ? flattenQuestObjectiveNodes(entry.objectives ?? []) : []
    const hasObjectives = objectiveNodes.length > 0
    const open = expanded.has(entry.name) || expandedObjectives.has(entry.name)
    const titleRows = referenceTitleRows(entry, rowsBySource)
    const translatedTitle = showTranslatedTitles
      ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
      : undefined
    const nextAncestors = new Set(ancestors).add(entry.name)
    return (
      <div key={`${entry.name}:${depth}`}>
        <div className={cn(
          'group relative flex min-w-0 items-center gap-1 before:content-[\'\'] before:pointer-events-none before:absolute before:inset-0 before:rounded-md before:transition-colors',
          selected ? 'before:bg-amber-500/10' : 'hover:before:bg-[var(--poly-surface-elevated,#262626)]'
        )} style={{ paddingLeft: depth * 12 }}>
          {hasChildren || hasObjectives ? (
            <button
              type="button"
              aria-label={`${open ? 'Collapse' : 'Expand'} ${entry.name}`}
              aria-expanded={open}
              onClick={() => {
                const shouldOpen = !open
                setExpanded((previous) => {
                  const next = new Set(previous)
                  shouldOpen ? next.add(entry.name) : next.delete(entry.name)
                  return next
                })
                setExpandedObjectives((previous) => {
                  const next = new Set(previous)
                  shouldOpen ? next.add(entry.name) : next.delete(entry.name)
                  return next
                })
              }}
              className="flex h-7 w-6 shrink-0 items-center justify-center rounded text-neutral-500 hover:text-neutral-200"
            >
              {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : (
            <span className="w-6 shrink-0" aria-hidden="true" />
          )}
          {(() => {
            const stats = statusByEntry.get(referenceEntryKey(entry)) ?? emptyReferenceStatusCounts()
            return <>
              <div className="group relative z-[1] flex min-w-0 flex-1 items-center gap-1 rounded-md px-1">
                <button
                  type="button"
                  onClick={() => onSelect(entry)}
                  data-game-data-selected={selected ? 'true' : undefined}
                  data-game-data-entry-key={referenceEntryKey(entry)}
                  data-game-data-group-path={entry.section || 'Other quests'}
                  className={cn('game-data-quest-title min-w-0 flex-1 truncate rounded-md border-0 px-1 py-1.5 text-left text-[11px] transition-colors', selected ? 'text-amber-300' : 'text-neutral-300 hover:text-neutral-100')}
                >
                  <span className="min-w-0 flex-1 truncate">{entry.category === 'Tutorial' || entry.category === 'Inspiration' ? referenceTitleSource(entry) : entry.name}{translatedTitle && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{stripGameMarkup(translatedTitle)}</span></>}</span>
                </button>
                {entry.category === 'Quest' && onAddToSection && <AppTooltip label="Add entry" focusable={false}>
                  <button
                    type="button"
                    aria-label={`Add entry to ${entry.section || 'Other quests'}`}
                    onClick={() => onAddToSection(entry.section || 'Other quests')}
                    className="game-data-folder-add relative -translate-x-1.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100"
                  >
                    <CirclePlus size={14} className="block shrink-0" />
                  </button>
                </AppTooltip>}
                <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative -translate-x-1.5" />
                <ReferenceStatusRings stats={stats} endIndex={1} className="relative -translate-x-1.5" />
              </div>
              <ReferenceStatusRings stats={stats} startIndex={1} className="relative -translate-x-1.5" />
            </>
          })()}
        </div>
        {open && hasChildren && (
          <div className="mt-0.5 border-l border-[var(--poly-border,#24282f)]" style={{ marginLeft: depth * 12 + 13 }}>
            {childEntries.map((child) => renderQuest(child, depth + 1, nextAncestors))}
          </div>
        )}
        {entry.category === 'Quest' && open && hasObjectives && (
          <div className="mt-0.5 space-y-0.5 border-l border-[var(--poly-border,#24282f)] pl-1" style={{ marginLeft: depth * 12 + 28 }}>
              {objectiveNodes.map((objective) => {
                const objectiveTitleRows = rowsForQuestObjectiveText(entry, `${objective.key}:title`, objective.title, rowsBySource, sourceKeysByPrefix)
                const translatedObjectiveTitle = showTranslatedTitles
                  ? (objectiveTitleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? objectiveTitleRows.find((row) => row.target.trim()))?.target.trim()
                  : undefined
                const objectiveRows = [
                  ...objectiveTitleRows,
                  ...objective.journalEntries.flatMap((text, index) => rowsForQuestObjectiveText(entry, `${objective.key}:description:${index}`, text, rowsBySource, sourceKeysByPrefix))
                ]
                const fieldStats = emptyReferenceStatusCounts()
                objectiveRows.forEach((row) => { fieldStats[entryReviewStatus(row)] += 1; fieldStats.total += 1 })
                const active = selectedObjective?.questName === entry.name && selectedObjective.objective.key === objective.key
                return <div key={objective.key} data-game-data-objective-entry-key={referenceEntryKey(entry)} data-game-data-objective-key={objective.key} className={cn(
                  'group relative flex min-w-0 items-center gap-1 before:content-[\'\'] before:pointer-events-none before:absolute before:inset-0 before:rounded-md before:transition-colors',
                  active ? 'before:bg-amber-500/10' : 'hover:before:bg-[var(--poly-surface-elevated,#262626)]'
                )} style={{ paddingLeft: Math.min(objective.depth, 5) * 10 }}>
                  <div className="group relative z-[1] flex min-w-0 flex-1 items-center gap-1 rounded-md px-1">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectObjective(entry, objective)}
                      className={cn('game-data-objective-title min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-[10px] transition-colors', active ? 'text-amber-300' : 'text-neutral-400 hover:text-neutral-200')}
                    >
                      <span className="mr-1 text-[9px] text-neutral-600">•</span>{objective.title}{translatedObjectiveTitle && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{stripGameMarkup(translatedObjectiveTitle)}</span></>}
                    </button>
                    <ObjectiveMissingFields entry={entry} objective={objective} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative -translate-x-1.5" />
                    <ReferenceStatusRings stats={fieldStats} endIndex={1} className="relative -translate-x-1.5" />
                  </div>
                  <ReferenceStatusRings stats={fieldStats} startIndex={1} className="relative -translate-x-1.5" />
                </div>
              })}
          </div>
        )}
      </div>
    )
  }

  type QuestPagerItem =
    | { kind: 'entry'; entry: ReferenceCatalogEntry; section: string; ancestorNames: string[] }
    | { kind: 'objective'; entry: ReferenceCatalogEntry; objective: FlattenedQuestObjective; section: string; ancestorNames: string[] }

  const flatPagerItems = useMemo<QuestPagerItem[]>(() => {
    const items: QuestPagerItem[] = []
    const walkEntry = (
      entry: ReferenceCatalogEntry,
      section: string,
      ancestorNames: string[],
      visited: Set<string>
    ) => {
      items.push({ kind: 'entry', entry, section, ancestorNames })
      const nextVisited = new Set(visited).add(entry.name)
      const nextAncestors = [...ancestorNames, entry.name]
      const childNames = entry.category === 'Location' ? entry.subLocations ?? [] : entry.subquests ?? []
      const childEntries = childNames
        .map((name) => byName.get(name))
        .filter((child): child is ReferenceCatalogEntry => child !== undefined && !nextVisited.has(child.name))
      for (const child of childEntries) {
        walkEntry(child, section, nextAncestors, nextVisited)
      }
      if (entry.category === 'Quest') {
        const objectiveNodes = flattenQuestObjectiveNodes(entry.objectives ?? [])
        for (const objective of objectiveNodes) {
          items.push({ kind: 'objective', entry, objective, section, ancestorNames: nextAncestors })
        }
      }
    }
    for (const [section, group] of sections) {
      for (const rootEntry of group) {
        walkEntry(rootEntry, section, [], new Set())
      }
    }
    return items
  }, [byName, sections])

  const activePagerIndex = useMemo(() => {
    if (selectedObjective) {
      const idx = flatPagerItems.findIndex(
        (item) =>
          item.kind === 'objective' &&
          item.entry.name === selectedObjective.questName &&
          item.objective.key === selectedObjective.objective.key
      )
      if (idx >= 0) return idx
    }
    if (!current) return -1
    return flatPagerItems.findIndex((item) => item.kind === 'entry' && item.entry.name === current.name)
  }, [current, flatPagerItems, selectedObjective])

  const goToPagerIndex = (index: number) => {
    if (flatPagerItems.length === 0) return
    const clamped = Math.max(0, Math.min(flatPagerItems.length - 1, index))
    const target = flatPagerItems[clamped]
    if (!target) return
    if (collapseSectionsByDefault) {
      setExpandedSections((previous) => new Set([...previous, target.section]))
    } else {
      setCollapsedSections((previous) => {
        if (!previous.has(target.section)) return previous
        const next = new Set(previous)
        next.delete(target.section)
        return next
      })
    }
    if (target.ancestorNames.length > 0) {
      setExpanded((previous) => new Set([...previous, ...target.ancestorNames]))
    }
    if (target.kind === 'objective') {
      onSelectObjective(target.entry, target.objective)
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          listRef.current
            ?.querySelector<HTMLElement>(
              `[data-game-data-objective-key="${CSS.escape(target.objective.key)}"]`
            )
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
      })
    } else {
      onSelect(target.entry)
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          listRef.current
            ?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
      })
    }
  }

  return (
    <>
    <div ref={listRef} className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">
      {sections.map(([section, group]) => {
        const open = searching || (collapseSectionsByDefault
          ? expandedSections.has(section)
          : !collapsedSections.has(section))
        return (
        <section key={section} className="mb-2.5">
          <div className="game-data-folder-row group sticky top-0 z-10 flex items-center rounded bg-[var(--poly-bg,#070709)]/95 px-2 py-1.5 backdrop-blur-sm">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggleSection(section)}
              className="game-data-folder-toggle flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-[9.5px] font-semibold uppercase tracking-[0.1em] text-neutral-500 hover:text-neutral-300"
            >
              {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              <span className="min-w-0 flex-1 truncate">{section.replaceAll(' / ', ' · ')}</span>
            </button>
            {onAddToSection && <AppTooltip label="Add entry" focusable={false}>
              <button type="button" aria-label={`Add entry to ${section}`} onClick={() => onAddToSection(section)} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100">
                <CirclePlus size={13} />
              </button>
            </AppTooltip>}
            <span className="mr-1 min-w-4 text-right font-mono text-[9.5px] font-normal normal-case tracking-normal tabular-nums text-neutral-600">{group.length}</span>
          </div>
          {open && <div className="space-y-0.5">{group.map((entry) => renderQuest(entry))}</div>}
        </section>
      )})}
      {roots.length === 0 && <p className="px-2 py-6 text-center text-xs text-neutral-500">No matching entries found.</p>}
    </div>
    <FloatingItemPager
      activePath="/game-data"
      current={activePagerIndex >= 0 ? activePagerIndex + 1 : 1}
      total={flatPagerItems.length}
      onFirst={() => goToPagerIndex(0)}
      onPrev={() => goToPagerIndex((activePagerIndex >= 0 ? activePagerIndex : 0) - 1)}
      onNext={() => goToPagerIndex((activePagerIndex >= 0 ? activePagerIndex : -1) + 1)}
      onLast={() => goToPagerIndex(flatPagerItems.length - 1)}
    />
    </>
  )
}

interface NpcGroupNode {
  entries: ReferenceCatalogEntry[]
  children: Map<string, NpcGroupNode>
}

interface CharacterCreationFolderNode {
  children: Map<string, CharacterCreationFolderNode>
  entries: ReferenceCatalogEntry[]
}

const compareCharacterCreationLabel = (left: string, right: string): number =>
  left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })

function CharacterCreationTreeList({
  stateKey, entries, current, onSelect, statusByEntry, rowsBySource, sourceKeysByPrefix,
  showTranslatedTitles, customFolders, onAddToFolder
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  statusByEntry: Map<string, ReferenceStatusCounts>
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  customFolders: string[]
  onAddToFolder: (path: string, action: 'folder' | 'entry') => void
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = usePersistedSet(
    `polyhedron:game-data:${stateKey}:folders`,
    new Set(entries.map((entry) => (entry.section || 'Other').split('/')[0]!.trim()))
  )
  const tree = useMemo(() => {
    const root: CharacterCreationFolderNode = { children: new Map(), entries: [] }
    const ensure = (path: string) => {
      let node = root
      for (const part of path.split('/').map((item) => item.trim()).filter(Boolean)) {
        let child = node.children.get(part)
        if (!child) { child = { children: new Map(), entries: [] }; node.children.set(part, child) }
        node = child
      }
      return node
    }
    for (const folder of customFolders) ensure(folder)
    for (const entry of entries) ensure(entry.section || 'Other').entries.push(entry)
    return root
  }, [customFolders, entries])
  useScrollSelectedEntry(listRef, current?.name, [...expanded].join('|'))
  const count = (node: CharacterCreationFolderNode): number => node.entries.length + [...node.children.values()].reduce((total, child) => total + count(child), 0)
  const toggle = (path: string) => setExpanded((previous) => {
    const next = new Set(previous)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  })
  const renderNode = (label: string, node: CharacterCreationFolderNode, parentPath: string, depth: number): React.JSX.Element => {
    const path = parentPath ? `${parentPath} / ${label}` : label
    const open = expanded.has(path)
    const folderCount = count(node)
    return <section key={path} className="mb-1">
      <div className="game-data-folder-row group sticky top-0 z-10 flex items-center rounded bg-[var(--poly-bg,#0c0d0f)] px-2 py-1.5" style={{ paddingLeft: 8 + depth * 12 }}>
        <button type="button" aria-expanded={open} onClick={() => toggle(path)} className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[9px] font-semibold uppercase tracking-[0.1em] text-neutral-500 hover:text-neutral-300">
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <span className="min-w-0 flex-1 truncate">{label}</span>
        </button>
        <AppTooltip label="Add subfolder" focusable={false}><button type="button" aria-label={`Add subfolder to ${path}`} onClick={() => onAddToFolder(path, 'folder')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100"><FolderPlus size={13} /></button></AppTooltip>
        <AppTooltip label="Add entry" focusable={false}><button type="button" aria-label={`Add entry to ${path}`} onClick={() => onAddToFolder(path, 'entry')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100"><CirclePlus size={13} /></button></AppTooltip>
        <span className="ml-1 min-w-4 text-right text-[9px] font-normal normal-case tracking-normal text-neutral-600">{folderCount}</span>
      </div>
      {open && <div>
        {[...node.children].sort(([a], [b]) => compareCharacterCreationLabel(a, b)).map(([childLabel, child]) => renderNode(childLabel, child, path, depth + 1))}
        <div className="space-y-0.5">{[...node.entries].sort((a, b) => compareCharacterCreationLabel(a.name, b.name)).map((entry) => {
          const selected = current?.name === entry.name
          const titleRows = referenceTitleRows(entry, rowsBySource)
          const translatedTitle = showTranslatedTitles
            ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
            : undefined
          return <div key={referenceEntryKey(entry)} className={cn(
            'group relative flex min-w-0 items-center gap-1 before:content-[\'\'] before:pointer-events-none before:absolute before:inset-0 before:rounded-md before:transition-colors',
            selected ? 'before:bg-amber-500/10' : 'hover:before:bg-[var(--poly-surface-elevated,#262626)]'
          )} style={{ paddingLeft: 9 + depth * 12 }}>
            <button type="button" onClick={() => onSelect(entry)} data-game-data-selected={selected ? 'true' : undefined} data-game-data-entry-key={referenceEntryKey(entry)} data-game-data-group-path={path} className={cn('game-data-character-title relative z-[1] min-w-0 flex-1 truncate rounded-md border-0 px-2 py-1.5 text-left text-[11px] transition-colors', selected ? 'text-amber-300' : 'text-neutral-300 hover:text-neutral-100')}>
              {entry.name}{translatedTitle && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{stripGameMarkup(translatedTitle)}</span></>}
            </button>
            <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative z-[1] -translate-x-1.5" />
            <ReferenceStatusRings stats={statusByEntry.get(referenceEntryKey(entry)) ?? emptyReferenceStatusCounts()} className="relative z-[1] -translate-x-1.5" />
          </div>
        })}</div>
      </div>}
    </section>
  }
  const flatCharItems = useMemo(() => {
    const items: Array<{ entry: ReferenceCatalogEntry; ancestorPaths: string[] }> = []
    const walk = (node: CharacterCreationFolderNode, parentPath: string, ancestors: string[]) => {
      for (const [childLabel, child] of [...node.children].sort(([a], [b]) => compareCharacterCreationLabel(a, b))) {
        const path = parentPath ? `${parentPath} / ${childLabel}` : childLabel
        walk(child, path, [...ancestors, path])
      }
      for (const entry of [...node.entries].sort((a, b) => compareCharacterCreationLabel(a.name, b.name))) {
        items.push({ entry, ancestorPaths: ancestors })
      }
    }
    walk(tree, '', [])
    return items
  }, [tree])
  const activeCharIndex = useMemo(
    () => (current ? flatCharItems.findIndex((item) => item.entry.name === current.name) : -1),
    [current, flatCharItems]
  )
  const goToCharIndex = (index: number) => {
    if (flatCharItems.length === 0) return
    const clamped = Math.max(0, Math.min(flatCharItems.length - 1, index))
    const target = flatCharItems[clamped]
    if (!target) return
    if (target.ancestorPaths.length > 0) {
      setExpanded((previous) => new Set([...previous, ...target.ancestorPaths]))
    }
    onSelect(target.entry)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    })
  }
  return (
    <>
      <div ref={listRef} className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">{[...tree.children].sort(([a], [b]) => compareCharacterCreationLabel(a, b)).map(([label, node]) => renderNode(label, node, '', 0))}{entries.length === 0 && <p className="px-2 py-4 text-xs text-neutral-600">No character creation entries found in the loaded localization.</p>}</div>
      <FloatingItemPager
        activePath="/game-data"
        current={activeCharIndex >= 0 ? activeCharIndex + 1 : 1}
        total={flatCharItems.length}
        onFirst={() => goToCharIndex(0)}
        onPrev={() => goToCharIndex((activeCharIndex >= 0 ? activeCharIndex : 0) - 1)}
        onNext={() => goToCharIndex((activeCharIndex >= 0 ? activeCharIndex : -1) + 1)}
        onLast={() => goToCharIndex(flatCharItems.length - 1)}
      />
    </>
  )
}

const NPC_GROUP_ORDER: Record<string, string[]> = {
  '': ['Party and camp', 'Prologue', 'Act One', 'Act Two', 'Act Three', 'Other Planes', 'Other NPCs'],
  'Party and camp': [
    'Origin Characters',
    'Companions',
    'Temporary Companions',
    'Hirelings',
    'Attached Followers',
    'Camp Followers',
    'Other'
  ],
  'Act One': ['Wilderness', 'Underdark', 'Rosymorn Monastery', 'Other Locations'],
  'Act Two': ['Shadow-Cursed Lands', 'Other Locations'],
  'Act Three': ['Rivington', "Wyrm's Crossing", "Baldur's Gate", 'Other Locations']
}

function sortNpcGroups(parentPath: string, labels: string[]): string[] {
  const preferredOrder = NPC_GROUP_ORDER[parentPath]
  if (!preferredOrder) return labels.sort((a, b) => a.localeCompare(b))
  const rank = new Map(preferredOrder.map((label, index) => [label, index]))
  return labels.sort((a, b) => {
    const rankA = rank.get(a)
    const rankB = rank.get(b)
    if (rankA !== undefined || rankB !== undefined) {
      return (rankA ?? Number.MAX_SAFE_INTEGER) - (rankB ?? Number.MAX_SAFE_INTEGER)
    }
    return a.localeCompare(b)
  })
}

function NpcTreeList({
  stateKey,
  entries,
  current,
  onSelect,
  statusByEntry,
  searching,
  rowsBySource,
  sourceKeysByPrefix,
  showTranslatedTitles,
  customFolders,
  onAddToFolder
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  statusByEntry: Map<string, ReferenceStatusCounts>
  searching: boolean
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  customFolders: string[]
  onAddToFolder: (path: string, action: 'folder' | 'entry') => void
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  const hasAutoExpanded = useRef(false)
  const [collapsed, setCollapsed, collapsedWasSaved] = usePersistedSet(`polyhedron:game-data:${stateKey}:collapsed`, new Set())
  const [expanded, setExpanded, expandedWasSaved] = usePersistedSet(`polyhedron:game-data:${stateKey}:expanded`, new Set())
  const groups = useMemo(() => {
    const roots = new Map<string, NpcGroupNode>()
    for (const entry of entries) {
      for (const groupPath of entry.npcGroups?.length ? entry.npcGroups : ['Other NPCs']) {
        const path = groupPath.split(' / ').filter(Boolean)
        if (!path.length) continue
        let siblings = roots
        let node: NpcGroupNode | undefined
        for (const part of path) {
          node = siblings.get(part)
          if (!node) {
            node = { entries: [], children: new Map() }
            siblings.set(part, node)
          }
          siblings = node.children
        }
        if (node && !node.entries.some((item) => item.name === entry.name)) node.entries.push(entry)
      }
    }
    for (const folderPath of customFolders) {
      const path = folderPath.split(' / ').filter(Boolean)
      let siblings = roots
      for (const part of path) {
        let node = siblings.get(part)
        if (!node) { node = { entries: [], children: new Map() }; siblings.set(part, node) }
        siblings = node.children
      }
    }
    return roots
  }, [customFolders, entries])
  useEffect(() => {
    if (hasAutoExpanded.current) return
    const groupPaths = current?.npcGroups ?? []
    if (!groupPaths.length) return
    hasAutoExpanded.current = true
    if (collapsedWasSaved || expandedWasSaved) return
    setCollapsed((previous) => {
      const next = new Set(previous)
      for (const groupPath of groupPaths) {
        const root = groupPath.split(' / ').filter(Boolean)[0]
        if (root) next.delete(root)
      }
      return next
    })
    setExpanded((previous) => {
      const next = new Set(previous)
      for (const groupPath of groupPaths) {
        const parts = groupPath.split(' / ').filter(Boolean)
        for (let index = 1; index < parts.length; index += 1) {
          next.add(parts.slice(0, index + 1).join('/'))
        }
      }
      return next
    })
  }, [collapsedWasSaved, current?.name, current?.npcGroups, expandedWasSaved, setCollapsed, setExpanded])
  useScrollSelectedEntry(listRef, current?.name, `${[...collapsed].join('|')}:${[...expanded].join('|')}`)

  const toggle = (path: string, depth: number): void => {
    const setState = depth === 0 ? setCollapsed : setExpanded
    setState((previous) => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  const countEntries = (node: NpcGroupNode): number =>
    node.entries.length + [...node.children.values()].reduce((total, child) => total + countEntries(child), 0)
  const renderEntry = (entry: ReferenceCatalogEntry, key: string, depth: number, groupPath: string): React.JSX.Element => {
    const titleRows = referenceTitleRows(entry, rowsBySource)
    const translatedTitle = showTranslatedTitles
      ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
      : undefined
    return <button
      key={key}
      type="button"
      onClick={() => onSelect(entry)}
      data-game-data-selected={current?.name === entry.name ? 'true' : undefined}
      data-game-data-entry-key={referenceEntryKey(entry)}
      data-game-data-group-path={groupPath.replaceAll('/', ' / ')}
      className={cn(
        'game-data-list-entry flex min-h-8 w-full items-center rounded-md text-left text-[11px] transition-colors',
        depth === 0 ? 'px-2' : 'px-2',
        current?.name === entry.name ? 'bg-amber-500/10 text-amber-300' : 'text-neutral-300'
      )}
      style={{ paddingLeft: `${12 + depth * 12}px`, paddingRight: 0 }}
    >
      <span className="min-w-0 flex-1 truncate">{entry.name}{translatedTitle && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{stripGameMarkup(translatedTitle)}</span></>}</span>
      <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative -translate-x-1.5" />
      <ReferenceStatusRings stats={statusByEntry.get(referenceEntryKey(entry)) ?? emptyReferenceStatusCounts()} className="relative -translate-x-1.5" />
    </button>
  }
  const renderGroup = (label: string, node: NpcGroupNode, path: string, depth: number): React.JSX.Element => {
    const open = searching || (depth === 0 ? !collapsed.has(path) : expanded.has(path))
    const addSubfolder = node.children.size > 0 && node.entries.length === 0
    const headerClass = depth === 0
      ? 'sticky top-0 z-10 bg-[var(--poly-bg,#0c0d0f)] px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-neutral-500'
      : 'px-3 py-1.5 text-[11px] text-neutral-400'
    return (
      <div key={path}>
        <div className={cn('game-data-folder-row group flex w-full items-center gap-1.5 rounded', headerClass)}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => toggle(path, depth)}
          className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left hover:text-neutral-200"
        >
          {open ? <ChevronDown size={depth === 0 ? 12 : 11} /> : <ChevronRight size={depth === 0 ? 12 : 11} />}
          <span className="flex-1">{label}</span>
        </button>
        <AppTooltip
          label={addSubfolder ? 'Add subfolder' : 'Add entry'}
          focusable={false}
        >
          <button
            type="button"
            aria-label={`${addSubfolder ? 'Add subfolder to' : 'Add entry to'} ${label}`}
            onClick={() => onAddToFolder(path, addSubfolder ? 'folder' : 'entry')}
            className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100"
          >
            {addSubfolder
              ? <FolderPlus size={14} className="block shrink-0" />
              : <CirclePlus size={14} className="block shrink-0" />}
          </button>
        </AppTooltip>
        <span className="mr-1 min-w-4 text-right text-[9px] font-normal normal-case tracking-normal text-neutral-600">{countEntries(node)}</span>
        </div>
        {open && (
          <div className={depth === 0 ? '' : 'ml-2 border-l border-[var(--poly-border,#24282f)]'}>
            {sortNpcGroups(path, [...node.children.keys()]).map((childLabel) => {
              const child = node.children.get(childLabel)!
              return (
              renderGroup(childLabel, child, `${path}/${childLabel}`, depth + 1)
              )
            })}
            {node.entries
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((entry) => renderEntry(entry, `${path}/${entry.name}`, depth + 1, path))}
          </div>
        )}
      </div>
    )
  }

  const flatNpcItems = useMemo(() => {
    const items: Array<{ entry: ReferenceCatalogEntry; rootLabel: string; subPaths: string[] }> = []
    const walk = (node: NpcGroupNode, path: string, rootLabel: string, subPaths: string[]) => {
      for (const childLabel of sortNpcGroups(path, [...node.children.keys()])) {
        const child = node.children.get(childLabel)!
        const nextPath = `${path}/${childLabel}`
        walk(child, nextPath, rootLabel, [...subPaths, nextPath])
      }
      for (const entry of [...node.entries].sort((a, b) => a.name.localeCompare(b.name))) {
        items.push({ entry, rootLabel, subPaths })
      }
    }
    for (const rootLabel of sortNpcGroups('', [...groups.keys()])) {
      walk(groups.get(rootLabel)!, rootLabel, rootLabel, [])
    }
    return items
  }, [groups])
  const activeNpcIndex = useMemo(
    () => (current ? flatNpcItems.findIndex((item) => item.entry.name === current.name) : -1),
    [current, flatNpcItems]
  )
  const goToNpcIndex = (index: number) => {
    if (flatNpcItems.length === 0) return
    const clamped = Math.max(0, Math.min(flatNpcItems.length - 1, index))
    const target = flatNpcItems[clamped]
    if (!target) return
    setCollapsed((previous) => {
      if (!previous.has(target.rootLabel)) return previous
      const next = new Set(previous)
      next.delete(target.rootLabel)
      return next
    })
    if (target.subPaths.length > 0) {
      setExpanded((previous) => new Set([...previous, ...target.subPaths]))
    }
    onSelect(target.entry)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    })
  }

  return (
    <>
    <div ref={listRef} className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">
      {sortNpcGroups('', [...groups.keys()]).map((label) => {
        const node = groups.get(label)!
        return renderGroup(label, node, label, 0)
      })}
      {entries.length === 0 && <p className="px-2 py-4 text-xs text-neutral-600">No NPCs found.</p>}
    </div>
    <FloatingItemPager
      activePath="/game-data"
      current={activeNpcIndex >= 0 ? activeNpcIndex + 1 : 1}
      total={flatNpcItems.length}
      onFirst={() => goToNpcIndex(0)}
      onPrev={() => goToNpcIndex((activeNpcIndex >= 0 ? activeNpcIndex : 0) - 1)}
      onNext={() => goToNpcIndex((activeNpcIndex >= 0 ? activeNpcIndex : -1) + 1)}
      onLast={() => goToNpcIndex(flatNpcItems.length - 1)}
    />
    </>
  )
}

interface ItemFolderNode {
  entries: ReferenceCatalogEntry[]
  children: Map<string, ItemFolderNode>
}

function AlchemyTreeList({
  stateKey, entries, current, onSelect, statusByEntry, rowsBySource, sourceKeysByPrefix,
  showTranslatedTitles, searching, categoryLabelSources
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  statusByEntry: Map<string, ReferenceStatusCounts>
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  searching: boolean
  categoryLabelSources: Record<string, string>
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = usePersistedSet(`polyhedron:game-data:${stateKey}:expanded`, new Set(['Ingredients', 'Potions', 'Elixirs', 'Grenades', 'Coatings']))
  const groups = useMemo(() => {
    const result = new Map<string, Map<string, ReferenceCatalogEntry[]>>()
    for (const entry of entries) {
      const [parent = 'Other', child = ''] = (entry.alchemyGroup ?? 'Other').split(' / ', 2)
      if (!result.has(parent)) result.set(parent, new Map())
      const children = result.get(parent)!
      if (child) {
        if (!children.has(child)) children.set(child, [])
        children.get(child)!.push(entry)
      } else {
        if (!children.has('')) children.set('', [])
        children.get('')!.push(entry)
      }
    }
    return result
  }, [entries])
  useScrollSelectedEntry(listRef, current?.name, [...expanded].join('|'))
  const toggle = (key: string) => setExpanded((previous) => {
    const next = new Set(previous)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const order = ['Ingredients', 'Extracts', 'Potions', 'Elixirs', 'Grenades', 'Coatings']
  const displayChildLabel = (label: string) => label === 'Sublimates' ? 'Sublimate' : label === 'Vitriols' ? 'Vitriol' : label
  const categoryLabelEntry = (name: string): ReferenceCatalogEntry => ({
    name,
    description: '',
    category: 'Alchemy',
    id: `ALCHEMY_CATEGORY_${name}`,
    alchemyGroup: `Category labels / ${name}`,
    alchemyCategoryLabel: true,
    ...(categoryLabelSources[referenceEntryKey({ name, category: 'Alchemy' })]
      ? { sourceName: categoryLabelSources[referenceEntryKey({ name, category: 'Alchemy' })] }
      : {})
  })
  const renderCategoryLabel = (name: string, className: string) => {
    const labelEntry = categoryLabelEntry(name)
    const titleRows = referenceTitleRows(labelEntry, rowsBySource)
    const translation = showTranslatedTitles
      ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
      : undefined
    return <>
      <span className={cn('min-w-0 truncate', className)}>{name}</span>
      {translation && <><span className="shrink-0 text-neutral-600"> · </span><span className="min-w-0 truncate font-normal normal-case tracking-normal text-[var(--poly-accent)]">{stripGameMarkup(translation)}</span></>}
    </>
  }
  const renderCategoryEditButton = (name: string) => <AppTooltip label={`Translate ${name}`} focusable={false}>
    <button type="button" aria-label={`Translate ${name}`} onClick={() => onSelect(categoryLabelEntry(name))} className="game-data-folder-add mr-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-500 opacity-0 transition hover:bg-[var(--poly-surface-elevated,#1c1f24)] hover:text-[var(--poly-accent)] group-hover:opacity-100 focus:opacity-100">
      <ArrowRight size={12} className="block shrink-0" />
    </button>
  </AppTooltip>
  const entryIcon = (entry?: ReferenceCatalogEntry, className = 'h-4 w-4') => entry?.icon
    ? <img src={entry.icon} alt="" loading="lazy" className={cn('shrink-0 object-contain', className)} />
    : <FlaskConical aria-hidden="true" className={cn('shrink-0 text-amber-300/70', className)} />
  const flatAlchemyItems = useMemo(() => {
    const items: Array<{ entry: ReferenceCatalogEntry; expandKeys: string[] }> = []
    const sortedParents = [...groups].sort(([a], [b]) => {
      const ai = order.indexOf(a); const bi = order.indexOf(b)
      return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || a.localeCompare(b)
    })
    for (const [parent, children] of sortedParents) {
      for (const [child, rows] of [...children].sort(([a], [b]) => a.localeCompare(b))) {
        const expandKeys = child ? [parent, `${parent}/${child}`] : [parent]
        for (const entry of rows) {
          items.push({ entry, expandKeys })
        }
      }
    }
    return items
  }, [groups])
  const activeAlchemyIndex = useMemo(
    () => (current ? flatAlchemyItems.findIndex((item) => item.entry.name === current.name) : -1),
    [current, flatAlchemyItems]
  )
  const goToAlchemyIndex = (index: number) => {
    if (flatAlchemyItems.length === 0) return
    const clamped = Math.max(0, Math.min(flatAlchemyItems.length - 1, index))
    const target = flatAlchemyItems[clamped]
    if (!target) return
    setExpanded((previous) => new Set([...previous, ...target.expandKeys]))
    onSelect(target.entry)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    })
  }
  return <><div ref={listRef} data-game-data-scroll-target="list" className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">
    {[...groups].sort(([a], [b]) => {
      const ai = order.indexOf(a); const bi = order.indexOf(b)
      return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || a.localeCompare(b)
    }).map(([parent, children]) => {
      const parentCount = [...children.values()].reduce((sum, rows) => sum + rows.length, 0)
      const hasNested = [...children.keys()].some(Boolean)
      const parentOpen = searching || expanded.has(parent)
      const parentIconEntry = [...children.values()].flat().sort((a, b) => a.name.localeCompare(b.name))[0]
      const renderEntry = (entry: ReferenceCatalogEntry, depth = 0) => {
        const selected = current?.name === entry.name
        const titleRows = referenceTitleRows(entry, rowsBySource)
        const translation = showTranslatedTitles
          ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
          : undefined
        return <div key={referenceEntryKey(entry)} className={cn(
          'group relative flex min-w-0 items-center gap-1 before:content-[\'\'] before:pointer-events-none before:absolute before:inset-0 before:rounded-md before:transition-colors',
          selected ? 'before:bg-amber-500/10' : 'hover:before:bg-[var(--poly-surface-elevated,#262626)]'
        )} style={{ paddingLeft: depth * 10 }}>
          <button type="button" onClick={() => onSelect(entry)} data-game-data-selected={selected ? 'true' : undefined} data-game-data-entry-key={referenceEntryKey(entry)} data-game-data-group-path={entry.alchemyGroup ?? parent} className={cn('game-data-alchemy-title relative z-[1] min-w-0 flex-1 truncate rounded-md border-0 px-2 py-1.5 text-left text-[11px] transition-colors', selected ? 'text-amber-300' : 'text-neutral-300 hover:text-neutral-100')}>
            <span className="inline-flex min-w-0 items-center gap-1.5">{entryIcon(entry, 'h-4 w-4')}<span className="truncate">{entry.name}</span>{translation && <><span className="shrink-0 text-neutral-500"> · </span><span className="truncate text-[var(--poly-accent)]">{stripGameMarkup(translation)}</span></>}</span>
          </button>
          <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative z-[1] -translate-x-1.5" />
          <ReferenceStatusRings stats={statusByEntry.get(referenceEntryKey(entry)) ?? emptyReferenceStatusCounts()} className="relative z-[1] -translate-x-1.5" />
        </div>
      }
      return <section key={parent} className="mb-2">
        <div className="game-data-folder-row group sticky top-0 z-10 flex items-center rounded bg-[var(--poly-bg,#0c0d0f)] px-2 py-1.5">
          <button type="button" aria-expanded={parentOpen} onClick={() => toggle(parent)} className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[9px] font-semibold uppercase tracking-[0.1em] text-neutral-500 hover:text-neutral-300">
            {parentOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}{entryIcon(parentIconEntry, 'h-4 w-4')}
            {['Ingredients', 'Extracts', 'Potions', 'Elixirs', 'Grenades', 'Coatings'].includes(parent)
              ? <span className="inline-flex min-w-0 flex-1 items-center gap-1">{renderCategoryLabel(parent, '')}</span>
              : <span className="min-w-0 flex-1 truncate">{parent}</span>}
          </button>
          {['Ingredients', 'Extracts', 'Potions', 'Elixirs', 'Grenades', 'Coatings'].includes(parent) && <>
            <ReferenceMissingFields entry={categoryLabelEntry(parent)} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} />
            {renderCategoryEditButton(parent)}
          </>}
          <span className="mr-1 min-w-4 text-right text-[9px] text-neutral-600">{parentCount}</span>
        </div>
        {parentOpen && <div className="space-y-0.5">
          {[...children].sort(([a], [b]) => a.localeCompare(b)).map(([child, rows]) => child
            ? <div key={child}>
                {hasNested && <div className="group ml-4 flex h-7 w-[calc(100%-1rem)] items-center rounded text-[10px] text-neutral-400 hover:bg-[var(--poly-surface-elevated,#1c1f24)] hover:text-neutral-200">
                  <button type="button" aria-expanded={searching || expanded.has(`${parent}/${child}`)} onClick={() => toggle(`${parent}/${child}`)} className="game-data-folder-toggle flex h-full min-w-0 flex-1 items-center gap-1.5 rounded px-2 text-left">
                    {searching || expanded.has(`${parent}/${child}`) ? <ChevronDown size={11} /> : <ChevronRight size={11} />}{entryIcon(rows[0], 'h-4 w-4')}
                    {parent === 'Extracts'
                      ? <span className="inline-flex min-w-0 flex-1 items-center gap-1">{renderCategoryLabel(displayChildLabel(child), '')}</span>
                      : <span className="min-w-0 flex-1 truncate">{child}</span>}
                  </button>
                  {parent === 'Extracts' && <>
                    <ReferenceMissingFields entry={categoryLabelEntry(displayChildLabel(child))} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} />
                    {renderCategoryEditButton(displayChildLabel(child))}
                  </>}
                  <span className="mr-2 text-[9px] text-neutral-600">{rows.length}</span>
                </div>}
                {(searching || expanded.has(`${parent}/${child}`)) && <div className="space-y-0.5 border-l border-[var(--poly-border,#24282f)] ml-6 pl-1">{rows.map((entry) => renderEntry(entry))}</div>}
              </div>
            : rows.map((entry) => renderEntry(entry)))}
        </div>}
      </section>
    })}
    {entries.length === 0 && <p className="px-2 py-4 text-xs text-neutral-600">No alchemy entries found.</p>}
  </div>
  <FloatingItemPager
    activePath="/game-data"
    current={activeAlchemyIndex >= 0 ? activeAlchemyIndex + 1 : 1}
    total={flatAlchemyItems.length}
    onFirst={() => goToAlchemyIndex(0)}
    onPrev={() => goToAlchemyIndex((activeAlchemyIndex >= 0 ? activeAlchemyIndex : 0) - 1)}
    onNext={() => goToAlchemyIndex((activeAlchemyIndex >= 0 ? activeAlchemyIndex : -1) + 1)}
    onLast={() => goToAlchemyIndex(flatAlchemyItems.length - 1)}
  />
  </>
}

function ItemTreeList({
  stateKey,
  entries,
  current,
  onSelect,
  searching,
  statusByEntry,
  rowsBySource,
  sourceKeysByPrefix,
  showTranslatedTitles,
  onAddToFolder,
  customFolders,
  customGroupsByEntry
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  searching: boolean
  statusByEntry: Map<string, ReferenceStatusCounts>
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  onAddToFolder: (path: string, action: 'folder' | 'entry') => void
  customFolders: string[]
  customGroupsByEntry: Record<string, string[]>
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  const hasAutoExpanded = useRef(false)
  const hasCheckedCustomSelection = useRef(false)
  const [expandedSections, setExpandedSections, expandedSectionsWereSaved] = usePersistedSet(
    `polyhedron:game-data:${stateKey}:expanded-sections`,
    new Set(['Equipment types', 'Magic equipment', 'Consumables', 'Miscellaneous', 'World'])
  )
  const [expandedTypes, setExpandedTypes, expandedTypesWereSaved] = usePersistedSet(`polyhedron:game-data:${stateKey}:expanded-types`, new Set())
  const groups = useMemo(() => {
    const result = new Map<
      string,
      Map<string, { items: ReferenceCatalogEntry[]; subtypes: Map<string, ReferenceCatalogEntry[]> }>
    >()
    for (const [section, types] of [
      ['Equipment types', [
        'Amulets', 'Armour', 'Camp Clothing', 'Cloaks', 'Clothing', 'Footwear', 'Headwear',
        'Handwear', 'Instruments', 'Rings', 'Shields', 'Underwear', 'Melee weapons', 'Ranged weapons'
      ]],
      ['Magic equipment', ['Magic items in Act One', 'Magic items in Act Two', 'Magic items in Act Three']],
      ['Consumables', ['Ammunition', 'Camp Supplies', 'Coatings', 'Dyes', 'Elixirs', 'Grenades', 'Potions', 'Scrolls']],
      ['Miscellaneous', ['Books', 'Containers', 'Notes', 'Other', 'Story Items', 'Valuables']],
      ['World', ['World Objects']]
    ] as Array<[string, string[]]>) {
      result.set(section, new Map(types.map((type) => [type, { items: [], subtypes: new Map() }])))
    }
    for (const entry of entries) {
      for (const group of entry.itemGroups ?? []) {
        let types = result.get(group.section)
        if (!types) result.set(group.section, (types = new Map()))
        let typeGroup = types.get(group.type)
        if (!typeGroup) types.set(group.type, (typeGroup = { items: [], subtypes: new Map() }))
        const items = group.subtype
          ? typeGroup.subtypes.get(group.subtype) ?? []
          : typeGroup.items
        if (group.subtype && !typeGroup.subtypes.has(group.subtype)) {
          typeGroup.subtypes.set(group.subtype, items)
        }
        if (!items.some((item) => item.name === entry.name)) items.push(entry)
      }
    }
    // User-added entries can be associated directly with an existing item type
    // or subtype. Place them in that list instead of creating a duplicate folder.
    for (const entry of entries) {
      for (const groupPath of customGroupsByEntry[referenceEntryKey(entry)] ?? []) {
        const [section, type, subtype] = groupPath.split(' / ').map((part) => part.trim()).filter(Boolean)
        if (!section || !type) continue
        const typeGroup = result.get(section)?.get(type)
        if (!typeGroup) continue
        const items = subtype
          ? typeGroup.subtypes.get(subtype) ?? (() => {
              const created: ReferenceCatalogEntry[] = []
              typeGroup.subtypes.set(subtype, created)
              return created
            })()
          : typeGroup.items
        if (!items.some((item) => item.name === entry.name)) items.push(entry)
      }
    }
    return result
  }, [customGroupsByEntry, entries])
  const customGroups = useMemo(() => {
    const roots = new Map<string, Map<string, ItemFolderNode>>()
    const ensurePath = (section: string, folderPath: string) => {
      const parts = folderPath.split(' / ').map((part) => part.trim()).filter(Boolean)
      if (!parts.length) return
      let siblings = roots.get(section)
      if (!siblings) roots.set(section, (siblings = new Map()))
      let node: ItemFolderNode | undefined
      for (const part of parts) {
        node = siblings.get(part)
        if (!node) {
          node = { entries: [], children: new Map() }
          siblings.set(part, node)
        }
        siblings = node.children
      }
    }
    for (const folder of customFolders) {
      const [section, ...parts] = folder.split(' / ').map((part) => part.trim()).filter(Boolean)
      if (section && parts.length) ensurePath(section, parts.join(' / '))
    }
    for (const entry of entries) {
      for (const folder of customGroupsByEntry[referenceEntryKey(entry)] ?? []) {
        const [section, ...parts] = folder.split(' / ').map((part) => part.trim()).filter(Boolean)
        if (!section || !parts.length) continue
        if (parts.length <= 2 && groups.get(section)?.has(parts[0]!)) continue
        if (parts.length === 3 && groups.get(section)?.get(parts[0]!)?.subtypes.has(parts[1]!)) continue
        ensurePath(section, parts.join(' / '))
        let siblings = roots.get(section)
        let node: ItemFolderNode | undefined
        for (let index = 0; index < parts.length; index += 1) {
          node = siblings?.get(parts[index]!)
          if (!node) break
          if (index === parts.length - 1) node.entries.push(entry)
          siblings = node.children
        }
      }
    }
    return roots
  }, [customFolders, customGroupsByEntry, entries])
  useEffect(() => {
    if (hasAutoExpanded.current || !current?.itemGroups?.length) return
    hasAutoExpanded.current = true
    if (expandedSectionsWereSaved || expandedTypesWereSaved) return
    setExpandedSections((previous) => {
      const next = new Set(previous)
      for (const group of current.itemGroups ?? []) next.add(group.section)
      return next
    })
    setExpandedTypes((previous) => {
      const next = new Set(previous)
      for (const group of current.itemGroups ?? []) {
        next.add(`${group.section}/${group.type}`)
        if (group.subtype) next.add(`${group.section}/${group.type}/${group.subtype}`)
      }
      return next
    })
  }, [current?.name, current?.itemGroups, expandedSectionsWereSaved, expandedTypesWereSaved, setExpandedSections, setExpandedTypes])
  useScrollSelectedEntry(listRef, current?.name, `${[...expandedSections].join('|')}:${[...expandedTypes].join('|')}`)
  const toggleSection = (section: string) =>
    setExpandedSections((previous) => {
      const next = new Set(previous)
      if (next.has(section)) next.delete(section)
      else next.add(section)
      return next
    })
  const toggleType = (key: string) =>
    setExpandedTypes((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const previousCustomFolders = useRef(customFolders)
  useEffect(() => {
    const added = customFolders.filter((folder) => !previousCustomFolders.current.includes(folder))
    previousCustomFolders.current = customFolders
    if (!added.length) return
    setExpandedSections((previous) => new Set([...previous, ...added.map((folder) => folder.split(' / ')[0]!).filter(Boolean)]))
    setExpandedTypes((previous) => {
      const next = new Set(previous)
      for (const folder of added) {
        const [section, ...parts] = folder.split(' / ').map((part) => part.trim()).filter(Boolean)
        if (!section) continue
        for (let index = 1; index <= parts.length; index += 1) next.add(`custom:${section}/${parts.slice(0, index).join('/')}`)
      }
      return next
    })
  }, [customFolders, setExpandedSections, setExpandedTypes])
  useEffect(() => {
    if (!current) return
    if (!hasCheckedCustomSelection.current) {
      hasCheckedCustomSelection.current = true
      if (expandedSectionsWereSaved || expandedTypesWereSaved) return
    }
    const groups = customGroupsByEntry[referenceEntryKey(current)] ?? []
    if (!groups.length) return
    setExpandedSections((previous) => new Set([...previous, ...groups.map((group) => group.split(' / ')[0]!).filter(Boolean)]))
    setExpandedTypes((previous) => {
      const next = new Set(previous)
      for (const group of groups) {
        const [section, ...parts] = group.split(' / ').map((part) => part.trim()).filter(Boolean)
        if (!section) continue
        for (let index = 1; index <= parts.length; index += 1) next.add(`custom:${section}/${parts.slice(0, index).join('/')}`)
      }
      return next
    })
  }, [current?.name, customGroupsByEntry, expandedSectionsWereSaved, expandedTypesWereSaved, setExpandedSections, setExpandedTypes])
  const rarityColor = (rarity?: string): string => {
    switch (rarity?.toLowerCase()) {
      case 'uncommon': return 'text-green-400'
      case 'rare': return 'text-blue-400'
      case 'very rare': return 'text-purple-400'
      case 'legendary': return 'text-orange-400'
      case 'story item': return 'text-orange-400'
      default: return 'text-neutral-300'
    }
  }
  const renderItemEntry = (entry: ReferenceCatalogEntry, entryKey: string, groupPath?: string): React.JSX.Element => {
    const titleRows = referenceTitleRows(entry, rowsBySource)
    const titleTranslation = showTranslatedTitles
      ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
      : undefined
    return <button
      key={entryKey}
      type="button"
      onClick={() => onSelect(entry)}
      data-game-data-selected={current?.name === entry.name ? 'true' : undefined}
      data-game-data-entry-key={referenceEntryKey(entry)}
      data-game-data-group-path={groupPath}
      className={cn(
        'game-data-list-entry game-data-item-entry ml-5 flex min-h-8 w-[calc(100%-1.25rem)] items-center rounded pl-2 pr-0 text-left text-[11px] transition-colors',
        current?.name === entry.name ? 'bg-amber-500/10' : 'hover:bg-[var(--poly-surface-elevated,#262626)]'
      )}
    >
      <span className={cn('min-w-0 flex-1 truncate', rarityColor(entry.rarity))} style={entry.rarity?.toLowerCase() === 'story item' ? { color: '#fb923c' } : undefined}>
        {entry.name}{titleTranslation && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{titleTranslation}</span></>}
      </span>
      <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} className="relative -translate-x-1.5" />
      <ReferenceStatusRings stats={statusByEntry.get(referenceEntryKey(entry)) ?? emptyReferenceStatusCounts()} className="relative -translate-x-1.5" />
    </button>
  }
  const countFolderEntries = (node: ItemFolderNode): number =>
    node.entries.length + [...node.children.values()].reduce((total, child) => total + countFolderEntries(child), 0)
  const renderCustomFolder = (label: string, node: ItemFolderNode, path: string, depth: number): React.JSX.Element => {
    const key = `custom:${path.replaceAll(' / ', '/')}`
    const open = searching || expandedTypes.has(key)
    const addSubfolder = node.children.size > 0 && node.entries.length === 0
    return <div key={key}>
      <div className="game-data-folder-row group flex items-center gap-1.5 rounded px-2 py-1.5" style={{ paddingLeft: `${12 + depth * 12}px` }}>
        <button type="button" aria-expanded={open} onClick={() => toggleType(key)} className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] text-neutral-400 hover:text-neutral-200">
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <span className="flex-1 truncate">{label}</span>
          <span className="text-[9px] text-neutral-600">{countFolderEntries(node)}</span>
        </button>
        <AppTooltip label={addSubfolder ? 'Add subfolder' : 'Add entry'} focusable={false}>
          <button type="button" aria-label={`${addSubfolder ? 'Add subfolder to' : 'Add entry to'} ${label}`} onClick={() => onAddToFolder(path, addSubfolder ? 'folder' : 'entry')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100">
            {addSubfolder ? <FolderPlus size={13} /> : <CirclePlus size={13} />}
          </button>
        </AppTooltip>
      </div>
      {open && <div className="ml-2 border-l border-[var(--poly-border,#24282f)]">
        {[...node.children].sort(([a], [b]) => a.localeCompare(b)).map(([childLabel, child]) => renderCustomFolder(childLabel, child, `${path} / ${childLabel}`, depth + 1))}
        {node.entries.map((entry) => renderItemEntry(entry, `${path}/${entry.name}`, path))}
      </div>}
    </div>
  }
  const flatItemEntries = useMemo(() => {
    const list: Array<{ entry: ReferenceCatalogEntry; section: string; expandTypeKeys: string[] }> = []
    const walkCustom = (section: string, node: ItemFolderNode, path: string, keys: string[]) => {
      for (const [childLabel, child] of [...node.children].sort(([a], [b]) => a.localeCompare(b))) {
        const nextPath = `${path} / ${childLabel}`
        const nextKey = `custom:${nextPath.replaceAll(' / ', '/')}`
        walkCustom(section, child, nextPath, [...keys, nextKey])
      }
      for (const entry of node.entries) {
        list.push({ entry, section, expandTypeKeys: keys })
      }
    }
    for (const [section, types] of groups) {
      for (const [type, typeGroup] of types) {
        const typeKey = `${section}/${type}`
        if (typeGroup.subtypes.size === 0) {
          for (const entry of typeGroup.items) {
            list.push({ entry, section, expandTypeKeys: [typeKey] })
          }
        } else {
          for (const [subtype, items] of typeGroup.subtypes) {
            const subtypeKey = `${typeKey}/${subtype}`
            for (const entry of items) {
              list.push({ entry, section, expandTypeKeys: [typeKey, subtypeKey] })
            }
          }
        }
      }
      const sectionCustom = customGroups.get(section)
      if (sectionCustom) {
        for (const [label, node] of [...sectionCustom].sort(([a], [b]) => a.localeCompare(b))) {
          const path = `${section} / ${label}`
          const key = `custom:${path.replaceAll(' / ', '/')}`
          walkCustom(section, node, path, [key])
        }
      }
    }
    return list
  }, [customGroups, groups])
  const activeItemIndex = useMemo(
    () => (current ? flatItemEntries.findIndex((item) => item.entry.name === current.name) : -1),
    [current, flatItemEntries]
  )
  const goToItemIndex = (index: number) => {
    if (flatItemEntries.length === 0) return
    const clamped = Math.max(0, Math.min(flatItemEntries.length - 1, index))
    const target = flatItemEntries[clamped]
    if (!target) return
    setExpandedSections((previous) => new Set([...previous, target.section]))
    if (target.expandTypeKeys.length > 0) {
      setExpandedTypes((previous) => new Set([...previous, ...target.expandTypeKeys]))
    }
    onSelect(target.entry)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLElement>('[data-game-data-selected="true"]')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    })
  }
  return (
    <>
    <div ref={listRef} className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">
      {[...groups].map(([section, types]) => {
        const sectionOpen = searching || expandedSections.has(section)
        const count = [...types.values()].reduce(
          (total, group) => total + group.items.length + [...group.subtypes.values()].reduce((sum, items) => sum + items.length, 0),
          0
        ) + [...(customGroups.get(section)?.values() ?? [])].reduce((total, node) => total + countFolderEntries(node), 0)
        return (
          <section key={section} className="mb-1">
            <div className="game-data-folder-row group sticky top-0 z-10 flex items-center gap-1.5 rounded bg-[var(--poly-bg,#0c0d0f)] px-2 py-2">
              <button
                type="button"
                aria-expanded={sectionOpen}
                onClick={() => toggleSection(section)}
                className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-neutral-500 hover:text-neutral-300"
              >
                {sectionOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                <span className="flex-1">{section}</span>
              </button>
              <AppTooltip label="Add subfolder" focusable={false}>
                <button type="button" aria-label={`Add subfolder to ${section}`} onClick={() => onAddToFolder(section, 'folder')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100">
                  <FolderPlus size={13} />
                </button>
              </AppTooltip>
              <span className="mr-1 min-w-4 text-right text-[9px] font-normal normal-case tracking-normal text-neutral-600">{count}</span>
            </div>
            {sectionOpen && <>
            {[...types].map(([type, typeGroup]) => {
              const key = `${section}/${type}`
              const typeOpen = searching || expandedTypes.has(key)
              const typeCount = typeGroup.items.length + [...typeGroup.subtypes.values()].reduce((sum, items) => sum + items.length, 0)
              return (
                <div key={key}>
                  <div className="game-data-folder-row group flex items-center gap-1.5 rounded px-3 py-1.5">
                    <button
                      type="button"
                      aria-expanded={typeOpen}
                      onClick={() => toggleType(key)}
                      className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] text-neutral-400 hover:text-neutral-200"
                    >
                      {typeOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span className="flex-1">{type}</span>
                    </button>
                    <AppTooltip label="Add entry" focusable={false}>
                      <button type="button" aria-label={`Add entry to ${type}`} onClick={() => onAddToFolder(`${section} / ${type}`, 'entry')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100">
                        <CirclePlus size={14} className="block shrink-0" />
                      </button>
                    </AppTooltip>
                    <span className="mr-1 min-w-4 text-right text-[9px] font-normal normal-case tracking-normal text-neutral-600">{typeCount}</span>
                  </div>
                  {typeOpen && typeGroup.subtypes.size === 0 && typeGroup.items.map((entry) => renderItemEntry(entry, `${key}/${entry.name}`, section))}
                  {typeOpen && [...typeGroup.subtypes].map(([subtype, items]) => {
                    const subtypeKey = `${key}/${subtype}`
                    const subtypeOpen = searching || expandedTypes.has(subtypeKey)
                    return (
                      <div key={subtypeKey}>
                        <div className="game-data-folder-row group ml-3 flex w-[calc(100%-0.75rem)] items-center gap-1.5 rounded px-3 py-1.5">
                          <button
                            type="button"
                            aria-expanded={subtypeOpen}
                            onClick={() => toggleType(subtypeKey)}
                            className="game-data-folder-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] text-neutral-400 hover:text-neutral-200"
                          >
                            {subtypeOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                            <span className="flex-1">{subtype}</span>
                          </button>
                          <AppTooltip label="Add entry" focusable={false}>
                            <button type="button" aria-label={`Add entry to ${subtype}`} onClick={() => onAddToFolder(`${section} / ${type} / ${subtype}`, 'entry')} className="game-data-folder-add inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border-strong,#343a33)] text-neutral-500 opacity-0 transition group-hover:opacity-100 focus:opacity-100">
                              <CirclePlus size={14} className="block shrink-0" />
                            </button>
                          </AppTooltip>
                          <span className="mr-1 min-w-4 text-right text-[9px] font-normal normal-case tracking-normal text-neutral-600">{items.length}</span>
                        </div>
                        {subtypeOpen && items.map((entry) => renderItemEntry(entry, `${subtypeKey}/${entry.name}`, section))}
                      </div>
                    )
                  })}
                </div>
              )
            })}
            {[...(customGroups.get(section) ?? new Map<string, ItemFolderNode>())].sort(([a], [b]) => a.localeCompare(b)).map(([label, node]) => renderCustomFolder(label, node, `${section} / ${label}`, 0))}
            </>}
          </section>
        )
      })}
      {entries.length === 0 && <p className="px-2 py-4 text-xs text-neutral-600">No items found.</p>}
    </div>
    <FloatingItemPager
      activePath="/game-data"
      current={activeItemIndex >= 0 ? activeItemIndex + 1 : 1}
      total={flatItemEntries.length}
      onFirst={() => goToItemIndex(0)}
      onPrev={() => goToItemIndex((activeItemIndex >= 0 ? activeItemIndex : 0) - 1)}
      onNext={() => goToItemIndex((activeItemIndex >= 0 ? activeItemIndex : -1) + 1)}
      onLast={() => goToItemIndex(flatItemEntries.length - 1)}
    />
    </>
  )
}
function normalize(value: string): string {
  const cacheKey = `${SOURCE_NORMALIZATION_VERSION}:${value}`
  const cached = normalizedSources.get(cacheKey)
  if (cached !== undefined) return cached
  const normalized = normalizeSearchText(
    // `<br>` separates paragraphs; inline formatting such as `<i>` should
    // disappear without adding spaces around the words it styles.
    value.replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  )
  if (normalizedSources.size >= 50000) normalizedSources.clear()
  normalizedSources.set(cacheKey, normalized)
  return normalized
}
function stripGameMarkup(value: string): string {
  return value
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<br\b[^>]*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
const normalizedSources = new Map<string, string>()
const SOURCE_NORMALIZATION_VERSION = 3
const SOURCE_PREFIX_LENGTH = 32
function rowsForReferenceText(
  text: string,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): TranslationSessionEntry[] {
  const key = normalize(text)
  const exact = rowsBySource.get(key)
  if (exact?.length || key.length < 32) return exact ?? []
  const candidates = sourceKeysByPrefix.get(key.slice(0, SOURCE_PREFIX_LENGTH)) ?? []
  // Wiki descriptions can be shorter than the matching localization string; keep its full text untouched.
  return candidates
    .filter((source) => source.startsWith(`${key} `))
    .flatMap((source) => rowsBySource.get(source) ?? [])
}
function rowsForEntryDescription(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): TranslationSessionEntry[] {
  if (entry.descriptionSourceName?.trim()) return rowsBySource.get(normalize(entry.descriptionSourceName)) ?? []
  return rowsForReferenceText(entry.description, rowsBySource, sourceKeysByPrefix)
}
function rowsForReferenceContent(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): TranslationSessionEntry[] {
  const rows = linkedBookContentSourceTexts(entry, rowsBySource, sourceKeysByPrefix).flatMap((text) =>
    entry.contentSourceNames?.length
      ? rowsBySource.get(normalize(text)) ?? []
      : rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix)
  )
  return [...new Map(rows.map((row) => [row.rowId, row])).values()]
}
type FlattenedQuestField = { text: string; label: 'Objective' | 'Journal entry'; depth: number; key: string }
type FlattenedQuestObjective = { title: string; journalEntries: string[]; depth: number; key: string }
function flattenQuestObjectiveNodes(objectives: ReferenceQuestObjective[]): FlattenedQuestObjective[] {
  const nodes: FlattenedQuestObjective[] = []
  const visit = (items: ReferenceQuestObjective[], path: string, depth: number) => {
    items.forEach((objective, index) => {
      const key = `${path}${index}`
      if (objective.title.trim() && !(objective.children.length > 0 && objective.journalEntries.length === 0)) {
        nodes.push({ title: objective.title, journalEntries: objective.journalEntries, depth, key })
      }
      visit(objective.children, `${key}.`, depth + 1)
    })
  }
  visit(objectives, '', 0)
  return nodes
}
function flattenQuestObjectives(objectives: ReferenceQuestObjective[]): FlattenedQuestField[] {
  const fields: FlattenedQuestField[] = []
  const visit = (nodes: ReferenceQuestObjective[], path: string, depth: number) => {
    nodes.forEach((objective, index) => {
      const key = `${path}${index}`
      if (objective.title.trim() && !(objective.children.length > 0 && objective.journalEntries.length === 0)) {
        fields.push({ text: objective.title, label: 'Objective', depth, key: `${key}:title` })
      }
      objective.journalEntries.forEach((text, journalIndex) => {
        if (text.trim()) fields.push({ text, label: 'Journal entry', depth: depth + 1, key: `${key}:description:${journalIndex}` })
      })
      visit(objective.children, `${key}.`, depth + 1)
    })
  }
  visit(objectives, '', 0)
  return fields
}
function rowsForQuestObjectives(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): TranslationSessionEntry[] {
  const rows = flattenQuestObjectives(entry.objectives ?? [])
    .flatMap(({ text, key }) => rowsForQuestObjectiveText(entry, key, text, rowsBySource, sourceKeysByPrefix))
  return [...new Map(rows.map((row) => [row.rowId, row])).values()]
}
function rowsForQuestObjectiveText(
  entry: ReferenceCatalogEntry,
  fieldKey: string,
  fallbackText: string,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): TranslationSessionEntry[] {
  const associatedSource = entry.questObjectiveSourceNames?.[fieldKey]
  return associatedSource?.trim()
    ? rowsBySource.get(normalize(associatedSource)) ?? []
    : rowsForReferenceText(fallbackText, rowsBySource, sourceKeysByPrefix)
}
function questObjectiveSourcesLinked(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): boolean {
  return flattenQuestObjectives(entry.objectives ?? []).every(({ text, key }) =>
    rowsForQuestObjectiveText(entry, key, text, rowsBySource, sourceKeysByPrefix).length > 0
  )
}
function entrySupportsReadableContent(entry: ReferenceCatalogEntry): boolean {
  return (
    entry.category === 'Book' ||
    (entry.content?.length ?? 0) > 0 ||
    (entry.contentSourceNames?.length ?? 0) > 0 ||
    Boolean(entry.itemGroups?.some((group) => group.type === 'Notes' || group.type === 'Books'))
  )
}
function readableContentLabel(entry: ReferenceCatalogEntry): string {
  if (entry.itemGroups?.some((group) => group.type === 'Notes')) return 'Note text'
  if (entry.category === 'Book' || entry.itemGroups?.some((group) => group.type === 'Books')) return 'Book text'
  return 'Text EN'
}
function linkedBookContentSourceTexts(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>,
  sourceKeysByPrefix: Map<string, string[]>
): string[] {
  const contentTexts = entry.contentSourceNames?.length ? entry.contentSourceNames : entry.content ?? []
  return contentTexts.filter((text) => entry.contentSourceNames?.length
    ? (rowsBySource.get(normalize(text))?.length ?? 0) > 0
    : rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix).length > 0)
}
const catalogRowKeys = new WeakMap(getReferenceCatalog().map((entry, index) => [entry, `${entry.category}:${entry.name}:${index}`] as const))
function LocalTranslationInput({
  value,
  onCommit,
  inputRef,
  onSelectionChange
}: {
  value: string
  onCommit: (value: string) => void
  inputRef?: React.Ref<HTMLTextAreaElement>
  onSelectionChange?: (selection: TextSelection) => void
}): React.JSX.Element {
  return (
    <HighlightedTextarea
      value={value}
      ref={inputRef}
      rows={1}
      autoGrow
      focusRing={false}
      placeholder="Translate here…"
      onBlur={(event) => {
        if (event.currentTarget.value !== value) onCommit(event.currentTarget.value)
      }}
      onSelect={(event) =>
        onSelectionChange?.({
          start: event.currentTarget.selectionStart,
          end: event.currentTarget.selectionEnd
        })
      }
      containerClassName="game-data-translation-input min-h-[42px] rounded-xl border-[var(--poly-border,#1e1e25)] bg-[var(--poly-bg,#0b0b0f)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] focus-within:border-[var(--poly-border-strong,#3d3d4a)]"
      overlayClassName="px-3 py-2 text-[13px] leading-[1.6]"
      className="resize-none px-3 py-2 text-[13px] leading-[1.6]"
    />
  )
}
function gameDataSearchMatches(value: string, query: string, matchCase: boolean, wholeWord: boolean): boolean {
  const needle = query.trim()
  if (!needle) return true
  const haystack = matchCase ? stripSearchDiacritics(value) : normalizeSearchText(value)
  const normalizedNeedle = matchCase ? stripSearchDiacritics(needle) : normalizeSearchText(needle)
  if (!wholeWord) return haystack.includes(normalizedNeedle)
  const escaped = normalizedNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\b)${escaped}(?=$|\\b)`).test(haystack)
}

function GameDataSearch({
  query,
  onSearch,
  placeholder,
  matchCase,
  onMatchCaseChange,
  wholeWord,
  onWholeWordChange,
  showTranslatedTitles,
  onShowTranslatedTitlesChange,
  className
}: {
  query: string
  onSearch: (value: string) => void
  placeholder: string
  matchCase: boolean
  onMatchCaseChange: (value: boolean) => void
  wholeWord: boolean
  onWholeWordChange: (value: boolean) => void
  showTranslatedTitles: boolean
  onShowTranslatedTitlesChange: (value: boolean) => void
  className?: string
}): React.JSX.Element {
  return (
    <TextSearchInput
      value={query}
      onChange={onSearch}
      placeholder={placeholder}
      matchCase={matchCase}
      onMatchCaseChange={onMatchCaseChange}
      matchWholeWord={wholeWord}
      onMatchWholeWordChange={onWholeWordChange}
      leadingToggle={{
        label: 'Translation',
        active: showTranslatedTitles,
        onClick: () => onShowTranslatedTitlesChange(!showTranslatedTitles),
        icon: <Languages size={14} />
      }}
      className={cn('min-w-0 flex-1', className)}
    />
  )
}
function entryReviewStatus(entry: TranslationSessionEntry): ReviewStatus {
  return !entry.target.trim() ? 'untranslated' : (entry.reviewStatus ?? 'needs-review')
}
type ReferenceStatusKey = 'untranslated' | 'not-verified' | 'needs-review' | 'verified'
type ReferenceStatusCounts = Record<ReferenceStatusKey, number> & { total: number }
const REFERENCE_STATUS_ITEMS: Array<{ key: ReferenceStatusKey; label: string; color: string; track: string }> = [
  { key: 'untranslated', label: 'Untranslated', color: '#9ca3af', track: 'rgba(156,163,175,.2)' },
  { key: 'not-verified', label: 'Not verified', color: '#ef4444', track: 'rgba(239,68,68,.2)' },
  { key: 'needs-review', label: 'Needs Review', color: '#eab308', track: 'rgba(234,179,8,.2)' },
  { key: 'verified', label: 'Verified', color: '#10b981', track: 'rgba(16,185,129,.2)' }
]
function emptyReferenceStatusCounts(): ReferenceStatusCounts {
  return { untranslated: 0, 'not-verified': 0, 'needs-review': 0, verified: 0, total: 0 }
}
function referenceTitleSource(entry: ReferenceCatalogEntry): string {
  if (entry.sourceName?.trim()) return entry.sourceName.trim()
  // The game localization uses the origin character's display name without the
  // wiki's disambiguation suffix.
  if (entry.category === 'NPC' && normalize(entry.name) === normalize('The Dark Urge (Origin)')) {
    return 'The Dark Urge'
  }
  if (entry.category === 'NPC') {
    // Some wiki pages use a short heading while the localization uses the
    // character's full in-game title, which is repeated at the start of the
    // wiki description (for example, “Dextor” → “Sapper Dextor”).
    const subject = entry.description.match(/^(.+?)\s+is\b/i)?.[1]?.trim()
    if (subject && normalize(subject) !== normalize(entry.name) && normalize(subject).endsWith(normalize(entry.name))) {
      return subject
    }
  }
  return entry.name
}

function referenceTitleRows(
  entry: ReferenceCatalogEntry,
  rowsBySource: Map<string, TranslationSessionEntry[]>
): TranslationSessionEntry[] {
  if (entry.sourceName?.trim()) {
    const associatedRows = rowsBySource.get(normalize(entry.sourceName))
    if (associatedRows?.length) return associatedRows
  }
  const exactRows = rowsBySource.get(normalize(entry.name))
  if (exactRows?.length) return exactRows
  const fallbackSource = referenceTitleSource(entry)
  return fallbackSource === entry.name ? [] : rowsBySource.get(normalize(fallbackSource)) ?? []
}
function ReferenceMissingFields({
  entry,
  rowsBySource,
  sourceKeysByPrefix,
  className
}: {
  entry: ReferenceCatalogEntry
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  className?: string
}): React.JSX.Element | null {
  const missing: Array<{ marker: string; label: string }> = []
  if (!referenceTitleRows(entry, rowsBySource).length) missing.push({ marker: 'T', label: 'Title EN is missing from the loaded XML' })
  if (
    entry.category !== 'NPC' &&
    entry.category !== 'Character Creation' &&
    !entry.alchemyCategoryLabel &&
    (entry.description.trim().length > 0 || Boolean(entry.descriptionSourceName?.trim())) &&
    !rowsForEntryDescription(entry, rowsBySource, sourceKeysByPrefix).length
  ) {
    missing.push({ marker: 'D', label: 'Description EN is missing from the loaded XML' })
  }
  if (
    (entry.category === 'Book' || entry.itemGroups?.some((group) => group.type === 'Notes')) &&
    !rowsForReferenceContent(entry, rowsBySource, sourceKeysByPrefix).length
  ) {
    const isNote = entry.itemGroups?.some((group) => group.type === 'Notes')
    missing.push({
      marker: 'X',
      label: isNote ? 'Note text EN is missing from the loaded XML' : 'Book text EN is missing from the loaded XML'
    })
  }
  if (entry.category === 'Quest' && flattenQuestObjectives(entry.objectives ?? []).length > 0 && !questObjectiveSourcesLinked(entry, rowsBySource, sourceKeysByPrefix)) {
    missing.push({ marker: 'O', label: 'Quest objectives are missing from the loaded XML' })
  }
  if (!missing.length) return null
  return (
    <span className={cn("ml-1 inline-flex shrink-0 items-center gap-1", className)}>
      {missing.map(({ marker, label }) => (
        <AppTooltip key={marker} label={label}>
          <span
            role="img"
            aria-label={label}
            className="inline-flex h-3.5 min-w-3.5 cursor-default select-none items-center justify-center rounded border border-rose-400/30 bg-rose-500/10 px-0.5 text-[8px] font-bold leading-none text-rose-300"
          >
            {marker}
          </span>
        </AppTooltip>
      ))}
    </span>
  )
}
function ObjectiveMissingFields({
  entry,
  objective,
  rowsBySource,
  sourceKeysByPrefix,
  className
}: {
  entry: ReferenceCatalogEntry
  objective: FlattenedQuestObjective
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  className?: string
}): React.JSX.Element | null {
  const missing: Array<{ marker: 'T' | 'D'; label: string }> = []
  if (!rowsForQuestObjectiveText(entry, `${objective.key}:title`, objective.title, rowsBySource, sourceKeysByPrefix).length) {
    missing.push({ marker: 'T', label: 'Objective title EN is missing from the loaded XML' })
  }
  if (!objective.journalEntries.length || objective.journalEntries.some((text, index) =>
    !rowsForQuestObjectiveText(entry, `${objective.key}:description:${index}`, text, rowsBySource, sourceKeysByPrefix).length
  )) {
    missing.push({ marker: 'D', label: 'Objective description EN is missing from the loaded XML' })
  }
  if (!missing.length) return null
  return <span className={cn("ml-1 inline-flex shrink-0 items-center gap-1", className)}>
    {missing.map(({ marker, label }) => <AppTooltip key={marker} label={label}>
      <span role="img" aria-label={label} className="inline-flex h-3.5 min-w-3.5 cursor-default select-none items-center justify-center rounded border border-rose-400/30 bg-rose-500/10 px-0.5 text-[8px] font-bold leading-none text-rose-300">{marker}</span>
    </AppTooltip>)}
  </span>
}
function ReferenceStatusRings({ stats, startIndex = 0, endIndex, className }: { stats: ReferenceStatusCounts; startIndex?: number; endIndex?: number; className?: string }): React.JSX.Element {
  return (
    <span className={cn('ml-1 inline-flex shrink-0 items-center gap-1.5', className)}>
      {REFERENCE_STATUS_ITEMS.slice(startIndex, endIndex).map((status) => {
        const translated = status.key === 'untranslated'
        const count = translated ? stats.total - stats.untranslated : stats[status.key]
        const percent = stats.total ? Math.round((count / stats.total) * 100) : 0
        const label = translated ? 'Translated' : status.label
        return (
          <AppTooltip key={status.key} label={`${label} · ${percent}% · ${count} of ${stats.total}`}>
            <span
              aria-label={`${label}: ${count} of ${stats.total}`}
              role="img"
              className="relative h-3.5 w-3.5 rounded-full"
              style={{ background: translated
                ? `conic-gradient(var(--poly-accent) ${percent}%, color-mix(in srgb, var(--poly-accent) 20%, transparent) ${percent}%)`
                : `conic-gradient(${status.color} ${percent}%, ${status.track} ${percent}%)` }}
            >
              <span className="absolute inset-[2px] rounded-full bg-[var(--poly-bg,#0a0a0d)]" />
            </span>
          </AppTooltip>
        )
      })}
    </span>
  )
}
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

function GameDataTooltipButton({
  tooltip,
  onClick,
  className,
  children
}: {
  tooltip: string
  onClick: () => void
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={tooltip}
      className={cn(
        'group/game-data-tooltip relative z-20 focus:outline-none hover:z-50 focus:z-50',
        className
      )}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-[100] w-max max-w-56 -translate-x-1/2 translate-y-[2px] whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.28)] transition-all duration-150 group-hover/game-data-tooltip:translate-y-0 group-hover/game-data-tooltip:opacity-100 group-focus-visible/game-data-tooltip:translate-y-0 group-focus-visible/game-data-tooltip:opacity-100"
      >
        {tooltip}
      </span>
    </button>
  )
}

function TranslationField({
  label,
  source: sourceText,
  entries,
  targetLang,
  update,
  copy,
  paste,
  showContentUid,
  onGemini,
  onSimilarity,
  onHistory,
  onTag,
  inputRefFor,
  onSelectionChange,
  toggleNeedsReview,
  setReviewStatus,
  termGlossary,
  sourceAssociationLabel,
  onSourceAssociation
}: {
  label: string
  source: string
  entries: TranslationSessionEntry[]
  showContentUid: boolean
  targetLang: string
  update: (rowId: string, value: string) => void
  copy: () => void
  paste: (rowId: string) => void
  onGemini: (entry: TranslationSessionEntry) => void
  onSimilarity: (entry: TranslationSessionEntry) => void
  onHistory: (entry: TranslationSessionEntry) => void
  onTag: (entry: TranslationSessionEntry) => void
  inputRefFor: (rowId: string, element: HTMLTextAreaElement | null) => void
  onSelectionChange: (rowId: string, selection: TextSelection) => void
  toggleNeedsReview: (rowId: string) => void
  setReviewStatus: (rowId: string, status: ReviewStatus) => void
  termGlossary: TermGlossaryEntry[]
  sourceAssociationLabel?: 'Add' | 'Edit'
  onSourceAssociation?: () => void
}): React.JSX.Element {
  const toolbarCustomization = useTranslateToolbarCustomization()
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)
  const flashFeedback = (key: string) => {
    setFeedbackKey(key)
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = window.setTimeout(
      () => setFeedbackKey((current) => (current === key ? null : current)),
      1400
    )
  }
  const reveal = (uid: string) => {
    window.sessionStorage.setItem('polyhedron:reveal-uid', uid)
    window.location.hash = '#/translate'
  }
  const sourceCard = (source: string, entry?: TranslationSessionEntry) => {
    const copyKey = `src:${entry?.rowId ?? 'missing'}`
    const uidKey = `uid:${entry?.rowId ?? 'missing'}`
    return (
      <div className="flex min-w-0 flex-col">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
          <span>{label} · EN</span>
          <button
            type="button"
            onClick={() => {
              if (entry?.source) void navigator.clipboard.writeText(entry.source)
              else copy()
              flashFeedback(copyKey)
            }}
            title={feedbackKey === copyKey ? 'Copied!' : 'Copy source'}
            className={cn(
              'translate-row-ghost-btn ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg transition-colors',
              feedbackKey === copyKey
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
            )}
          >
            {feedbackKey === copyKey ? (
              <Check size={12} strokeWidth={2.4} />
            ) : (
              <Copy size={12} strokeWidth={1.75} />
            )}
          </button>
        </div>
        <div className="translation-source-text flex-1 whitespace-pre-wrap rounded-xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-bg,#0b0b0f)] px-3.5 py-2.5 text-[13px] leading-[1.6] text-[var(--poly-fg,#e8e9ef)]">
          {renderSource(source, { termGlossary, whitespaceHighlight: true })}
        </div>
        {showContentUid && entry?.uid && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(entry.uid)
                flashFeedback(uidKey)
              }}
              title={feedbackKey === uidKey ? 'Copied!' : 'Click to copy ID'}
              className={cn(
                'translate-uid-pill inline-flex h-[22px] max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2 font-mono text-[10px] transition-colors',
                feedbackKey === uidKey
                  ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                  : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:text-white'
              )}
            >
              {feedbackKey === uidKey ? (
                <Check size={10} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
              ) : (
                <Hash size={10} strokeWidth={2} className="shrink-0 opacity-60" />
              )}
              <span className="truncate">{feedbackKey === uidKey ? 'Copied ID' : entry.uid}</span>
            </button>
          </div>
        )}
      </div>
    )
  }
  const sourceAssociationControl = sourceAssociationLabel && onSourceAssociation ? (
    <button
      type="button"
      onClick={onSourceAssociation}
      className="translate-batch-pill inline-flex h-5.5 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-2 text-[10px] font-medium normal-case tracking-normal text-[#9a9ca8] transition-colors hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
    >
      {sourceAssociationLabel === 'Edit' ? <Pencil size={9.5} /> : <BookText size={9.5} />}
      {sourceAssociationLabel}
    </button>
  ) : null

  const translationCard = (entry: TranslationSessionEntry) => {
    const pasteKey = `paste:${entry.rowId}`
    return (
      <div className="flex min-w-0 flex-col">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
          <span>Translation · {targetLang}</span>
          {entries[0]?.rowId === entry.rowId && sourceAssociationControl}
          <button
            type="button"
            onClick={() => {
              paste(entry.rowId)
              flashFeedback(pasteKey)
            }}
            title={feedbackKey === pasteKey ? 'Pasted!' : 'Paste translation'}
            aria-label="Paste translation"
            className={cn(
              'translate-row-ghost-btn ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg transition-colors',
              feedbackKey === pasteKey
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
            )}
          >
            {feedbackKey === pasteKey ? (
              <Check size={12} strokeWidth={2.4} />
            ) : (
              <ClipboardPaste size={12} strokeWidth={1.75} />
            )}
          </button>
        </div>
        <LocalTranslationInput
          value={entry.target}
          inputRef={(element) => inputRefFor(entry.rowId, element)}
          onSelectionChange={(selection) => onSelectionChange(entry.rowId, selection)}
          onCommit={(value) => update(entry.rowId, value)}
        />
        <div className="mt-2 flex min-h-6 flex-wrap items-center gap-2">
          {(() => {
            const statusButton = (value: ReviewStatus) => {
              const option = reviewStatusOptions.find(item => item.value === value)!
              const Icon = option.icon
              const isActive = entryReviewStatus(entry) === value
              return (
                <GameDataTooltipButton
                  tooltip={option.title}
                  onClick={() => setReviewStatus(entry.rowId, value)}
                  className={cn(
                    'translate-status-btn inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 transition-colors',
                    isActive ? option.active : option.idle
                  )}
                >
                  <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
                </GameDataTooltipButton>
              )
            }
            const renderers: Record<RowToolbarItemId, React.ReactNode> = {
              'reveal-in-translate': <GameDataTooltipButton tooltip="Reveal in Translate" onClick={() => reveal(entry.uid)} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><Eye size={13.5} strokeWidth={1.75} /></GameDataTooltipButton>,
              'gender-default': null,
              'gender-female': null,
              'gender-neutral': null,
              ai: <GameDataTooltipButton tooltip="Translate with Gemini" onClick={() => onGemini(entry)} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><Sparkles size={13.5} strokeWidth={1.75} /></GameDataTooltipButton>,
              similarity: <GameDataTooltipButton tooltip="Show similarity examples" onClick={() => onSimilarity(entry)} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><BookOpen size={13.5} strokeWidth={1.75} /></GameDataTooltipButton>,
              history: <GameDataTooltipButton tooltip="History of changes" onClick={() => onHistory(entry)} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><History size={13} strokeWidth={1.75} /></GameDataTooltipButton>,
              'apply-tag': extractLarianTags(entry.source).length > 0 ? <GameDataTooltipButton tooltip="Apply next source tag" onClick={() => onTag(entry)} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><Code2 size={13.5} strokeWidth={1.75} /></GameDataTooltipButton> : null,
              'review-note': <GameDataTooltipButton tooltip="Flag for review" onClick={() => toggleNeedsReview(entry.rowId)} className={cn('translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg transition-colors', entry.needsReview ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/22' : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-rose-300')}><Flag size={13} strokeWidth={1.75} /></GameDataTooltipButton>,
              notes: <NotesButton scope="game-data" entryKey={entry.uid || entry.rowId} entryLabel={entry.source} />,
              'status-untranslated': statusButton('untranslated'),
              'status-not-verified': statusButton('not-verified'),
              'status-needs-review': statusButton('needs-review'),
              'status-verified': statusButton('verified')
            }
            const section = (id: RowToolbarItemId): 'gender' | 'statuses' | 'actions' =>
              id.startsWith('gender-') ? 'gender' : id.startsWith('status-') ? 'statuses' : 'actions'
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
              if (prev && prev.section === item.section) prev.items.push(item)
              else groups.push({ key: `${entry.rowId}-${item.section}-${item.id}`, section: item.section, items: [item] })
            }
            return groups.map((group, groupIndex) => {
              if (group.section === 'statuses') {
                return (
                  <div
                    key={group.key}
                    className={cn(
                      'inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] p-0.5',
                      groupIndex === groups.length - 1 && 'ml-auto'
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
          })()}
        </div>
      </div>
    )
  }

  return (
    <div className="mt-3 space-y-2.5">
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0b0b0e)] p-3.5">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {sourceCard(sourceText)}
            <div className="flex min-w-0 flex-col">
              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
                <span>Translation · {targetLang}</span>
                {sourceAssociationControl}
              </div>
              <div className="flex min-h-[42px] flex-1 items-center rounded-xl border border-dashed border-[var(--poly-border,#22222a)] bg-[var(--poly-bg,#0b0b0f)] px-3.5 text-[12px] italic text-[#6d6f7b]">
                This text is not present in the loaded XML.
              </div>
            </div>
          </div>
        </div>
      ) : (
        entries.map((entry) => (
          <div key={entry.rowId} className="rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0b0b0e)] p-3.5">
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {sourceCard(entry.source, entry)}
              {translationCard(entry)}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
function GameDataList({
  stateKey,
  entries,
  allEntries,
  category,
  current,
  onSelect,
  selectedObjective,
  onSelectObjective,
  rowsBySource,
  sourceKeysByPrefix,
  showTranslatedTitles,
  customFolders,
  onAddToFolder,
  customCharacterCreationFolders,
  customItemFolders,
  customItemGroupsByEntry,
  alchemyCategorySources,
  onAddToSection,
  searching = false
}: {
  stateKey: string
  entries: ReferenceCatalogEntry[]
  allEntries: ReferenceCatalogEntry[]
  category: ReferenceCategory | undefined
  current: ReferenceCatalogEntry | null
  onSelect: (entry: ReferenceCatalogEntry) => void
  selectedObjective: { questName: string; objective: FlattenedQuestObjective } | null
  onSelectObjective: (entry: ReferenceCatalogEntry, objective: FlattenedQuestObjective) => void
  rowsBySource: Map<string, TranslationSessionEntry[]>
  sourceKeysByPrefix: Map<string, string[]>
  showTranslatedTitles: boolean
  customFolders: string[]
  onAddToFolder: (path: string, action: 'folder' | 'entry') => void
  customCharacterCreationFolders: string[]
  customItemFolders: string[]
  customItemGroupsByEntry: Record<string, string[]>
  alchemyCategorySources: Record<string, string>
  onAddToSection: (section: string) => void
  searching?: boolean
}): React.JSX.Element {
  const parentRef = useRef<HTMLDivElement>(null)
  useScrollSelectedEntry(parentRef, current?.name)
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 56,
    getItemKey: index => catalogRowKeys.get(entries[index]!) ?? referenceEntryKey(entries[index]!),
    overscan: 8
  })
  const statusByEntry = useMemo(() => {
    const result = new Map<string, ReferenceStatusCounts>()
    for (const entry of allEntries) {
      const hasDesc = entry.category !== 'Character Creation'
        ? entry.description.trim().length > 0 || Boolean(entry.descriptionSourceName?.trim())
        : Boolean(entry.descriptionSourceName?.trim())
      const rows = [
        ...(entry.name.trim() ? referenceTitleRows(entry, rowsBySource) : []),
        ...(hasDesc ? rowsForEntryDescription(entry, rowsBySource, sourceKeysByPrefix) : []),
        ...(entry.effect ?? []).flatMap((text) => rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix)),
        ...rowsForReferenceContent(entry, rowsBySource, sourceKeysByPrefix),
        ...rowsForQuestObjectives(entry, rowsBySource, sourceKeysByPrefix)
      ]
      const stats = emptyReferenceStatusCounts()
      for (const row of rows) {
        stats[entryReviewStatus(row)] += 1
        stats.total += 1
      }
      result.set(referenceEntryKey(entry), stats)
    }
    return result
  }, [allEntries, rowsBySource, sourceKeysByPrefix])
  const translatedKeys = useMemo(() => {
    const result = new Set<string>()
    for (const item of allEntries) {
      const titleRows = referenceTitleRows(item, rowsBySource)
      const descriptionRows = item.category === 'Character Creation' ? [] : rowsForEntryDescription(item, rowsBySource, sourceKeysByPrefix)
      const effectRows = (item.effect ?? []).flatMap((text) => rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix))
      const contentRows = rowsForReferenceContent(item, rowsBySource, sourceKeysByPrefix)
      const objectiveRows = rowsForQuestObjectives(item, rowsBySource, sourceKeysByPrefix)
      if (
        titleRows.some((row) => row.target.trim()) &&
        (item.category === 'Character Creation' || descriptionRows.some((row) => row.target.trim())) &&
        effectRows.every((row) => row.target.trim()) &&
        (!contentRows.length || contentRows.every((row) => row.target.trim())) &&
        (!item.objectives?.length || questObjectiveSourcesLinked(item, rowsBySource, sourceKeysByPrefix) && objectiveRows.length > 0 && objectiveRows.every((row) => row.target.trim()))
      )
        result.add(`${item.category}:${item.name}`)
    }
    return result
  }, [allEntries, rowsBySource, sourceKeysByPrefix])
  const verifiedKeys = useMemo(() => {
    const result = new Set<string>()
    for (const item of allEntries) {
      const titleRows = referenceTitleRows(item, rowsBySource)
      const descriptionRows = item.category === 'Character Creation' ? [] : rowsForEntryDescription(item, rowsBySource, sourceKeysByPrefix)
      const effectRows = (item.effect ?? []).flatMap((text) => rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix))
      const contentRows = rowsForReferenceContent(item, rowsBySource, sourceKeysByPrefix)
      const objectiveRows = rowsForQuestObjectives(item, rowsBySource, sourceKeysByPrefix)
      const rows = [...titleRows, ...descriptionRows, ...effectRows, ...contentRows, ...objectiveRows]
      if (
        rows.length > 0 &&
        (!item.objectives?.length || questObjectiveSourcesLinked(item, rowsBySource, sourceKeysByPrefix)) &&
        rows.every((row) => row.target.trim() && row.reviewStatus === 'verified')
      ) {
        result.add(`${item.category}:${item.name}`)
      }
    }
    return result
  }, [allEntries, rowsBySource, sourceKeysByPrefix])
  if (category === 'Item') {
    return <ItemTreeList
      stateKey={stateKey}
      entries={entries}
      current={current}
      onSelect={onSelect}
      searching={searching}
      statusByEntry={statusByEntry}
      rowsBySource={rowsBySource}
      sourceKeysByPrefix={sourceKeysByPrefix}
      showTranslatedTitles={showTranslatedTitles}
      onAddToFolder={onAddToFolder}
      customFolders={customItemFolders}
      customGroupsByEntry={customItemGroupsByEntry}
    />
  }
  if (category === 'Alchemy') {
    return <AlchemyTreeList
      stateKey={stateKey}
      entries={entries}
      current={current}
      onSelect={onSelect}
      statusByEntry={statusByEntry}
      rowsBySource={rowsBySource}
      sourceKeysByPrefix={sourceKeysByPrefix}
      showTranslatedTitles={showTranslatedTitles}
      categoryLabelSources={alchemyCategorySources}
      searching={searching}
    />
  }
  if (category === 'NPC') {
    return <NpcTreeList stateKey={stateKey} entries={entries} current={current} onSelect={onSelect} statusByEntry={statusByEntry} searching={searching} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} showTranslatedTitles={showTranslatedTitles} customFolders={customFolders} onAddToFolder={onAddToFolder} />
  }
  if (category === 'Character Creation') {
    return <CharacterCreationTreeList stateKey={stateKey} entries={entries} current={current} onSelect={onSelect} statusByEntry={statusByEntry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} showTranslatedTitles={showTranslatedTitles} customFolders={customCharacterCreationFolders} onAddToFolder={onAddToFolder} />
  }
  if (category === 'Quest' || category === 'Book' || category === 'Location' || category === 'Tutorial' || category === 'Inspiration' || category === 'Mechanics' || category === 'Interface' || category === 'Photo Mode') {
    return (
      <QuestTreeList
        stateKey={stateKey}
        entries={entries}
        allEntries={allEntries}
        current={current}
        onSelect={onSelect}
        selectedObjective={selectedObjective}
        onSelectObjective={onSelectObjective}
        statusByEntry={statusByEntry}
        rowsBySource={rowsBySource}
        sourceKeysByPrefix={sourceKeysByPrefix}
        showTranslatedTitles={showTranslatedTitles}
        collapseSectionsByDefault={category === 'Book' || category === 'Mechanics' || category === 'Interface' || category === 'Photo Mode' || category === 'Tutorial'}
        searching={searching}
        onAddToSection={category === 'Quest' || category === 'Book' || category === 'Location' ? onAddToSection : undefined}
      />
    )
  }
  return (
    <div ref={parentRef} data-game-data-scroll-target="list" className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const entry = entries[item.index]!
          const ItemIcon = iconFor(entry.category)
          const key = `${entry.category}:${entry.name}`
          const translated = translatedKeys.has(key)
          const verified = verifiedKeys.has(key)
          const titleRows = referenceTitleRows(entry, rowsBySource)
          const titleTranslation = showTranslatedTitles
            ? (titleRows.find((row) => row.target.trim() && row.reviewStatus === 'verified') ?? titleRows.find((row) => row.target.trim()))?.target.trim()
            : undefined
          return (
            <div
              key={item.key}
              className="absolute left-0 top-0 w-full pb-1"
              style={{ height: 56, transform: `translateY(${item.start}px)` }}
            >
              <button
                type="button"
                onClick={() => onSelect(entry)}
                data-game-data-selected={current?.name === entry.name ? 'true' : undefined}
                data-game-data-entry-key={referenceEntryKey(entry)}
                className={cn(
                  'game-data-list-row translation-special-filter-option flex h-[52px] w-full cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors focus:outline-none focus-visible:outline-none',
                  current === entry
                    ? 'is-selected text-[var(--poly-accent)]'
                    : 'text-neutral-300'
                )}
              >
                <ItemIcon size={14} className="mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 truncate text-xs">
                    {entry.name}
                    {titleTranslation && <><span className="text-neutral-500"> · </span><span className="text-[var(--poly-accent)]">{titleTranslation}</span></>}
                    {translated && (
                      <span className="shrink-0 rounded border border-orange-400/30 bg-orange-500/10 px-1 py-0.5 text-[9px] text-orange-300">
                        Translated
                      </span>
                    )}
                    {verified && (
                      <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1 py-0.5 text-[9px] text-emerald-300">
                        Verified
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-[10px] text-neutral-600">
                    {entry.category}
                  </span>
                </span>
                <ReferenceMissingFields entry={entry} rowsBySource={rowsBySource} sourceKeysByPrefix={sourceKeysByPrefix} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
export function ReferencePage(): React.JSX.Element {
  const session = useTranslationSession()
  const [userOverrides, setUserOverrides] = useState(loadGameDataOverrides)
  const sourceEntries = useSessionStructure(session.entries)
  const sourceNameByUid = useMemo(
    () => new Map(sourceEntries.map((entry) => [normalize(entry.uid), entry.source] as const)),
    [sourceEntries]
  )
  const sourceRowByUid = useMemo(
    () => new Map(sourceEntries.map((entry) => [normalize(entry.uid), entry] as const)),
    [sourceEntries]
  )
  const [folderModal, setFolderModal] = useState<{ path: string; category: 'NPC' | 'Item' | 'Character Creation' } | null>(null)
  const [sourceModal, setSourceModal] = useState<{ mode: 'add' | 'edit'; path: string; entry?: ReferenceCatalogEntry; category: 'NPC' | 'Quest' | 'Location' | 'Book' | 'Item' | 'Alchemy' | 'Character Creation'; field: 'title' | 'description' | 'content' | 'questObjective'; contentIndex?: number; objectiveFieldKey?: string; objectiveSource?: string } | null>(null)
  const [pendingEntryDelete, setPendingEntryDelete] = useState<{ entry: ReferenceCatalogEntry; path: string } | null>(null)
  const [entryContextMenu, setEntryContextMenu] = useState<{
    x: number
    y: number
    entry: ReferenceCatalogEntry
    path: string
  } | null>(null)
  const [objectiveContextMenu, setObjectiveContextMenu] = useState<{
    x: number
    y: number
    entry: ReferenceCatalogEntry
    objective: FlattenedQuestObjective
  } | null>(null)
  const catalogEntries = useMemo(() => {
    const existing = getReferenceCatalog()
    const knownNames = new Set(existing.filter((entry) => entry.category === 'Character Creation').map((entry) => normalize(entry.name)))
    const dynamicOptions: ReferenceCatalogEntry[] = []
    const seen = new Set<string>()
    for (const option of characterCreationSourceIndex.entries as Array<{ id: string; section: string }>) {
      const sourceRow = sourceRowByUid.get(normalize(option.id))
      const sourceName = sourceRow?.source.trim()
      if (!sourceRow || !sourceName) continue
      const key = normalize(sourceName)
      if (knownNames.has(key) || seen.has(key)) continue
      seen.add(key)
      dynamicOptions.push({ category: 'Character Creation', id: sourceRow.uid, sourceUid: sourceRow.uid, sourceName, name: sourceName, description: '', section: option.section })
    }
    return mergeGameDataEntries([...existing, ...dynamicOptions], userOverrides).map((entry) => {
    if (entry.sourceName?.trim()) return entry
    const sourceUid = entry.sourceUid ?? entry.id
    if (!sourceUid) return entry
    const sourceName = sourceNameByUid.get(normalize(sourceUid))
    return sourceName ? { ...entry, sourceUid, sourceName } : entry
  })
  }, [sourceNameByUid, sourceRowByUid, userOverrides])
  const [category, setCategory] = useState<ReferenceCategory>(() => {
    const saved = readGameDataUiState().category
    return saved && CATEGORIES.some((item) => item.value === saved) ? saved : 'Quest'
  })
  const [query, setQuery] = useState(() => readGameDataUiState().query ?? '')
  const [matchCase, setMatchCase] = useState(() => readGameDataUiState().matchCase ?? false)
  const [wholeWord, setWholeWord] = useState(() => readGameDataUiState().wholeWord ?? false)
  const [untranslatedOnly, setUntranslatedOnly] = useState(() => readGameDataUiState().untranslatedOnly ?? false)
  const [showWikiPane, setShowWikiPane] = useState<boolean | null>(() => {
    try {
      const saved = window.localStorage.getItem(WIKI_PANE_PREFERENCE)
      if (saved === 'true') return true
      if (saved === 'false') return false
      return null
    } catch {
      return null
    }
  })
  const [selectedByCategory, setSelectedByCategory] = useState<Partial<Record<ReferenceCategory, string>>>(
    () => readGameDataUiState().selectedByCategory ?? {}
  )
  const [showTranslatedTitles, setShowTranslatedTitles] = useState(() => {
    try {
      return window.localStorage.getItem(TITLE_TRANSLATION_PREFERENCE) === 'true'
    } catch {
      return false
    }
  })
  const [showCharacterCreationUncompletedOnly, setShowCharacterCreationUncompletedOnly] = useState(() => {
    try {
      return window.localStorage.getItem(CHARACTER_CREATION_UNCOMPLETED_ONLY_PREFERENCE) === 'true'
    } catch {
      return false
    }
  })
  const [selected, setSelected] = useState<ReferenceCatalogEntry | null>(() => {
    const saved = readGameDataUiState()
    const savedCategory = saved.category ?? 'Quest'
    const name = saved.selectedByCategory?.[savedCategory]
    return catalogEntries.find((entry) =>
      entry.name === name && (savedCategory === 'Item' ? (entry.itemGroups?.length ?? 0) > 0 : entry.category === savedCategory)
    ) ?? null
  })
  const [selectedQuestObjective, setSelectedQuestObjective] = useState<{ questName: string; objective: FlattenedQuestObjective } | null>(null)
  const [showContentUid, setShowContentUid] = useState(() => readGameDataUiState().showContentUid ?? false)
  const [aiEntry, setAiEntry] = useState<TranslationSessionEntry | null>(null)
  const [similarityEntry, setSimilarityEntry] = useState<TranslationSessionEntry | null>(null)
  const [historyEntry, setHistoryEntry] = useState<TranslationSessionEntry | null>(null)
  const [needsReviewEntry, setNeedsReviewEntry] = useState<TranslationSessionEntry | null>(null)
  const translationInputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const tagSelections = useRef<Map<string, TextSelection>>(new Map())
  const tagProgress = useRef<Map<string, number>>(new Map())
  const termGlossaryProjectKey =
    session.storedPath ?? session.inputPath ?? session.modName ?? 'current'
  const termGlossaryKey = getTermGlossaryStorageKey(
    termGlossaryProjectKey,
    session.sourceLang,
    session.targetLang
  )
  const openNeedsReviewModal = (rowId: string) => {
    const entry = session.entries.find((candidate) => candidate.rowId === rowId)
    if (entry) setNeedsReviewEntry(entry)
  }
  const [termGlossary, setTermGlossary] = useState<TermGlossaryEntry[]>(() =>
    loadTermGlossary(termGlossaryKey)
  )
  useEffect(() => {
    try {
      window.sessionStorage.setItem(GAME_DATA_STATE_KEY, JSON.stringify({
        category,
        query,
        matchCase,
        wholeWord,
        untranslatedOnly,
        selectedByCategory,
        showContentUid
      } satisfies GameDataUiState))
    } catch {
      // Keep Game Data state for this visit if session storage is unavailable.
    }
  }, [category, matchCase, query, selectedByCategory, showContentUid, untranslatedOnly, wholeWord])
  useEffect(() => {
    try {
      if (showWikiPane === null) window.localStorage.removeItem(WIKI_PANE_PREFERENCE)
      else window.localStorage.setItem(WIKI_PANE_PREFERENCE, String(showWikiPane))
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, [showWikiPane])
  useEffect(() => {
    try {
      window.localStorage.setItem(TITLE_TRANSLATION_PREFERENCE, String(showTranslatedTitles))
    } catch {
      // Keep the preference for this session if storage is unavailable.
    }
  }, [showTranslatedTitles])
  useEffect(() => {
    try {
      window.localStorage.setItem(CHARACTER_CREATION_UNCOMPLETED_ONLY_PREFERENCE, String(showCharacterCreationUncompletedOnly))
    } catch {
      // Keep the chosen order for this session if browser storage is unavailable.
    }
  }, [showCharacterCreationUncompletedOnly])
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
    saveGameDataOverrides(userOverrides)
  }, [userOverrides])
  const categoryCounts = useMemo(() => {
    const counts = new Map<ReferenceCategory, number>()
    for (const entry of catalogEntries) {
      if (
        entry.name.trim().startsWith('%%%') ||
        entry.description.trim().startsWith('%%%') ||
        /\|[^|\n]{1,120}\|/.test(entry.name) ||
        /\|[^|\n]{1,120}\|/.test(entry.description)
      ) continue
      if ((entry.itemGroups?.length ?? 0) > 0) {
        counts.set('Item', (counts.get('Item') ?? 0) + 1)
      }
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
    }
    return counts
  }, [catalogEntries])
  const allEntries = useMemo(
    () =>
      catalogEntries
        .filter((entry) =>
          !category || (category === 'Item' ? (entry.itemGroups?.length ?? 0) > 0 : entry.category === category)
        )
        .filter(
        (entry) =>
          !entry.name.trim().startsWith('%%%') &&
          !entry.description.trim().startsWith('%%%') &&
          !/\|[^|\n]{1,120}\|/.test(entry.name) &&
          !/\|[^|\n]{1,120}\|/.test(entry.description)
        ),
    [category, catalogEntries]
  )
  const uidBySource = useRetainedMemo('game-data:uids', () => {
    if (!showContentUid) return new Map<string, string>()
    const map = new Map<string, string[]>()
    for (const row of sourceEntries) {
      const key = normalize(row.source)
      const uids = map.get(key)
      if (uids) uids.push(row.uid)
      else map.set(key, [row.uid])
    }
    return new Map([...map].map(([source, uids]) => [source, ` ${uids.join(' ')}`]))
  }, [sourceEntries, showContentUid])
  const sourceMembership = useRetainedMemo('game-data:membership', () => {
    const map = new Map<string, string[]>()
    for (const row of sourceEntries) {
      const key = normalize(row.source)
      const rows = map.get(key)
      if (rows) rows.push(row.rowId)
      else map.set(key, [row.rowId])
    }
    return map
  }, [sourceEntries, SOURCE_NORMALIZATION_VERSION])
  const sourceKeysByPrefix = useRetainedMemo('game-data:source-prefixes', () => {
    const prefixes = new Map<string, string[]>()
    for (const source of sourceMembership.keys()) {
      const prefix = source.slice(0, SOURCE_PREFIX_LENGTH)
      const matches = prefixes.get(prefix)
      if (matches) matches.push(source)
      else prefixes.set(prefix, [source])
    }
    return prefixes
  }, [sourceMembership, SOURCE_NORMALIZATION_VERSION])
  const rowsBySource = useRetainedMemo('game-data:rows', () => {
    const current = new Map(session.entries.map(entry => [entry.rowId, entry]))
    return new Map([...sourceMembership].map(([source, ids]) => [source, ids.map(id => current.get(id)!)]))
  }, [sourceMembership, session.entries, SOURCE_NORMALIZATION_VERSION])
  const searchableEntries = useMemo(
    () =>
      allEntries.map((entry) => ({
        entry,
        searchText: `${entry.name} ${entry.description} ${entry.section ?? ''} ${entry.sourceName ?? ''} ${entry.descriptionSourceName ?? ''} ${(entry.effect ?? []).join(' ')} ${(entry.content ?? []).join(' ')} ${flattenQuestObjectives(entry.objectives ?? []).map(({ text }) => text).join(' ')} ${showContentUid ? `${uidBySource.get(normalize(entry.name)) ?? ''} ${uidBySource.get(normalize(entry.description)) ?? ''}` : ''}`
      })),
    [allEntries, showContentUid, uidBySource]
  )
  const entryHasUntranslated = useMemo(() => {
    const map = new Map<string, boolean>()
    for (const entry of allEntries) {
      const hasDesc = entry.category !== 'Character Creation'
        ? entry.description.trim().length > 0 || Boolean(entry.descriptionSourceName?.trim())
        : Boolean(entry.descriptionSourceName?.trim())
      const rows = [
        ...(entry.name.trim() ? referenceTitleRows(entry, rowsBySource) : []),
        ...(hasDesc ? rowsForEntryDescription(entry, rowsBySource, sourceKeysByPrefix) : []),
        ...(entry.effect ?? []).flatMap((text) => rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix)),
        ...rowsForReferenceContent(entry, rowsBySource, sourceKeysByPrefix),
        ...rowsForQuestObjectives(entry, rowsBySource, sourceKeysByPrefix)
      ]
      map.set(referenceEntryKey(entry), rows.some((row) => !row.target.trim()))
    }
    return map
  }, [allEntries, rowsBySource, sourceKeysByPrefix])
  const untranslatedCategoryCount = useMemo(
    () => allEntries.reduce((count, entry) => count + (entryHasUntranslated.get(referenceEntryKey(entry)) ? 1 : 0), 0),
    [allEntries, entryHasUntranslated]
  )
  const filtered = useMemo(() => {
    const matched = query.trim()
      ? searchableEntries
          .filter((item) => gameDataSearchMatches(item.searchText, query, matchCase, wholeWord))
          .map((item) => item.entry)
      : allEntries
    if (!untranslatedOnly) return matched
    return matched.filter((entry) => entryHasUntranslated.get(referenceEntryKey(entry)))
  }, [allEntries, entryHasUntranslated, matchCase, query, searchableEntries, untranslatedOnly, wholeWord])
  const current =
    selected && (!category || selected.category === category || (category === 'Item' && selected.itemGroups?.length))
      ? selected
      : (filtered[0] ?? null)
  const linkedTitleUnsorted = current
    ? (referenceTitleRows(current, rowsBySource))
    : []
  const linkedTitle = current?.category === 'Character Creation' && showCharacterCreationUncompletedOnly
    ? linkedTitleUnsorted.filter((row) => !row.target.trim())
    : linkedTitleUnsorted
  const uncompletedTitleCount = linkedTitleUnsorted.filter((row) => !row.target.trim()).length
  const linkedDescription = current
    ? rowsForEntryDescription(current, rowsBySource, sourceKeysByPrefix)
    : []
  const descriptionIsItem = current
    ? category === 'Item' || (current.itemGroups?.length ?? 0) > 0
    : false
  const isGameDataItem = current
    ? category === 'Item' || current.category === 'Item'
    : false
  const isAlchemyEntry = current?.category === 'Alchemy' && !current.alchemyCategoryLabel
  const linkedEffects = current
    ? (current.effect ?? []).map((text) => ({
        text,
        rows: rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix)
      })).filter(({ rows }) => rows.length > 0)
    : []
  const supportsReadableContent = current ? entrySupportsReadableContent(current) : false
  const linkedBookContent = current && supportsReadableContent
    ? linkedBookContentSourceTexts(current, rowsBySource, sourceKeysByPrefix).map((text) => ({
        text,
        rows: current.contentSourceNames?.length
          ? rowsBySource.get(normalize(text)) ?? []
          : rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix)
      })).filter((item) => item.rows.length > 0)
    : []
  const activeQuestObjective = current?.category === 'Quest' && selectedQuestObjective?.questName === current.name
    ? selectedQuestObjective.objective
    : null
  const contextSupportsContent = entryContextMenu ? entrySupportsReadableContent(entryContextMenu.entry) : false
  const contextBookTextSources = entryContextMenu && contextSupportsContent
    ? linkedBookContentSourceTexts(entryContextMenu.entry, rowsBySource, sourceKeysByPrefix)
    : []
  const contextBookTextIndex = entryContextMenu && contextSupportsContent
    ? (contextBookTextSources.length > 0 ? 0 : -1)
    : -1
  const contextHasBookText = contextBookTextIndex >= 0
  const contextHasTitle = entryContextMenu
    ? referenceTitleRows(entryContextMenu.entry, rowsBySource).length > 0
    : false
  const contextHasDescription = entryContextMenu
    ? rowsForEntryDescription(entryContextMenu.entry, rowsBySource, sourceKeysByPrefix).length > 0
    : false
  const sourceModalInitialUid = sourceModal?.entry
    ? sourceModal.field === 'questObjective'
      ? sourceModal.objectiveFieldKey
        ? rowsForQuestObjectiveText(sourceModal.entry, sourceModal.objectiveFieldKey, sourceModal.objectiveSource ?? '', rowsBySource, sourceKeysByPrefix)[0]?.uid
        : undefined
      : sourceModal.field === 'content'
      ? (() => {
          if (sourceModal.contentIndex === undefined) return undefined
          const contentSources = linkedBookContentSourceTexts(sourceModal.entry!, rowsBySource, sourceKeysByPrefix)
          const text = contentSources[sourceModal.contentIndex]
          if (!text) return undefined
          return (sourceModal.entry?.contentSourceNames?.length
            ? rowsBySource.get(normalize(text)) ?? []
            : rowsForReferenceText(text, rowsBySource, sourceKeysByPrefix))[0]?.uid
        })()
      : (
        (sourceModal.field === 'description'
          ? session.entries.find((row) => normalize(row.source) === normalize(sourceModal.entry?.descriptionSourceName ?? sourceModal.entry?.description ?? ''))
          : session.entries.find((row) => row.uid === sourceModal.entry?.sourceUid)) ??
        (sourceModal.field === 'description'
          ? rowsForEntryDescription(sourceModal.entry, rowsBySource, sourceKeysByPrefix)[0]
          : referenceTitleRows(sourceModal.entry, rowsBySource)[0])
      )?.uid
    : undefined
  const Icon = iconFor(current?.category ?? category ?? 'Weapon')
  const wikiUrl = current
    ? (current.wikiUrl ?? `https://bg3.wiki${wikiPath(current.category, current.wikiTitle ?? current.name)}`)
    : `https://bg3.wiki${wikiPath(category ?? 'Weapon')}`
  const openFolderAction = (path: string, action: 'folder' | 'entry') => {
    const normalizedPath = path.split('/').map((part) => part.trim()).filter(Boolean).join(' / ')
    const folderCategory = category === 'Item' ? 'Item' : category === 'Character Creation' ? 'Character Creation' : 'NPC'
    if (action === 'folder') setFolderModal({ path: normalizedPath, category: folderCategory })
    else setSourceModal({ mode: 'add', path: normalizedPath, category: folderCategory, field: 'title' })
  }
  const openAddSectionEntry = (section: string) => setSourceModal({
    mode: 'add',
    path: section,
    category: category === 'Location' || category === 'Book' || category === 'Item' || category === 'Character Creation' ? category : 'Quest',
    field: 'title'
  })
  const saveFolder = (name: string) => {
    if (!folderModal) return
    const path = `${folderModal.path} / ${name}`
    const existingFolders = folderModal.category === 'NPC' ? userOverrides.npcFolders : folderModal.category === 'Item' ? userOverrides.itemFolders : userOverrides.characterCreationFolders
    if (existingFolders.some((existing) => normalize(existing) === normalize(path))) {
      toast.error('A subfolder with that name already exists here.')
      return
    }
    setUserOverrides((previous) => folderModal.category === 'NPC'
      ? { ...previous, npcFolders: [...previous.npcFolders, path] }
      : folderModal.category === 'Item'
        ? { ...previous, itemFolders: [...previous.itemFolders, path] }
        : { ...previous, characterCreationFolders: [...previous.characterCreationFolders, path] })
    setFolderModal(null)
  }
  const saveSourceAssociation = (uid: string) => {
    if (!sourceModal) return
    const sourceRow = session.entries.find((entry) => entry.uid === uid)
    if (!sourceRow) { toast.error('That Source ID is no longer present in the loaded XML.'); return }
    if (sourceModal.field === 'questObjective') {
      if (!sourceModal.entry || !sourceModal.objectiveFieldKey) {
        toast.error('Could not identify the selected quest objective field.')
        return
      }
      const key = referenceEntryKey(sourceModal.entry)
      const isAddingDescription = sourceModal.objectiveFieldKey.endsWith(':description:add')
      if (isAddingDescription) {
        const objectiveKey = sourceModal.objectiveFieldKey.slice(0, -':description:add'.length)
        setUserOverrides((previous) => ({
          ...previous,
          questObjectiveAddedJournalEntriesByEntry: {
            ...previous.questObjectiveAddedJournalEntriesByEntry,
            [key]: {
              ...(previous.questObjectiveAddedJournalEntriesByEntry[key] ?? {}),
              [objectiveKey]: [...new Set([
                ...(previous.questObjectiveAddedJournalEntriesByEntry[key]?.[objectiveKey] ?? []),
                sourceRow.source
              ])]
            }
          }
        }))
        setSelected(sourceModal.entry)
        setSelectedByCategory((previous) => ({ ...previous, Quest: sourceModal.entry!.name }))
        setSelectedQuestObjective((previous) => previous?.questName === sourceModal.entry!.name && previous.objective.key === objectiveKey
          ? { ...previous, objective: { ...previous.objective, journalEntries: [...new Set([...previous.objective.journalEntries, sourceRow.source])] } }
          : previous)
        setSourceModal(null)
        return
      }
      const objectiveSources = {
        ...(sourceModal.entry.questObjectiveSourceNames ?? {}),
        [sourceModal.objectiveFieldKey]: sourceRow.source
      }
      setUserOverrides((previous) => {
        const entrySources = previous.questObjectiveSourceNamesByEntry[key] ?? {}
        return {
          ...previous,
          questObjectiveSourceNamesByEntry: {
            ...previous.questObjectiveSourceNamesByEntry,
            [key]: { ...entrySources, [sourceModal.objectiveFieldKey!]: sourceRow.source }
          }
        }
      })
      // `current` prefers the selected entry object, which can predate the updated catalog.
      // Refresh it too so the newly associated XML row is visible immediately.
      setSelected({ ...sourceModal.entry, questObjectiveSourceNames: objectiveSources })
      setSourceModal(null)
      return
    }
    const entry = sourceModal.mode === 'edit'
      ? sourceModal.entry
      : catalogEntries.find((candidate) => candidate.category === sourceModal.category && (
          (sourceModal.category !== 'Item' || (candidate.itemGroups?.length ?? 0) > 0) &&
          ((candidate.id && normalize(candidate.id) === normalize(uid)) ||
            normalize(candidate.name) === normalize(sourceRow.source) ||
            normalize(referenceTitleSource(candidate)) === normalize(sourceRow.source) ||
            (candidate.sourceName && normalize(candidate.sourceName) === normalize(sourceRow.source)))
        ))
    if (!entry) {
      toast.error(`No existing Wiki ${sourceModal.category} matches this Source ID or source text. No Game Data entry was created.`)
      return
    }
    const key = referenceEntryKey(entry)
    const currentContentSources = userOverrides.contentSourceNamesByEntry[key] ?? entry.contentSourceNames ?? linkedBookContentSourceTexts(entry, rowsBySource, sourceKeysByPrefix)
    const nextContentSources = sourceModal.field === 'content'
      ? sourceModal.contentIndex === undefined
        ? [...new Set([...currentContentSources, sourceRow.source])]
        : currentContentSources.map((text, index) => index === sourceModal.contentIndex ? sourceRow.source : text)
      : currentContentSources
    setUserOverrides((previous) => ({
      ...previous,
      ...(sourceModal.field === 'description'
        ? { descriptionSourceNameByEntry: { ...previous.descriptionSourceNameByEntry, [key]: sourceRow.source } }
        : sourceModal.field === 'content'
          ? { contentSourceNamesByEntry: { ...previous.contentSourceNamesByEntry, [key]: nextContentSources } }
        : {
            sourceUidByEntry: { ...previous.sourceUidByEntry, [key]: sourceRow.uid },
            sourceNameByEntry: { ...previous.sourceNameByEntry, [key]: sourceRow.source }
          }),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'NPC' ? {
        npcGroupsByEntry: {
          ...previous.npcGroupsByEntry,
          [key]: [...new Set([...(previous.npcGroupsByEntry[key] ?? entry.npcGroups ?? []), sourceModal.path])]
        },
        hiddenNpcEntries: previous.hiddenNpcEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {}),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'Quest' ? {
        questSectionByEntry: { ...previous.questSectionByEntry, [key]: sourceModal.path },
        hiddenEntries: previous.hiddenEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {}),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'Location' ? {
        locationSectionByEntry: { ...previous.locationSectionByEntry, [key]: sourceModal.path },
        hiddenEntries: previous.hiddenEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {}),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'Book' ? {
        bookSectionByEntry: { ...previous.bookSectionByEntry, [key]: sourceModal.path },
        hiddenEntries: previous.hiddenEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {}),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'Item' ? {
        itemGroupsByEntry: { ...previous.itemGroupsByEntry, [key]: [...new Set([...(previous.itemGroupsByEntry[key] ?? []), sourceModal.path])] },
        hiddenEntries: previous.hiddenEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {}),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'Character Creation' ? {
        characterCreationSectionByEntry: { ...previous.characterCreationSectionByEntry, [key]: sourceModal.path },
        hiddenEntries: previous.hiddenEntries.filter((hiddenKey) => hiddenKey !== key)
      } : {})
    }))
    setCategory(sourceModal.category)
    const selectedEntry = {
      ...entry,
      ...(sourceModal.field === 'description'
        ? { descriptionSourceName: sourceRow.source }
        : sourceModal.field === 'content'
          ? { contentSourceNames: nextContentSources }
        : { sourceUid: sourceRow.uid, sourceName: sourceRow.source }),
      ...(sourceModal.mode === 'add' && sourceModal.category === 'NPC'
        ? { npcGroups: [...new Set([...(entry.npcGroups ?? []), sourceModal.path])] }
        : {}),
      ...(sourceModal.mode === 'add' && (sourceModal.category === 'Quest' || sourceModal.category === 'Location' || sourceModal.category === 'Book' || sourceModal.category === 'Character Creation') ? { section: sourceModal.path } : {})
    }
    setSelected(selectedEntry)
    setSelectedByCategory((previous) => ({ ...previous, [sourceModal.category]: entry.name }))
    setSourceModal(null)
  }
  const openEditEntry = (entry: ReferenceCatalogEntry, field: 'title' | 'description' | 'content' = 'title', contentIndex?: number) => {
    setEntryContextMenu(null)
    const sourceCategory = (category === 'Item' ? 'Item' : entry.category) as 'NPC' | 'Quest' | 'Location' | 'Book' | 'Item' | 'Alchemy' | 'Character Creation'
    setSourceModal({ mode: 'edit', path: entry.npcGroups?.[0] ?? entry.section ?? '', entry, category: sourceCategory, field, contentIndex })
  }
  const openQuestObjectiveAssociation = (entry: ReferenceCatalogEntry, fieldKey: string, source: string) => {
    setSourceModal({ mode: 'edit', path: '', entry, category: 'Quest', field: 'questObjective', objectiveFieldKey: fieldKey, objectiveSource: source })
  }
  const openAddQuestObjectiveDescription = (entry: ReferenceCatalogEntry, objective: FlattenedQuestObjective) => {
    setSourceModal({ mode: 'edit', path: '', entry, category: 'Quest', field: 'questObjective', objectiveFieldKey: `${objective.key}:description:add` })
  }
  const deleteGameDataEntry = () => {
    if (!pendingEntryDelete) return
    const { entry, path } = pendingEntryDelete
    const key = referenceEntryKey(entry)
    if (entry.category === 'Item' && userOverrides.itemGroupsByEntry[key]?.includes(path)) {
      setUserOverrides((previous) => ({
        ...previous,
        itemGroupsByEntry: {
          ...previous.itemGroupsByEntry,
          [key]: (previous.itemGroupsByEntry[key] ?? []).filter((groupPath) => normalize(groupPath) !== normalize(path))
        }
      }))
      if (selected && referenceEntryKey(selected) === key) setSelected(null)
      setEntryContextMenu(null)
      setPendingEntryDelete(null)
      return
    }
    if (entry.category !== 'NPC') {
      setUserOverrides((previous) => ({ ...previous, hiddenEntries: [...new Set([...previous.hiddenEntries, key])] }))
      if (selected && referenceEntryKey(selected) === key) setSelected(null)
      setEntryContextMenu(null)
      setPendingEntryDelete(null)
      return
    }
    const existingPaths = userOverrides.npcGroupsByEntry[key] ?? entry.npcGroups ?? []
    const remainingPaths = existingPaths.filter((candidate) => normalize(candidate) !== normalize(path))
    setUserOverrides((previous) => ({
      ...previous,
      npcGroupsByEntry: { ...previous.npcGroupsByEntry, [key]: remainingPaths },
      hiddenNpcEntries: remainingPaths.length ? previous.hiddenNpcEntries : [...new Set([...previous.hiddenNpcEntries, key])]
    }))
    if (selected && referenceEntryKey(selected) === key) setSelected(null)
    setEntryContextMenu(null)
    setPendingEntryDelete(null)
  }
  const handleGameDataContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    const objectiveRow = (event.target as HTMLElement).closest<HTMLElement>('[data-game-data-objective-entry-key]')
    if (objectiveRow) {
      const entryKey = objectiveRow.dataset.gameDataObjectiveEntryKey
      const objectiveKey = objectiveRow.dataset.gameDataObjectiveKey
      const entry = catalogEntries.find((candidate) => referenceEntryKey(candidate) === entryKey)
      const objective = entry?.category === 'Quest'
        ? flattenQuestObjectiveNodes(entry.objectives ?? []).find((candidate) => candidate.key === objectiveKey)
        : undefined
      if (entry && objective) {
        event.preventDefault()
        setEntryContextMenu(null)
        setSelected(entry)
        setSelectedByCategory((previous) => ({ ...previous, Quest: entry.name }))
        setSelectedQuestObjective({ questName: entry.name, objective })
        setObjectiveContextMenu({ x: event.clientX, y: event.clientY, entry, objective })
        return
      }
    }
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-game-data-entry-key]')
    const key = row?.dataset.gameDataEntryKey
    if (!key) {
      setEntryContextMenu(null)
      setObjectiveContextMenu(null)
      return
    }
    const entry = catalogEntries.find((candidate) => referenceEntryKey(candidate) === key)
    if (!entry) return
    const isItemEntry = (entry.itemGroups?.length ?? 0) > 0
    if (!isItemEntry && entry.category !== 'NPC' && entry.category !== 'Quest' && entry.category !== 'Location' && entry.category !== 'Book' && entry.category !== 'Item' && entry.category !== 'Alchemy' && entry.category !== 'Character Creation') return
    event.preventDefault()
    setSelected(entry)
    setObjectiveContextMenu(null)
    const listCategory = category === 'Item' ? 'Item' : entry.category
    setSelectedByCategory((previous) => ({ ...previous, [listCategory]: entry.name }))
    const path = (row?.dataset.gameDataGroupPath ?? entry.npcGroups?.[0] ?? entry.section ?? '').split('/').map((part) => part.trim()).filter(Boolean).join(' / ')
    setEntryContextMenu({ x: event.clientX, y: event.clientY, entry, path })
  }
  const update = (rowId: string, value: string) => {
    session.updateEntry(rowId, value)
    session.setReviewStatus(rowId, value.trim() ? 'needs-review' : 'untranslated')
  }
  const applyNextSourceTag = (entry: TranslationSessionEntry) => {
    const textarea = translationInputRefs.current.get(entry.rowId)
    const selection = tagSelections.current.get(entry.rowId)
    if (!textarea || !selection) return
    const tags = extractLarianTags(entry.source)
    let tagIndex = tagProgress.current.get(entry.rowId) ?? 0
    if (tagIndex > 0 && extractLarianTags(entry.target).length === 0) {
      tagIndex = 0
      tagProgress.current.delete(entry.rowId)
    }
    const tag = tags[tagIndex]
    if (!tag) return
    const wrapped = wrapSelectionWithTag(entry.target, selection, tag)
    if (!wrapped) return
    session.updateEntry(entry.rowId, wrapped.value)
    session.markManual(entry.rowId)
    session.setReviewStatus(entry.rowId, 'needs-review')
    tagProgress.current.set(entry.rowId, tagIndex + 1)
    window.requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(wrapped.cursor, wrapped.cursor)
    })
  }
  const copy = (text: string) => () => void navigator.clipboard.writeText(text)
  const paste = async (rowId: string) => {
    const text = await navigator.clipboard.readText()
    if (text) session.updateEntry(rowId, text)
  }
  const renderQuestTextField = (source: string, label: string, fieldKey: string) => {
    const linkedRows = current?.category === 'Quest'
      ? rowsForQuestObjectiveText(current, fieldKey, source, rowsBySource, sourceKeysByPrefix)
      : rowsForReferenceText(source, rowsBySource, sourceKeysByPrefix)
    const displaySource = current?.questObjectiveSourceNames?.[fieldKey] ?? source
    return (
      <div key={`${current?.name}:${fieldKey}`} className="min-w-0">
        <TranslationField
        label={label}
        source={displaySource}
        entries={linkedRows}
        targetLang={session.targetLang.toUpperCase()}
        update={update}
        copy={copy(displaySource)}
        paste={paste}
        showContentUid={showContentUid}
        onGemini={setAiEntry}
        onSimilarity={setSimilarityEntry}
        onHistory={setHistoryEntry}
        onTag={applyNextSourceTag}
        inputRefFor={(rowId, element) => {
          if (element) translationInputRefs.current.set(rowId, element)
          else translationInputRefs.current.delete(rowId)
        }}
        onSelectionChange={(rowId, selection) => tagSelections.current.set(rowId, selection)}
        toggleNeedsReview={openNeedsReviewModal}
        setReviewStatus={session.setReviewStatus}
        termGlossary={termGlossary}
        sourceAssociationLabel={linkedRows.length > 0 ? 'Edit' : 'Add'}
        onSourceAssociation={() => current && openQuestObjectiveAssociation(current, fieldKey, source)}
      />
      </div>
    )
  }
  if (session.phase !== 'loaded') return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div className="rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface,#111115)] px-8 py-7">
        <Swords className="mx-auto mb-3 text-[var(--poly-muted,#83858f)]" size={24} />
        <h1 className="mb-1.5 text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Game Data</h1>
        <p className="text-[13px] text-[var(--poly-muted,#83858f)]">Load a localization XML in Translate first.</p>
      </div>
    </div>
  )
  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'
  const activeCategoryMeta = CATEGORIES.find((item) => item.value === category) ?? CATEGORIES[0]
  const wikiVisible = showWikiPane ?? (category !== 'Interface' && category !== 'Photo Mode')
  const handleSelectCategory = (value: ReferenceCategory) => {
    setCategory(value)
    setSelectedQuestObjective(null)
    const rememberedName = selectedByCategory[value]
    setSelected(catalogEntries.find((entry) =>
      entry.name === rememberedName && (value === 'Item' ? (entry.itemGroups?.length ?? 0) > 0 : entry.category === value)
    ) ?? null)
  }
  return (
    <>
      {needsReviewEntry && (
        <NeedsReviewNoteModal entry={needsReviewEntry} onClose={() => setNeedsReviewEntry(null)} />
      )}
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
          onClose={() => setHistoryEntry(null)}
        />
      )}
      <GameDataFolderModal
        open={folderModal !== null}
        parentPath={folderModal?.path ?? ''}
        onClose={() => setFolderModal(null)}
        onSubmit={saveFolder}
      />
      <GameDataSourceModal
        open={sourceModal !== null}
        title={sourceModal?.field === 'questObjective'
          ? sourceModal.objectiveFieldKey?.endsWith(':description:add') ? 'Add objective description' : 'Associate quest objective Source'
          : sourceModal?.mode === 'edit' ? sourceModal.field === 'content' ? 'Add book text' : `Edit ${sourceModal.field} Source association` : 'Add existing Game Data entry'}
        description={sourceModal?.mode === 'edit'
          ? sourceModal.field === 'questObjective'
            ? sourceModal.objectiveFieldKey?.endsWith(':description:add')
              ? `Choose a Source string to add as a description for “${flattenQuestObjectiveNodes(sourceModal.entry?.objectives ?? []).find((objective) => objective.key === sourceModal.objectiveFieldKey?.slice(0, -':description:add'.length))?.title ?? ''}”.`
              : `Choose the correct localization string for “${sourceModal.objectiveSource ?? ''}”.`
            : sourceModal.field === 'content'
            ? `Choose a Source string to add as text for “${sourceModal.entry?.name ?? ''}”.`
            : `Choose the correct localization string for “${sourceModal.entry?.name ?? ''}”. Its Wiki name and link will stay unchanged.`
          : `Choose a Source string for ${sourceModal?.path ?? ''}. It will be added only when it matches an existing Wiki ${sourceModal?.category ?? 'NPC'}.`}
        sourceEntries={session.entries}
        initialUid={sourceModalInitialUid}
        onClose={() => setSourceModal(null)}
        onSubmit={saveSourceAssociation}
      />
      <ModalShell
        open={pendingEntryDelete !== null}
        title="Delete Game Data entry?"
        sizeClassName="max-w-md"
        icon={<CircleAlert size={17} />}
        onClose={() => setPendingEntryDelete(null)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={deleteGameDataEntry}
              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-400/35 bg-red-500/12 px-4 text-[12.5px] font-medium text-red-300 transition-colors hover:border-red-400/55 hover:bg-red-500/20 hover:text-red-200"
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete
            </button>
          </div>
        }
      >
        <p className="text-[13px] leading-relaxed text-[var(--poly-fg-soft)]">
          Remove “{pendingEntryDelete?.entry.name ?? ''}” from {pendingEntryDelete?.entry.category === 'NPC'
            ? `“${pendingEntryDelete?.path ?? ''}”`
            : `${pendingEntryDelete?.entry.category === 'Quest' ? 'Quests' : pendingEntryDelete?.entry.category === 'Location' ? 'Locations' : pendingEntryDelete?.entry.category === 'Book' ? 'Books' : 'Items'}`}?
        </p>
      </ModalShell>
      <div
        className="flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)] text-[var(--poly-fg,#e8e9ef)]"
        onContextMenu={handleGameDataContextMenu}
      >
        <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] select-none">
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5">
            <GameDataSearch
              query={query}
              onSearch={setQuery}
              placeholder={`Search ${activeCategoryMeta.label}…`}
              matchCase={matchCase}
              onMatchCaseChange={setMatchCase}
              wholeWord={wholeWord}
              onWholeWordChange={setWholeWord}
              showTranslatedTitles={showTranslatedTitles}
              onShowTranslatedTitlesChange={setShowTranslatedTitles}
              className="w-[clamp(260px,32vw,440px)] min-w-[220px] max-w-full flex-none"
            />
            <AppTooltip label={untranslatedOnly ? 'Show all entries' : 'Show only entries with untranslated text'} placement="bottom" focusable={false}>
              <button
                type="button"
                onClick={() => setUntranslatedOnly((active) => !active)}
                aria-pressed={untranslatedOnly}
                className={cn(
                  'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors',
                  untranslatedOnly
                    ? 'border-[var(--poly-border-strong,#2f313b)] bg-[var(--poly-surface-elevated,#21222a)] text-[var(--poly-fg,#f3f4f8)]'
                    : 'border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] text-[#8b8d98] hover:border-[var(--poly-border-strong,#2b2c35)] hover:text-white'
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full transition-colors',
                    untranslatedOnly ? 'bg-[var(--poly-accent)]' : untranslatedCategoryCount > 0 ? 'bg-amber-400/80' : 'bg-emerald-400/80'
                  )}
                />
                <span>Untranslated</span>
                <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                  {untranslatedCategoryCount.toLocaleString()}
                </span>
              </button>
            </AppTooltip>
            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 py-1 font-mono text-[11px] tabular-nums text-[#838592] xl:inline-flex">
              {filtered.length.toLocaleString()} {filtered.length === 1 ? 'entry' : 'entries'}
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1">
                <AppTooltip label={showContentUid ? 'Hide content IDs' : 'Show content IDs'} placement="bottom" focusable={false}>
                  <button
                    type="button"
                    onClick={() => setShowContentUid((visible) => !visible)}
                    aria-pressed={showContentUid}
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors',
                      showContentUid
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                        : 'text-[#838592] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                    )}
                  >
                    <Hash size={13.5} strokeWidth={1.85} />
                  </button>
                </AppTooltip>
                <AppTooltip label={wikiVisible ? 'Hide BG3 Wiki pane' : 'Show BG3 Wiki pane'} placement="bottom" focusable={false}>
                  <button
                    type="button"
                    onClick={() => setShowWikiPane(!wikiVisible)}
                    aria-pressed={wikiVisible}
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
                      wikiVisible
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#f1f1f1)]'
                        : 'text-[#838592] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                    )}
                  >
                    {wikiVisible ? <PanelBottomClose size={13} strokeWidth={1.85} /> : <PanelBottomOpen size={13} strokeWidth={1.85} />}
                    <span className="hidden sm:inline">Wiki</span>
                  </button>
                </AppTooltip>
                <AppTooltip label="Open on BG3 Wiki" placement="bottom" focusable={false}>
                  <a
                    href={wikiUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                  >
                    <ExternalLink size={12} strokeWidth={1.85} />
                    <span className="hidden md:inline">Open online</span>
                  </a>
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
          <nav
            aria-label="Game Data categories"
            className="flex items-center gap-1 overflow-x-auto border-t border-[var(--poly-border,#17171e)] px-5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {CATEGORIES.map((item, index) => {
              const CatIcon = iconFor(item.value)
              const active = category === item.value
              const count = categoryCounts.get(item.value) ?? 0
              const showGroupDivider = index > 0 && CATEGORIES[index - 1]!.group !== item.group
              return (
                <div key={item.value} className="flex shrink-0 items-center gap-1">
                  {showGroupDivider && (
                    <span className="mx-1 h-4 w-px shrink-0 bg-[var(--poly-border-strong,#262630)]" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectCategory(item.value)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                      active
                        ? 'border-[var(--poly-border-strong,#2e303a)] bg-[var(--poly-surface-elevated,#1f2028)] text-[var(--poly-fg,#f3f4f8)]'
                        : 'border-transparent bg-transparent text-[#8b8d98] hover:bg-[var(--poly-surface,#141419)] hover:text-[var(--poly-fg-soft,#dcdde6)]'
                    )}
                  >
                    <CatIcon
                      size={12.5}
                      strokeWidth={active ? 2 : 1.75}
                      className={active ? 'text-[var(--poly-accent)]' : 'text-[#737582]'}
                    />
                    <span>{item.label}</span>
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
                </div>
              )
            })}
          </nav>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)] lg:overflow-hidden">
          <aside className="flex min-h-[250px] max-h-[46vh] min-w-0 flex-col border-b border-[var(--poly-border,#1b1b22)] p-3 md:min-h-0 md:max-h-none md:border-b-0 md:border-r">
            <GameDataList
              stateKey={category}
              key={category ?? 'all'}
              category={category}
              entries={filtered}
              allEntries={allEntries}
              current={current}
              onSelect={(entry) => {
                setSelectedQuestObjective(null)
                setSelected(entry)
                setSelectedByCategory((previous) => ({ ...previous, [category]: entry.name }))
              }}
              selectedObjective={selectedQuestObjective}
              onSelectObjective={(entry, objective) => {
                setSelected(entry)
                setSelectedByCategory((previous) => ({ ...previous, Quest: entry.name }))
                setSelectedQuestObjective({ questName: entry.name, objective })
              }}
              rowsBySource={rowsBySource}
              sourceKeysByPrefix={sourceKeysByPrefix}
              searching={query.trim().length > 0 || untranslatedOnly}
              showTranslatedTitles={showTranslatedTitles}
              customFolders={userOverrides.npcFolders}
              onAddToFolder={openFolderAction}
              customCharacterCreationFolders={userOverrides.characterCreationFolders}
              customItemFolders={userOverrides.itemFolders}
              customItemGroupsByEntry={userOverrides.itemGroupsByEntry}
              alchemyCategorySources={userOverrides.sourceNameByEntry}
              onAddToSection={openAddSectionEntry}
            />
          </aside>
          <main className={cn(
            'grid min-h-[680px] min-w-0 gap-3 p-3.5 sm:min-h-[720px] sm:p-4 md:min-h-0',
            wikiVisible
              ? 'grid-rows-[minmax(260px,auto)_minmax(320px,1fr)] md:grid-rows-[minmax(300px,0.5fr)_minmax(0,0.5fr)]'
              : 'grid-rows-[minmax(0,1fr)]'
          )}>
            <section className={cn(
              'polyhedron-scroll overflow-y-auto rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4.5'
            )}>
              {current ? (
                <>
                  <div className="mb-2 flex flex-wrap items-center gap-2.5">
                    <Icon size={17} className="shrink-0 text-[var(--poly-accent)]" />
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
                      {activeQuestObjective?.title ?? (current.category === 'Tutorial' || current.category === 'Inspiration' ? referenceTitleSource(current) : current.name)}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-0.5 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                      />
                      {activeQuestObjective ? 'Objective' : current.category}
                    </span>
                    {!activeQuestObjective && current.section && (
                      <span className="inline-flex items-center rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#09090c)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#8b8d98]">
                        {current.section.replaceAll(' / ', ' · ')}
                      </span>
                    )}
                    {current.category === 'Character Creation' && (
                      <label className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] px-3 py-1 text-[11.5px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:border-[var(--poly-border-strong)]">
                        <input
                          type="checkbox"
                          checked={showCharacterCreationUncompletedOnly}
                          onChange={(event) => setShowCharacterCreationUncompletedOnly(event.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--poly-accent)]"
                        />
                        <span>Uncompleted ({uncompletedTitleCount})</span>
                      </label>
                    )}
                  </div>
                  {!activeQuestObjective && (current.category === 'Character Creation' && showCharacterCreationUncompletedOnly && linkedTitle.length === 0
                    ? <div className="rounded border border-[#252a31] bg-[var(--poly-bg,#0c0d0f)] px-3 py-4 text-xs text-neutral-500">No uncompleted title translations found for this entry.</div>
                    : <TranslationField
                    label={current.category === 'NPC' ? 'Source' : 'Title EN'}
                    source={referenceTitleSource(current)}
                    entries={linkedTitle}
                    targetLang={session.targetLang.toUpperCase()}
                    update={update}
                    copy={copy(linkedTitle[0]?.source ?? referenceTitleSource(current))}
                    paste={paste}
                    showContentUid={showContentUid}
                    onGemini={setAiEntry}
                    onSimilarity={setSimilarityEntry}
                    onHistory={setHistoryEntry}
                    onTag={applyNextSourceTag}
                    inputRefFor={(rowId, element) => {
                      if (element) translationInputRefs.current.set(rowId, element)
                      else translationInputRefs.current.delete(rowId)
                    }}
                    onSelectionChange={(rowId, selection) =>
                      tagSelections.current.set(rowId, selection)
                    }
                    toggleNeedsReview={openNeedsReviewModal}
                    setReviewStatus={session.setReviewStatus}
                    termGlossary={termGlossary}
                    sourceAssociationLabel={current.alchemyCategoryLabel || isGameDataItem ? (linkedTitle.length ? 'Edit' : 'Add') : undefined}
                    onSourceAssociation={current.alchemyCategoryLabel || isGameDataItem ? () => openEditEntry(current) : undefined}
                    />)}
                  {!activeQuestObjective && (current.category === 'Character Creation'
                    ? Boolean(current.descriptionSourceName?.trim()) && (current.description.trim() || linkedDescription.length > 0)
                    : descriptionIsItem
                      ? current.category === 'Item' || (current.itemGroups?.length ?? 0) > 0 || linkedDescription.length > 0
                      : (current.description.trim() || linkedDescription.length > 0) &&
                        (current.category !== 'NPC' || linkedDescription.length > 0)) && (
                    <TranslationField
                      label={current.category === 'NPC' ? 'Source' : 'Description EN'}
                      source={current.descriptionSourceName ?? current.description}
                      entries={linkedDescription}
                      targetLang={session.targetLang.toUpperCase()}
                      update={update}
                      copy={copy(current.descriptionSourceName ?? current.description)}
                      paste={paste}
                      showContentUid={showContentUid}
                      onGemini={setAiEntry}
                      onSimilarity={setSimilarityEntry}
                      onHistory={setHistoryEntry}
                      onTag={applyNextSourceTag}
                      inputRefFor={(rowId, element) => {
                        if (element) translationInputRefs.current.set(rowId, element)
                        else translationInputRefs.current.delete(rowId)
                      }}
                      onSelectionChange={(rowId, selection) =>
                        tagSelections.current.set(rowId, selection)
                      }
                      toggleNeedsReview={openNeedsReviewModal}
                      setReviewStatus={session.setReviewStatus}
                      termGlossary={termGlossary}
                      sourceAssociationLabel={isGameDataItem || isAlchemyEntry ? (linkedDescription.length ? 'Edit' : 'Add') : undefined}
                      onSourceAssociation={isGameDataItem || isAlchemyEntry ? () => openEditEntry(current, 'description') : undefined}
                    />
                  )}
                  {activeQuestObjective && (
                    <div className="space-y-2">
                      {renderQuestTextField(activeQuestObjective.title, 'Objective title', `${activeQuestObjective.key}:title`)}
                      {activeQuestObjective.journalEntries.map((text, index) => renderQuestTextField(text, 'Description EN', `${activeQuestObjective.key}:description:${index}`))}
                    </div>
                  )}
                  {linkedEffects.map(({ text, rows }, index) => (
                    <TranslationField
                      key={`${current.name}:effect:${index}`}
                      label="Effect EN"
                      source={text}
                      entries={rows}
                      targetLang={session.targetLang.toUpperCase()}
                      update={update}
                      copy={copy(text)}
                      paste={paste}
                      showContentUid={showContentUid}
                      onGemini={setAiEntry}
                      onSimilarity={setSimilarityEntry}
                      onHistory={setHistoryEntry}
                      onTag={applyNextSourceTag}
                      inputRefFor={(rowId, element) => {
                        if (element) translationInputRefs.current.set(rowId, element)
                        else translationInputRefs.current.delete(rowId)
                      }}
                      onSelectionChange={(rowId, selection) =>
                        tagSelections.current.set(rowId, selection)
                      }
                      toggleNeedsReview={openNeedsReviewModal}
                      setReviewStatus={session.setReviewStatus}
                      termGlossary={termGlossary}
                    />
                  ))}
                  {linkedBookContent.map(({ text, rows }, index) => (
                    <TranslationField
                      key={`${current.name}:book-content:${index}`}
                      label={readableContentLabel(current)}
                      source={text}
                      entries={rows}
                      targetLang={session.targetLang.toUpperCase()}
                      update={update}
                      copy={copy(text)}
                      paste={paste}
                      showContentUid={showContentUid}
                      onGemini={setAiEntry}
                      onSimilarity={setSimilarityEntry}
                      onHistory={setHistoryEntry}
                      onTag={applyNextSourceTag}
                      inputRefFor={(rowId, element) => {
                        if (element) translationInputRefs.current.set(rowId, element)
                        else translationInputRefs.current.delete(rowId)
                      }}
                      onSelectionChange={(rowId, selection) =>
                        tagSelections.current.set(rowId, selection)
                      }
                      toggleNeedsReview={openNeedsReviewModal}
                      setReviewStatus={session.setReviewStatus}
                      termGlossary={termGlossary}
                      sourceAssociationLabel="Edit"
                      onSourceAssociation={() => openEditEntry(current, 'content', index)}
                    />
                  ))}
                  {supportsReadableContent && linkedBookContent.length === 0 && (
                    <TranslationField
                      label={readableContentLabel(current)}
                      source=""
                      entries={[]}
                      targetLang={session.targetLang.toUpperCase()}
                      update={update}
                      copy={copy('')}
                      paste={paste}
                      showContentUid={showContentUid}
                      onGemini={setAiEntry}
                      onSimilarity={setSimilarityEntry}
                      onHistory={setHistoryEntry}
                      onTag={applyNextSourceTag}
                      inputRefFor={(rowId, element) => {
                        if (element) translationInputRefs.current.set(rowId, element)
                        else translationInputRefs.current.delete(rowId)
                      }}
                      onSelectionChange={(rowId, selection) =>
                        tagSelections.current.set(rowId, selection)
                      }
                      toggleNeedsReview={openNeedsReviewModal}
                      setReviewStatus={session.setReviewStatus}
                      termGlossary={termGlossary}
                      sourceAssociationLabel="Add"
                      onSourceAssociation={() => openEditEntry(current, 'content')}
                    />
                  )}
                </>
              ) : (
                <p className="text-sm text-neutral-500">Select an entry from the list.</p>
              )}
            </section>
            {wikiVisible && (
              <div className="min-h-0 overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0a0a0d)]">
                <StyledWebview
                  key={wikiUrl}
                  title={current ? `BG3 Wiki: ${current.name}` : 'BG3 Wiki reference'}
                  src={wikiUrl}
                  allowpopups
                  className="block h-full w-full border-0"
                  style={{ height: '100%', width: '100%', display: 'flex' }}
                />
              </div>
            )}
          </main>
        </div>
        {objectiveContextMenu && (
          <div className="fixed inset-0 z-[4000]" onMouseDown={() => setObjectiveContextMenu(null)}>
            <div
              role="menu"
              className="poly-dropdown-in fixed z-[4001] w-64 max-w-[calc(100vw-16px)] overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.22)]"
              style={{
                left: Math.max(8, Math.min(objectiveContextMenu.x, window.innerWidth - 272)),
                top: Math.max(8, Math.min(
                  objectiveContextMenu.y,
                  window.innerHeight - Math.min(400, 16 + (objectiveContextMenu.objective.journalEntries.length + 2) * 32)
                ))
              }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              {(() => {
                const { entry, objective } = objectiveContextMenu
                const titleFieldKey = `${objective.key}:title`
                const titleExists = rowsForQuestObjectiveText(entry, titleFieldKey, objective.title, rowsBySource, sourceKeysByPrefix).length > 0
                return <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setObjectiveContextMenu(null)
                      openQuestObjectiveAssociation(entry, titleFieldKey, objective.title)
                    }}
                    className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
                  >
                    {titleExists ? <Pencil size={13.5} className="text-[#8b8d98] group-hover:text-white" /> : <ScrollText size={13.5} className="text-[#8b8d98] group-hover:text-white" />}
                    {titleExists ? 'Edit title' : 'Add title'}
                  </button>
                  {objective.journalEntries.map((source, index) => {
                    const fieldKey = `${objective.key}:description:${index}`
                    const descriptionExists = rowsForQuestObjectiveText(entry, fieldKey, source, rowsBySource, sourceKeysByPrefix).length > 0
                    const label = objective.journalEntries.length > 1
                      ? `${descriptionExists ? 'Edit' : 'Add'} description ${index + 1}`
                      : `${descriptionExists ? 'Edit' : 'Add'} description`
                    return <button
                      key={fieldKey}
                      type="button"
                      role="menuitem"
                      title={source}
                      onClick={() => {
                        setObjectiveContextMenu(null)
                        openQuestObjectiveAssociation(entry, fieldKey, source)
                      }}
                      className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
                    >
                      {descriptionExists ? <Pencil size={13.5} className="shrink-0 text-[#8b8d98] group-hover:text-white" /> : <ScrollText size={13.5} className="shrink-0 text-[#8b8d98] group-hover:text-white" />}
                      <span className="truncate">{label}</span>
                    </button>
                  })}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setObjectiveContextMenu(null)
                      openAddQuestObjectiveDescription(entry, objective)
                    }}
                    className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
                  >
                    <ScrollText size={13.5} className="text-[#8b8d98] group-hover:text-white" />
                    Add description
                  </button>
                </>
              })()}
            </div>
          </div>
        )}
        {entryContextMenu && (
          <div
            className="fixed inset-0 z-[4000]"
            onMouseDown={() => setEntryContextMenu(null)}
          >
            <div
              role="menu"
              className={cn('poly-dropdown-in fixed z-[4001] max-w-[calc(100vw-16px)] overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.22)]', entryContextMenu.entry.category !== 'NPC' ? 'w-48' : 'w-36')}
              style={{
                left: Math.max(8, Math.min(entryContextMenu.x, window.innerWidth - (entryContextMenu.entry.category !== 'NPC' ? 208 : 156))),
                top: Math.max(8, Math.min(entryContextMenu.y, window.innerHeight - (contextSupportsContent ? 160 : entryContextMenu.entry.category !== 'NPC' ? 128 : 88)))
              }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => openEditEntry(entryContextMenu.entry)}
                className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
              >
                {contextHasTitle || entryContextMenu.entry.category === 'NPC'
                  ? <Pencil size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                  : entryContextMenu.entry.category === 'Quest'
                    ? <ScrollText size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : entryContextMenu.entry.category === 'Location'
                      ? <MapPin size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : category === 'Item'
                      ? <Package size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                      : entryContextMenu.entry.category === 'Alchemy'
                        ? <FlaskConical size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : <BookText size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />}
                {entryContextMenu.entry.category === 'NPC' ? 'Edit' : `${contextHasTitle ? 'Edit' : 'Add'} title`}
              </button>
              {entryContextMenu.entry.category !== 'NPC' && entryContextMenu.entry.category !== 'Character Creation' && <button
                type="button"
                role="menuitem"
                onClick={() => openEditEntry(entryContextMenu.entry, 'description')}
                className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
              >
                {contextHasDescription
                  ? <Pencil size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                  : entryContextMenu.entry.category === 'Quest'
                    ? <ScrollText size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : entryContextMenu.entry.category === 'Location'
                      ? <MapPin size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : category === 'Item'
                      ? <Package size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                      : entryContextMenu.entry.category === 'Alchemy'
                        ? <FlaskConical size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                    : <BookText size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />}
                {contextHasDescription ? 'Edit description' : 'Add description'}
              </button>}
              {contextSupportsContent && <button
                type="button"
                role="menuitem"
                onClick={() => openEditEntry(entryContextMenu.entry, 'content', contextHasBookText ? contextBookTextIndex : undefined)}
                className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
              >
                {contextHasBookText
                  ? <Pencil size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />
                  : <BookText size={13.5} className="text-[#8b8d98] transition-colors group-hover:text-white" />}
                {contextHasBookText ? 'Edit text' : 'Add text'}
              </button>}
              <div className="my-1 h-px bg-[var(--poly-border,#22222a)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                    setPendingEntryDelete({ entry: entryContextMenu.entry, path: entryContextMenu.path })
                  setEntryContextMenu(null)
                }}
                className="game-data-entry-context-menu-option group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-red-400 transition-colors hover:bg-red-500/12 hover:text-red-300"
              >
                <Trash2 size={13.5} /> Delete
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
