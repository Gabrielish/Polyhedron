import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Columns2,
  Copy,
  FileDiff,
  Flag,
  RotateCcw,
  Rows2,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import {
  useTranslationSession,
  type TranslationHistoryEntry,
  type TranslationSessionEntry
} from '@/context/TranslationSession'
import { renderSource } from '@/utils/renderSource'
import { normalizeSearchText } from '@/utils/search'
import { computeDiffSquares, computeWordDiff, type DiffSegment } from '@/utils/textDiff'

type DiffViewMode = 'split' | 'unified'
type HistoryFilter = 'all' | 'edits' | 'review'
type TimeRangeFilter = 'all' | 'today' | 'yesterday' | '7d' | '30d'

const TIME_RANGE_OPTIONS: Array<{ id: TimeRangeFilter; label: string }> = [
  { id: 'all', label: 'All time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' }
]

function getTimeBounds() {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const dayMs = 24 * 60 * 60 * 1000
  return {
    startOfToday,
    startOfYesterday: startOfToday - dayMs,
    last7Days: now.getTime() - 7 * dayMs,
    last30Days: now.getTime() - 30 * dayMs
  }
}

function matchesTimeRange(
  timestamp: number,
  range: TimeRangeFilter,
  bounds: ReturnType<typeof getTimeBounds>
): boolean {
  if (range === 'all') return true
  if (range === 'today') return timestamp >= bounds.startOfToday
  if (range === 'yesterday') {
    return timestamp >= bounds.startOfYesterday && timestamp < bounds.startOfToday
  }
  if (range === '7d') return timestamp >= bounds.last7Days
  return timestamp >= bounds.last30Days
}

interface FlattenedChange {
  id: string
  rowId: string
  uid: string
  source: string
  currentTarget: string
  entry: TranslationSessionEntry
  change: TranslationHistoryEntry
}

const INITIAL_BATCH = 10
const PAGE_BATCH = 40

const flattenedChangesCache = new WeakMap<TranslationSessionEntry[], FlattenedChange[]>()
const wordDiffCache = new WeakMap<TranslationHistoryEntry, ReturnType<typeof computeWordDiff>>()

