import {
  ArrowUpRight,
  BookOpen,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Code2,
  Copy,
  Flag,
  Hash,
  History,
  Sparkles
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { HighlightedTextarea } from '@/components/shared/HighlightedTextarea'
import { NotesButton } from '@/components/shared/NotesButton'
import type { ReviewStatus, TranslationSessionEntry } from '@/context/TranslationSession'
import { useTranslateToolbarCustomization } from '@/features/translate/utils/toolbarCustomization'
import { cn } from '@/lib/utils'
import { extractLarianTags, type TextSelection, wrapSelectionWithTag } from '@/utils/larianTags'
import { renderSource as renderSourceBase } from '@/utils/renderSource'

const ROW_REVIEW_STATUS_OPTIONS: Array<{
  value: ReviewStatus
  title: string
  icon: typeof CircleX
  active: string
  idle: string
}> = [
  {
    value: 'untranslated',
    title: 'Untranslated',
    icon: CircleDashed,
    active: 'bg-white/[0.11] text-[var(--poly-fg,#f1f1f1)]',
    idle: 'text-[#62646f] hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)]'
  },
  {
    value: 'not-verified',
    title: 'Not verified',
    icon: CircleX,
    active: 'bg-red-500/18 text-red-400',
    idle: 'text-[#62646f] hover:bg-red-500/10 hover:text-red-400'
  },
  {
    value: 'needs-review',
    title: 'Needs review',
    icon: CircleAlert,
    active: 'bg-yellow-500/18 text-yellow-400',
    idle: 'text-[#62646f] hover:bg-yellow-500/10 hover:text-yellow-400'
  },
  {
    value: 'verified',
    title: 'Verified',
    icon: CircleCheck,
    active: 'bg-emerald-500/18 text-emerald-400',
    idle: 'text-[#62646f] hover:bg-emerald-500/10 hover:text-emerald-400'
  }
]

function entryReviewStatus(entry: TranslationSessionEntry): ReviewStatus {
  return !entry.target.trim() ? 'untranslated' : (entry.reviewStatus ?? 'needs-review')
}

interface SpellFieldEditorProps {
  label: string
  source: string
  sourceLang?: string
  targetLang: string
  entry: TranslationSessionEntry | undefined
  fallbackTarget?: string
  multiline?: boolean
  showUid?: boolean
  suggestions?: string[]
  renderSource: (value: string) => React.ReactNode
  aiProviderLabel: string
  onLiveChange?: (value: string) => void
  onCommit: (rowId: string, value: string) => void
  onSetReviewStatus?: (rowId: string, status: ReviewStatus) => void
  onToggleNeedsReview?: (rowId: string) => void
  onAskAI?: (entry: TranslationSessionEntry) => void
  onSimilarity?: (entry: TranslationSessionEntry) => void
  onHistory?: (entry: TranslationSessionEntry) => void
}

export function SpellFieldEditor({
  label,
  source,
  sourceLang = 'EN',
  targetLang,
  entry,
  fallbackTarget = '',
  multiline = false,
  showUid = false,
  suggestions = [],
  renderSource,
  aiProviderLabel,
  onLiveChange,
  onCommit,
  onSetReviewStatus,
  onToggleNeedsReview,
  onAskAI,
  onSimilarity,
  onHistory
}: SpellFieldEditorProps): React.JSX.Element {
  const navigate = useNavigate()
  const toolbarCustomization = useTranslateToolbarCustomization()
  const showOpenInTranslate = !toolbarCustomization.row.hidden.includes('reveal-in-translate')
  const openInTranslate = (uid: string) => {
    window.sessionStorage.setItem('polyhedron:reveal-uid', uid)
    window.dispatchEvent(new CustomEvent('polyhedron:reveal-translation', { detail: { uid } }))
    navigate('/translate')
  }
  const effectiveTarget = entry?.target ?? fallbackTarget
  const [draft, setDraft] = useState(effectiveTarget)
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const selectionRef = useRef<TextSelection | null>(null)
  const tagIndexRef = useRef(0)

  useEffect(() => {
    setDraft(effectiveTarget)
  }, [effectiveTarget, entry?.rowId])

  useEffect(
    () => () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    },
    []
  )

  const flashFeedback = (key: string) => {
    setFeedbackKey(key)
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = window.setTimeout(
      () => setFeedbackKey((current) => (current === key ? null : current)),
      1400
    )
  }

  const sourceTags = entry ? extractLarianTags(entry.source) : []

  const handleChange = (nextValue: string) => {
    setDraft(nextValue)
    onLiveChange?.(nextValue)
  }

  const handleBlur = () => {
    if (!entry) return
    if (draft !== entry.target) {
      onCommit(entry.rowId, draft)
    }
  }

  const handleApplySuggestion = (suggestion: string) => {
    if (!entry) return
    setDraft(suggestion)
    onLiveChange?.(suggestion)
    onCommit(entry.rowId, suggestion)
  }

  const handleWrapTag = () => {
    if (!entry || !textareaRef.current || sourceTags.length === 0) return
    const sel: TextSelection = selectionRef.current ?? {
      start: textareaRef.current.selectionStart ?? draft.length,
      end: textareaRef.current.selectionEnd ?? draft.length
    }
    let idx = tagIndexRef.current
    if (idx >= sourceTags.length || extractLarianTags(draft).length === 0) {
      idx = 0
    }
    const tag = sourceTags[idx]
    if (!tag) return
    const wrapped = wrapSelectionWithTag(draft, sel, tag)
    if (!wrapped) return
    tagIndexRef.current = (idx + 1) % sourceTags.length
    setDraft(wrapped.value)
    onLiveChange?.(wrapped.value)
    onCommit(entry.rowId, wrapped.value)
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus()
      textareaRef.current?.setSelectionRange(wrapped.cursor, wrapped.cursor)
    })
  }

  const currentStatus = entry ? entryReviewStatus(entry) : 'untranslated'

  return (
    <div className="rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4">
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* Left: Source (Game Data style) */}
        <div className="flex min-w-0 flex-col">
          <div className="mb-1.5 flex h-6 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
            <span>
              {label} · {sourceLang}
            </span>
          </div>

          <div className="translation-source-text min-h-[42px] flex-1 whitespace-pre-wrap break-words rounded-xl border border-transparent bg-[var(--poly-bg,#0b0b0f)] px-3.5 py-2.5 text-[13px] leading-[1.6] text-[var(--poly-fg,#e8e9ef)] [overflow-wrap:anywhere]">
            {source ? (
              renderSource(source)
            ) : (
              <span className="italic opacity-60">No English text available.</span>
            )}
          </div>
        </div>

        {/* Right: Translation (aligned height with Source) */}
        <div className="flex min-w-0 flex-col">
          <div className="mb-1.5 flex h-6 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7c7e8a]">
            <span>Translation · {targetLang}</span>
            {showOpenInTranslate && entry?.uid && (
              <AppTooltip label="Open in Translate" placement="top" focusable={false} className="ml-auto inline-flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => openInTranslate(entry.uid)}
                  aria-label="Open in Translate"
                  className="translate-row-ghost-btn inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                >
                  <ArrowUpRight size={13} strokeWidth={1.85} />
                </button>
              </AppTooltip>
            )}
          </div>

          {!entry ? (
            <div className="flex min-h-[42px] flex-1 items-center rounded-xl border border-dashed border-[var(--poly-border,#22222a)] bg-[var(--poly-bg,#0b0b0f)] px-3.5 text-[12px] italic text-[#6d6f7b]">
              This text is not present in the loaded XML.
            </div>
          ) : (
            <HighlightedTextarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => handleChange(event.target.value)}
              onBlur={handleBlur}
              onKeyDown={
                multiline
                  ? undefined
                  : (event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        event.currentTarget.blur()
                      }
                    }
              }
              onSelect={(event) => {
                selectionRef.current = {
                  start: event.currentTarget.selectionStart ?? 0,
                  end: event.currentTarget.selectionEnd ?? 0
                }
              }}
              focusRing={false}
              placeholder="Translate here…"
              rows={1}
              autoGrow
              containerClassName="game-data-translation-input min-h-[42px] flex-1 rounded-xl border-[var(--poly-border,#1e1e25)] bg-[var(--poly-bg,#0b0b0f)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)] focus-within:border-[var(--poly-border-strong,#3d3d4a)]"
              overlayClassName="px-3.5 py-2.5 text-[13px] leading-[1.6]"
              className="resize-none px-3.5 py-2.5 text-[13px] leading-[1.6]"
            />
          )}
        </div>
      </div>

      {/* Unified bottom action row aligned under Translation (matches Translate, Game Data & Dialogue Nodes) */}
      {entry && (
        <>
          <div className="mt-2.5 grid min-h-6 grid-cols-1 items-center gap-x-3.5 gap-y-2 md:grid-cols-2">
            <div className="flex min-w-0 items-center gap-2">
              {showUid && entry.uid && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(entry.uid)
                    flashFeedback('uid')
                  }}
                  title={feedbackKey === 'uid' ? 'Copied!' : 'Click to copy ID'}
                  className={cn(
                    'translate-uid-pill inline-flex h-[22px] max-w-[260px] cursor-pointer items-center gap-1.5 rounded-full border px-2 font-mono text-[10px] transition-colors select-none',
                    feedbackKey === 'uid'
                      ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                      : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#131318)] text-[#838592] hover:border-[var(--poly-border-strong,#353542)] hover:text-white'
                  )}
                >
                  {feedbackKey === 'uid' ? (
                    <Check size={10} strokeWidth={2.4} className="shrink-0 text-emerald-400" />
                  ) : (
                    <Hash size={10} strokeWidth={2} className="shrink-0 opacity-60" />
                  )}
                  <span className="truncate">
                    {feedbackKey === 'uid' ? 'Copied ID' : entry.uid}
                  </span>
                </button>
              )}
              {source && (
                <AppTooltip label={feedbackKey === 'src' ? 'Copied!' : 'Copy source'} placement="top" focusable={false} className="ml-auto inline-flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(entry.source ?? source)
                      flashFeedback('src')
                    }}
                    aria-label="Copy source"
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors',
                      feedbackKey === 'src'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
                    )}
                  >
                    {feedbackKey === 'src' ? (
                      <Check size={13} strokeWidth={2.4} />
                    ) : (
                      <Copy size={13} strokeWidth={1.75} />
                    )}
                  </button>
                </AppTooltip>
              )}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-1.5">

            <div className="inline-flex items-center gap-0.5">
              {onAskAI && (
                <AppTooltip label={`Ask ${aiProviderLabel}`} placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={() => onAskAI(entry)}
                    aria-label={`Ask ${aiProviderLabel}`}
                    className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                  >
                    <Sparkles size={13.5} strokeWidth={1.75} />
                  </button>
                </AppTooltip>
              )}
              {onSimilarity && (
                <AppTooltip label="Show similarity examples" placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={() => onSimilarity(entry)}
                    aria-label="Show similarity examples"
                    className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                  >
                    <BookOpen size={13.5} strokeWidth={1.75} />
                  </button>
                </AppTooltip>
              )}
              {onHistory && (
                <AppTooltip label="String History" placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={() => onHistory(entry)}
                    aria-label="String History"
                    className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                  >
                    <History size={13.5} strokeWidth={1.75} />
                  </button>
                </AppTooltip>
              )}
              {sourceTags.length > 0 && (
                <AppTooltip label="Apply next source tag" placement="top" focusable={false}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleWrapTag}
                    aria-label="Apply next source tag"
                    className="translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white"
                  >
                    <Code2 size={13.5} strokeWidth={1.75} />
                  </button>
                </AppTooltip>
              )}
              {onToggleNeedsReview && (
                <AppTooltip label="Flag for review" placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={() => onToggleNeedsReview(entry.rowId)}
                    aria-label="Flag for review"
                    className={cn(
                      'translate-row-ghost-btn inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full transition-colors',
                      entry.needsReview
                        ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/22'
                        : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-rose-300'
                    )}
                  >
                    <Flag size={13} strokeWidth={1.75} />
                  </button>
                </AppTooltip>
              )}
              <NotesButton
                scope="spells"
                entryKey={entry.uid || entry.rowId}
                entryLabel={entry.source}
              />
            </div>

            {onSetReviewStatus && (
              <div className="ml-auto inline-flex h-[26px] items-center gap-0.5 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] p-0.5">
                {ROW_REVIEW_STATUS_OPTIONS.map((option) => {
                  const Icon = option.icon
                  const isActive = currentStatus === option.value
                  return (
                    <AppTooltip
                      key={option.value}
                      label={option.title}
                      placement="top"
                      focusable={false}
                    >
                      <button
                        type="button"
                        onClick={() => onSetReviewStatus(entry.rowId, option.value)}
                        aria-label={option.title}
                        aria-pressed={isActive}
                        className={cn(
                          'translate-status-btn inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 transition-colors',
                          isActive ? option.active : option.idle
                        )}
                      >
                        <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
                      </button>
                    </AppTooltip>
                  )
                })}
              </div>
            )}
            </div>
          </div>

          {suggestions.length > 0 && (
            <div className="mt-2 space-y-1">
              <div className="text-[10.5px] font-medium text-[#7c7e8a]">
                Suggestions (click to apply)
              </div>
              <div className="flex flex-col gap-1">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={`${entry.uid ?? label}-suggestion-${index}`}
                    type="button"
                    onClick={() => handleApplySuggestion(suggestion)}
                    className="cursor-pointer rounded-xl border border-[var(--poly-border,#22222b)] bg-[var(--poly-surface,#131317)] px-3 py-1.5 text-left text-[12px] leading-snug text-[var(--poly-fg-soft,#c8cad4)] transition-colors hover:border-[var(--poly-border-strong,#353542)] hover:bg-[var(--poly-surface-hover,#1e1e26)] hover:text-[var(--poly-fg,#ffffff)]"
                  >
                    {renderSourceBase(suggestion)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
