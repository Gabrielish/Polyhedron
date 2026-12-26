import { AlertTriangle, Languages } from 'lucide-react'
import { ModalShell } from '@/components/shared/ModalShell'
import { useAppTranslation } from '@/i18n/useAppTranslation'

interface AlreadyTranslatedDialogProps {
  open: boolean
  translatedCount: number
  untranslatedCount: number
  onProceedAll(): void
  onSendOnlyUntranslated(): void
  onClose(): void
}

export function AlreadyTranslatedDialog({
  open,
  translatedCount,
  untranslatedCount,
  onProceedAll,
  onSendOnlyUntranslated,
  onClose
}: AlreadyTranslatedDialogProps): React.JSX.Element | null {
  const { t } = useAppTranslation('translate')

  return (
    <ModalShell
      open={open}
      title={t('alreadyTranslatedDialog.title')}
      sizeClassName="max-w-lg"
      panelClassName="border-[#2a2f37] bg-[#111216]"
      icon={<AlertTriangle size={16} />}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onSendOnlyUntranslated}
            className="inline-flex h-8.5 cursor-pointer items-center whitespace-nowrap rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-4 text-xs font-medium text-[#c5c7d2] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white"
          >
            {t('alreadyTranslatedDialog.onlyUntranslated', { untranslatedCount })}
          </button>
          <button
            type="button"
            onClick={onProceedAll}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
          >
            <Languages size={13} aria-hidden="true" />
            {t('alreadyTranslatedDialog.proceedAll')}
          </button>
        </div>
      }
    >
      <p className="text-sm leading-6 text-neutral-300">
        {t('alreadyTranslatedDialog.description', { translatedCount })}
      </p>
    </ModalShell>
  )
}
