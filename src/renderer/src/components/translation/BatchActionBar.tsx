import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Copy,
  FileCode,
  FilePenLine,
  FileStack,
  FileText,
  Files,
  Globe2,
  Hash,
  Languages,
  Loader2,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import type { ReviewStatus } from '@/context/TranslationSession'
import type { SelectionCopyFormat } from '@/features/translate/utils/selectionClipboard'
import { useAppTranslation } from '@/i18n/useAppTranslation'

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

type OpenMenu = 'copy' | 'translate' | 'status' | null

const COPY_OPTIONS: Array<{
  value: SelectionCopyFormat
  label: string
  icon: typeof Hash
}> = [
  { value: 'ids', label: 'IDs', icon: Hash },
  { value: 'source', label: 'Source', icon: FileText },
  { value: 'translation', label: 'Translation', icon: FilePenLine },
  { value: 'source-ids', label: 'Source + IDs', icon: FileCode },
  { value: 'source-target', label: 'Source + Translation', icon: Files },
  { value: 'source-target-ids', label: 'Source + Translation + IDs', icon: FileStack }
]

const STATUS_OPTIONS: Array<{
  value: ReviewStatus
  label: string
  icon: typeof CircleCheck
  iconColor: string
}> = [
  { value: 'verified', label: 'Verified', icon: CircleCheck, iconColor: 'text-emerald-400' },
  { value: 'needs-review', label: 'Needs review', icon: CircleAlert, iconColor: 'text-yellow-300' },
  { value: 'not-verified', label: 'Not verified', icon: CircleX, iconColor: 'text-red-400' },
  { value: 'untranslated', label: 'Untranslated', icon: CircleDashed, iconColor: 'text-[#8b8d98]' }
]

