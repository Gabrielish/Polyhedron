import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  GitBranch,
  History,
  BookOpen,
  Hash,
  Loader2,
  MessageSquareText,
  PanelBottomClose,
  PanelBottomOpen,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Code2,
  X
} from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { seedRetainedMemo, useRetainedMemo } from '@/hooks/useRetainedMemo'
import { useSessionStructure } from '@/hooks/useSessionStructure'
import { useLocation, useNavigate } from 'react-router-dom'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { EmptySessionState } from '@/components/shared/EmptySessionState'
import { FloatingItemPager } from '@/components/shared/FloatingItemPager'
import { TextSearchInput } from '@/components/shared/TextSearchInput'
import { HighlightedTextarea } from '@/components/shared/HighlightedTextarea'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { StyledWebview } from '@/components/shared/StyledWebview'
import {
  type GenderVariant,
  type ReviewStatus,
  type TranslationSessionEntry,
  useTranslationSession
} from '@/context/TranslationSession'
import { AITranslateModal } from '@/components/translation/AITranslateModal'
import { SimilarityExamplesModal } from '@/components/translation/SimilarityExamplesModal'
import { TranslationHistoryDialog } from '@/components/translation/TranslationHistoryDialog'
import { NeedsReviewNoteModal } from '@/components/translation/NeedsReviewNoteModal'
import { NotesButton } from '@/components/shared/NotesButton'
import {
  type DialogueCategory,
  type DialogueNodeMetadata,
  getDialogueGroups as loadDialogueGroups,
  getDialogueNodeCount,
  getDialogueNodes,
  loadDialogueNodeSpeakers
} from '@/data/dialogReference'
import { normalizeSearchText, stripSearchDiacritics } from '@/utils/search'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'
import { renderSource } from '@/utils/renderSource'
import { cn } from '@/lib/utils'
import { DialogueGraphSkeleton, DialogueNodeLoadingSkeleton } from '@/components/layout/RouteLoadingSkeleton'
import { extractLarianTags, wrapSelectionWithTag, type TextSelection } from '@/utils/larianTags'
import { useTranslateToolbarCustomization, type RowToolbarItemId } from '@/features/translate/utils/toolbarCustomization'

const DIALOGUE_VIEW_STATE_KEY = 'polyhedron.dialogue-nodes.view'
const dialogueGroupsCache = new Map<string, ReturnType<typeof loadDialogueGroups>>()
function getDialogueGroups(source: string): ReturnType<typeof loadDialogueGroups> {
  const cached = dialogueGroupsCache.get(source)
  if (cached) return cached
  const value = loadDialogueGroups(source)
  dialogueGroupsCache.set(source, value)
  return value
}
type DialogueViewState = {
  activeAct?: string
  selectedKey?: string | null
  dialogueSearch?: string
  expandedNodes?: string[]
}
function loadDialogueViewState(): DialogueViewState {
  try {
    return JSON.parse(
      window.sessionStorage.getItem(DIALOGUE_VIEW_STATE_KEY) ?? '{}'
    ) as DialogueViewState
  } catch {
    return {}
  }
}

