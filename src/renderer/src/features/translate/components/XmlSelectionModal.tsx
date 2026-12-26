import { Check, Loader2, Package, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'
import type { PreparedTranslationInput } from '@/types'
import { XmlCandidateCard } from './XmlCandidateCard'

interface XmlSelectionModalProps {
  prepared: PreparedTranslationInput
  selectionMode?: 'single' | 'multi'
  onCancel: () => Promise<void>
  onSelect: (candidateIds: string[]) => Promise<void>
}

export function XmlSelectionModal({
  prepared,
  selectionMode = 'single',
  onCancel,
  onSelect
}: XmlSelectionModalProps): React.JSX.Element {
  const { t } = useAppTranslation(['translate', 'common'])
  const firstValidId = prepared.candidates.find((candidate) => candidate.valid)?.id ?? ''
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(firstValidId ? [firstValidId] : [])
  )
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void onCancel()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [onCancel])
  const validCandidateIds = prepared.candidates
    .filter((candidate) => candidate.valid)
    .map((candidate) => candidate.id)
  const selectedValidIds = validCandidateIds.filter((id) => selectedIds.has(id))
  const allValidSelected =
    validCandidateIds.length > 0 && validCandidateIds.every((id) => selectedIds.has(id))

  const selectCandidate = (candidateId: string) => {
    if (selectionMode === 'single') {
      setSelectedIds(new Set([candidateId]))
      return
    }

    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(candidateId)) next.delete(candidateId)
      else next.add(candidateId)
      return next
    })
  }

  const selectAllValid = () => {
    setSelectedIds(new Set(validCandidateIds))
  }

  const handleSelect = async () => {
    if (selectedValidIds.length === 0) return
    setLoading(true)
    try {
      await onSelect(selectedValidIds)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={t('xmlSelection.title', { ns: 'translate' })} className="app-modal-panel flex max-h-[82vh] w-full max-w-250 flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong)] bg-[var(--poly-bg)] shadow-[0_24px_80px_rgba(0,0,0,0.68)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--poly-border)] px-5 py-4">
          <Package size={17} className="shrink-0 text-[var(--poly-muted)]" />
          <div className="flex-1 min-w-0">
            <h2 className="m-0 text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg)]">
              {t('xmlSelection.title', { ns: 'translate' })}
            </h2>
            <p className="m-0 mt-0.5 text-[12px] text-[var(--poly-muted)]">
              {t('xmlSelection.description', { ns: 'translate' })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onCancel()}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--poly-muted)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto polyhedron-scroll p-5">
          {selectionMode === 'multi' && (
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-neutral-500">
                {t('xmlSelection.selectedCount', {
                  ns: 'translate',
                  count: selectedValidIds.length
                })}
              </span>
              <button
                type="button"
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-3.5 text-[12px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:bg-[var(--poly-surface-elevated)] hover:text-[var(--poly-fg)]',
                  (allValidSelected || loading || validCandidateIds.length === 0) &&
                    'opacity-40 cursor-not-allowed'
                )}
                disabled={allValidSelected || loading || validCandidateIds.length === 0}
                onClick={selectAllValid}
              >
                {t('xmlSelection.selectAll', { ns: 'translate' })}
              </button>
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            {prepared.candidates.map((candidate, index) => (
              <XmlCandidateCard
                key={candidate.id}
                candidate={candidate}
                index={index}
                selectionMode={selectionMode}
                selected={selectedIds.has(candidate.id)}
                onSelect={() => selectCandidate(candidate.id)}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--poly-border)] bg-[var(--poly-bg)] px-5 py-3.5">
          <button
            type="button"
            className={cn(
              'inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-4 text-[12.5px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)]',
              (selectedValidIds.length === 0 || loading) && 'opacity-40 cursor-not-allowed'
            )}
            disabled={selectedValidIds.length === 0 || loading}
            onClick={handleSelect}
          >
            {loading ? <Loader2 size={13} className="animate-spin" /> : <Check size={13.5} />}
            {t('xmlSelection.useXml', { ns: 'translate' })}
          </button>
        </div>
      </div>
    </div>
  )
}
