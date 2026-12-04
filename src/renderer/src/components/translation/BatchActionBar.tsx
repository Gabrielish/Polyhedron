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
import { useState } from 'react'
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

const actionButton = 'inline-flex h-7 items-center gap-1.5 rounded-md border border-[#2a2f37] bg-[#131518] px-2.5 text-[11px] font-semibold text-neutral-200 transition-colors hover:border-neutral-500 hover:bg-[#1c1f24]'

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
  const compactAIProviderName = aiProviderName.toLowerCase().includes('gemini')
    ? 'Gemini'
    : aiProviderName

  if (selectedCount === 0 && !isTranslating) return null

  return (
    <>
    <div className="translation-batch-action-bar flex shrink-0 flex-wrap items-center gap-2 border-b border-[#1f2329] bg-[#0c0d0f] px-5 py-1.5">
      <button
        type="button"
        onClick={onClearSelection}
        disabled={isTranslating}
        title={t('batchBar.clearSelection', { ns: 'translate' })}
        className="-ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-500/40 bg-[#131518] text-amber-500 transition-colors hover:border-amber-400 hover:bg-amber-500/10 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X size={14} />
      </button>

      <span className="shrink-0 rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
        {t('batchBar.selectedCount', { ns: 'translate', count: selectedCount })}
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
          menuMinWidth={196}
          triggerClassName="h-7 border-amber-500/30 bg-amber-500/5 px-2.5 text-[11px] font-semibold text-amber-200 shadow-none hover:text-amber-100"
          menuClassName="bulk-status-menu"
        />
      )}

      {isTranslating ? (
        <>
          <div className="flex items-center gap-2 px-1 text-xs text-neutral-400">
            <Loader2 size={14} className="animate-spin" />
            {t('batchBar.translating', { ns: 'translate', completed: batchCompleted, total: batchTotal || selectedCount })}
          </div>
          <button type="button" onClick={onCancelTranslation} title={t('batchBar.stop', { ns: 'translate' })} className={actionButton + ' border-red-500/40 text-red-200'}>
            <Square size={12} /> {t('batchBar.stop', { ns: 'translate' })}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            aria-label={`Translate selected with ${compactAIProviderName}`}
            onClick={onTranslateAI}
            className={actionButton}
          >
            <Sparkles size={13} className="text-amber-400" aria-hidden="true" />
            {compactAIProviderName}
          </button>
          <button
            type="button"
            aria-label="Translate selected with DeepL"
            onClick={onTranslateDeepL}
            className={actionButton}
          >
            <Languages size={13} className="text-blue-400" aria-hidden="true" />
            DeepL
          </button>
          <button
            type="button"
            aria-label="Translate selected with Google"
            onClick={onTranslateGoogle}
            className={actionButton}
          >
            <Globe2 size={13} className="text-red-400" aria-hidden="true" />
            Google
          </button>
          <div className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={bulkStatusOpen}
              onClick={() => setBulkStatusOpen((open) => !open)}
              className="inline-flex h-7 w-36 cursor-pointer items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 text-left text-[11px] font-semibold text-amber-200 transition-colors hover:border-amber-400/50 hover:bg-amber-500/10 hover:text-amber-100"
            >
              <span className="truncate">Change status</span>
              <ChevronDown size={14} className="shrink-0 text-neutral-500" />
            </button>
            {bulkStatusOpen && (
              <div
                role="menu"
                className="bulk-status-menu absolute top-[calc(100%+6px)] right-0 z-50 w-36 overflow-hidden rounded-lg border border-neutral-600 bg-[#131518] p-1 shadow-2xl"
              >
                {[
                  { value: 'verified' as ReviewStatus, label: 'Verified', icon: CircleCheck, color: 'text-emerald-400' },
                  { value: 'not-verified' as ReviewStatus, label: 'Not verified', icon: CircleX, color: 'text-red-400' },
                  { value: 'needs-review' as ReviewStatus, label: 'Needs review', icon: CircleAlert, color: 'text-yellow-400' }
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
                      className={`bulk-status-option flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-neutral-800 ${option.color}`}
                    >
                      <Icon size={14} />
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
              className={currentFilterWarningCategory === 'quote-mismatch'
                ? 'inline-flex h-7 items-center gap-1.5 rounded-md border border-fuchsia-500/30 bg-fuchsia-500/5 px-2.5 text-[11px] font-semibold text-fuchsia-300 transition-colors hover:border-fuchsia-400/50 hover:bg-fuchsia-500/10 hover:text-fuchsia-200'
                : 'inline-flex h-7 items-center gap-1.5 rounded-md border border-yellow-500/30 bg-yellow-500/5 px-2.5 text-[11px] font-semibold text-yellow-300 transition-colors hover:border-yellow-400/50 hover:bg-yellow-500/10 hover:text-yellow-200'}
            >
              <Check size={13} aria-hidden="true" />
              Remove
              {currentFilterWarningCount > 1 && (
                <span className={currentFilterWarningCategory === 'quote-mismatch'
                  ? 'font-mono text-[10px] tabular-nums text-fuchsia-200/80'
                  : 'font-mono text-[10px] tabular-nums text-yellow-200/70'}>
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
      iconClassName="text-[var(--poly-accent)]"
      onClose={() => setConfirmFilterApproval(false)}
      contentClassName="px-5 pt-4 pb-2"
      footerClassName="border-t-0 bg-transparent px-5 pt-0 pb-4"
      footer={(
        <button
          type="button"
          onClick={() => {
            onApproveCurrentFilterWarnings()
            setConfirmFilterApproval(false)
          }}
          className="accent-solid-button inline-flex h-9 items-center gap-2 rounded-md px-4 text-sm font-semibold"
        >
          <Check size={14} aria-hidden="true" />
          Remove
        </button>
      )}
    >
      <p className="whitespace-nowrap text-[13px] leading-5 text-neutral-300">
        {currentFilterWarningCategory === 'quote-mismatch'
          ? `Remove ${currentFilterWarningCount} selected ${currentFilterWarningCount === 1 ? 'string' : 'strings'} from Quote mismatch?`
          : `Remove ${currentFilterWarningCount} selected ${currentFilterWarningCount === 1 ? 'string' : 'strings'} from all Danger filters?`}
      </p>
    </ModalShell>
    </>
  )
}
