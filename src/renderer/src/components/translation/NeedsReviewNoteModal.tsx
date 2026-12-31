import { Check, Flag, Info, Trash2 } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { ModalShell } from '@/components/shared/ModalShell'
import { useTranslationSession, type TranslationSessionEntry } from '@/context/TranslationSession'
import { renderSource } from '@/utils/renderSource'

const OPEN_NEEDS_REVIEW_EVENT = 'polyhedron:open-needs-review-modal'

export function openNeedsReviewModal(entry: TranslationSessionEntry): void {
  window.dispatchEvent(new CustomEvent<TranslationSessionEntry>(OPEN_NEEDS_REVIEW_EVENT, { detail: entry }))
}

export const NeedsReviewModalHost = memo(function NeedsReviewModalHost(): React.JSX.Element | null {
  const [entry, setEntry] = useState<TranslationSessionEntry | null>(null)

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<TranslationSessionEntry>).detail
      if (detail) setEntry(detail)
    }
    window.addEventListener(OPEN_NEEDS_REVIEW_EVENT, handler)
    return () => window.removeEventListener(OPEN_NEEDS_REVIEW_EVENT, handler)
  }, [])

  if (!entry) return null
  return <NeedsReviewNoteModal key={entry.rowId} entry={entry} onClose={() => setEntry(null)} />
})

export function NeedsReviewNoteModal({
  entry,
  onClose
}: {
  entry: TranslationSessionEntry | null
  onClose: () => void
}): React.JSX.Element | null {
  const session = useTranslationSession()
  const [draft, setDraft] = useState(() => entry?.needsReviewReason ?? '')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setDraft(entry?.needsReviewReason ?? '')
  }, [entry?.rowId, entry?.needsReviewReason])

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 200
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [draft])

  if (!entry) return null

  const isEditing = Boolean(entry.needsReview)

  const handleSave = () => {
    session.setNeedsReview(entry.rowId, true, draft.trim())
    onClose()
  }

  const handleRemove = () => {
    session.setNeedsReview(entry.rowId, false, '')
    onClose()
  }

  return (
    <ModalShell
      open
      title={
        <span className="inline-flex items-center gap-2">
          <span>{isEditing ? 'Edit review flag' : 'Flag for review'}</span>
          <AppTooltip
            label={`Entry: ${entry.source.replace(/<[^>]*>/g, '')}`}
            content={
              <span className="text-[var(--poly-fg-soft,#d4d5dc)]">
                {renderSource(entry.source)}
              </span>
            }
            placement="bottom"
            focusable
            multiline
          >
            <span
              tabIndex={0}
              aria-label="Preview entry source"
              className="inline-flex h-5 w-5 cursor-help items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
            >
              <Info size={13.5} strokeWidth={1.85} />
            </span>
          </AppTooltip>
        </span>
      }
      icon={<Flag size={16} strokeWidth={1.85} className="text-[#9a9ca8]" />}
      sizeClassName="max-w-[520px]"
      contentClassName="!px-5 !pt-4 !pb-3"
      footerClassName="!px-5 !py-3 border-t border-[var(--poly-border,#1b1b22)]"
      onClose={onClose}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-[11px] text-[#737582]">
            Enter to save · Shift+Enter for new line
          </span>
          <div className="flex items-center gap-2">
            {isEditing && (
              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3 text-[12px] font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
              >
                <Trash2 size={12.5} strokeWidth={1.9} />
                Remove
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[12px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
            >
              {isEditing ? (
                <>
                  <Check size={13} strokeWidth={2.1} />
                  Save
                </>
              ) : (
                <>
                  <Flag size={12.5} strokeWidth={1.9} />
                  Flag
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      <textarea
        ref={textareaRef}
        id="needs-review-reason"
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            handleSave()
          }
        }}
        placeholder="Optional note — what should be checked or edited?"
        rows={2}
        className="block min-h-[3.5rem] max-h-52 w-full resize-none overflow-hidden rounded-xl border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
      />
    </ModalShell>
  )
}
