import { AlertTriangle, Languages } from 'lucide-react'
import { ModalShell } from '@/components/shared/ModalShell'
import { useAppTranslation } from '@/i18n/useAppTranslation'

interface QuotaExceededDialogProps {
  open: boolean
  service: string
  remaining: number
  requested: number
  allowedEntries?: number
  totalEntries?: number
  renewalAt?: string
  onConfirmPartial?: () => void
  onClose: () => void
}

export function QuotaExceededDialog({
  open,
  service,
  remaining,
  requested,
  allowedEntries,
  totalEntries,
  renewalAt,
  onConfirmPartial,
  onClose
}: QuotaExceededDialogProps): React.JSX.Element | null {
  const { t } = useAppTranslation('metrics')

  const hasPartialOption = allowedEntries != null && allowedEntries > 0

  return (
    <ModalShell
      open={open}
      title={t('quotaModal.title', { service })}
      sizeClassName="max-w-md"
      icon={<AlertTriangle size={16} />}
      onClose={onClose}
      footer={
        hasPartialOption && onConfirmPartial ? (
          <button
            type="button"
            onClick={onConfirmPartial}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
          >
            <Languages size={13} aria-hidden="true" />
            {t('quotaModal.confirm')}
          </button>
        ) : undefined
      }
    >
      <p className="text-sm leading-6 text-neutral-300">
        {hasPartialOption
          ? t('quotaModal.body', { requested, remaining, allowedEntries, totalEntries })
          : t('quotaModal.fullBlockBody', { service, renewalAt: renewalAt ?? '' })}
      </p>
    </ModalShell>
  )
}
