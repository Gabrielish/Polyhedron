import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

interface ModalShellProps {
  open: boolean
  title: ReactNode
  description?: ReactNode
  icon?: ReactNode
  sizeClassName?: string
  panelClassName?: string
  headerClassName?: string
  iconClassName?: string
  descriptionClassName?: string
  contentClassName?: string
  footerClassName?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

export function ModalShell({
  open,
  title,
  description,
  icon,
  sizeClassName = 'max-w-3xl',
  panelClassName,
  headerClassName,
  iconClassName,
  descriptionClassName,
  contentClassName,
  footerClassName,
  onClose,
  children,
  footer
}: ModalShellProps): React.JSX.Element | null {
  useEffect(() => {
    if (!open) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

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
        className={cn(
          'app-modal-panel w-full overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-bg,#09090c)] shadow-[0_28px_80px_rgba(0,0,0,0.8)]',
          sizeClassName,
          panelClassName
        )}
      >
        <div
          className={cn(
            'flex items-center gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5',
            description ? 'py-4' : 'py-3.5',
            headerClassName
          )}
        >
          {icon && (
            <div className={cn('flex shrink-0 items-center justify-center text-[#9a9ba6]', iconClassName)}>
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="app-modal-title text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">{title}</div>
            {description && <div className={cn('mt-0.5 text-[12px] text-[#83858f]', descriptionClassName)}>{description}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </div>

        <div className={cn('px-5 py-5', contentClassName)}>{children}</div>

        {footer && (
          <div className={cn('flex items-center justify-end gap-2 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0b0b0e)] px-5 py-3.5', footerClassName)}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
