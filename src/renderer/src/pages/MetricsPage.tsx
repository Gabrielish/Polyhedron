import { Activity, BarChart2, ChevronDown, ChevronRight, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { MetricsCharts } from '@/components/metrics/MetricsCharts'
import { formatRunServiceLabel, RecentRunsTable } from '@/components/metrics/RecentRunsTable'
import { UsageCard } from '@/components/metrics/UsageCard'
import { UsageEditDialog } from '@/components/metrics/UsageEditDialog'
import { useConfig } from '@/hooks/useConfig'
import { useMetricsRuns } from '@/hooks/useMetricsRuns'
import { useMetricsUsage } from '@/hooks/useMetricsUsage'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { MetricsService, MetricsServiceFilter } from '@/types'

type RangeKey = '7d' | '30d' | '90d'
type ProviderTab = 'all' | 'ai' | 'deepl' | 'google'

const RANGE_DAYS: Record<RangeKey, number> = { '7d': 7, '30d': 30, '90d': 90 }
const PROVIDER_TABS: Array<{ id: ProviderTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ai', label: 'AI' },
  { id: 'deepl', label: 'DeepL' },
  { id: 'google', label: 'Google' }
]

function buildRange(days: number): { from: string; to: string } {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - (days - 1))
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10)
  }
}

