import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleX,
  Globe2,
  Languages,
  Loader2,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { ModalShell } from '@/components/shared/ModalShell'
import type { SelectionCopyFormat } from '@/features/translate/utils/selectionClipboard'
import type { ReviewStatus } from '@/context/TranslationSession'

interface BatchActionBarProps {
  selectedCount: number
  batchCompleted: number
  batchTotal: number
  onTranslateDeepL: () => void
  onTranslateGoogle: () => void
  onTranslateAI: () => void
  currentFilterWarningCount: number
  currentFilterWarningCategory: 'danger' | 'quote-mismatch' | null
  onApproveCurrentFilterWarnings: () => void
  onChangeSelectedReviewStatus: (status: ReviewStatus) => void
  onCopySelection: (format: SelectionCopyFormat) => void
  aiProviderName: string
  onCancelTranslation: () => void
  onClearSelection: () => void
  isTranslating: boolean
}

const pillActionButton =
  'translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-3 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white'

export function BatchActionBar({
  selectedCount,
  batchCompleted,
  batchTotal,
  onTranslateDeepL,
  onTranslateGoogle,
  onTranslateAI,
  currentFilterWarningCount,
  currentFilterWarningCategory,
  onApproveCurrentFilterWarnings,
  onChangeSelectedReviewStatus,
  onCopySelection,
  aiProviderName,
  onCancelTranslation,
  onClearSelection,
  isTranslating
}: BatchActionBarProps): React.JSX.Element | null {
  const { t } = useAppTranslation(['translate', 'common', 'ai'])
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false)
  const [confirmFilterApproval, setConfirmFilterApproval] = useState(false)
  const statusMenuRef = useRef<HTMLDivElement>(null)
  const compactAIProviderName = aiProviderName.toLowerCase().includes('gemini')
    ? 'Gemini'
    : aiProviderName

  useEffect(() => {
    if (!bulkStatusOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (!statusMenuRef.current?.contains(event.target as Node)) {
        setBulkStatusOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBulkStatusOpen(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [bulkStatusOpen])

  if (selectedCount === 0 && !isTranslating) return null

  return (
    <>
    <div className="translation-batch-action-bar relative z-30 flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] px-5 py-2">
      <button
        type="button"
        onClick={onClearSelection}
        disabled={isTranslating}
        title={t('batchBar.clearSelection', { ns: 'translate' })}
        className="translate-row-ghost-btn -ml-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#22222a)] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
      >
        <X size={14} strokeWidth={1.85} />
      </button>

      <span className="inline-flex h-7.5 shrink-0 items-center gap-2 rounded-full border border-[var(--poly-border-strong,#282832)] bg-[var(--poly-surface,#131318)] px-3 text-[11.5px] font-medium tabular-nums text-[var(--poly-fg,#f1f1f1)]">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
        />
        {selectedCount.toLocaleString()} {selectedCount === 1 ? 'selected' : 'selected'}
      </span>

      {!isTranslating && (
        <ThemedSelect
          value=""
          onChange={format => onCopySelection(format as SelectionCopyFormat)}
          placeholder="Copy selected"
          options={[
            { value: 'ids', label: 'IDs only' },
            { value: 'source', label: 'Source only' },
            { value: 'source-target', label: 'Source + translation' },
            { value: 'source-target-ids', label: 'Source + translation + IDs' },
            { value: 'source-ids', label: 'Source + IDs' }
          ]}
          className="w-36 shrink-0"
          menuMinWidth={204}
          triggerClassName="!h-7.5 !rounded-full border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] px-3 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
        />
      )}

      {isTranslating ? (
        <>
          <div className="flex items-center gap-2 px-1 text-xs text-[#9a9ba6]">
            <Loader2 size={13.5} className="animate-spin text-[var(--poly-fg)]" />
            {t('batchBar.translating', { ns: 'translate', completed: batchCompleted, total: batchTotal || selectedCount })}
          </div>
          <button
            type="button"
            onClick={onCancelTranslation}
            title={t('batchBar.stop', { ns: 'translate' })}
            className="translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-400/35 bg-red-500/10 px-3 text-[11.5px] font-medium text-red-300 transition-colors hover:border-red-400/55 hover:bg-red-500/18 hover:text-red-200"
          >
            <Square size={11.5} /> {t('batchBar.stop', { ns: 'translate' })}
          </button>
        </>
      ) : (
        <>
          <span className="h-4 w-px bg-[var(--poly-border,#22222a)]" aria-hidden="true" />

          <div className="inline-flex h-7.5 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] p-0.5">
            <button
              type="button"
              aria-label={`Translate selected with ${compactAIProviderName}`}
              onClick={onTranslateAI}
              className="translate-gender-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-white"
            >
              <Sparkles size={12.5} className="text-[var(--poly-accent)]" aria-hidden="true" />
              {compactAIProviderName}
            </button>
            <button
              type="button"
              aria-label="Translate selected with DeepL"
              onClick={onTranslateDeepL}
              className="translate-gender-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-white"
            >
              <Languages size={12.5} className="text-sky-400" aria-hidden="true" />
              DeepL
            </button>
            <button
              type="button"
              aria-label="Translate selected with Google"
              onClick={onTranslateGoogle}
              className="translate-gender-btn inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-white"
            >
              <Globe2 size={12.5} className="text-red-400" aria-hidden="true" />
              Google
            </button>
          </div>

          <div ref={statusMenuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={bulkStatusOpen}
              onClick={() => setBulkStatusOpen((open) => !open)}
              className={`${pillActionButton} w-36 justify-between`}
            >
              <span className="truncate">Change status</span>
              <ChevronDown
                size={13.5}
                className={`shrink-0 text-[#7c7e8a] transition-transform duration-150 ${bulkStatusOpen ? 'rotate-180 text-[var(--poly-fg)]' : ''}`}
              />
            </button>
            {bulkStatusOpen && (
              <div
                role="menu"
                className="poly-dropdown-in absolute top-[calc(100%+6px)] right-0 z-50 w-44 overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.22)]"
              >
                {[
                  { value: 'verified' as ReviewStatus, label: 'Verified', icon: CircleCheck, iconColor: 'text-emerald-400' },
                  { value: 'needs-review' as ReviewStatus, label: 'Needs review', icon: CircleAlert, iconColor: 'text-yellow-300' },
                  { value: 'not-verified' as ReviewStatus, label: 'Not verified', icon: CircleX, iconColor: 'text-red-400' }
                ].map((option) => {
                  const Icon = option.icon
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onChangeSelectedReviewStatus(option.value)
                        setBulkStatusOpen(false)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d4d5df)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
                    >
                      <Icon size={14} className={option.iconColor} />
                      {option.label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {currentFilterWarningCount > 0 && (
            <button
              type="button"
              onClick={() => setConfirmFilterApproval(true)}
              className={
                currentFilterWarningCategory === 'quote-mismatch'
                  ? 'translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 text-[11.5px] font-medium text-fuchsia-300 transition-colors hover:border-fuchsia-400/55 hover:bg-fuchsia-500/18 hover:text-fuchsia-200'
                  : 'translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-yellow-400/35 bg-yellow-500/10 px-3 text-[11.5px] font-medium text-yellow-300 transition-colors hover:border-yellow-400/55 hover:bg-yellow-500/18 hover:text-yellow-200'
              }
            >
              <Check size={12.5} aria-hidden="true" />
              Remove
              {currentFilterWarningCount > 1 && (
                <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                  {currentFilterWarningCount}
                </span>
              )}
            </button>
          )}
        </>
      )}
    </div>
    <ModalShell
      open={confirmFilterApproval}
      title="Confirm removal"
      sizeClassName="max-w-md"
      icon={<Check size={16} />}
      iconClassName="text-[var(--poly-muted)]"
      onClose={() => setConfirmFilterApproval(false)}
      contentClassName="px-5 pt-4 pb-2"
      footerClassName="border-t-0 bg-transparent px-5 pt-0 pb-4"
      footer={(
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              onApproveCurrentFilterWarnings()
              setConfirmFilterApproval(false)
            }}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-4 text-[12.5px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)]"
          >
            <Check size={13.5} aria-hidden="true" />
            Remove
          </button>
        </div>
      )}
    >
      <p className="text-[13px] leading-relaxed text-[var(--poly-fg-soft)]">
        {currentFilterWarningCategory === 'quote-mismatch'
          ? `Remove ${currentFilterWarningCount} selected ${currentFilterWarningCount === 1 ? 'string' : 'strings'} from Quote mismatch?`
          : `Remove ${currentFilterWarningCount} selected ${currentFilterWarningCount === 1 ? 'string' : 'strings'} from all Danger filters?`}
      </p>
    </ModalShell>
    </>
  )
}