const ICON_CIRCLE =
  'relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23242c)]'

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
  const { pathname } = useLocation()
  const isOnTranslateTab = pathname === '/translate'
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)
  const [confirmFilterApproval, setConfirmFilterApproval] = useState(false)
  const isVisible = isOnTranslateTab && (selectedCount > 0 || isTranslating)
  const [shouldRenderDock, setShouldRenderDock] = useState(isVisible)
  const [displayCount, setDisplayCount] = useState(selectedCount)
  const containerRef = useRef<HTMLDivElement>(null)
  const wasVisibleRef = useRef(false)

  useEffect(() => {
    if (selectedCount > 0) setDisplayCount(selectedCount)
  }, [selectedCount])

  useLayoutEffect(() => {
    if (!isVisible && !shouldRenderDock) {
      wasVisibleRef.current = false
      return
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      wasVisibleRef.current = isVisible
      setShouldRenderDock(isVisible)
      return
    }

    const dock = containerRef.current
    if (!isVisible) {
      setOpenMenu(null)
      if (!dock || !wasVisibleRef.current) {
        wasVisibleRef.current = false
        setShouldRenderDock(false)
        return
      }
      wasVisibleRef.current = false
      const dockWidth = Math.ceil(dock.getBoundingClientRect().width) || 180
      const animation = dock.animate(
        [
          { transform: 'translateX(0px)', opacity: 1, offset: 0 },
          { transform: 'translateX(-8px)', opacity: 0.9, offset: 0.18 },
          { transform: `translateX(-${dockWidth + 28}px)`, opacity: 0, offset: 1 }
        ],
        { duration: 360, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
      )
      animation.onfinish = () => setShouldRenderDock(false)
      return () => animation.cancel()
    }

    if (!shouldRenderDock) {
      setShouldRenderDock(true)
      return
    }
    if (wasVisibleRef.current || !dock) return
    wasVisibleRef.current = true
    const dockWidth = Math.ceil(dock.getBoundingClientRect().width) || 180
    const animation = dock.animate(
      [
        { transform: `translateX(-${dockWidth + 28}px)`, opacity: 0, offset: 0 },
        { transform: 'translateX(6px)', opacity: 1, offset: 0.76 },
        { transform: 'translateX(0px)', opacity: 1, offset: 1 }
      ],
      { duration: 480, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)', fill: 'none' }
    )
    return () => animation.cancel()
  }, [isVisible, shouldRenderDock])

  const compactAIProviderName = aiProviderName.toLowerCase().includes('gemini')
    ? 'Gemini'
    : aiProviderName

  useEffect(() => {
    if (!openMenu) return
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenMenu(null)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenu])

  useEffect(() => {
    if (!confirmFilterApproval) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmFilterApproval(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [confirmFilterApproval])

  if (!shouldRenderDock && !confirmFilterApproval) return null

  return (
    <>
      {shouldRenderDock &&
        createPortal(
        <div
          ref={containerRef}
          role="toolbar"
          aria-label="Selection actions"
          className={`translation-batch-floating-dock fixed bottom-[24px] left-4 z-[4200] select-none${!isVisible ? ' pointer-events-none' : ''}`}
        >
          <div className="translation-batch-circle relative flex h-[42px] min-h-[42px] items-center gap-0.5 rounded-full border border-[var(--poly-border-strong,#2b2d37)] bg-[var(--poly-surface,#14151a)]/92 px-2.5 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.44)] backdrop-blur-xl">
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
              <SeasonalSearchFrost frostOnly pillInset />
            </div>

            {isTranslating ? (
              <div className="relative z-20 flex items-center gap-2 px-2 font-mono text-[11px] tabular-nums text-neutral-400">
                <Loader2 size={13.5} className="animate-spin text-[var(--poly-fg,#f1f1f1)]" />
                <span>
                  {batchCompleted.toLocaleString()} / {(batchTotal || selectedCount).toLocaleString()}
                </span>
                <AppTooltip label={t('batchBar.stop', { ns: 'translate' })} placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={onCancelTranslation}
                    aria-label={t('batchBar.stop', { ns: 'translate' })}
                    className="ml-0.5 flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full border border-red-400/35 bg-red-500/15 text-red-400 transition-colors hover:bg-red-500/25"
                  >
                    <Square size={10} />
                  </button>
                </AppTooltip>
              </div>
            ) : (
              <div className="relative z-20 flex items-center gap-0.5">
                {/* Clear selection + count */}
                <AppTooltip
                  label={`Clear selection (${displayCount.toLocaleString()})`}
                  placement="top"
                  focusable={false}
                >
                  <button
                    type="button"
                    onClick={onClearSelection}
                    aria-label={t('batchBar.clearSelection', { ns: 'translate' })}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 font-mono text-[11px] font-normal tabular-nums text-neutral-400 transition-colors hover:bg-[var(--poly-surface-hover,#23242c)] hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <X size={12.5} strokeWidth={2} className="opacity-75" />
                    <span>{displayCount.toLocaleString()}</span>
                  </button>
                </AppTooltip>

                <span className="mx-0.5 h-3.5 w-px bg-[var(--poly-border,#282a34)]" aria-hidden="true" />

                {/* Copy icon button */}
                <div className="relative">
                  <AppTooltip label="Copy selected" placement="top" focusable={false} disabled={openMenu === 'copy'}>
                    <button
                      type="button"
                      aria-label="Copy selected"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === 'copy'}
                      onClick={() => setOpenMenu((cur) => (cur === 'copy' ? null : 'copy'))}
                      className={`${ICON_CIRCLE} ${openMenu === 'copy' ? 'bg-[var(--poly-surface-elevated,#242630)]' : ''}`}
                    >
                      <Copy size={14.5} strokeWidth={1.8} />
                    </button>
                  </AppTooltip>
                  {openMenu === 'copy' && (
                    <div
                      role="menu"
                      className="poly-dropdown-menu poly-menu-animate-in absolute bottom-[calc(100%+12px)] left-0 z-50 w-56 rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
                    >
                      {COPY_OPTIONS.map((option) => {
                        const Icon = option.icon
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onCopySelection(option.value)
                              setOpenMenu(null)
                            }}
                            className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23232b)]"
                          >
                            <Icon size={13.5} className="shrink-0 text-[var(--poly-muted,#9a9ba6)]" />
                            <span>{option.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Translate icon button */}
                <div className="relative">
                  <AppTooltip label="Translate selected" placement="top" focusable={false} disabled={openMenu === 'translate'}>
                    <button
                      type="button"
                      aria-label="Translate selected"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === 'translate'}
                      onClick={() => setOpenMenu((cur) => (cur === 'translate' ? null : 'translate'))}
                      className={`${ICON_CIRCLE} ${openMenu === 'translate' ? 'bg-[var(--poly-surface-elevated,#242630)]' : ''}`}
                    >
                      <Sparkles size={14.5} strokeWidth={1.8} />
                    </button>
                  </AppTooltip>
                  {openMenu === 'translate' && (
                    <div
                      role="menu"
                      className="poly-dropdown-menu poly-menu-animate-in absolute bottom-[calc(100%+12px)] left-0 z-50 w-48 rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null)
                          onTranslateAI()
                        }}
                        className="flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23232b)]"
                      >
                        <Sparkles size={13.5} className="shrink-0 text-[var(--poly-accent)]" />
                        <span className="truncate">{compactAIProviderName}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null)
                          onTranslateDeepL()
                        }}
                        className="flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23232b)]"
                      >
                        <Languages size={13.5} className="shrink-0 text-sky-400" />
                        <span>DeepL</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null)
                          onTranslateGoogle()
                        }}
                        className="flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23232b)]"
                      >
                        <Globe2 size={13.5} className="shrink-0 text-red-400" />
                        <span>Google Translate</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Status icon button */}
                <div className="relative">
                  <AppTooltip label="Change status" placement="top" focusable={false} disabled={openMenu === 'status'}>
                    <button
                      type="button"
                      aria-label="Change status"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === 'status'}
                      onClick={() => setOpenMenu((cur) => (cur === 'status' ? null : 'status'))}
                      className={`${ICON_CIRCLE} ${openMenu === 'status' ? 'bg-[var(--poly-surface-elevated,#242630)]' : ''}`}
                    >
                      <CircleCheck size={14.5} strokeWidth={1.8} />
                    </button>
                  </AppTooltip>
                  {openMenu === 'status' && (
                    <div
                      role="menu"
                      className="poly-dropdown-menu poly-menu-animate-in absolute bottom-[calc(100%+12px)] left-0 z-50 w-44 rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
                    >
                      {STATUS_OPTIONS.map((option) => {
                        const Icon = option.icon
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onChangeSelectedReviewStatus(option.value)
                              setOpenMenu(null)
                            }}
                            className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#23232b)]"
                          >
                            <Icon size={13.5} className={option.iconColor} />
                            {option.label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Remove warnings icon button (only on Warnings / Quote mismatch filters) */}
                {currentFilterWarningCount > 0 && (
                  <AppTooltip
                    label={`Remove ${currentFilterWarningCount.toLocaleString()} from ${
                      currentFilterWarningCategory === 'quote-mismatch' ? 'Quote mismatch' : 'Warnings'
                    }`}
                    placement="top"
                    focusable={false}
                  >
                    <button
                      type="button"
                      onClick={() => setConfirmFilterApproval(true)}
                      aria-label="Remove warnings"
                      className={`${ICON_CIRCLE} ${
                        currentFilterWarningCategory === 'quote-mismatch'
                          ? 'text-fuchsia-300'
                          : 'text-yellow-300'
                      }`}
                    >
                      <Check size={14.5} strokeWidth={2} />
                    </button>
                  </AppTooltip>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {confirmFilterApproval &&
        createPortal(
          <div
            className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/68 px-4 backdrop-blur-[2px]"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setConfirmFilterApproval(false)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Confirm removal"
              className="poly-settings-modal app-modal-panel flex w-full max-w-md flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
            >
              <header className="flex items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <Check size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
                  <h2 className="text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                    Confirm removal
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmFilterApproval(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
                >
                  <X size={17} />
                </button>
              </header>

              <div className="px-5 py-4 text-[13px] leading-relaxed text-[#9a9ca8]">
                Remove{' '}
                <span className="font-semibold text-[var(--poly-fg,#f1f1f1)] tabular-nums">
                  {currentFilterWarningCount.toLocaleString()}
                </span>{' '}
                selected {currentFilterWarningCount === 1 ? 'string' : 'strings'} from{' '}
                {currentFilterWarningCategory === 'quote-mismatch' ? 'Quote mismatch' : 'Warnings'}?
              </div>

              <footer className="flex items-center justify-end gap-2 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-sidebar,#101116)] px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmFilterApproval(false)
                    onApproveCurrentFilterWarnings()
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface,#181920)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#242630)]"
                >
                  <Check size={13} />
                  Remove
                </button>
              </footer>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