function getCachedWordDiff(change: TranslationHistoryEntry): ReturnType<typeof computeWordDiff> {
  const cached = wordDiffCache.get(change)
  if (cached) return cached
  const computed = computeWordDiff(change.previousValue ?? '', change.value ?? '')
  wordDiffCache.set(change, computed)
  return computed
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  const date = new Date(timestamp)
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function getChangeBadge(change: TranslationHistoryEntry): { label: string; tone: string } {
  if (change.kind === 'gender') {
    const variantLabel = change.variant === 'female' ? 'Female' : change.variant === 'neutral' ? 'Neutral' : 'Gender'
    return {
      label: variantLabel,
      tone: 'border-violet-500/30 bg-violet-500/12 text-violet-300'
    }
  }
  if (change.kind === 'review' || change.kind === 'needs-review') {
    return {
      label: 'Review',
      tone: 'border-amber-500/30 bg-amber-500/12 text-amber-300'
    }
  }
  if (!change.previousValue?.trim()) {
    return {
      label: 'New',
      tone: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
    }
  }
  return {
    label: 'Edited',
    tone: 'border-sky-500/30 bg-sky-500/12 text-sky-300'
  }
}

function renderReviewEvent(change: TranslationHistoryEntry): React.ReactNode {
  if (change.kind === 'needs-review') {
    const flagged = change.value === 'true'
    return (
      <div className="flex items-center gap-1.5 px-4 py-2 text-[12px] text-[#8b8d98]">
        <span
          className={`inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full ${
            flagged ? 'bg-rose-500/18 text-rose-400' : 'bg-[var(--poly-surface-elevated,#23242c)] text-[#9a9ba6]'
          }`}
        >
          <Flag size={11.5} strokeWidth={2} />
        </span>
        <span className="font-medium text-[var(--poly-fg,#e5e7eb)]">
          {flagged ? 'Flagged for review' : 'Review flag cleared'}
        </span>
      </div>
    )
  }

  const status = change.reviewStatus ?? change.value
  const meta =
    status === 'verified'
      ? {
          label: 'Verified',
          Icon: CircleCheck,
          circleClass: 'bg-emerald-500/18 text-emerald-400'
        }
      : status === 'needs-review'
        ? {
            label: 'Needs review',
            Icon: CircleAlert,
            circleClass: 'bg-yellow-500/18 text-yellow-300'
          }
        : status === 'not-verified'
          ? {
              label: 'Not verified',
              Icon: CircleX,
              circleClass: 'bg-red-500/18 text-red-400'
            }
          : {
              label: 'Untranslated',
              Icon: CircleDashed,
              circleClass: 'bg-[var(--poly-surface-elevated,#23242c)] text-[#9a9ba6]'
            }
  const StatusIcon = meta.Icon

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 text-[12px] text-[#8b8d98]">
      <span>Review status changed to</span>
      <span
        className={`inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full ${meta.circleClass}`}
      >
        <StatusIcon size={12.5} strokeWidth={2} />
      </span>
      <span className="font-medium text-[var(--poly-fg,#e5e7eb)]">{meta.label}</span>
    </div>
  )
}

function renderSideSegments(
  segments: DiffSegment[],
  side: 'before' | 'after',
  hasOtherSide: boolean
): React.ReactNode {
  return segments.map((seg, index) => {
    if (side === 'before') {
      if (seg.type === 'added') return null
      const content = renderSource(seg.text, { searchHighlight: 'off' })
      if (seg.type === 'removed' && hasOtherSide) {
        return (
          <mark
            key={index}
            className="rounded-[3px] bg-red-500/30 px-[2px] text-inherit"
          >
            {content}
          </mark>
        )
      }
      return <span key={index}>{content}</span>
    }

    if (seg.type === 'removed') return null
    const content = renderSource(seg.text, { searchHighlight: 'off' })
    if (seg.type === 'added' && hasOtherSide) {
      return (
        <mark
          key={index}
          className="rounded-[3px] bg-emerald-500/30 px-[2px] text-inherit"
        >
          {content}
        </mark>
      )
    }
    return <span key={index}>{content}</span>
  })
}

export const ChangeHistoryButton = memo(function ChangeHistoryButton(): React.JSX.Element {
  const session = useTranslationSession()
  const [open, setOpen] = useState(false)

  const { totalChanges, entriesWithHistory } = useMemo(() => {
    if (session.phase !== 'loaded') {
      return { totalChanges: 0, entriesWithHistory: [] as TranslationSessionEntry[] }
    }
    let count = 0
    const withHistory: TranslationSessionEntry[] = []
    for (let i = 0; i < session.entries.length; i += 1) {
      const entry = session.entries[i]
      const history = entry?.history
      if (history && history.length > 0) {
        count += history.length
        withHistory.push(entry)
      }
    }
    return { totalChanges: count, entriesWithHistory: withHistory }
  }, [session.phase, session.entries])

  const button = (
    <button
      type="button"
      aria-label={totalChanges > 0 ? `Project History (${totalChanges})` : 'Project History'}
      disabled={session.phase !== 'loaded'}
      onClick={(event) => {
        event.stopPropagation()
        event.currentTarget.blur()
        setOpen(true)
      }}
      className="inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-[#bcbdc5] transition-colors hover:bg-[#232326] hover:text-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-35"
    >
      <FileDiff size={14} strokeWidth={1.75} />
      {totalChanges > 0 && (
        <span className="min-w-3 text-center tabular-nums">
          {totalChanges > 99 ? '99+' : totalChanges}
        </span>
      )}
    </button>
  )

  return (
    <>
      <AppTooltip
        label={session.phase === 'loaded' ? 'Project History' : 'Load a project to view project history'}
        placement="bottom"
        focusable={false}
      >
        {button}
      </AppTooltip>
      {open && (
        <ChangeHistoryModal
          entriesWithHistory={entriesWithHistory}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
})

const ChangeHistoryCard = memo(function ChangeHistoryCard({
  item,
  isCollapsed,
  viewMode,
  isCopied,
  onToggleCollapse,
  onCopyUid,
  onRevert,
  onJumpToRow,
  onDelete
}: {
  item: FlattenedChange
  isCollapsed: boolean
  viewMode: DiffViewMode
  isCopied: boolean
  onToggleCollapse: (id: string) => void
  onCopyUid: (uid: string) => void
  onRevert: (item: FlattenedChange) => void
  onJumpToRow: (uid: string) => void
  onDelete: (rowId: string, historyId: string) => void
}): React.JSX.Element {
  const isTextEdit = item.change.kind === 'translation' || item.change.kind === 'gender'
  const beforeText = item.change.previousValue ?? ''
  const afterText = item.change.value ?? ''
  const diff = isTextEdit ? getCachedWordDiff(item.change) : null
  const squares = diff ? computeDiffSquares(diff.addedWords, diff.removedWords) : null
  const badge = getChangeBadge(item.change)

  return (
    <article className="group overflow-hidden rounded-xl border border-[var(--poly-border,#22252e)] bg-[var(--poly-surface-deep,#0e1015)]">
      {/* GitHub-style Diff Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--poly-border,#1e212a)] bg-[var(--poly-surface-sidebar,#14161c)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleCollapse(item.id)}
            aria-label={isCollapsed ? 'Expand change' : 'Collapse change'}
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23252f)] hover:text-[var(--poly-fg,#ffffff)]"
          >
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>

          <button
            type="button"
            onClick={() => onCopyUid(item.uid)}
            title="Copy UID"
            className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[11.5px] text-[var(--poly-fg,#e5e7eb)] transition-colors hover:bg-[var(--poly-surface-elevated,#23252f)]"
          >
            <span className="max-w-[240px] truncate">{item.uid}</span>
            {isCopied ? (
              <Check size={11.5} className="shrink-0 text-emerald-400" />
            ) : (
              <Copy size={11.5} className="shrink-0 text-[#7c7e8a]" />
            )}
          </button>

          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badge.tone}`}
          >
            {badge.label}
          </span>

          <span className="shrink-0 text-[11px] text-[#7c7e8a]">
            {formatRelativeTime(item.change.changedAt)}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {diff && squares && (
            <div
              className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums"
              title={`+${diff.addedWords} added, -${diff.removedWords} removed`}
            >
              {diff.addedWords > 0 && (
                <span className="font-semibold text-emerald-400">+{diff.addedWords}</span>
              )}
              {diff.removedWords > 0 && (
                <span className="font-semibold text-red-400">-{diff.removedWords}</span>
              )}
              <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
                {squares.map((sq, idx) => (
                  <span
                    key={idx}
                    className={`h-[8px] w-[8px] rounded-[2px] ${
                      sq === 'added'
                        ? 'bg-emerald-500'
                        : sq === 'removed'
                          ? 'bg-red-500'
                          : 'bg-neutral-600/45'
                    }`}
                  />
                ))}
              </span>
            </div>
          )}

          {isTextEdit && (
            <button
              type="button"
              onClick={() => onRevert(item)}
              title={
                beforeText
                  ? 'Revert translation to the previous version'
                  : 'Clear translation back to empty'
              }
              className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border,#282b36)] bg-[var(--poly-surface,#191b22)] px-2.5 text-[11px] font-medium text-[var(--poly-fg,#e5e7eb)] transition-colors hover:bg-[var(--poly-surface-elevated,#252833)]"
            >
              <RotateCcw size={11} />
              Revert
            </button>
          )}

          <button
            type="button"
            onClick={() => onJumpToRow(item.uid)}
            title="Jump to this row in Translate"
            className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border,#282b36)] bg-[var(--poly-surface,#191b22)] px-2.5 text-[11px] font-medium text-[var(--poly-fg,#e5e7eb)] transition-colors hover:bg-[var(--poly-surface-elevated,#252833)]"
          >
            Open
            <ArrowUpRight size={11.5} />
          </button>

          <button
            type="button"
            onClick={() => onDelete(item.rowId, item.change.id)}
            title="Remove from history"
            aria-label="Remove from history"
            className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] opacity-0 transition-all hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100 focus:opacity-100"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* GitHub-style @@ Source Hunk Bar @@ */}
          <div className="border-b border-[var(--poly-border,#1c1f28)] bg-sky-500/[0.06] px-3.5 py-1.5 text-[11.5px] leading-relaxed text-[#8d96a8]">
            <span className="mr-2 font-mono text-[10.5px] font-semibold text-sky-400/80 select-none">
              @@ Source
            </span>
            <span className="break-words">{renderSource(item.source, { searchHighlight: 'off' })}</span>
          </div>

          {isTextEdit && diff ? (
            viewMode === 'split' ? (
              <div className="grid grid-cols-1 divide-y divide-[var(--poly-border,#1e212a)] md:grid-cols-2 md:divide-x md:divide-y-0">
                {/* Left: Before (-) */}
                <div
                  className={`flex min-w-0 items-stretch text-[12.5px] leading-[1.6] ${
                    beforeText ? 'bg-red-500/[0.08]' : 'bg-transparent'
                  }`}
                >
                  <div className="flex w-8 shrink-0 select-none items-start justify-center border-r border-red-500/15 bg-red-500/[0.06] pt-2.5 font-mono text-[12px] font-semibold text-red-400/85">
                    {beforeText ? '−' : ''}
                  </div>
                  <div className="min-w-0 flex-1 whitespace-pre-wrap break-words px-3.5 py-2.5 text-[var(--poly-fg,#eceef4)]">
                    {beforeText ? (
                      renderSideSegments(diff.segments, 'before', Boolean(afterText))
                    ) : (
                      <span className="italic text-[#6f7280]">(empty — new translation)</span>
                    )}
                  </div>
                </div>

                {/* Right: After (+) */}
                <div
                  className={`flex min-w-0 items-stretch text-[12.5px] leading-[1.6] ${
                    afterText ? 'bg-emerald-500/[0.08]' : 'bg-transparent'
                  }`}
                >
                  <div className="flex w-8 shrink-0 select-none items-start justify-center border-r border-emerald-500/15 bg-emerald-500/[0.06] pt-2.5 font-mono text-[12px] font-semibold text-emerald-400/85">
                    {afterText ? '+' : ''}
                  </div>
                  <div className="min-w-0 flex-1 whitespace-pre-wrap break-words px-3.5 py-2.5 text-[var(--poly-fg,#eceef4)]">
                    {afterText ? (
                      renderSideSegments(diff.segments, 'after', Boolean(beforeText))
                    ) : (
                      <span className="italic text-[#6f7280]">(cleared)</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[var(--poly-border,#1c1f28)] text-[12.5px] leading-[1.6]">
                {beforeText && (
                  <div className="flex min-w-0 items-stretch bg-red-500/[0.08]">
                    <div className="flex w-8 shrink-0 select-none items-start justify-center border-r border-red-500/15 bg-red-500/[0.06] pt-2 font-mono text-[12px] font-semibold text-red-400/85">
                      −
                    </div>
                    <div className="min-w-0 flex-1 whitespace-pre-wrap break-words px-3.5 py-2 text-[var(--poly-fg,#eceef4)]">
                      {renderSideSegments(diff.segments, 'before', Boolean(afterText))}
                    </div>
                  </div>
                )}
                <div className="flex min-w-0 items-stretch bg-emerald-500/[0.08]">
                  <div className="flex w-8 shrink-0 select-none items-start justify-center border-r border-emerald-500/15 bg-emerald-500/[0.06] pt-2 font-mono text-[12px] font-semibold text-emerald-400/85">
                    +
                  </div>
                  <div className="min-w-0 flex-1 whitespace-pre-wrap break-words px-3.5 py-2 text-[var(--poly-fg,#eceef4)]">
                    {afterText ? (
                      renderSideSegments(diff.segments, 'after', Boolean(beforeText))
                    ) : (
                      <span className="italic text-[#6f7280]">(cleared)</span>
                    )}
                  </div>
                </div>
              </div>
            )
          ) : (
            renderReviewEvent(item.change)
          )}
        </>
      )}
    </article>
  )
})

const HistoryTimeRangeMenu = memo(function HistoryTimeRangeMenu({
  timeRange,
  timeRangeCounts,
  onSelect
}: {
  timeRange: TimeRangeFilter
  timeRangeCounts: Record<TimeRangeFilter, number>
  onSelect: (range: TimeRangeFilter) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${
          open || timeRange !== 'all'
            ? 'border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23252f)] text-[var(--poly-fg,#ffffff)]'
            : 'border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#16171d)] text-[var(--poly-fg,#e5e7eb)] hover:bg-[var(--poly-surface-elevated,#22242d)]'
        }`}
      >
        <Calendar size={12.5} className="shrink-0 opacity-75" />
        <span>{TIME_RANGE_OPTIONS.find((o) => o.id === timeRange)?.label ?? 'All time'}</span>
        <ChevronDown
          size={11}
          className={`opacity-70 transition-transform duration-100 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="poly-dropdown-menu poly-dropdown-in origin-top-right absolute right-0 top-[calc(100%+6px)] z-30 min-w-[186px] rounded-[14px] border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
        >
          {TIME_RANGE_OPTIONS.map((option) => {
            const active = timeRange === option.id
            const count = timeRangeCounts[option.id]
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setOpen(false)
                  onSelect(option.id)
                }}
                className={`flex h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 text-left text-[12px] transition-colors ${
                  active
                    ? 'bg-[var(--poly-surface-elevated,#23232b)] font-medium text-[var(--poly-fg,#ffffff)]'
                    : 'text-[var(--poly-fg-soft,#bcbdc5)] hover:bg-[var(--poly-surface-hover,#1d1d24)] hover:text-[var(--poly-fg,#ffffff)]'
                }`}
              >
                <span>{option.label}</span>
                <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#7c7e8a] tabular-nums">
                  {count.toLocaleString()}
                  {active && <Check size={12} className="shrink-0 text-[var(--poly-fg,#f1f1f1)]" />}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
})

function ChangeHistoryModal({
  entriesWithHistory,
  onClose
}: {
  entriesWithHistory: TranslationSessionEntry[]
  onClose: () => void
}): React.JSX.Element {
  const session = useTranslationSession()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')
  const [filter, setFilter] = useState<HistoryFilter>('all')
  const [timeRange, setTimeRange] = useState<TimeRangeFilter>('all')
  const [viewMode, setViewMode] = useState<DiffViewMode>('split')
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_BATCH)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [copiedUid, setCopiedUid] = useState<string | null>(null)

  // Paint the first 10 cards immediately (<10ms open), then expand to PAGE_BATCH on the next frame
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setVisibleLimit((cur) => (cur < PAGE_BATCH ? PAGE_BATCH : cur))
    })
    return () => window.cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSelectTimeRange = useCallback((next: TimeRangeFilter) => {
    setTimeRange(next)
    setVisibleLimit(PAGE_BATCH)
  }, [])

  const allChanges = useMemo<FlattenedChange[]>(() => {
    const cached = flattenedChangesCache.get(session.entries)
    if (cached) return cached
    const list: FlattenedChange[] = []
    for (let i = 0; i < entriesWithHistory.length; i += 1) {
      const entry = entriesWithHistory[i]
      if (!entry?.history?.length) continue
      for (let j = 0; j < entry.history.length; j += 1) {
        const change = entry.history[j]
        if (!change) continue
        list.push({
          id: `${entry.rowId}:${change.id}`,
          rowId: entry.rowId,
          uid: entry.uid,
          source: entry.source,
          currentTarget: entry.target,
          entry,
          change
        })
      }
    }
    list.sort((a, b) => b.change.changedAt - a.change.changedAt)
    flattenedChangesCache.set(session.entries, list)
    return list
  }, [entriesWithHistory, session.entries])

  const timeBounds = useMemo(() => getTimeBounds(), [allChanges])

  const timeRangeCounts = useMemo(() => {
    const counts: Record<TimeRangeFilter, number> = {
      all: allChanges.length,
      today: 0,
      yesterday: 0,
      '7d': 0,
      '30d': 0
    }
    for (let i = 0; i < allChanges.length; i += 1) {
      const ts = allChanges[i]!.change.changedAt
      if (ts >= timeBounds.startOfToday) counts.today += 1
      else if (ts >= timeBounds.startOfYesterday) counts.yesterday += 1
      if (ts >= timeBounds.last7Days) counts['7d'] += 1
      if (ts >= timeBounds.last30Days) counts['30d'] += 1
    }
    return counts
  }, [allChanges, timeBounds])

  const filteredChanges = useMemo(() => {
    const query = normalizeSearchText(searchQuery.trim())
    return allChanges.filter((item) => {
      if (!matchesTimeRange(item.change.changedAt, timeRange, timeBounds)) return false
      if (filter === 'edits' && item.change.kind !== 'translation' && item.change.kind !== 'gender') {
        return false
      }
      if (filter === 'review' && item.change.kind !== 'review' && item.change.kind !== 'needs-review') {
        return false
      }
      if (!query) return true
      return normalizeSearchText(
        `${item.uid} ${item.source} ${item.change.previousValue ?? ''} ${item.change.value}`
      ).includes(query)
    })
  }, [allChanges, filter, searchQuery, timeRange, timeBounds])

  const visibleChanges = useMemo(
    () => filteredChanges.slice(0, visibleLimit),
    [filteredChanges, visibleLimit]
  )

  const uniqueStringsCount = useMemo(() => {
    const set = new Set<string>()
    for (const item of filteredChanges) set.add(item.rowId)
    return set.size
  }, [filteredChanges])

  const toggleCollapse = useCallback((id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleCopyUid = useCallback((uid: string) => {
    void navigator.clipboard.writeText(uid)
    setCopiedUid(uid)
    window.setTimeout(() => setCopiedUid((cur) => (cur === uid ? null : cur)), 1400)
  }, [])

  const handleJumpToRow = useCallback(
    (uid: string) => {
      window.sessionStorage.setItem('polyhedron:reveal-uid', uid)
      navigate('/translate')
      window.dispatchEvent(new CustomEvent('polyhedron:reveal-translation', { detail: { uid } }))
      onClose()
    },
    [navigate, onClose]
  )

  const handleRevert = useCallback(
    (item: FlattenedChange) => {
      const prev = item.change.previousValue ?? ''
      if (item.change.kind === 'gender' && item.change.variant) {
        session.updateGenderVariant(item.rowId, item.change.variant, prev)
        toast.success(`Reverted ${item.change.variant} translation for ${item.uid}`)
        return
      }
      if (item.change.kind === 'translation') {
        session.updateEntry(item.rowId, prev)
        toast.success(`Reverted translation for ${item.uid}`)
      }
    },
    [session]
  )

  const handleDeleteHistory = useCallback(
    (rowId: string, historyId: string) => {
      session.deleteHistoryEntry(rowId, historyId)
    },
    [session]
  )

  const allCollapsed = visibleChanges.length > 0 && visibleChanges.every((item) => collapsedIds.has(item.id))

  const toggleCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedIds(new Set())
    } else {
      setCollapsedIds(new Set(visibleChanges.map((item) => item.id)))
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[4500] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Project History"
        className="poly-settings-modal flex h-[min(780px,88vh)] w-[min(1140px,94vw)] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#0b0c10)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        {/* Top GitHub-style Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--poly-border,#1e2028)] bg-[var(--poly-surface-sidebar,#111217)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileDiff size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              Project History
            </h2>
            {session.modName && (
              <span className="hidden max-w-[220px] shrink-0 truncate rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium text-[#8b8d98] sm:inline-block">
                {session.modName}
              </span>
            )}
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8b8d98]">
              {filteredChanges.length.toLocaleString()}{' '}
              {filteredChanges.length === 1 ? 'change' : 'changes'}
              {uniqueStringsCount > 0 ? ` · ${uniqueStringsCount.toLocaleString()} strings` : ''}
            </span>
          </div>

          <button
            type="button"
            aria-label="Close history"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23242c)] hover:text-[var(--poly-fg,#ffffff)]"
          >
            <X size={17} />
          </button>
        </header>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--poly-border,#1c1e26)] bg-[var(--poly-surface-deep,#0d0e12)] px-5 py-2.5">
          <div className="relative flex h-8.5 min-w-[220px] flex-1 items-center gap-2 overflow-hidden rounded-full border border-[var(--poly-border,#23252f)] bg-[var(--poly-surface,#15161c)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3b3e4c)]">
            <SeasonalSearchFrost frostOnly />
            <Search size={13.5} className="relative z-20 shrink-0 text-[#7c7e8a]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value)
                setVisibleLimit(PAGE_BATCH)
              }}
              placeholder="Search UID, source, before or after text..."
              aria-label="Search change history"
              className="relative z-20 min-w-0 flex-1 !border-0 !bg-transparent text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#7c7e8a] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="relative z-20 shrink-0 cursor-pointer text-[#7c7e8a] hover:text-[var(--poly-fg,#ffffff)]"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <HistoryTimeRangeMenu
              timeRange={timeRange}
              timeRangeCounts={timeRangeCounts}
              onSelect={handleSelectTimeRange}
            />

            {/* Filter segmented pill */}
            <div
              role="group"
              aria-label="Filter changes"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-bg,#0b0c10)] p-[2px]"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'edits', label: 'Edits' },
                  { id: 'review', label: 'Review' }
                ] as const
              ).map((item) => {
                const active = filter === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setFilter(item.id)
                      setVisibleLimit(PAGE_BATCH)
                    }}
                    className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[11.5px] transition-colors ${
                      active
                        ? 'border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23252f)] font-medium text-[var(--poly-fg,#ffffff)]'
                        : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>

            {/* Split / Unified icon-only view toggle */}
            <div
              role="group"
              aria-label="Diff view mode"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-bg,#0b0c10)] p-[2px]"
            >
              <AppTooltip label="Split view" placement="bottom" focusable={false}>
                <button
                  type="button"
                  aria-label="Split view"
                  aria-pressed={viewMode === 'split'}
                  onClick={() => setViewMode('split')}
                  className={`inline-flex h-7 w-7.5 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    viewMode === 'split'
                      ? 'border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23252f)] text-[var(--poly-fg,#ffffff)]'
                      : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                  }`}
                >
                  <Columns2 size={13.5} />
                </button>
              </AppTooltip>
              <AppTooltip label="Unified view" placement="bottom" focusable={false}>
                <button
                  type="button"
                  aria-label="Unified view"
                  aria-pressed={viewMode === 'unified'}
                  onClick={() => setViewMode('unified')}
                  className={`inline-flex h-7 w-7.5 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    viewMode === 'unified'
                      ? 'border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23252f)] text-[var(--poly-fg,#ffffff)]'
                      : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                  }`}
                >
                  <Rows2 size={13.5} />
                </button>
              </AppTooltip>
            </div>

            {visibleChanges.length > 0 && (
              <AppTooltip label={allCollapsed ? 'Expand all' : 'Collapse all'} placement="bottom" focusable={false}>
                <button
                  type="button"
                  aria-label={allCollapsed ? 'Expand all' : 'Collapse all'}
                  onClick={toggleCollapseAll}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#16171d)] text-[var(--poly-fg,#e5e7eb)] transition-colors hover:bg-[var(--poly-surface-elevated,#22242d)]"
                >
                  {allCollapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
                </button>
              </AppTooltip>
            )}
          </div>
        </div>

        {/* Scrollable Diff Feed */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {filteredChanges.length === 0 ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-surface,#16171d)] text-[#7c7e8a]">
                <FileDiff size={20} />
              </div>
              <p className="mt-3 text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                {allChanges.length === 0 ? 'No changes recorded yet' : 'No matching changes'}
              </p>
              <p className="mt-1 max-w-sm text-[12.5px] text-[#83858f]">
                {allChanges.length === 0
                  ? 'Every translation edit, gender variant, and review change in this project will appear here with word-level diffs.'
                  : 'Try clearing the search query or switching the filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleChanges.map((item) => (
                <ChangeHistoryCard
                  key={item.id}
                  item={item}
                  isCollapsed={collapsedIds.has(item.id)}
                  viewMode={viewMode}
                  isCopied={copiedUid === item.uid}
                  onToggleCollapse={toggleCollapse}
                  onCopyUid={handleCopyUid}
                  onRevert={handleRevert}
                  onJumpToRow={handleJumpToRow}
                  onDelete={handleDeleteHistory}
                />
              ))}

              {filteredChanges.length > visibleLimit && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((cur) => cur + PAGE_BATCH)}
                    className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong,#2c2e38)] bg-[var(--poly-surface,#171820)] px-5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23252f)]"
                  >
                    Show more ({(filteredChanges.length - visibleLimit).toLocaleString()} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
