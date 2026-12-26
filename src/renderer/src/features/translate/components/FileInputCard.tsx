import { Check, File, Upload, X } from 'lucide-react'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'

interface FileInputCardProps {
  showHeader?: boolean
  fileName: string | null
  acceptedExtensions?: string[]
  dropPrompt?: string
  isDragging: boolean
  onBrowse: () => Promise<void>
  onDragOver: (event: React.DragEvent) => void
  onDragLeave: () => void
  onDrop: (event: React.DragEvent) => void
  onClear: () => void
}

export function FileInputCard({
  showHeader = true,
  fileName,
  acceptedExtensions = ['xml', 'pak', 'zip'],
  dropPrompt,
  isDragging,
  onBrowse,
  onDragOver,
  onDragLeave,
  onDrop,
  onClear
}: FileInputCardProps): React.JSX.Element {
  const { t } = useAppTranslation(['translate', 'common'])

  return (
    <>
      {showHeader && (
        <div>
          <h3 className="text-[15px] font-semibold text-neutral-200 tracking-tight m-0">
            {t('setup.fileCard.title', { ns: 'translate' })}
          </h3>
          <p className="text-xs text-neutral-500 mt-1 m-0">
            {t('setup.fileCard.description', { ns: 'translate' })}
          </p>
        </div>
      )}

      <section
        aria-label={t('setup.fileCard.dropZone', { ns: 'translate' })}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          'rounded-xl border transition-all',
          fileName
            ? 'p-3 border-[var(--poly-border-strong,#2e2e38)] bg-[var(--poly-surface,#121216)]'
            : isDragging
              ? 'p-3 border-dashed border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface-elevated,#1a1a22)]'
              : 'p-3 border-dashed border-[var(--poly-border,#24242d)] bg-[var(--poly-surface-deep,#0c0c10)]'
        )}
      >
        {!fileName ? (
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className={cn(
                'h-10 w-10 shrink-0 rounded-xl border flex items-center justify-center',
                isDragging
                  ? 'border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface,#16161c)] text-[var(--poly-fg,#f1f1f1)]'
                  : 'border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#131318)] text-[#83858f]'
              )}
            >
              <Upload size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[var(--poly-fg,#e8e9ef)]">
                {dropPrompt ?? t('setup.fileCard.dropPrompt', { ns: 'translate' })}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#7c7d85]">
                {acceptedExtensions.map((extension) => (
                  <span key={extension} className="font-mono">
                    .{extension}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={onBrowse}
              className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[12px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
            >
              <File size={13} />
              {t('setup.fileCard.browseFile', { ns: 'translate' })}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ba6]">
              <File size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-mono text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)] truncate">
                {fileName}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-emerald-400/90 mt-0.5">
                <Check size={10} />
                {t('setup.fileCard.fileSelected', { ns: 'translate' })}
              </div>
            </div>
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear file"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </section>
    </>
  )
}
