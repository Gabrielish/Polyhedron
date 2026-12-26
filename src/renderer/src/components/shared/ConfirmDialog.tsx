import { AlertTriangle, Check, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { ModalShell } from './ModalShell'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  confirmIcon?: ReactNode
  cancelLabel?: string
  hideCancel?: boolean
  destructive?: boolean
  onConfirm: () => void | Promise<void>
  onClose: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmIcon,
  destructive = false,
  onConfirm,
  onClose
}: ConfirmDialogProps): React.JSX.Element | null {
  return (
    <ModalShell
      open={open}
      title={title}
      description={description}
      sizeClassName="max-w-md"
      icon={<AlertTriangle size={16} />}
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onConfirm}
          className={
            destructive
              ? 'inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-4 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20'
              : 'inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]'
          }
        >
          {confirmIcon ?? (destructive ? <Trash2 size={13} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />)}
          {confirmLabel}
        </button>
      }
    >
      <p className="text-[13px] leading-6 text-[#9a9ba6]">{description}</p>
    </ModalShell>
  )
}
