import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Columns2,
  Copy,
  Flag,
  History,
  RotateCcw,
  Rows2,
  Trash2,
  X
} from 'lucide-react'
import { memo, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { AppTooltip } from '@/components/shared/AppTooltip'
import {
  type TranslationHistoryEntry,
  type TranslationSessionEntry,
  useTranslationSession
} from '@/context/TranslationSession'
import { renderSource } from '@/utils/renderSource'
import { computeDiffSquares, computeWordDiff, type DiffSegment } from '@/utils/textDiff'

type DiffViewMode = 'split' | 'unified'

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function getChangeBadge(change: TranslationHistoryEntry): { label: string; tone: string } {
  if (change.kind === 'gender') {
    const variantLabel =
      change.variant === 'female' ? 'Female' : change.variant === 'neutral' ? 'Neutral' : 'Gender'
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
          <mark key={index} className="rounded-[3px] bg-red-500/30 px-[2px] text-inherit">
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
        <mark key={index} className="rounded-[3px] bg-emerald-500/30 px-[2px] text-inherit">
          {content}
        </mark>
      )
    }
    return <span key={index}>{content}</span>
  })
}

const OPEN_TRANSLATION_HISTORY_EVENT = 'polyhedron:open-translation-history-modal'

export function openTranslationHistoryModal(entry: TranslationSessionEntry): void {
  window.dispatchEvent(
    new CustomEvent<TranslationSessionEntry>(OPEN_TRANSLATION_HISTORY_EVENT, { detail: entry })
  )
}

export const TranslationHistoryModalHost = memo(function TranslationHistoryModalHost(): React.JSX.Element | null {
  const session = useTranslationSession()
  const [entry, setEntry] = useState<TranslationSessionEntry | null>(null)

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<TranslationSessionEntry>).detail
      if (detail) setEntry(detail)
    }
    window.addEventListener(OPEN_TRANSLATION_HISTORY_EVENT, handler)
    return () => window.removeEventListener(OPEN_TRANSLATION_HISTORY_EVENT, handler)
  }, [])

  if (!entry) return null
  return (
    <TranslationHistoryDialog
      key={entry.rowId}
      source={entry.source}
      history={entry.history ?? []}
      rowId={entry.rowId}
      uid={entry.uid}
      onDelete={(historyId) => session.deleteHistoryEntry(entry.rowId, historyId)}
      onClose={() => setEntry(null)}
    />
  )
})

