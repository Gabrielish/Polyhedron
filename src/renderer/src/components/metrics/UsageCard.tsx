import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { MetricsUsage } from '@/types'

interface UsageCardProps {
  usage: MetricsUsage
  onEdit: () => void
}

function formatQuotaServiceName(service: string): string {
  if (service === 'deepl') return 'DeepL'
  if (service === 'google') return 'Google'
  return service.charAt(0).toUpperCase() + service.slice(1)
}

export function UsageCard({ usage, onEdit }: UsageCardProps): React.JSX.Element {
  const { t } = useAppTranslation('metrics')

  const { service, consumedChars, charLimit, renewalAt } = usage
  const pct = charLimit > 0 ? Math.min(100, (consumedChars / charLimit) * 100) : 0
  const remaining = Math.max(0, charLimit - consumedChars)
  const isOverLimit = consumedChars >= charLimit
  const serviceName = formatQuotaServiceName(service)
  const renewsOnFormatted = new Date(renewalAt).toLocaleDateString()

  return (
    <div className="flex-1 overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
      <div className="flex items-center justify-between border-b border-[var(--poly-border,#15151a)] px-4 py-3">
        <h2 className="text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">
          {t('usage.card.title', { service: serviceName })}
        </h2>
        <div className="flex items-center gap-2">
          {isOverLimit && (
            <span className="rounded-full border border-red-500/30 bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-400">
              Limit reached
            </span>
          )}
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-7 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#17171c)] px-3 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
          >
            {t('usage.card.editButton')}
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-3.5 p-4">
        <div className="text-[20px] font-semibold tracking-tight text-[var(--poly-fg,#f1f1f1)] tabular-nums">
          {t('usage.card.consumedOfLimit', {
            consumed: consumedChars.toLocaleString(),
            limit: charLimit.toLocaleString()
          })}
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--poly-surface-elevated,#23232a)]">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${pct}%`,
              backgroundColor: isOverLimit ? '#ef4444' : 'var(--poly-accent, #2F71E3)'
            }}
          />
        </div>

        <div className="flex items-center justify-between text-[11.5px] text-[#83858f]">
          <span>{t('usage.card.remaining', { remaining: remaining.toLocaleString() })}</span>
          <span>{t('usage.card.renewsOn', { date: renewsOnFormatted })}</span>
        </div>
      </div>
    </div>
  )
}
