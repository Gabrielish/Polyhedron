import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { MetricsDailyBucket, MetricsModBucket } from '@/types'

interface MetricsChartsProps {
  daily: MetricsDailyBucket[]
  byMod: MetricsModBucket[]
  from: string
  to: string
  loading: boolean
}

// Generate all ISO date strings (YYYY-MM-DD) in [from, to] inclusive
function buildDateRange(from: string, to: string): string[] {
  const dates: string[] = []
  const cur = new Date(from)
  const end = new Date(to)
  while (cur <= end) {
    dates.push(cur.toISOString().slice(0, 10))
    cur.setDate(cur.getDate() + 1)
  }
  return dates
}

// Merge daily data with gap-filled zero rows
function fillDailyGaps(
  daily: MetricsDailyBucket[],
  from: string,
  to: string
): MetricsDailyBucket[] {
  const map = new Map<string, MetricsDailyBucket>()
  for (const row of daily) {
    map.set(row.date, row)
  }
  return buildDateRange(from, to).map(
    (date) => map.get(date) ?? { date, entries: 0, chars: 0, runs: 0 }
  )
}

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'var(--poly-surface, #16161b)',
  border: '1px solid var(--poly-border-strong, #27272e)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--poly-fg, #f1f1f1)'
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
      <div className="border-b border-[var(--poly-border,#15151a)] px-4 py-3">
        <h3 className="text-[13px] font-medium text-[var(--poly-fg,#f1f1f1)]">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </div>
  )
}

export function MetricsCharts({
  daily,
  byMod,
  from,
  to,
  loading
}: MetricsChartsProps): React.JSX.Element {
  const { t } = useAppTranslation('metrics')

  const filledDaily = useMemo(() => fillDailyGaps(daily, from, to), [daily, from, to])
  const namedMods = useMemo(() => byMod.filter((row) => Boolean(row.modName)), [byMod])

  const hasData = daily.length > 0 || namedMods.length > 0

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="app-skeleton-card border border-neutral-800/80 rounded-xl h-48 animate-pulse"
          />
        ))}
      </div>
    )
  }

  if (!hasData) {
    return (
      <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] p-10 text-center">
        <p className="text-[13px] text-[#83858f]">{t('runs.empty')}</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <ChartCard title={t('charts.dailyChars.title')}>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={filledDaily} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--poly-border, #22222a)" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: '#71717a' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: string) => v.slice(5)}
            />
            <YAxis tick={{ fontSize: 10, fill: '#71717a' }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ stroke: 'var(--poly-border-strong, #32323b)' }} />
            <Line
              type="monotone"
              dataKey="chars"
              stroke="var(--poly-accent, #2F71E3)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--poly-accent, #2F71E3)' }}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title={t('charts.dailyEntries.title')}>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={filledDaily} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--poly-border, #22222a)" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: '#71717a' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: string) => v.slice(5)}
            />
            <YAxis tick={{ fontSize: 10, fill: '#71717a' }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ stroke: 'var(--poly-border-strong, #32323b)' }} />
            <Line
              type="monotone"
              dataKey="entries"
              stroke="#a78bfa"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: '#a78bfa' }}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {namedMods.length > 0 && (
        <div className="lg:col-span-2">
          <ChartCard title={t('charts.modsTranslated.title')}>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart
                data={namedMods}
                margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                layout="vertical"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--poly-border, #22222a)" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="modName"
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                  width={120}
                  tickFormatter={(v: string | null) => v ?? '(unknown)'}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  cursor={{ fill: 'var(--poly-surface-elevated, #23232a)', opacity: 0.4 }}
                />
                <Bar dataKey="entries" fill="var(--poly-accent, #2F71E3)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}
    </div>
  )
}
