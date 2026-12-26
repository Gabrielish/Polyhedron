import { useMemo, useState } from 'react'
import { useTranslationSession } from '@/context/TranslationSession'
import { useConfig } from '@/hooks/useConfig'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { analyzeTranslateEntries } from '../utils/entryStats'

interface TranslationStatsProps {
  translatedCount: number
  total: number
  pct: number
  verifiedCount: number
  batchCompleted?: number
  batchTotal?: number
}

export function TranslationStats({
  translatedCount,
  total,
  pct,
  verifiedCount,
  batchCompleted = 0,
  batchTotal = 0
}: TranslationStatsProps): React.JSX.Element {
  const { t } = useAppTranslation('translate')
  const [showVerified, setShowVerified] = useState(false)
  const activeCount = showVerified ? verifiedCount : translatedCount
  const activePct = total > 0 ? (activeCount / total) * 100 : pct
  const clamped = Math.min(Math.max(activePct, 0), 100)

  return (
    <button
      type="button"
      onClick={() => setShowVerified((value) => !value)}
      aria-label={showVerified ? 'Show translation progress' : 'Show verified progress'}
      className="flex h-7.5 shrink-0 cursor-pointer items-center gap-2.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#141418)] px-3 text-[11.5px] transition-colors hover:border-[var(--poly-border-strong,#32323b)] hover:bg-[var(--poly-surface-elevated,#1d1d24)]"
    >
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${clamped}%`,
            backgroundColor: showVerified ? '#10b981' : 'var(--poly-accent, #2F71E3)'
          }}
        />
      </div>
      <span className="font-mono font-semibold text-[var(--poly-fg,#f1f1f1)] tabular-nums">
        {clamped.toFixed(2)}%
      </span>
      <span className="hidden font-mono text-[11px] text-[#7c7d85] tabular-nums xl:inline">
        {activeCount.toLocaleString()}/{total.toLocaleString()}
      </span>
      {batchTotal > 0 && (
        <span className="font-mono text-[10.5px] text-[#9a9ba6] tabular-nums">
          · {t('editor.batch', { completed: batchCompleted, total: batchTotal })}
        </span>
      )}
    </button>
  )
}

export function SessionProgressPill(): React.JSX.Element | null {
  const session = useTranslationSession()
  const { config } = useConfig()
  const hideDeveloperNotes = config['hide_developer_notes'] !== 'false'
  const stats = useMemo(
    () =>
      session.phase === 'loaded'
        ? analyzeTranslateEntries(session.entries, hideDeveloperNotes)
        : null,
    [session.phase, session.entries, hideDeveloperNotes]
  )
  if (!stats || stats.visibleEntries.length === 0) return null
  const total = stats.visibleEntries.length
  const pct = total > 0 ? (stats.translated / total) * 100 : 0
  return (
    <TranslationStats
      translatedCount={stats.translated}
      total={total}
      pct={pct}
      verifiedCount={stats.verified}
    />
  )
}
