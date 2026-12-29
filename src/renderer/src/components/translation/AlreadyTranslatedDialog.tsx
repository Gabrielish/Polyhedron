import { Globe2, Languages, Sparkles, X } from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useAppTranslation } from '@/i18n/useAppTranslation'

interface AlreadyTranslatedDialogProps {
  open: boolean
  providerLabel?: string
  translatedCount: number
  untranslatedCount: number
  totalChars?: number
  onProceedAll(): void
  onSendOnlyUntranslated(): void
  onClose(): void
}

export function AlreadyTranslatedDialog({
  open,
  providerLabel,
  translatedCount,
  untranslatedCount,
  totalChars,
  onProceedAll,
  onSendOnlyUntranslated,
  onClose
}: AlreadyTranslatedDialogProps): React.JSX.Element | null {
  const { t } = useAppTranslation('translate')

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const totalSelected = translatedCount + untranslatedCount
  const normalizedProvider = (providerLabel ?? '').toLowerCase()
  const HeaderIcon = normalizedProvider.includes('google')
    ? Globe2
    : normalizedProvider.includes('deepl')
      ? Languages
      : Sparkles

  const titleText =
    totalSelected === 1
      ? 'Entry already translated'
      : t('alreadyTranslatedDialog.title')

  const descriptionText =
    totalSelected === 1
      ? 'The selected entry already has a translation. Overwrite it?'
      : untranslatedCount === 0
        ? `All ${translatedCount.toLocaleString()} selected entries already have a translation. Overwrite them?`
        : translatedCount === 1
          ? '1 of the selected entries already has a translation. How do you want to proceed?'
          : `${translatedCount.toLocaleString()} of the selected entries already have a translation. How do you want to proceed?`

  const primaryActionLabel =
    totalSelected === 1
      ? 'Overwrite translation'
      : untranslatedCount === 0
        ? `Overwrite all (${totalSelected.toLocaleString()})`
        : `${t('alreadyTranslatedDialog.proceedAll')} (${totalSelected.toLocaleString()})`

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
        aria-label={titleText}
        className="poly-settings-modal app-modal-panel flex w-full max-w-[490px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <HeaderIcon size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
              {titleText}
            </h2>
            {providerLabel && (
              <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2 py-0.5 text-[11px] text-[#8b8d98]">
                {providerLabel}
              </span>
            )}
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
          <p className="text-[13px] leading-relaxed text-[#9a9ca8]">{descriptionText}</p>

          <div className="grid grid-cols-2 divide-x divide-[var(--poly-border,#1a1b22)] overflow-hidden rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)]">
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-[#7c7e8a]">Untranslated</div>
              <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--poly-fg,#f1f1f1)]">
                {untranslatedCount.toLocaleString()}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-[#7c7e8a]">Already translated</div>
              <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--poly-fg,#f1f1f1)]">
                {translatedCount.toLocaleString()}
              </div>
            </div>
          </div>

          {typeof totalChars === 'number' && totalChars > 0 && (
            <div className="text-[11.5px] text-[#7c7e8a] tabular-nums">
              Total selection: {totalSelected.toLocaleString()} {totalSelected === 1 ? 'string' : 'strings'} ·{' '}
              {totalChars.toLocaleString()} {totalChars === 1 ? 'character' : 'characters'}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-sidebar,#101116)] px-5 py-3">
          {untranslatedCount > 0 && (
            <button
              type="button"
              onClick={onSendOnlyUntranslated}
              className="inline-flex h-8.5 cursor-pointer items-center whitespace-nowrap rounded-full border border-[var(--poly-border,#24262f)] bg-transparent px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#191b22)]"
            >
              {t('alreadyTranslatedDialog.onlyUntranslated', { untranslatedCount })}
            </button>
          )}
          <button
            type="button"
            onClick={onProceedAll}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface,#181920)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#242630)]"
          >
            <HeaderIcon size={13} aria-hidden="true" />
            {primaryActionLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  )
}
