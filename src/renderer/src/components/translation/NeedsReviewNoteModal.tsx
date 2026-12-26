import { Flag, Pencil, Plus } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { ModalShell } from '@/components/shared/ModalShell'
import { useTranslationSession, type TranslationSessionEntry } from '@/context/TranslationSession'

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

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 240
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [draft])

  if (!entry) return null

  return (
    <ModalShell
      open
      title={entry.needsReview ? 'Edit review note' : 'Flag for review'}
      icon={<Flag size={18} />}
      sizeClassName="max-w-xl"
      contentClassName="!pb-0"
      footerClassName="border-t-0"
      onClose={onClose}
      footer={<div className="flex items-center gap-2">
        {entry.needsReview && <button
          type="button"
          onClick={() => {
            session.setNeedsReview(entry.rowId, false, '')
            onClose()
          }}
          className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/8 px-3.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/18"
        >
          <Flag size={13} strokeWidth={1.9} /> Remove
        </button>}
        <button
          type="button"
          onClick={() => {
            session.setNeedsReview(entry.rowId, true, draft.trim())
            onClose()
          }}
          className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
        >
          {entry.needsReview
            ? <><Pencil size={13} strokeWidth={1.9} /> Save</>
            : <><Plus size={13} strokeWidth={2} /> Add</>}
        </button>
      </div>}
    >
      <textarea
        ref={textareaRef}
        id="needs-review-reason"
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="What should be checked or edited?"
        rows={1}
        className="min-h-[2.5rem] max-h-60 w-full resize-none overflow-hidden rounded-xl border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 py-2.5 text-[13.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
      />
    </ModalShell>
  )
}
