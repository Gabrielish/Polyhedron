import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { MetricsRun } from '@/types'

interface RecentRunsTableProps {
  runs: MetricsRun[]
  loading: boolean
  hideHeader?: boolean
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function RecentRunsTable({
  runs,
  loading,
  hideHeader = false
}: RecentRunsTableProps): React.JSX.Element {
  const { t } = useAppTranslation('metrics')

  if (loading) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
        {!hideHeader && (
          <div className="border-b border-[var(--poly-border,#15151a)] px-4 py-3">
            <h2 className="text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">{t('runs.section.title')}</h2>
          </div>
        )}
        <div className="flex justify-center p-8">
          <div
            className="h-5 w-5 animate-spin rounded-full border-2 border-white/15"
            style={{ borderTopColor: 'var(--poly-accent, #2F71E3)' }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
      {!hideHeader && (
        <div className="border-b border-[var(--poly-border,#15151a)] px-4 py-3">
          <h2 className="text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">{t('runs.section.title')}</h2>
        </div>
      )}

      {runs.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-[13px] text-[#83858f]">{t('runs.empty')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--poly-border,#15151a)]">
                <th className="px-4 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#7c7d85]">
                  {t('runs.column.date')}
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#7c7d85]">
                  {t('runs.column.service')}
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#7c7d85]">
                  {t('runs.column.mod')}
                </th>
                <th className="px-4 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#7c7d85]">
                  {t('runs.column.entries')}
                </th>
                <th className="px-4 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#7c7d85]">
                  {t('runs.column.chars')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--poly-border,#15151a)]">
              {runs.map((run) => (
                <tr key={run.id} className="transition-colors hover:bg-[var(--poly-surface,#141418)]">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[#8b8d98]">
                    {new Date(run.finishedAt).toLocaleString()}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--poly-fg,#f1f1f1)]">
                    {capitalize(run.service)}
                  </td>
                  <td className="max-w-[160px] truncate px-4 py-3 text-xs text-[var(--poly-fg,#f1f1f1)]">
                    {run.modName ?? '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--poly-fg,#f1f1f1)] tabular-nums">
                    {run.entriesTranslated.toLocaleString()}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--poly-fg,#f1f1f1)] tabular-nums">
                    {run.charsConsumed.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