export function TranslationHistoryDialog({
  source,
  history,
  rowId,
  uid,
  onDelete,
  onClose
}: {
  source: string
  history: TranslationHistoryEntry[]
  rowId?: string
  uid?: string
  onDelete?: (historyId: string) => void
  onClose: () => void
}): React.JSX.Element {
  const session = useTranslationSession()
  const [viewMode, setViewMode] = useState<DiffViewMode>('split')
  const [copiedUid, setCopiedUid] = useState(false)

  // Prefer live history from the session via O(1) index lookup so Revert/Delete update live.
  const liveEntry = useMemo(() => {
    if (!rowId) return null
    const idx = session.rowIndexById.get(rowId)
    return idx !== undefined ? (session.entries[idx] ?? null) : null
  }, [rowId, session.entries, session.rowIndexById])
  const resolvedHistory = liveEntry?.history ?? history
  const resolvedUid = uid ?? liveEntry?.uid

  const [visibleHistory, setVisibleHistory] = useState(resolvedHistory)
  useEffect(() => setVisibleHistory(resolvedHistory), [resolvedHistory])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const orderedHistory = useMemo(
    () => [...visibleHistory].sort((a, b) => b.changedAt - a.changedAt),
    [visibleHistory]
  )

  const deleteEntry = (historyId: string) => {
    setVisibleHistory((current) => current.filter((change) => change.id !== historyId))
    if (onDelete) {
      onDelete(historyId)
      return
    }
    const targetRowId =
      rowId ??
      session.entries.find((item) => item.history?.some((change) => change.id === historyId))?.rowId
    if (targetRowId) session.deleteHistoryEntry(targetRowId, historyId)
  }

  const handleRevert = (change: TranslationHistoryEntry) => {
    const targetRowId =
      rowId ??
      session.entries.find((item) => item.history?.some((itemChange) => itemChange.id === change.id))
        ?.rowId
    if (!targetRowId) return
    const prev = change.previousValue ?? ''
    if (change.kind === 'gender' && change.variant) {
      session.updateGenderVariant(targetRowId, change.variant, prev)
      toast.success(`Reverted ${change.variant} translation.`)
      return
    }
    if (change.kind === 'translation') {
      session.updateEntry(targetRowId, prev)
      toast.success('Reverted translation to previous version.')
    }
  }

  const handleCopyUid = () => {
    if (!resolvedUid) return
    void navigator.clipboard.writeText(resolvedUid)
    setCopiedUid(true)
    window.setTimeout(() => setCopiedUid(false), 1400)
  }

  return createPortal(
    <div
      className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/68 px-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="String History"
        className="poly-settings-modal app-modal-panel flex max-h-[82vh] w-full max-w-[780px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#0b0c10)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        {/* Clean Antigravity + GitHub Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--poly-border,#1e2028)] bg-[var(--poly-surface-sidebar,#111217)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <History size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
              String History
            </h2>
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8b8d98]">
              {orderedHistory.length} {orderedHistory.length === 1 ? 'change' : 'changes'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {orderedHistory.length > 0 && (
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
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23242c)] hover:text-[var(--poly-fg,#ffffff)]"
            >
              <X size={17} strokeWidth={1.7} />
            </button>
          </div>
        </header>

        {/* Source Hunk Header */}
        <div className="shrink-0 border-b border-[var(--poly-border,#1c1f28)] bg-sky-500/[0.06] px-5 py-2.5 text-[12px] leading-relaxed text-[#9aa3b5]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 break-words">
              <span className="mr-2 font-mono text-[10.5px] font-semibold text-sky-400/80 select-none">
                @@ Source
              </span>
              <span className="text-[var(--poly-fg,#e5e7eb)]">
                {renderSource(source, { searchHighlight: 'off' })}
              </span>
            </div>
            {resolvedUid && (
              <button
                type="button"
                onClick={handleCopyUid}
                title="Copy UID"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#15161c)] px-2 py-0.5 font-mono text-[10.5px] text-[#8b8d98] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
              >
                <span className="max-w-[140px] truncate">{resolvedUid}</span>
                {copiedUid ? (
                  <Check size={11} className="text-emerald-400" />
                ) : (
                  <Copy size={11} />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Diff Cards */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {orderedHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-surface,#16171d)] text-[#7c7e8a]">
                <History size={18} />
              </div>
              <p className="mt-3 text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                No changes recorded yet
              </p>
              <p className="mt-1 text-[12px] text-[#83858f]">
                Edits and review updates for this string will appear here with word-level diffs.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {orderedHistory.map((change) => {
                const isTextEdit = change.kind === 'translation' || change.kind === 'gender'
                const beforeText = change.previousValue ?? ''
                const afterText = change.value ?? ''
                const diff = isTextEdit ? computeWordDiff(beforeText, afterText) : null
                const squares = diff ? computeDiffSquares(diff.addedWords, diff.removedWords) : null
                const badge = getChangeBadge(change)
                const fullDate = new Date(change.changedAt).toLocaleString()

                return (
                  <article
                    key={change.id}
                    className="group overflow-hidden rounded-xl border border-[var(--poly-border,#22252e)] bg-[var(--poly-surface-deep,#0e1015)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--poly-border,#1e212a)] bg-[var(--poly-surface-sidebar,#14161c)] px-3.5 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badge.tone}`}
                        >
                          {badge.label}
                        </span>
                        <time
                          title={fullDate}
                          className="text-[11.5px] text-[#8b8d98] tabular-nums"
                        >
                          {formatRelativeTime(change.changedAt)}
                        </time>
                      </div>

                      <div className="flex items-center gap-2">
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
                            onClick={() => handleRevert(change)}
                            title={
                              beforeText
                                ? 'Revert translation to previous version'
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
                          onClick={() => deleteEntry(change.id)}
                          title="Delete history entry"
                          aria-label="Delete history entry"
                          className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] opacity-0 transition-all hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100 focus:opacity-100"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {isTextEdit && diff ? (
                      viewMode === 'split' ? (
                        <div className="grid grid-cols-1 divide-y divide-[var(--poly-border,#1e212a)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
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
                      renderReviewEvent(change)
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
