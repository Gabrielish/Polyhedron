import { Gauge, Languages, X } from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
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

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const hasPartialOption = allowedEntries != null && allowedEntries > 0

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
        aria-label={t('quotaModal.title', { service })}
        className="poly-settings-modal app-modal-panel flex w-full max-w-[460px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Gauge size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
              {t('quotaModal.title', { service })}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </header>

        <div className="space-y-4 px-5 py-4">
          <p className="text-[13px] leading-relaxed text-[#9a9ca8]">
            {hasPartialOption
              ? t('quotaModal.body', { requested, remaining, allowedEntries, totalEntries })
              : t('quotaModal.fullBlockBody', { service, renewalAt: renewalAt ?? '' })}
          </p>

          <div className="grid grid-cols-2 divide-x divide-[var(--poly-border,#1a1b22)] overflow-hidden rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)]">
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-[#7c7e8a]">Requested</div>
              <div className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--poly-fg,#f1f1f1)]">
                {requested.toLocaleString()} chars
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-[#7c7e8a]">Remaining</div>
              <div className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--poly-fg,#f1f1f1)]">
                {Math.max(0, remaining).toLocaleString()} chars
              </div>
            </div>
          </div>
        </div>

        {hasPartialOption && onConfirmPartial && (
          <footer className="flex items-center justify-end gap-2 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-sidebar,#101116)] px-5 py-3">
            <button
              type="button"
              onClick={onConfirmPartial}
              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface,#181920)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#242630)]"
            >
              <Languages size={13} aria-hidden="true" />
              {t('quotaModal.confirm')}
            </button>
          </footer>
        )}
      </div>
    </div>,
    document.body
  )
}
