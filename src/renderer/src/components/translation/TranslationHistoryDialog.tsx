import { ArrowRight, History, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ModalShell } from '@/components/shared/ModalShell'
import { type TranslationHistoryEntry, useTranslationSession } from '@/context/TranslationSession'
import { renderSource } from '@/utils/renderSource'

export function TranslationHistoryDialog({
  source,
  history,
  onDelete,
  onClose
}: {
  source: string
  history: TranslationHistoryEntry[]
  onDelete?: (historyId: string) => void
  onClose: () => void
}): React.JSX.Element {
  const session = useTranslationSession()
  const [visibleHistory, setVisibleHistory] = useState(history)
  useEffect(() => setVisibleHistory(history), [history])
  const deleteEntry = (historyId: string) => {
    setVisibleHistory((current) => current.filter((change) => change.id !== historyId))
    if (onDelete) {
      onDelete(historyId)
      return
    }
    const entry = session.entries.find((item) =>
      item.history?.some((change) => change.id === historyId)
    )
    if (entry) session.deleteHistoryEntry(entry.rowId, historyId)
  }
  const formatChangedAt = (timestamp: number) => new Intl.DateTimeFormat('en-US', {
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(new Date(timestamp))
  return (
    <ModalShell open title="History of changes" onClose={onClose} icon={<History size={16} />}>
      <div className="mb-3 rounded border border-[#1f2329] bg-[#0c0d0f] p-2 text-xs text-neutral-400">
        {renderSource(source, { searchHighlight: 'off' })}
      </div>
      {visibleHistory.length === 0 ? (
        <p className="text-sm text-neutral-500">No non-empty changes recorded yet.</p>
      ) : (
        <div className="max-h-[55vh] space-y-2 overflow-y-auto">
          {[...visibleHistory].reverse().map((change) => (
            <div key={change.id} className="rounded-lg border border-[#292d33] bg-[#0f1114] px-3 py-2.5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <time className="shrink-0 text-[11px] font-medium tabular-nums text-neutral-400">
                    {formatChangedAt(change.changedAt)}
                  </time>
                </div>
                <button
                  type="button"
                  onClick={() => deleteEntry(change.id)}
                  title="Delete history entry"
                  aria-label="Delete history entry"
                  className="shrink-0 rounded p-1 text-[var(--poly-accent)] transition-colors hover:bg-[color-mix(in_srgb,var(--poly-accent)_14%,transparent)] hover:text-[var(--poly-accent)]"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-5">
                <span className="min-w-0 whitespace-pre-wrap break-words text-neutral-500">
                  {change.previousValue?.trim()
                    ? renderSource(change.previousValue, { searchHighlight: 'off' })
                    : <span className="italic">Empty</span>}
                </span>
                <ArrowRight size={13} className="shrink-0 text-[var(--poly-accent)]" aria-hidden="true" />
                <span className="min-w-0 whitespace-pre-wrap break-words font-medium text-neutral-100">
                  {change.value
                    ? renderSource(change.value, { searchHighlight: 'off' })
                    : <span className="italic text-neutral-500">Empty</span>}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  )
}