export function MetricsPage({ embedded = false }: { embedded?: boolean }): React.JSX.Element {
  const { t } = useAppTranslation('metrics')
  const { config } = useConfig()
  const [range, setRange] = useState<RangeKey>('30d')
  const [providerFilter, setProviderFilter] = useState<ProviderTab>('all')
  const [editingService, setEditingService] = useState<MetricsService | null>(null)
  const [quotasExpanded, setQuotasExpanded] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const { from, to } = buildRange(RANGE_DAYS[range])
  const serviceFilter: MetricsServiceFilter | undefined =
    providerFilter === 'all' ? undefined : providerFilter

  const usage = useMetricsUsage()
  const runsData = useMetricsRuns({ from, to, service: serviceFilter })

  const hasDeepLConfig =
    (config['deepl_key'] ?? '').trim().length > 6 || (usage.deepl?.consumedChars ?? 0) > 0
  const hasGoogleConfig =
    (config['google_key'] ?? '').trim().length > 6 || (usage.google?.consumedChars ?? 0) > 0
  const hasActiveQuotaService = hasDeepLConfig || hasGoogleConfig

  const summary = useMemo(() => {
    let totalEntries = 0
    let totalChars = 0
    let totalRuns = 0
    for (const day of runsData.daily) {
      totalEntries += Number(day.entries ?? 0)
      totalChars += Number(day.chars ?? 0)
      totalRuns += Number(day.runs ?? 0)
    }

    const serviceCounts = new Map<string, number>()
    const modelCounts = new Map<string, number>()
    for (const run of runsData.runs) {
      const weight = Math.max(1, run.entriesTranslated)
      serviceCounts.set(run.service, (serviceCounts.get(run.service) ?? 0) + weight)
      if (run.model) {
        modelCounts.set(run.model, (modelCounts.get(run.model) ?? 0) + weight)
      }
    }

    let topService: string | null = null
    let topServiceScore = -1
    for (const [svc, score] of serviceCounts.entries()) {
      if (score > topServiceScore) {
        topService = svc
        topServiceScore = score
      }
    }

    let topModel: string | null = null
    let topModelScore = -1
    for (const [mdl, score] of modelCounts.entries()) {
      if (score > topModelScore) {
        topModel = mdl
        topModelScore = score
      }
    }

    return {
      totalEntries,
      totalChars,
      estTokens: Math.round(totalChars / 4),
      totalRuns,
      topService,
      topModel
    }
  }, [runsData.daily, runsData.runs])

  const handleSaveUsage = async (data: {
    charLimit: number
    consumedChars: number
    renewalAt: string
  }) => {
    if (!editingService) return
    try {
      await usage.setLimit(editingService, data.charLimit)
      await usage.setConsumed(editingService, data.consumedChars)
      await usage.setRenewalAt(editingService, data.renewalAt)
      setEditingService(null)
    } catch {
      toast.error(t('errors.saveFailed'))
    }
  }

  const handleClearRuns = async (): Promise<void> => {
    if (!confirmClear) {
      setConfirmClear(true)
      window.setTimeout(() => setConfirmClear(false), 4000)
      return
    }
    setConfirmClear(false)
    try {
      const deleted = await runsData.clearRuns()
      toast.success(
        deleted > 0
          ? `Cleared ${deleted} translation ${deleted === 1 ? 'run' : 'runs'}.`
          : 'Translation history cleared.'
      )
    } catch {
      toast.error('Failed to clear translation history.')
    }
  }

  const rangeKeys: RangeKey[] = ['7d', '30d', '90d']
  const editingUsage = editingService !== null ? (usage[editingService] ?? null) : null
  const hasActivity = runsData.runs.length > 0 || runsData.daily.length > 0

  if (embedded) {
    return (
      <div className="space-y-6 text-[var(--poly-fg,#f1f1f1)]">
        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="Provider filter"
            className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0e0e11)] p-[3px]"
          >
            {PROVIDER_TABS.map((tab) => {
              const active = providerFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setProviderFilter(tab.id)}
                  className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12px] transition-colors ${
                    active
                      ? 'border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] font-medium text-white'
                      : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Date range"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0e0e11)] p-[3px]"
            >
              {rangeKeys.map((key) => {
                const active = range === key
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    title={t(`charts.range.${key}`)}
                    onClick={() => setRange(key)}
                    className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12px] transition-colors ${
                      active
                        ? 'border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] font-medium text-white'
                        : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                    }`}
                  >
                    {key}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                void runsData.refresh()
                void usage.refresh()
              }}
              title="Refresh metrics"
              aria-label="Refresh metrics"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]"
            >
              <RefreshCw size={12} className={runsData.loading ? 'animate-spin' : undefined} />
            </button>

            {hasActivity && (
              <button
                type="button"
                onClick={() => void handleClearRuns()}
                title="Clear recorded translation history"
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
                  confirmClear
                    ? 'border-red-500/30 bg-red-500/12 text-red-400 hover:bg-red-500/20'
                    : 'border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400'
                }`}
              >
                <Trash2 size={11} />
                <span>{confirmClear ? 'Confirm clear' : 'Clear'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5">
            <div className="text-[11.5px] text-[#83858f]">Strings translated</div>
            <div className="mt-1.5 text-[20px] font-semibold tracking-tight text-[var(--poly-fg,#f1f1f1)] tabular-nums">
              {summary.totalEntries.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#6d6f7a]">
              {t(`charts.range.${range}`)}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5">
            <div className="text-[11.5px] text-[#83858f]">Volume</div>
            <div className="mt-1.5 text-[20px] font-semibold tracking-tight text-[var(--poly-fg,#f1f1f1)] tabular-nums">
              {summary.totalChars.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#6d6f7a] tabular-nums">
              chars · ~{summary.estTokens.toLocaleString()} tok
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5">
            <div className="text-[11.5px] text-[#83858f]">Translation runs</div>
            <div className="mt-1.5 text-[20px] font-semibold tracking-tight text-[var(--poly-fg,#f1f1f1)] tabular-nums">
              {summary.totalRuns.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#6d6f7a]">
              {providerFilter === 'all' ? 'All providers' : PROVIDER_TABS.find((p) => p.id === providerFilter)?.label}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5">
            <div className="text-[11.5px] text-[#83858f]">Top provider</div>
            <div className="mt-1.5 truncate text-[16px] font-semibold tracking-tight text-[var(--poly-fg,#f1f1f1)]">
              {summary.topService ? formatRunServiceLabel(summary.topService) : '—'}
            </div>
            <div className="mt-1 truncate font-mono text-[10.5px] text-[#6d6f7a]">
              {summary.topModel ?? (summary.topService ? 'Machine translation' : 'No activity yet')}
            </div>
          </div>
        </div>

        {/* Activity charts + Recent runs (single clean empty state when empty) */}
        {!runsData.initialLoading && !hasActivity ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-6 py-10 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#83858f]">
              <Activity size={16} />
            </div>
            <div className="text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">
              No translations recorded yet
            </div>
            <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-[#83858f]">
              Runs from AI Batch, Ask AI, DeepL, and Google Translate will appear here automatically.
            </p>
          </div>
        ) : (
          <>
            <div>
              <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                Translation Activity
              </h3>
              <MetricsCharts
                daily={runsData.daily}
                byMod={runsData.byMod}
                from={from}
                to={to}
                loading={runsData.initialLoading}
              />
            </div>

            <div>
              <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {t('runs.section.title')}
              </h3>
              <RecentRunsTable runs={runsData.runs} loading={runsData.initialLoading} hideHeader />
            </div>
          </>
        )}

        {/* Service Quotas (DeepL / Google Translate) */}
        <div>
          {hasActiveQuotaService || quotasExpanded ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                  Machine Translation Quotas
                </h3>
                {!hasActiveQuotaService && (
                  <button
                    type="button"
                    onClick={() => setQuotasExpanded(false)}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3 text-[11.5px] text-[#9b9da7] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <ChevronDown size={12} />
                    <span>Hide</span>
                  </button>
                )}
              </div>
              {usage.loading ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="app-skeleton-card h-36 animate-pulse rounded-2xl border border-[var(--poly-border,#19191f)]"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {usage.deepl && (
                    <UsageCard usage={usage.deepl} onEdit={() => setEditingService('deepl')} />
                  )}
                  {usage.google && (
                    <UsageCard usage={usage.google} onEdit={() => setEditingService('google')} />
                  )}
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setQuotasExpanded(true)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3 text-left transition-colors hover:bg-[var(--poly-surface,#121216)]"
            >
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  Machine Translation Quotas
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#83858f]">
                  DeepL and Google Translate aren’t configured yet. Expand to inspect or edit limits.
                </div>
              </div>
              <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3 text-[11.5px] text-[#9b9da7]">
                <span>Show</span>
                <ChevronRight size={12} />
              </span>
            </button>
          )}
        </div>

        {editingService !== null && editingUsage !== null && (
          <UsageEditDialog
            open={true}
            service={editingService}
            usage={editingUsage}
            onSave={handleSaveUsage}
            onClose={() => setEditingService(null)}
          />
        )}
      </div>
    )
  }

  return (
    <div className="p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {!embedded && <div className="app-page-header mb-8">
          <h1 className="text-2xl font-semibold text-neutral-100 flex items-center gap-3">
            <BarChart2 className="w-6 h-6 text-amber-500" />
            {t('page.title')}
          </h1>
          <p className="text-neutral-500 text-sm mt-1">{t('page.subtitle')}</p>
        </div>}

        {/* Usage cards */}
        {usage.loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="app-skeleton-card border border-neutral-800/80 rounded-xl h-44 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-4">
            {usage.deepl && (
              <UsageCard usage={usage.deepl} onEdit={() => setEditingService('deepl')} />
            )}
            {usage.google && (
              <UsageCard usage={usage.google} onEdit={() => setEditingService('google')} />
            )}
          </div>
        )}

        {/* Date range selector */}
        <div className="flex items-center gap-1">
          {rangeKeys.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                range === key
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 border border-transparent'
              }`}
            >
              {t(`charts.range.${key}`)}
            </button>
          ))}
        </div>

        {/* Charts */}
        <MetricsCharts
          daily={runsData.daily}
          byMod={runsData.byMod}
          from={from}
          to={to}
          loading={runsData.loading}
        />

        {/* Recent runs table */}
        <RecentRunsTable runs={runsData.runs} loading={runsData.loading} />

        <div className="h-4" />
      </div>

      {/* Edit dialogs */}
      {editingService !== null && editingUsage !== null && (
        <UsageEditDialog
          open={true}
          service={editingService}
          usage={editingUsage}
          onSave={handleSaveUsage}
          onClose={() => setEditingService(null)}
        />
      )}
    </div>
  )
}
