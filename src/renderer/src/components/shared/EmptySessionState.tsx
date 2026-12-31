import { Loader2 } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { useTranslationSession } from '@/context/TranslationSession'

interface EmptySessionStateProps {
  title: string
}

export function EmptySessionState({ title }: EmptySessionStateProps): React.JSX.Element {
  const session = useTranslationSession()
  const isLoading = session.phase === 'loading' || session.autoOpening

  if (!isLoading) {
    return <Navigate to="/translate" replace />
  }

  return (
    <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-[var(--poly-bg,#0c0c0f)] p-6">
      <div className="translate-loading-card w-full max-w-sm rounded-[20px] border border-[var(--poly-border-strong,#25252e)] bg-[var(--poly-surface,#121216)] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface-deep,#0c0c10)] text-[var(--poly-accent)]">
            <Loader2 size={17} className="animate-spin" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              {session.modName || title}
            </div>
            <div className="mt-0.5 truncate text-[12px] text-[#83858f]">
              {session.loadingLabel || 'Opening project…'}
            </div>
          </div>
        </div>
        <div className="mt-4">
          <div className="poly-loading-bar rounded-full" />
        </div>
      </div>
    </div>
  )
}