function dialogueSearchMatches(
  value: string,
  query: string,
  matchCase: boolean,
  wholeWord: boolean
): boolean {
  const needle = query.trim()
  if (!needle) return true
  const haystack = matchCase ? stripSearchDiacritics(value) : normalizeSearchText(value)
  const normalizedNeedle = matchCase ? stripSearchDiacritics(needle) : normalizeSearchText(needle)
  if (!wholeWord) return haystack.includes(normalizedNeedle)
  const escaped = normalizedNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\b)${escaped}(?=$|\\b)`).test(haystack)
}

type ParsedDialogueFlag = {
  action: 'Check' | 'Set'
  scope: string
  value: boolean
  name: string
  description: string | null
}

type ParsedDialogueDetails = {
  contexts: string[]
  animations: string[]
  notes: string[]
  activeTags: Array<{ name: string; description: string | null }>
  flags: ParsedDialogueFlag[]
}

const FLAG_HEADER_RE = /^-\s*\d+\s+(Check|Set)\s+flag\(s\)(?:\s+to)?\s*\(([^)]+)\):\s*(.+)$/i
const UUID_PREFIX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

function cleanFlagDescription(name: string, rawDesc: string): string | null {
  const cleaned = rawDesc
    .replace(/^[-–—:\s]+/, '')
    .replace(/\|([^|]+)\|/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null
  const lower = cleaned.toLowerCase()
  const lowerName = name.toLowerCase()
  if (
    lower === 'null' ||
    lower === 'undefined' ||
    lower === lowerName ||
    lower === `${lowerName}description` ||
    lower.includes('flag template was not found') ||
    (lower.endsWith('description') && !cleaned.includes(' '))
  ) {
    return null
  }
  return cleaned
}

function parseDialogueNodeDetails(details: string[]): ParsedDialogueDetails {
  const contexts: string[] = []
  const animations: string[] = []
  const notes: string[] = []
  const activeTags: Array<{ name: string; description: string | null }> = []
  const flags: ParsedDialogueFlag[] = []
  const seenTagNames = new Set<string>()

  for (const raw of details) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const lower = trimmed.toLowerCase()
    if (lower === 'null' || lower === 'undefined') continue

    if (/^node\s+context:/i.test(trimmed)) {
      const value = trimmed.replace(/^node\s+context:\s*/i, '').trim()
      if (value && value.toLowerCase() !== 'null') contexts.push(value)
      continue
    }

    if (/^animation:/i.test(trimmed)) {
      const value = trimmed.replace(/^animation:\s*/i, '').trim()
      if (value && value.toLowerCase() !== 'null') animations.push(value)
      continue
    }

    const flagMatch = trimmed.match(FLAG_HEADER_RE)
    if (flagMatch) {
      const action = flagMatch[1]!.toLowerCase() === 'set' ? 'Set' : 'Check'
      const scope = flagMatch[2]!.trim()
      const body = flagMatch[3]!.trim()
      const segments = body.split(/(?=(?:^|\s+)(?:true|false)\s+-\s+)/i).filter(Boolean)

      for (const seg of segments) {
        const segMatch = seg.trim().match(/^(true|false)\s+-\s+(.+)$/i)
        if (!segMatch) continue
        const value = segMatch[1]!.toLowerCase() === 'true'
        const rest = segMatch[2]!.trim()
        const dashIdx = rest.indexOf(' - ')
        const name = (dashIdx >= 0 ? rest.slice(0, dashIdx) : rest.replace(/\s*-\s*$/, '')).trim()
        const rawDesc = dashIdx >= 0 ? rest.slice(dashIdx + 3) : ''
        if (!name || name.toLowerCase().includes('flag template was not found')) continue

        const description = cleanFlagDescription(name, rawDesc)
        flags.push({ action, scope, value, name, description })

        if (
          action === 'Check' &&
          scope.toLowerCase() === 'tag' &&
          value &&
          name.toLowerCase() !== 'muted' &&
          !UUID_PREFIX_RE.test(name) &&
          !seenTagNames.has(name.toLowerCase())
        ) {
          seenTagNames.add(name.toLowerCase())
          activeTags.push({ name, description })
        }
      }
      continue
    }

    notes.push(trimmed)
  }

  return { contexts, animations, notes, activeTags, flags }
}

type Choice = { category: DialogueCategory; subcategory: string; file: string; dialogue: string }
type DialogueNavigationState = {
  category?: DialogueCategory
  file?: string
  dialogue?: string
  node?: string
  source?: string
  uid?: string
}

const ACTS: Array<{
  label: string
  group: 'story' | 'other'
  match: (choice: Choice) => boolean
  stripRoot?: boolean
}> = [
  { label: 'Act 1', group: 'story', match: (c) => c.subcategory === 'Act 1', stripRoot: true },
  { label: 'Act 1B', group: 'story', match: (c) => c.subcategory === 'Act 1B', stripRoot: true },
  { label: 'Act 2', group: 'story', match: (c) => c.subcategory === 'Act 2', stripRoot: true },
  { label: 'Act 2B', group: 'story', match: (c) => c.subcategory === 'Act 2B', stripRoot: true },
  { label: 'Act 3', group: 'story', match: (c) => c.subcategory === 'Act 3', stripRoot: true },
  { label: 'Act 3B', group: 'story', match: (c) => c.subcategory === 'Act 3B', stripRoot: true },
  { label: 'Camp', group: 'other', match: (c) => c.category === 'Camp', stripRoot: true },
  { label: 'Companions', group: 'other', match: (c) => c.category === 'Companions', stripRoot: true },
  { label: 'Generics', group: 'other', match: (c) => c.category === 'Generics', stripRoot: true },
  { label: 'Tutorial', group: 'other', match: (c) => c.category === 'Tutorial', stripRoot: true },
  {
    label: 'Global',
    group: 'other',
    match: (c) =>
      c.category === 'Global' ||
      c.category === 'World Cinematics' ||
      c.category === 'Combat Cinematics' ||
      c.category === 'Main Menu' ||
      c.category === 'Test' ||
      c.category === 'Other'
  }
]

function subcategoryFor(category: DialogueCategory, file = '', dialogue = ''): string {
  const combined = `${file} ${dialogue}`
  if (category === 'Act 1') return /(Act1b|Act 1B|Act1_B)/i.test(combined) ? 'Act 1B' : 'Act 1'
  if (category === 'Act 2') return /(Act2b|Act 2B|Act2_B)/i.test(combined) ? 'Act 2B' : 'Act 2'
  if (category === 'Act 3') return /(Act3b|Act3i|Act 3B|Act3_B)/i.test(combined) ? 'Act 3B' : 'Act 3'
  return category
}

function actForCategory(category?: DialogueCategory, file?: string, dialogue?: string): string {
  if (!category) return 'Act 1'
  if (category === 'Act 1' || category === 'Act 2' || category === 'Act 3') {
    return subcategoryFor(category, file, dialogue)
  }
  if (category === 'Camp' || category === 'Companions' || category === 'Generics' || category === 'Tutorial') {
    return category
  }
  return 'Global'
}

type TreeNode = { key: string; label: string; children: Map<string, TreeNode>; choices: Choice[] }
function pathForChoice(choice: Choice): string[] {
  const f = choice.file
  const rules: Array<[RegExp, string]> = [
    [/Act3_EndGame/i, 'End Game'],
    [/Act3_LowerCity/i, 'Lower City'],
    [/Act3_Wyrm/i, "Wyrm's Crossing"],
    [/Act2_Haven/i, 'Last Light Inn'],
    [/Act2_Epilogue/i, 'Epilogue'],
    [/Act3i/i, 'Act 3B'],
    [/Chapel/i, 'Chapel'],
    [/Crash/i, 'Crash Site'],
    [/DEN/i, 'Druid Grove'],
    [/Forest/i, 'Forest'],
    [/GOB|Goblin/i, 'Goblin Camp'],
    [/HAG|HagLair/i, 'Hag Lair'],
    [/Plains/i, 'Plains'],
    [/Swamp/i, 'Swamp'],
    [/Underdark/i, 'Underdark'],
    [/AstralPlane/i, 'Astral Plane'],
    [/LowerCreche/i, 'Lower Creche'],
    [/Monastery/i, 'Monastery'],
    [/UpperCreche/i, 'Upper Creche'],
    [/Colony/i, 'Colony'],
    [/Moonrise/i, 'Moonrise Towers'],
    [/Shadowland/i, 'Shadowland'],
    [/Shar/i, 'Shar Temple'],
    [/Town/i, 'Town'],
    [/Intermezzo/i, 'Intermezzo'],
    [/Camp_/i, 'Camp'],
    [/Companions_/i, 'Companions'],
    [/Generics/i, 'Generics'],
    [/Tutorial/i, 'Tutorial'],
    [/Global_/i, 'Global']
  ]
  const parent = rules.find(([re]) => re.test(f))?.[1] ?? choice.category
  const path = [choice.subcategory, parent]
  const childRules: Array<[RegExp, string]> = [
    [/SpeakWithDead/i, 'Speak with Dead'],
    [/Goblin_ADs|Underdark_ADs|NPCs_ADs/i, 'Automated Dialogues'],
    [/Goblin_VBs|Underdark_VBs/i, 'VBs'],
    [/Haven%20Outcasts/i, 'Haven Outcasts'],
    [/Act3_EndGame_Epilogue/i, 'Epilogue'],
    [/Wyrm_Signs|LowerCity_Signs/i, 'Signs'],
    [/BhaalTemple/i, 'Bhaal Temple'],
    [/DevilsFee/i, "Devil's Fee"],
    [/DockWarehouse/i, 'Dock Warehouse'],
    [/HouseOfHope/i, 'House of Hope'],
    [/SteelWatchStreets/i, 'Steel Watch Streets'],
    [/The%20Lodge/i, 'The Lodge'],
    [/WaterQueensHouse/i, "Water Queen's House"],
    [/SteelWatchFoundry_ControlLevel/i, 'Control Level'],
    [/SteelWatchFoundry_GroundLevel/i, 'Ground Level'],
    [/SteelWatchFoundry_LabLevel/i, 'Lab Level'],
    [/Camp_Relationship_Dialogs/i, 'Camp Relationship Dialogues'],
    [/Campfire_Moments/i, 'Campfire Moments'],
    [/Camp_NPCs/i, 'NPCs'],
    [/Sleep_Cutscenes/i, 'Sleep Cutscenes'],
    [/SoloDreams/i, 'Solo Dreams'],
    [/Group_Discussions/i, 'Group Discussions'],
    [/Origin_Moments/i, 'Origin Moments'],
    [/Party_Banter/i, 'Party Banter'],
    [/Reflection_Dialogs/i, 'Reflection Dialogues'],
    [/World_Relationship_Dialogs/i, 'World Relationship Dialogues'],
    [/Disturbances/i, 'Disturbances'],
    [/KorrillaTheSpy/i, 'Korrilla the Spy'],
    [/NO_RECORD/i, 'No Record'],
    [/PointAndClick/i, 'Point And Click'],
    [/Shovel/i, 'Shovel']
  ]
  const child = childRules.find(([re]) => re.test(f))?.[1]
  if (child && !path.includes(child)) path.push(child)
  if (child === 'Automated Dialogues' && /NPCs_ADs/i.test(f) && !path.includes('NPCs'))
    path.splice(2, 0, 'NPCs')
  return [...new Set(path)]
}
function makeTree(choices: Choice[], stripRoot = false): TreeNode[] {
  const root = new Map<string, TreeNode>()
  for (const choice of choices) {
    let segments = pathForChoice(choice)
    if (stripRoot && segments.length > 0 && segments[0] === choice.subcategory) {
      segments = segments.slice(1)
    }
    if (segments.length === 0) {
      segments = ['General']
    }
    let map = root
    let parent: TreeNode | null = null
    for (const label of segments) {
      const key = (parent?.key ?? 'root') + '/' + label
      let node = map.get(key)
      if (!node) {
        node = { key, label, children: new Map(), choices: [] }
        map.set(key, node)
      }
      parent = node
      map = node.children
    }
    parent?.choices.push(choice)
  }
  return [...root.values()]
}
function flattenTreeChoices(nodes: TreeNode[]): Array<{ key: string; choice: Choice }> {
  const result: Array<{ key: string; choice: Choice }> = []
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.children.size > 0) walk([...node.children.values()])
      for (const choice of node.choices) {
        result.push({ key: choice.file + ':' + choice.dialogue, choice })
      }
    }
  }
  walk(nodes)
  return result
}
type DialogueStatusKey = 'untranslated' | 'not-verified' | 'needs-review' | 'verified'
type DialogueStatusCounts = Record<DialogueStatusKey, number> & { total: number }
const DIALOGUE_STATUS_ITEMS: Array<{
  key: DialogueStatusKey
  label: string
  color: string
  track: string
}> = [
  { key: 'untranslated', label: 'Untranslated', color: '#9ca3af', track: 'rgba(156,163,175,.2)' },
  { key: 'not-verified', label: 'Not verified', color: '#ef4444', track: 'rgba(239,68,68,.2)' },
  { key: 'needs-review', label: 'Needs Review', color: '#eab308', track: 'rgba(234,179,8,.2)' },
  { key: 'verified', label: 'Verified', color: '#10b981', track: 'rgba(16,185,129,.2)' }
]
function emptyDialogueStatusCounts(): DialogueStatusCounts {
  return { untranslated: 0, 'not-verified': 0, 'needs-review': 0, verified: 0, total: 0 }
}
function StatusRings({ stats }: { stats: DialogueStatusCounts }): React.JSX.Element {
  return (
    <span className="ml-2 inline-flex shrink-0 items-center gap-1.5">
      {DIALOGUE_STATUS_ITEMS.map((status) => {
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
function aggregateTreeStatusCounts(
  nodes: TreeNode[],
  dialogueStats: Map<string, DialogueStatusCounts>
): Map<string, DialogueStatusCounts> {
  const result = new Map<string, DialogueStatusCounts>()
  const visit = (node: TreeNode): DialogueStatusCounts => {
    const counts = emptyDialogueStatusCounts()
    for (const choice of node.choices) {
      const value = dialogueStats.get(choice.dialogue)
      if (!value) continue
      for (const status of DIALOGUE_STATUS_ITEMS) counts[status.key] += value[status.key]
      counts.total += value.total
    }
    for (const child of node.children.values()) {
      const value = visit(child)
      for (const status of DIALOGUE_STATUS_ITEMS) counts[status.key] += value[status.key]
      counts.total += value.total
    }
    result.set(node.key, counts)
    return counts
  }
  nodes.forEach(visit)
  return result
}
function aggregateTreeNodeCounts(
  nodes: TreeNode[],
  dialogueNodeCounts: Map<string, number>
): Map<string, number> {
  const result = new Map<string, number>()
  const visit = (node: TreeNode): number => {
    const count = node.choices.reduce(
      (sum, choice) => sum + (dialogueNodeCounts.get(choice.dialogue) ?? 0),
      0
    ) + [...node.children.values()].reduce((sum, child) => sum + visit(child), 0)
    result.set(node.key, count)
    return count
  }
  nodes.forEach(visit)
  return result
}
function visibleTreeRows(nodes: TreeNode[], expanded: Set<string>): number {
  return nodes.reduce((count, node) => {
    const childRows = expanded.has(node.key)
      ? visibleTreeRows([...node.children.values()], expanded)
      : 0
    return count + 1 + childRows
  }, 0)
}
function treePathForChoice(
  nodes: TreeNode[],
  selectedKey: string,
  parents: string[] = []
): string[] | null {
  for (const node of nodes) {
    const path = [...parents, node.key]
    if (node.choices.some((choice) => choice.file + ':' + choice.dialogue === selectedKey))
      return path
    const childPath = treePathForChoice([...node.children.values()], selectedKey, path)
    if (childPath) return childPath
  }
  return null
}
const TreeItems = memo(function TreeItems({
  nodes,
  expanded,
  toggle,
  selected,
  select,
  nodeStatusStats,
  treeNodeCounts,
  dialogueStatusStats,
  dialogueNodeCounts
}: {
  nodes: TreeNode[]
  expanded: Set<string>
  toggle: (key: string) => void
  selected: Choice | null
  select: (key: string) => void
  nodeStatusStats: Map<string, DialogueStatusCounts>
  treeNodeCounts: Map<string, number>
  dialogueStatusStats: Map<string, DialogueStatusCounts>
  dialogueNodeCounts: Map<string, number>
}): React.JSX.Element {
  return (
    <div className="space-y-0.5">
      {nodes.map((node) => {
        const open = expanded.has(node.key)
        return (
          <div key={node.key}>
            <button
              type="button"
              onClick={() => toggle(node.key)}
              aria-expanded={open}
              className={cn(
                'dialogue-tree-item flex w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1 text-left text-[11.5px] transition-colors',
                open ? 'font-medium text-[var(--poly-fg,#f1f1f1)]' : 'text-[var(--poly-muted,#9a9ca8)]'
              )}
            >
              {open ? (
                <ChevronDown size={12} className="shrink-0 text-[var(--poly-muted,#8b8d98)]" />
              ) : (
                <ChevronRight size={12} className="shrink-0 text-[#62646f]" />
              )}
              <span className="truncate font-medium">{node.label}</span>
              <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-[#676974]">
                {treeNodeCounts.get(node.key) ?? 0}
              </span>
              <StatusRings stats={nodeStatusStats.get(node.key) ?? emptyDialogueStatusCounts()} />
            </button>
            {open && (
              <div className="mt-0.5 ml-2.5 border-l border-[var(--poly-border,#1e1e26)] pl-1.5">
                {node.children.size > 0 && (
                  <TreeItems
                    nodes={[...node.children.values()]}
                    expanded={expanded}
                    toggle={toggle}
                    selected={selected}
                    select={select}
                    nodeStatusStats={nodeStatusStats}
                    treeNodeCounts={treeNodeCounts}
                    dialogueStatusStats={dialogueStatusStats}
                    dialogueNodeCounts={dialogueNodeCounts}
                  />
                )}
                {node.choices.map((choice) => {
                  const key = choice.file + ':' + choice.dialogue
                  const isCurrent = selected?.file === choice.file && selected.dialogue === choice.dialogue
                  return (
                    <button
                      key={key}
                      type="button"
                      data-dialogue-choice={key}
                      aria-current={isCurrent ? 'true' : undefined}
                      onClick={() => select(key)}
                      className={cn(
                        'dialogue-tree-choice translation-special-filter-option mb-0.5 flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1 text-left text-[11.5px] transition-colors focus:outline-none focus-visible:outline-none',
                        isCurrent
                          ? 'is-selected font-medium text-[var(--poly-fg,#f1f1f1)]'
                          : 'text-[var(--poly-muted,#9a9ca8)]'
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{choice.dialogue}</span>
                      <span className="ml-auto shrink-0 font-mono text-[9.5px] tabular-nums text-[#676974]">
                        {dialogueNodeCounts.get(choice.dialogue) ?? 0}
                      </span>
                      <StatusRings stats={dialogueStatusStats.get(choice.dialogue) ?? emptyDialogueStatusCounts()} />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
})


function TranslationInput({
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
  const [draft, setDraft] = useState(value)
  const [focused, setFocused] = useState(false)
  const lastPropValue = useRef(value)
  useEffect(() => {
    if (!focused || value !== lastPropValue.current) setDraft(value)
    lastPropValue.current = value
  }, [value, focused])
  return (
    <HighlightedTextarea
      ref={inputRef}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onSelect={(event) => {
        onSelectionChange?.({
          start: event.currentTarget.selectionStart,
          end: event.currentTarget.selectionEnd
        })
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false)
        onCommit(draft)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          onCommit(draft)
        }
      }}
      rows={1}
      autoGrow
      disableOverlay
      focusRing={false}
      placeholder="Translate here…"
      containerClassName="dialogue-translation-input min-h-[42px] flex-1 rounded-xl border-[var(--poly-border,#1e1e25)] bg-[var(--poly-bg,#0b0b0f)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] focus-within:border-[var(--poly-border-strong,#3d3d4a)]"
      className="resize-none px-3.5 py-2.5 text-[13px] leading-[1.6]"
    />
  )
}

function DialogueTooltipButton({
  tooltip,
  onClick,
  className,
  children
}: {
  tooltip: string
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  const pushRight = /\bml-auto\b/.test(className)
  return (
    <AppTooltip
      label={tooltip}
      placement="top"
      focusable={false}
      className={pushRight ? 'ml-auto inline-flex shrink-0 items-center' : 'inline-flex shrink-0 items-center'}
    >
      <button
        type="button"
        aria-label={tooltip}
        onClick={onClick}
        className={cn(
          'focus:outline-none',
          className
        )}
      >
        {children}
      </button>
    </AppTooltip>
  )
}

type DialogueEntryIndex = Map<
  string,
  Map<string, ReturnType<typeof useTranslationSession>['entries']>
>

function buildDialogueCatalog(sourceEntries: TranslationSessionEntry[]): {
  index: DialogueEntryIndex
  choices: Choice[]
} {
  const index: DialogueEntryIndex = new Map()
  const choiceMap = new Map<string, Choice>()
  for (const entry of sourceEntries) {
    for (const group of getDialogueGroups(entry.source)) {
      let nodes = index.get(group.dialogue)
      if (!nodes) {
        nodes = new Map()
        index.set(group.dialogue, nodes)
      }
      const current = nodes.get(group.node) ?? []
      if (!current.some((item) => item.source === entry.source)) current.push(entry)
      nodes.set(group.node, current)
      choiceMap.set(`${group.file}:${group.dialogue}`, {
        category: group.category,
        subcategory: subcategoryFor(group.category, group.file, group.dialogue),
        file: group.file,
        dialogue: group.dialogue
      })
    }
  }
  return { index, choices: [...choiceMap.values()] }
}

function buildDialogueRowsIndex(
  catalogIndex: DialogueEntryIndex,
  entries: TranslationSessionEntry[],
  rowIndexById: Map<string, number>
): DialogueEntryIndex {
  const index: DialogueEntryIndex = new Map()
  for (const [dialogue, nodes] of catalogIndex) {
    const updatedNodes = new Map<string, TranslationSessionEntry[]>()
    for (const [node, rows] of nodes) {
      updatedNodes.set(
        node,
        rows.map((row) => {
          const idx = rowIndexById.get(row.rowId)
          return idx !== undefined ? entries[idx]! : row
        })
      )
    }
    index.set(dialogue, updatedNodes)
  }
  return index
}

export function prewarmDialogueNodesIndexes(
  sourceEntries: TranslationSessionEntry[],
  entries: TranslationSessionEntry[],
  rowIndexById: Map<string, number>
): void {
  const catalog = seedRetainedMemo('dialogues:catalog', [sourceEntries], () =>
    buildDialogueCatalog(sourceEntries)
  )
  seedRetainedMemo('dialogues:rows', [catalog.index, entries, rowIndexById], () =>
    buildDialogueRowsIndex(catalog.index, entries, rowIndexById)
  )
}

export function DialogueNodesPage(): React.JSX.Element {
  const session = useTranslationSession()
  const toolbarCustomization = useTranslateToolbarCustomization()
  const location = useLocation()
  const navigate = useNavigate()
  const revealInTranslate = (uid: string) => {
    window.sessionStorage.setItem('polyhedron:reveal-uid', uid)
    window.dispatchEvent(new CustomEvent('polyhedron:reveal-translation', { detail: { uid } }))
    navigate('/translate')
  }
  const navigationState = (location.state ?? {}) as DialogueNavigationState
  const graphWebviewRef = useRef<HTMLElement | null>(null)
  const [graphLoading, setGraphLoading] = useState(true)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  const markCopied = (key: string) => {
    setCopiedKey(key)
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
    copiedTimerRef.current = window.setTimeout(
      () => setCopiedKey((current) => (current === key ? null : current)),
      1400
    )
  }
  const copySource = async (event: React.MouseEvent, source: string, key: string) => {
    event.stopPropagation()
    await navigator.clipboard.writeText(source)
    markCopied(key)
  }
  const copyUid = async (event: React.MouseEvent, uid: string, key: string) => {
    event.stopPropagation()
    if (!uid) return
    await navigator.clipboard.writeText(uid)
    markCopied(key)
  }
  const [activeAct, setActiveAct] = useState(() =>
    navigationState.category
      ? actForCategory(navigationState.category, navigationState.file, navigationState.dialogue)
      : (loadDialogueViewState().activeAct ?? 'Act 1')
  )
  const [selectedKey, setSelectedKey] = useState<string | null>(() =>
    navigationState.file && navigationState.dialogue
      ? `${navigationState.file}:${navigationState.dialogue}`
      : (loadDialogueViewState().selectedKey ?? null)
  )
  const [focusedNode, setFocusedNode] = useState<string | null>(() => navigationState.node ?? null)
  const [focusedSource, setFocusedSource] = useState<string | null>(
    () => navigationState.source ?? null
  )
  const [genderVariants, setGenderVariants] = useState<Record<string, GenderVariant>>({})
  const [aiEntry, setAiEntry] = useState<
    ReturnType<typeof useTranslationSession>['entries'][number] | null
  >(null)
  const [similarityEntry, setSimilarityEntry] = useState<
    ReturnType<typeof useTranslationSession>['entries'][number] | null
  >(null)
  const [historyEntry, setHistoryEntry] = useState<
    ReturnType<typeof useTranslationSession>['entries'][number] | null
  >(null)
  const [needsReviewEntry, setNeedsReviewEntry] = useState<TranslationSessionEntry | null>(null)
  const [showContentUid, setShowContentUid] = useState(false)
  const [showGraphPanel, setShowGraphPanel] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('polyhedron:dialogue-graph-panel') !== 'false'
    } catch {
      return true
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem('polyhedron:dialogue-graph-panel', String(showGraphPanel))
    } catch {
      // Ignore storage errors
    }
  }, [showGraphPanel])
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
  const [focusedUid, setFocusedUid] = useState<string | null>(() => navigationState.uid ?? null)
  const [expandedNodeFlags, setExpandedNodeFlags] = useState<Set<string>>(() => new Set())
  const toggleNodeFlags = (flagKey: string) =>
    setExpandedNodeFlags((previous) => {
      const next = new Set(previous)
      if (next.has(flagKey)) next.delete(flagKey)
      else next.add(flagKey)
      return next
    })
  const [nodeNavigationLoading, setNodeNavigationLoading] = useState(
    () => Boolean(navigationState.node)
  )
  const translationInputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const [tagSelections, setTagSelections] = useState<Record<string, TextSelection>>({})
  const [tagProgress, setTagProgress] = useState<Record<string, number>>({})
  const [dialogueSearch, setDialogueSearch] = useState(() =>
    navigationState.dialogue ? '' : (loadDialogueViewState().dialogueSearch ?? '')
  )
  const [dialogueMatchCase, setDialogueMatchCase] = useState(false)
  const [dialogueMatchWholeWord, setDialogueMatchWholeWord] = useState(false)
  const [translationFilter, setTranslationFilter] = useState<'all' | 'untranslated' | 'translated'>('all')
  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewStatus>('all')
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(
    () => new Set(loadDialogueViewState().expandedNodes ?? [])
  )
  const [nodeSpeakers, setNodeSpeakers] = useState<Map<string, DialogueNodeMetadata>>(new Map())
  const [nodeExportOpen, setNodeExportOpen] = useState(false)
  const [nodeExportWithTranslations, setNodeExportWithTranslations] = useState(false)
  const [nodeExportCopied, setNodeExportCopied] = useState(false)
  const [nodeExportSaved, setNodeExportSaved] = useState(false)
  useEffect(() => {
    if (location.pathname !== '/dialogues') return
    const nav = (location.state ?? {}) as DialogueNavigationState
    if (!nav.dialogue && !nav.node && !nav.uid && !nav.category) return
    if (nav.category) setActiveAct(actForCategory(nav.category, nav.file, nav.dialogue))
    if (nav.file && nav.dialogue) {
      setSelectedKey(`${nav.file}:${nav.dialogue}`)
      setDialogueSearch('')
    }
    if (nav.node !== undefined) {
      setFocusedNode(nav.node ?? null)
      setNodeNavigationLoading(Boolean(nav.node))
    }
    if (nav.source !== undefined) setFocusedSource(nav.source ?? null)
    if (nav.uid !== undefined) setFocusedUid(nav.uid ?? null)
  }, [location.key, location.pathname, location.state])
  useEffect(() => {
    if (!nodeExportOpen) {
      setNodeExportSaved(false)
      return
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (location.pathname !== '/dialogues') return
      if (event.key === 'Escape') setNodeExportOpen(false)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [location.pathname, nodeExportOpen])
  useEffect(() => {
    window.sessionStorage.setItem(
      DIALOGUE_VIEW_STATE_KEY,
      JSON.stringify({ activeAct, selectedKey, dialogueSearch, expandedNodes: [...expandedNodes] })
    )
  }, [activeAct, selectedKey, dialogueSearch, expandedNodes])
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
  const sourceEntries = useSessionStructure(session.entries)
  const dialogueCatalog = useRetainedMemo(
    'dialogues:catalog',
    () => buildDialogueCatalog(sourceEntries),
    [sourceEntries]
  )
  const activeDialogueEntriesRef = useRef(session.entries)
  if (location.pathname === '/dialogues') {
    activeDialogueEntriesRef.current = session.entries
  }
  const activeDialogueEntries = activeDialogueEntriesRef.current
  const dialogueEntryIndex = useRetainedMemo(
    'dialogues:rows',
    () => buildDialogueRowsIndex(dialogueCatalog.index, activeDialogueEntries, session.rowIndexById),
    [dialogueCatalog.index, activeDialogueEntries, session.rowIndexById]
  )
  const actCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const act of ACTS) {
      let total = 0
      for (const choice of dialogueCatalog.choices) {
        if (act.match(choice)) total += 1
      }
      counts.set(act.label, total)
    }
    return counts
  }, [dialogueCatalog.choices])
  const activeActSpec = useMemo(
    () => ACTS.find((act) => act.label === activeAct) ?? ACTS[0]!,
    [activeAct]
  )
  const choices = useMemo(() => {
    return dialogueCatalog.choices
      .filter((choice) => activeActSpec.match(choice))
      .sort((a, b) => a.dialogue.localeCompare(b.dialogue))
  }, [activeActSpec, dialogueCatalog.choices])
  const dialogueStatusStats = useMemo(() => {
    const stats = new Map<string, DialogueStatusCounts>()
    const seen = new Set<string>()
    for (const choice of choices) {
      if (stats.has(choice.dialogue)) continue
      const counts = emptyDialogueStatusCounts()
      const byNode = dialogueEntryIndex.get(choice.dialogue)
      if (byNode) {
        seen.clear()
        for (const rows of byNode.values()) {
          for (const entry of rows) {
            if (seen.has(entry.rowId)) continue
            seen.add(entry.rowId)
            const status: DialogueStatusKey = !entry.target.trim()
              ? 'untranslated'
              : (entry.reviewStatus ?? 'needs-review')
            counts[status] += 1
            counts.total += 1
          }
        }
      }
      stats.set(choice.dialogue, counts)
    }
    return stats
  }, [choices, dialogueEntryIndex])
  const dialogueNodeCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const choice of choices) {
      if (!counts.has(choice.dialogue)) {
        counts.set(choice.dialogue, getDialogueNodeCount(choice.dialogue))
      }
    }
    return counts
  }, [choices])
  const dialogueFilterCounts = useMemo(() => {
    let untranslated = 0
    for (const choice of choices) {
      if ((dialogueStatusStats.get(choice.dialogue)?.untranslated ?? 0) > 0) {
        untranslated += 1
      }
    }
    return {
      all: choices.length,
      untranslated,
      translated: Math.max(0, choices.length - untranslated)
    }
  }, [choices, dialogueStatusStats])
  const visibleChoices = useMemo(() => {
    const byStatus =
      translationFilter === 'all'
        ? choices
        : choices.filter((choice) => {
            const hasUntranslated = (dialogueStatusStats.get(choice.dialogue)?.untranslated ?? 0) > 0
            return translationFilter === 'untranslated' ? hasUntranslated : !hasUntranslated
          })
    const trimmed = dialogueSearch.trim()
    if (!trimmed) return byStatus
    return byStatus.filter((choice) => {
      if (
        dialogueSearchMatches(
          `${choice.dialogue} ${choice.file}`,
          trimmed,
          dialogueMatchCase,
          dialogueMatchWholeWord
        )
      ) {
        return true
      }
      const rows = [...(dialogueEntryIndex.get(choice.dialogue)?.values() ?? [])].flat()
      return rows.some((entry) =>
        dialogueSearchMatches(
          `${entry.source}\n${entry.target}${showContentUid ? `\n${entry.uid}` : ''}`,
          trimmed,
          dialogueMatchCase,
          dialogueMatchWholeWord
        )
      )
    })
  }, [
    choices,
    dialogueEntryIndex,
    dialogueMatchCase,
    dialogueMatchWholeWord,
    dialogueSearch,
    dialogueStatusStats,
    showContentUid,
    translationFilter
  ])
  const tree = useMemo(
    () => makeTree(visibleChoices, Boolean(activeActSpec.stripRoot)),
    [activeActSpec.stripRoot, visibleChoices]
  )
  const orderedTreeChoices = useMemo(() => flattenTreeChoices(tree), [tree])
  const nodeStatusStats = useMemo(
    () => aggregateTreeStatusCounts(tree, dialogueStatusStats),
    [tree, dialogueStatusStats]
  )
  const treeNodeCounts = useMemo(
    () => aggregateTreeNodeCounts(tree, dialogueNodeCounts),
    [tree, dialogueNodeCounts]
  )
  useEffect(() => {
    if (!selectedKey) return
    const path = treePathForChoice(tree, selectedKey)
    if (!path) return
    setExpandedNodes((current) => {
      const next = new Set(current)
      for (const key of path) next.add(key)
      return next.size === current.size ? current : next
    })
  }, [selectedKey, tree])
  const toggleTree = (key: string) =>
    setExpandedNodes((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const selected =
    visibleChoices.find((choice) => `${choice.file}:${choice.dialogue}` === selectedKey) ??
    orderedTreeChoices[0]?.choice ??
    visibleChoices[0] ??
    null
  const activeTreeChoiceKey = selected ? selected.file + ':' + selected.dialogue : selectedKey
  const activeTreeChoiceIndex = useMemo(
    () => orderedTreeChoices.findIndex((item) => item.key === activeTreeChoiceKey),
    [activeTreeChoiceKey, orderedTreeChoices]
  )
  const goToDialogueIndex = (index: number) => {
    if (orderedTreeChoices.length === 0) return
    const clamped = Math.max(0, Math.min(orderedTreeChoices.length - 1, index))
    const target = orderedTreeChoices[clamped]
    if (!target) return
    setSelectedKey(target.key)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-dialogue-choice="${CSS.escape(target.key)}"]`
        )
        el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    })
  }
  useEffect(() => {
    let active = true
    setNodeSpeakers(new Map())
    if (!selected?.dialogue) return
    void loadDialogueNodeSpeakers(selected.dialogue).then((speakers) => {
      if (active) setNodeSpeakers(speakers)
    })
    return () => {
      active = false
    }
  }, [selected?.dialogue])
  const allNodes = useMemo(() => {
    if (!selected) return []
    return getDialogueNodes(selected.dialogue)
  }, [selected])
  const { nodes, filterRowsBySearch } = useMemo(() => {
    if (!selected) return { nodes: [] as ReturnType<typeof getDialogueNodes>, filterRowsBySearch: false }
    const trimmed = dialogueSearch.trim()
    if (!trimmed) return { nodes: allNodes, filterRowsBySearch: false }
    const entriesByNode = dialogueEntryIndex.get(selected.dialogue)
    const textMatched = allNodes.filter((node) =>
      (entriesByNode?.get(node.node) ?? []).some((entry) =>
        dialogueSearchMatches(
          `${entry.source}\n${entry.target}${showContentUid ? `\n${entry.uid} ${node.node}` : ''}`,
          trimmed,
          dialogueMatchCase,
          dialogueMatchWholeWord
        )
      )
    )
    if (textMatched.length > 0) {
      return { nodes: textMatched, filterRowsBySearch: true }
    }
    return { nodes: allNodes, filterRowsBySearch: false }
  }, [
    allNodes,
    dialogueEntryIndex,
    dialogueMatchCase,
    dialogueMatchWholeWord,
    dialogueSearch,
    selected,
    showContentUid
  ])

  const applyNextSourceTag = (
    entry: ReturnType<typeof useTranslationSession>['entries'][number],
    value: string,
    variant: GenderVariant
  ): void => {
    const selection = tagSelections[entry.rowId]
    if (!selection || selection.end > value.length) return

    const tags = extractLarianTags(entry.source)
    let tagIndex = tagProgress[entry.rowId] ?? 0
    if (tagIndex > 0 && extractLarianTags(value).length === 0) tagIndex = 0
    const tag = tags[tagIndex]
    if (!tag) return

    const wrapped = wrapSelectionWithTag(value, selection, tag)
    if (!wrapped) return

    if (variant === 'default') session.updateEntry(entry.rowId, wrapped.value)
    else session.updateGenderVariant(entry.rowId, variant, wrapped.value)
    session.markManual(entry.rowId)
    setTagProgress((current) => ({ ...current, [entry.rowId]: tagIndex + 1 }))

    window.requestAnimationFrame(() => {
      const textarea = translationInputRefs.current.get(entry.rowId)
      if (!textarea) return
      textarea.focus()
      textarea.setSelectionRange(wrapped.cursor, wrapped.cursor)
    })
  }

  const INITIAL_VISIBLE_NODES = 12
  const NODE_BATCH_SIZE = 20
  const [visibleNodeLimit, setVisibleNodeLimit] = useState(INITIAL_VISIBLE_NODES)
  const nodesScrollRef = useRef<HTMLElement | null>(null)
  const nodesSentinelRef = useRef<HTMLDivElement | null>(null)

  const focusedNodeRef = useRef<string | null>(focusedNode)
  focusedNodeRef.current = focusedNode

  useEffect(() => {
    setVisibleNodeLimit(INITIAL_VISIBLE_NODES)
    if (nodesScrollRef.current && !focusedNodeRef.current) {
      nodesScrollRef.current.scrollTop = 0
    }
  }, [selected?.dialogue, dialogueSearch, translationFilter, reviewFilter])

  useEffect(() => {
    if (!focusedNode) return
    const targetIdx = nodes.findIndex((item) => item.node === focusedNode)
    if (targetIdx >= 0) {
      setVisibleNodeLimit((current) => Math.max(current, targetIdx + 8))
    }
  }, [focusedNode, nodes])

  const renderedNodes = useMemo(
    () => (nodes.length <= visibleNodeLimit ? nodes : nodes.slice(0, visibleNodeLimit)),
    [nodes, visibleNodeLimit]
  )
  const hasMoreNodes = renderedNodes.length < nodes.length

  useEffect(() => {
    if (!hasMoreNodes) return
    const sentinel = nodesSentinelRef.current
    const root = nodesScrollRef.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleNodeLimit((current) => Math.min(nodes.length, current + NODE_BATCH_SIZE))
        }
      },
      { root, rootMargin: '900px 0px' }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMoreNodes, nodes.length, selected?.dialogue])

  const nodeExportText = useMemo(() => {
    if (!nodeExportOpen || !selected) return ''
    const entriesByNode = dialogueEntryIndex.get(selected.dialogue)
    const lines = [`Dialogue: ${selected.dialogue}`, '']
    for (const [index, node] of allNodes.entries()) {
      const metadata = nodeSpeakers.get(node.node) ?? nodeSpeakers.get(`__ordered:${index}`)
      const metadataLabels = [metadata?.speaker, metadata?.category].filter(Boolean)
      lines.push(`NODE ${index + 1}${metadataLabels.length ? ` | ${metadataLabels.join(' | ')}` : ''}`)
      if (node.details.length > 0) lines.push(`Details: ${node.details.join(' · ')}`)
      const entries = entriesByNode?.get(node.node) ?? []
      if (entries.length === 0) {
        lines.push('(No localization string found)', '')
        continue
      }
      for (const entry of entries) {
        lines.push(`Source: ${entry.source}`)
        if (nodeExportWithTranslations) lines.push(`Translation: ${entry.target || ''}`)
        lines.push('')
      }
    }
    return lines.join('\n').trim()
  }, [allNodes, dialogueEntryIndex, nodeExportOpen, nodeExportWithTranslations, nodeSpeakers, selected])

  const copyNodeExport = async (): Promise<void> => {
    await navigator.clipboard.writeText(nodeExportText)
    setNodeExportCopied(true)
    window.setTimeout(() => setNodeExportCopied(false), 1600)
  }

  const saveNodeExport = (): void => {
    if (!selected || nodeExportSaved) return
    const blob = new Blob([nodeExportText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${selected.dialogue.replace(/[^a-z0-9_-]+/gi, '_')}.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNodeExportSaved(true)
  }

  useEffect(() => {
    if (!focusedNode || !selected) return
    let attempts = 0
    let retryTimer: number | undefined
    const focusTargets = () => {
      const nodeTarget = document.getElementById(`dialogue-node-${focusedNode}`)
      if (!nodeTarget) {
        if (attempts++ < 12) retryTimer = window.setTimeout(focusTargets, 100)
        else setNodeNavigationLoading(false)
        return
      }
      const stringTarget = [
        ...nodeTarget.querySelectorAll<HTMLElement>('[data-dialogue-source], [data-dialogue-uid]')
      ].find(
        (element) =>
          (focusedUid && element.dataset.dialogueUid === focusedUid) ||
          (focusedSource && element.dataset.dialogueSource === focusedSource)
      )
      ;(stringTarget ?? nodeTarget).scrollIntoView({ behavior: 'smooth', block: 'center' })
      setNodeNavigationLoading(false)
      retryTimer = window.setTimeout(() => {
        setFocusedNode(null)
        setFocusedSource(null)
        setFocusedUid(null)
      }, 2400)
    }
    focusTargets()
    return () => {
      if (retryTimer) window.clearTimeout(retryTimer)
    }
  }, [focusedNode, focusedSource, focusedUid, selected?.dialogue, nodes])

  useEffect(() => {
    const webview = graphWebviewRef.current
    if (!webview || !selected?.dialogue) return
    setGraphLoading(true)
    const handleLoaded = () => setGraphLoading(false)
    webview.addEventListener('did-finish-load', handleLoaded)
    const fallbackTimer = window.setTimeout(handleLoaded, 15000)
    return () => {
      webview.removeEventListener('did-finish-load', handleLoaded)
      window.clearTimeout(fallbackTimer)
    }
  }, [selected?.dialogue])

  useEffect(() => {
    if (!selectedKey) return
    let attempts = 0
    let retryTimer: number | undefined
    const focusTreeChoice = () => {
      const target = [...document.querySelectorAll<HTMLElement>('[data-dialogue-choice]')].find(
        (element) => element.dataset.dialogueChoice === selectedKey
      )
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      if (attempts++ < 12) retryTimer = window.setTimeout(focusTreeChoice, 100)
    }
    focusTreeChoice()
    return () => {
      if (retryTimer) window.clearTimeout(retryTimer)
    }
  }, [selectedKey, expandedNodes, tree])

  const reviewStatus = (
    entry: ReturnType<typeof useTranslationSession>['entries'][number]
  ): ReviewStatus =>
    !entry.target.trim() ? 'untranslated' : (entry.reviewStatus ?? 'needs-review')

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

  if (session.phase !== 'loaded') return <EmptySessionState title="Dialogue Nodes" />

  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'
  const treePanelRows = Math.min(4, Math.max(1, visibleTreeRows(tree, expandedNodes)))
  const treePanelStyle = {
    '--dialogue-tree-mobile-height': `${treePanelRows * 32 + 20}px`
  } as React.CSSProperties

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
          onDelete={(historyId) => session.deleteHistoryEntry(historyEntry.rowId, historyId)}
          onClose={() => setHistoryEntry(null)}
        />
      )}
      {needsReviewEntry && (
        <NeedsReviewNoteModal entry={needsReviewEntry} onClose={() => setNeedsReviewEntry(null)} />
      )}
      <div className="flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)]">
        <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] select-none">
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5">
            <TextSearchInput
              value={dialogueSearch}
              onChange={setDialogueSearch}
              placeholder="Search dialogues, source or translation…"
              matchCase={dialogueMatchCase}
              onMatchCaseChange={setDialogueMatchCase}
              matchWholeWord={dialogueMatchWholeWord}
              onMatchWholeWordChange={setDialogueMatchWholeWord}
              className="w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0"
            />
            <div className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1">
              <AppTooltip label="Export dialogue nodes" placement="bottom" focusable={false}>
                <button
                  type="button"
                  disabled={!selected}
                  aria-label="Export dialogue nodes"
                  onClick={() => {
                    setNodeExportCopied(false)
                    setNodeExportWithTranslations(false)
                    setNodeExportOpen(true)
                  }}
                  className="translate-row-ghost-btn inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-[#838592] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <FileText size={13.5} strokeWidth={1.85} />
                </button>
              </AppTooltip>
              <AppTooltip label={showContentUid ? 'Hide content IDs' : 'Show content IDs'} placement="bottom" focusable={false}>
                <button
                  type="button"
                  onClick={() => setShowContentUid((visible) => !visible)}
                  aria-pressed={showContentUid}
                  aria-label={showContentUid ? 'Hide content IDs' : 'Show content IDs'}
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
            </div>
            <div
              role="tablist"
              aria-label="Translation filter"
              className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] p-[2px]"
            >
              {(
                [
                  { mode: 'all', label: 'All', count: dialogueFilterCounts.all },
                  { mode: 'untranslated', label: 'Untranslated', count: dialogueFilterCounts.untranslated },
                  { mode: 'translated', label: 'Translated', count: dialogueFilterCounts.translated }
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
              value={reviewFilter}
              onChange={(value) => setReviewFilter(value as 'all' | ReviewStatus)}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'untranslated', label: 'Untranslated' },
                { value: 'not-verified', label: 'Not verified' },
                { value: 'needs-review', label: 'Needs review' },
                { value: 'verified', label: 'Verified' }
              ]}
              className="w-34 shrink-0"
              triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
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
          <div className="flex items-center gap-2 border-t border-[var(--poly-border,#17171e)] px-5 py-1.5">
            <nav
              aria-label="Dialogue acts"
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
            {ACTS.filter((act) => (actCounts.get(act.label) ?? 0) > 0 || activeAct === act.label).map(
              (act, index, visibleActs) => {
                const active = activeAct === act.label
                const count = actCounts.get(act.label) ?? 0
                const showDivider = index > 0 && visibleActs[index - 1]!.group !== act.group
                return (
                  <div key={act.label} className="flex shrink-0 items-center gap-1">
                    {showDivider && (
                      <span
                        className="mx-1 h-4 w-px shrink-0 bg-[var(--poly-border-strong,#262630)]"
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAct(act.label)
                        setSelectedKey(null)
                        setExpandedNodes(new Set())
                      }}
                      aria-pressed={active}
                      className={cn(
                        'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                        active
                          ? 'border-[var(--poly-border-strong,#2e303a)] bg-[var(--poly-surface-elevated,#1f2028)] text-[var(--poly-fg,#f3f4f8)]'
                          : 'border-transparent bg-transparent text-[#8b8d98] hover:bg-[var(--poly-surface,#141419)] hover:text-[var(--poly-fg-soft,#dcdde6)]'
                      )}
                    >
                      <GitBranch
                        size={12.5}
                        strokeWidth={active ? 2 : 1.75}
                        className={active ? 'text-[var(--poly-accent)]' : 'text-[#737582]'}
                      />
                      <span>{act.label}</span>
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
              }
            )}
            </nav>
            <div className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-0.5">
              <AppTooltip label={showGraphPanel ? 'Hide graph' : 'Show graph'} placement="bottom" focusable={false}>
                <button
                  type="button"
                  onClick={() => setShowGraphPanel((visible) => !visible)}
                  aria-pressed={showGraphPanel}
                  aria-label={showGraphPanel ? 'Hide graph' : 'Show graph'}
                  className={cn(
                    'translate-row-ghost-btn inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors',
                    showGraphPanel
                      ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-accent)]'
                      : 'text-[#838592] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                  )}
                >
                  {showGraphPanel ? <PanelBottomClose size={13} strokeWidth={1.85} /> : <PanelBottomOpen size={13} strokeWidth={1.85} />}
                </button>
              </AppTooltip>
              <AppTooltip label="Open online" placement="bottom" focusable={false}>
                <button
                  type="button"
                  disabled={!selected}
                  onClick={() => selected && window.api.dialogue.open(selected.dialogue)}
                  aria-label="Open online"
                  className="translate-row-ghost-btn inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#838592] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ExternalLink size={12.5} strokeWidth={1.85} />
                </button>
              </AppTooltip>
            </div>
          </div>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:overflow-hidden lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)]">
          <aside
            style={treePanelStyle}
            className={cn(
              'contents lg:grid lg:min-h-0 lg:max-h-none lg:border-r lg:border-[var(--poly-border,#1b1b22)]',
              showGraphPanel ? 'lg:grid-rows-[minmax(0,0.34fr)_minmax(0,0.66fr)]' : 'lg:grid-rows-[minmax(0,1fr)]'
            )}
          >
            <div
              className={cn(
                'app-dock-scroll polyhedron-scroll order-1 min-h-[var(--dialogue-tree-mobile-height)] overflow-y-auto p-2 lg:order-none lg:min-h-0',
                showGraphPanel && 'border-b border-[var(--poly-border,#1b1b22)]'
              )}
            >
              <div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6d6f7b]">
                <span>Dialogue tree</span>
                <span className="font-mono text-[10px] tabular-nums text-[#5c5e69]">
                  {visibleChoices.length.toLocaleString()}
                </span>
              </div>
              <TreeItems
                nodes={tree}
                expanded={expandedNodes}
                toggle={toggleTree}
                selected={selected}
                select={setSelectedKey}
                nodeStatusStats={nodeStatusStats}
                treeNodeCounts={treeNodeCounts}
                dialogueStatusStats={dialogueStatusStats}
                dialogueNodeCounts={dialogueNodeCounts}
              />
              {visibleChoices.length === 0 && (
                <p className="px-2.5 py-4 text-xs text-[#6d6f7b]">
                  No dialogue nodes found for this act.
                </p>
              )}
            </div>
            {showGraphPanel && (
              <div className="order-3 min-h-[420px] overflow-hidden border-b border-[var(--poly-border,#1b1b22)] p-2.5 lg:order-none lg:min-h-0 lg:border-b-0">
                {selected ? (
                  <div className="relative flex h-full min-h-0 w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface-deep,#0a0a0d)]">
                    <StyledWebview
                      ref={graphWebviewRef}
                      title="BG3 dialogue graph"
                      src={
                        'https://bg3.game-script.com/files/' + encodeURIComponent(selected.dialogue)
                      }
                      allowpopups
                      className="block h-full min-h-0 w-full min-w-0 border-0"
                      style={{ height: '100%', width: '100%', display: 'flex' }}
                    />
                    {graphLoading && (
                      <div className="app-loading-skeleton absolute inset-0 z-10 motion-safe:animate-pulse" role="status" aria-label="Loading dialogue graph" aria-busy="true">
                        <DialogueGraphSkeleton />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--poly-border,#1e1e26)] text-sm text-[#6d6f7b]">
                    Select a dialogue to view its graph.
                  </div>
                )}
              </div>
            )}
          </aside>
          <section
            ref={nodesScrollRef}
            className="app-dock-scroll order-2 polyhedron-scroll relative min-h-[700px] min-w-0 overflow-y-auto border-b border-[var(--poly-border,#1b1b22)] p-3.5 pb-24 sm:p-4 sm:pb-24 lg:order-none lg:min-h-0 lg:border-b-0"
          >
            {selected ? (
              <div className="w-full space-y-3">
                {renderedNodes.map((node, index) => {
                  const matches = (
                    dialogueEntryIndex.get(selected.dialogue)?.get(node.node) ?? []
                  ).filter(
                    (entry) =>
                      (translationFilter === 'all' ||
                        (translationFilter === 'untranslated'
                          ? !entry.target.trim()
                          : Boolean(entry.target.trim()))) &&
                      (reviewFilter === 'all' ||
                        (!entry.target.trim()
                          ? 'untranslated'
                          : (entry.reviewStatus ?? 'needs-review')) === reviewFilter) &&
                      (!filterRowsBySearch ||
                        dialogueSearchMatches(
                          `${entry.source}\n${entry.target}${showContentUid ? `\n${entry.uid} ${node.node}` : ''}`,
                          dialogueSearch,
                          dialogueMatchCase,
                          dialogueMatchWholeWord
                        ))
                  )
                  const parsedDetails = parseDialogueNodeDetails(node.details)
                  const nodeFlagsKey = `${selected.dialogue}:${node.node}`
                  const flagsOpen = expandedNodeFlags.has(nodeFlagsKey)
                  const hasContextRows =
                    parsedDetails.contexts.length > 0 ||
                    parsedDetails.animations.length > 0 ||
                    parsedDetails.notes.length > 0
                  return (
                    <div
                      key={node.node}
                      id={`dialogue-node-${node.node}`}
                      className={cn(
                        'rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4 transition-colors',
                        focusedNode === node.node &&
                          'border-[var(--poly-accent)] ring-1 ring-[var(--poly-accent)]/40'
                      )}
                    >
                      <div className="mb-3 flex min-h-6 flex-wrap items-center gap-2">
                        <MessageSquareText size={16} strokeWidth={1.85} className="shrink-0 text-[var(--poly-accent)]" />
                        <h3 className="text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
                          Node {index + 1}
                        </h3>
                        {(() => {
                          const metadata =
                            nodeSpeakers.get(node.node) ?? nodeSpeakers.get(`__ordered:${index}`)
                          if (!metadata?.speaker && !metadata?.category) return null
                          const categoryClass =
                            metadata.category === 'Greeting' || metadata.category === 'Question'
                              ? 'border-sky-400/25 bg-sky-500/10 text-sky-300'
                              : metadata.category === 'Answer'
                                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                                : metadata.category === 'Cinematic'
                                  ? 'border-purple-400/25 bg-purple-500/10 text-purple-300'
                                  : metadata.category === 'Roll' ||
                                      metadata.category === 'Passive Roll' ||
                                      metadata.category === 'Roll Result'
                                    ? 'border-orange-400/25 bg-orange-500/10 text-orange-300'
                                    : metadata.category === 'Nested'
                                      ? 'border-indigo-400/25 bg-indigo-500/10 text-indigo-300'
                                      : metadata.category === 'Trade'
                                        ? 'border-yellow-400/25 bg-yellow-500/10 text-yellow-300'
                                        : 'border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ca8]'
                          return (
                            <>
                              {metadata.speaker && (
                                <span className="inline-flex h-[20px] items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2 text-[10.5px] font-medium leading-none text-[var(--poly-fg-soft,#d2d3dc)]">
                                  <span
                                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                                  />
                                  {metadata.speaker}
                                </span>
                              )}
                              {metadata.category && (
                                <span
                                  className={cn(
                                    'inline-flex h-[20px] items-center rounded-full border px-2 text-[10.5px] font-medium leading-none',
                                    categoryClass
                                  )}
                                >
                                  {metadata.category}
                                </span>
                              )}
                            </>
                          )
                        })()}
                        {parsedDetails.activeTags.map((tag) => (
                          <AppTooltip
                            key={`${node.node}:tag:${tag.name}`}
                            label={tag.description ?? `Requires tag: ${tag.name}`}
                            placement="top"
                            multiline={Boolean(tag.description)}
                            focusable={false}
                          >
                            <span className="inline-flex h-[20px] items-center gap-1 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2 text-[10.5px] font-medium leading-none text-[var(--poly-fg-soft,#d2d3dc)]">
                              <Tag size={10} strokeWidth={2} className="shrink-0 text-[var(--poly-accent)]" />
                              {tag.name}
                            </span>
                          </AppTooltip>
                        ))}
                        {parsedDetails.flags.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleNodeFlags(nodeFlagsKey)}
                            aria-expanded={flagsOpen}
                            className={cn(
                              'translate-uid-pill inline-flex h-[20px] cursor-pointer items-center gap-1 rounded-full border px-2 text-[10.5px] font-medium leading-none transition-colors select-none',
                              flagsOpen
                                ? 'border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#22232c)] text-[var(--poly-fg,#f1f1f1)]'
                                : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:text-[var(--poly-fg,#f1f1f1)]'
                            )}
                          >
                            <SlidersHorizontal size={10} strokeWidth={2} className="shrink-0 opacity-75" />
                            <span>
                              {parsedDetails.flags.length}{' '}
                              {parsedDetails.flags.length === 1 ? 'flag' : 'flags'}
                            </span>
                            <ChevronDown
                              size={10.5}
                              className={cn(
                                'shrink-0 transition-transform duration-150',
                                flagsOpen && 'rotate-180'
                              )}
                            />
                          </button>
                        )}
                        {showContentUid && (
                          <button
                            type="button"
                            onClick={(event) => void copyUid(event, node.node, `node:${node.node}`)}
                            title={copiedKey === `node:${node.node}` ? 'Copied!' : 'Click to copy node ID'}
                            className={cn(
                              'translate-uid-pill ml-auto inline-flex h-[20px] max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2 font-mono text-[10px] leading-none transition-colors',
                              copiedKey === `node:${node.node}`
                                ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                                : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:text-white'
                            )}
                          >
                            {copiedKey === `node:${node.node}` ? (
                              <Check size={10} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
                            ) : (
                              <Hash size={10} strokeWidth={2} className="shrink-0 opacity-60" />
                            )}
                            <span className="truncate">{copiedKey === `node:${node.node}` ? 'Copied ID' : node.node}</span>
                          </button>
                        )}
                      </div>
                      {hasContextRows && (
                        <div className="mb-3 space-y-1.5 rounded-xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0b0b0e)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--poly-fg-soft,#c8cad4)]">
                          {parsedDetails.contexts.map((ctx, idx) => (
                            <div key={`ctx:${idx}`} className="flex items-baseline gap-2">
                              <span className="inline-flex shrink-0 select-none items-center rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#15161c)] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#8b8d98]">
                                Context
                              </span>
                              <span className="min-w-0 flex-1 break-words">{ctx}</span>
                            </div>
                          ))}
                          {parsedDetails.animations.map((anim, idx) => (
                            <div key={`anim:${idx}`} className="flex items-baseline gap-2">
                              <span className="inline-flex shrink-0 select-none items-center rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#15161c)] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#8b8d98]">
                                Animation
                              </span>
                              <span className="min-w-0 flex-1 break-words text-[#8b8d98]">{anim}</span>
                            </div>
                          ))}
                          {parsedDetails.notes.map((note, idx) => (
                            <div key={`note:${idx}`} className="break-words text-[#8b8d98]">
                              {note}
                            </div>
                          ))}
                        </div>
                      )}
                      {flagsOpen && parsedDetails.flags.length > 0 && (
                        <div className="mb-3 divide-y divide-[var(--poly-border,#1c1c23)] overflow-hidden rounded-xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0b0b0e)]">
                          {parsedDetails.flags.map((flag, idx) => (
                            <div
                              key={`flag:${idx}:${flag.name}`}
                              className="flex flex-col gap-0.5 px-3 py-2 text-[11px] leading-relaxed"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex shrink-0 select-none items-center rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#15161c)] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-[#8b8d98]">
                                  {flag.action} · {flag.scope}
                                </span>
                                <span
                                  className={cn(
                                    'inline-flex shrink-0 select-none items-center rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold',
                                    flag.value
                                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                                      : 'border-rose-500/25 bg-rose-500/10 text-rose-400'
                                  )}
                                >
                                  {flag.value ? 'true' : 'false'}
                                </span>
                                <span className="break-all font-mono text-[11px] font-medium text-[var(--poly-fg,#e5e7eb)]">
                                  {flag.name}
                                </span>
                              </div>
                              {flag.description && (
                                <p className="text-[11px] text-[#838592]">
                                  {flag.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {matches.length === 0 ? (
                        <div className="text-xs italic text-[#62646f]">
                          No matching localization string
                        </div>
                      ) : (
                        matches.map((entry) => {
                          const variant =
                            genderVariants[entry.rowId] ?? entry.genderVariant ?? 'default'
                          const value =
                            variant === 'default'
                              ? entry.target
                              : (entry.genderTargets?.[variant] ?? '')
                          return (
                          <div
                            key={entry.rowId}
                            data-dialogue-source={entry.source}
                            data-dialogue-uid={entry.uid}
                            className="mb-4 last:mb-0"
                          >
                            {entry.genderVariant && entry.genderVariant !== 'default' && (
                              <div className="mb-2 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--poly-accent)]">
                                <span className="rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface-deep)] px-2.5 py-0.5">
                                  {entry.genderVariant}
                                </span>
                              </div>
                            )}
                            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                              <div className="flex min-w-0 flex-col">
                                <div className="mb-1.5 flex h-6 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
                                  <span>Source · {session.sourceLang.toUpperCase()}</span>
                                </div>
                                <div className="translation-source-text min-h-[42px] flex-1 rounded-xl border border-transparent bg-[var(--poly-bg,#0b0b0f)] px-3.5 py-2.5 text-[13px] leading-[1.6] text-[var(--poly-fg,#e8e9ef)]">
                                  {renderSource(entry.source, {
                                    termGlossary,
                                    whitespaceHighlight: true
                                  })}
                                </div>
                              </div>
                              <div className="flex min-w-0 flex-col">
                                <div className="mb-1.5 flex h-6 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
                                  <span>Translation · {session.targetLang.toUpperCase()}</span>
                                  {!toolbarCustomization.row.hidden.includes('reveal-in-translate') && entry.uid && (
                                    <DialogueTooltipButton
                                      tooltip="Open in Translate"
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        revealInTranslate(entry.uid)
                                      }}
                                      className="translate-row-ghost-btn ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                                    >
                                      <ArrowUpRight size={13} strokeWidth={1.85} />
                                    </DialogueTooltipButton>
                                  )}
                                </div>
                                <TranslationInput
                                  inputRef={(element) => {
                                    if (element) translationInputRefs.current.set(entry.rowId, element)
                                    else translationInputRefs.current.delete(entry.rowId)
                                  }}
                                  value={value}
                                  onSelectionChange={(selection) =>
                                    setTagSelections((current) => ({
                                      ...current,
                                      [entry.rowId]: selection
                                    }))
                                  }
                                  onCommit={(nextValue) => {
                                    if (variant === 'default') {
                                      if (nextValue !== entry.target)
                                        session.updateEntry(entry.rowId, nextValue)
                                    } else if (
                                      nextValue !== (entry.genderTargets?.[variant] ?? '')
                                    ) {
                                      session.updateGenderVariant(entry.rowId, variant, nextValue)
                                    }
                                    session.markManual(entry.rowId)
                                  }}
                                />
                              </div>
                            </div>
                            <div className="mt-2.5 grid grid-cols-1 items-center gap-x-3.5 gap-y-2 lg:grid-cols-2">
                              <div className="flex min-w-0 items-center gap-2">
                                {showContentUid && entry.uid && (
                                  <button
                                    type="button"
                                    onClick={(event) => void copyUid(event, entry.uid, `uid:${entry.rowId}`)}
                                    title={copiedKey === `uid:${entry.rowId}` ? 'Copied!' : 'Click to copy ID'}
                                    className={cn(
                                      'translate-uid-pill inline-flex h-[22px] max-w-[260px] cursor-pointer items-center gap-1.5 rounded-full border px-2 font-mono text-[10px] transition-colors select-none',
                                      copiedKey === `uid:${entry.rowId}`
                                        ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                                        : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:text-white'
                                    )}
                                  >
                                    {copiedKey === `uid:${entry.rowId}` ? (
                                      <Check size={10} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
                                    ) : (
                                      <Hash size={10} strokeWidth={2} className="shrink-0 opacity-60" />
                                    )}
                                    <span className="truncate">{copiedKey === `uid:${entry.rowId}` ? 'Copied ID' : entry.uid}</span>
                                  </button>
                                )}
                                <DialogueTooltipButton
                                  tooltip={copiedKey === `src:${entry.rowId}` ? 'Copied!' : 'Copy source'}
                                  onClick={(event) => void copySource(event, entry.source, `src:${entry.rowId}`)}
                                  className={cn(
                                    'translate-row-ghost-btn ml-auto inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors',
                                    copiedKey === `src:${entry.rowId}`
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                                  )}
                                >
                                  {copiedKey === `src:${entry.rowId}` ? (
                                    <Check size={13} strokeWidth={2.4} />
                                  ) : (
                                    <Copy size={13} strokeWidth={1.75} />
                                  )}
                                </DialogueTooltipButton>
                              </div>
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                      {(() => {
                                        const genderLabels: Record<GenderVariant, string> = {
                                          default: 'Default',
                                          female: 'Female',
                                          neutral: 'Neutral'
                                        }
                                        const genderButton = (item: GenderVariant) => {
                                          const translated = item === 'default' || entry.genderVariant === item
                                            ? entry.target
                                            : (entry.genderTargets?.[item] ?? '')
                                          const isSelected = variant === item
                                          const hasValue = translated.trim().length > 0
                                          return (
                                            <button
                                              type="button"
                                              onClick={() => setGenderVariants(previous => ({ ...previous, [entry.rowId]: item }))}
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
                                              {genderLabels[item]}
                                            </button>
                                          )
                                        }
                                        const statusButton = (statusValue: ReviewStatus) => {
                                          const option = reviewStatusOptions.find(item => item.value === statusValue)!
                                          const Icon = option.icon
                                          const isActive = reviewStatus(entry) === statusValue
                                          return (
                                            <DialogueTooltipButton
                                              tooltip={option.title}
                                              onClick={event => { event.stopPropagation(); session.setReviewStatus(entry.rowId, statusValue) }}
                                              className={cn(
                                                'translate-status-btn inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 transition-colors',
                                                isActive ? option.active : option.idle
                                              )}
                                            >
                                              <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
                                            </DialogueTooltipButton>
                                          )
                                        }
                                        const renderers: Record<RowToolbarItemId, React.ReactNode> = {
                                          'reveal-in-translate': null,
                                          'gender-default': genderButton('default'),
                                          'gender-female': genderButton('female'),
                                          'gender-neutral': genderButton('neutral'),
                                          ai: <DialogueTooltipButton tooltip="Translate with Gemini" onClick={event => { event.stopPropagation(); setAiEntry(entry) }} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><Sparkles size={13.5} strokeWidth={1.75} /></DialogueTooltipButton>,
                                          similarity: <DialogueTooltipButton tooltip="Show similarity examples" onClick={event => { event.stopPropagation(); setSimilarityEntry(entry) }} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><BookOpen size={13.5} strokeWidth={1.75} /></DialogueTooltipButton>,
                                          history: <DialogueTooltipButton tooltip="History of changes" onClick={event => { event.stopPropagation(); setHistoryEntry(entry) }} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><History size={13} strokeWidth={1.75} /></DialogueTooltipButton>,
                                          'apply-tag': extractLarianTags(entry.source).length > 0 ? <DialogueTooltipButton tooltip="Apply next source tag" onClick={event => { event.stopPropagation(); applyNextSourceTag(entry, value, variant) }} className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"><Code2 size={13.5} strokeWidth={1.75} /></DialogueTooltipButton> : null,
                                          'review-note': <DialogueTooltipButton tooltip="Flag for review" onClick={event => { event.stopPropagation(); setNeedsReviewEntry(entry) }} className={cn('translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors', entry.needsReview ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/22' : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-rose-300')}><Flag size={13} strokeWidth={1.75} /></DialogueTooltipButton>,
                                          notes: <NotesButton scope={`dialogue:${session.modName || 'current'}:${session.sourceLang}:${session.targetLang}`} entryKey={entry.uid || entry.rowId} entryLabel={entry.source} legacyScopes={[`dialogue:${session.storedPath ?? session.inputPath ?? session.modName}:${session.sourceLang}:${session.targetLang}`]} />,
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
                                          if (group.section === 'gender') {
                                            return (
                                              <div
                                                key={group.key}
                                                className="inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5"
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
                                            return (
                                              <div
                                                key={group.key}
                                                className={cn(
                                                  'inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5',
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
                          </div>
                          )
                        })
                      )}
                    </div>
                  )
                })}
                {hasMoreNodes && (
                  <div
                    ref={nodesSentinelRef}
                    className="flex items-center justify-center py-4 text-[11.5px] text-[#7c7e8a]"
                  >
                    Showing {renderedNodes.length} of {nodes.length} nodes…
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-[#6d6f7b]">
                Select a dialogue from the list.
              </div>
            )}
            {nodeNavigationLoading && selected && (
              <div className="app-loading-skeleton absolute inset-0 z-20 overflow-hidden p-3 motion-safe:animate-pulse sm:p-5" role="status" aria-label="Loading dialogue node" aria-busy="true">
                <DialogueNodeLoadingSkeleton />
              </div>
            )}
          </section>
        </div>
      </div>
      {nodeExportOpen && selected && (
        <div
          className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setNodeExportOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialogue-node-export-title"
            className="app-modal-panel flex max-h-[min(780px,90vh)] w-full max-w-3xl flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong)] bg-[var(--poly-bg)] shadow-[0_24px_80px_rgba(0,0,0,0.68)]"
          >
            <div className="flex items-center gap-3 border-b border-[var(--poly-border)] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setNodeExportWithTranslations((included) => !included)}
                aria-label={
                  nodeExportWithTranslations ? 'Exclude translations' : 'Include translations'
                }
                aria-pressed={nodeExportWithTranslations}
                className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                  nodeExportWithTranslations
                    ? 'bg-[var(--poly-surface-elevated)] text-[var(--poly-fg)]'
                    : 'text-[var(--poly-muted)] hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]'
                }`}
              >
                <FileText size={17} />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <h2
                  id="dialogue-node-export-title"
                  className="shrink-0 text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg)]"
                >
                  Export dialogue nodes
                </h2>
                <span className="max-w-[340px] truncate rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium text-[#8b8d98]">
                  {selected.dialogue}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setNodeExportOpen(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--poly-muted)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col p-5">
              <div
                className="polyhedron-scroll min-h-[320px] flex-1 overflow-y-auto rounded-2xl border border-[var(--poly-border)] bg-[var(--poly-surface)] px-4 py-3.5 font-mono text-xs leading-5 text-[var(--poly-fg)] outline-none"
                aria-label="Exported dialogue node text"
              >
                {allNodes.map((node, index) => {
                  const entries = dialogueEntryIndex.get(selected.dialogue)?.get(node.node) ?? []
                  const metadata = nodeSpeakers.get(node.node) ?? nodeSpeakers.get(`__ordered:${index}`)
                  return (
                    <div key={node.node} className="mb-4 last:mb-0">
                      <div className="mb-1 text-amber-500">
                        NODE {index + 1}
                        {metadata?.speaker && (
                          <>
                            <span className="text-neutral-600"> | </span>
                            <span className="text-orange-300">{metadata.speaker}</span>
                          </>
                        )}
                        {metadata?.category && (
                          <>
                            <span className="text-neutral-600"> | </span>
                            <span className="text-violet-300">{metadata.category}</span>
                          </>
                        )}
                      </div>
                      {node.details.length > 0 && (
                        <div className="mb-1 text-neutral-600">
                          Details: {node.details.join(' · ')}
                        </div>
                      )}
                      {entries.length === 0 ? (
                        <div className="text-neutral-600">(No localization string found)</div>
                      ) : (
                        entries.map((entry) => (
                          <div key={entry.rowId} className="whitespace-pre-wrap break-words">
                            <span
                              className="dialogue-export-label font-semibold"
                              style={{ color: 'var(--color-amber-400, #c4b5fd)' }}
                            >
                              Source:
                            </span>{' '}
                            <span>{entry.source}</span>
                            {nodeExportWithTranslations && (
                              <>
                                {'\n'}
                                <span
                                  className="dialogue-export-label font-semibold"
                                  style={{ color: 'var(--color-amber-400, #c4b5fd)' }}
                                >
                                  Translation:
                                </span>{' '}
                                <span>{entry.target}</span>
                              </>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--poly-border)] bg-[var(--poly-bg)] px-5 py-3.5">
              <button
                type="button"
                onClick={() => void copyNodeExport()}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border)] bg-transparent px-4 text-[12.5px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
              >
                <Copy size={13.5} /> {nodeExportCopied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={saveNodeExport}
                disabled={nodeExportSaved}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-4 text-[12.5px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={13.5} /> {nodeExportSaved ? 'Saved' : 'Save .txt'}
              </button>
            </div>
          </div>
        </div>
      )}
      <FloatingItemPager
        activePath="/dialogues"
        current={activeTreeChoiceIndex >= 0 ? activeTreeChoiceIndex + 1 : 1}
        total={orderedTreeChoices.length}
        onFirst={() => goToDialogueIndex(0)}
        onPrev={() => goToDialogueIndex((activeTreeChoiceIndex >= 0 ? activeTreeChoiceIndex : 0) - 1)}
        onNext={() => goToDialogueIndex((activeTreeChoiceIndex >= 0 ? activeTreeChoiceIndex : -1) + 1)}
        onLast={() => goToDialogueIndex(orderedTreeChoices.length - 1)}
      />
    </>
  )
}
