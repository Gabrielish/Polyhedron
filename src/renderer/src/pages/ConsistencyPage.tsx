import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  ExternalLink,
  Loader2,
  Pencil,
  RotateCcw,
  Rows3,
  TriangleAlert,
  X
} from 'lucide-react'
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { seedRetainedMemo, useRetainedMemo } from '@/hooks/useRetainedMemo'
import { useTheme } from '@/context/ThemeContext'
import { useTranslationSession, type TranslationSessionEntry } from '@/context/TranslationSession'
import { normalizeSearchText } from '@/utils/search'
import { getSpeakerForDialogue } from '@/utils/speakerMetadata'
import { EmptySessionState } from '@/components/shared/EmptySessionState'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { TextSearchInput } from '@/components/shared/TextSearchInput'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { cn } from '@/lib/utils'

type ReviewFilter = 'all' | 'issues' | 'untranslated' | 'unverified'
type SortMode = 'occurrences' | 'variants' | 'impact' | 'recent'

type IssueReason = {
  code: 'tag' | 'length' | 'sentences'
  label: string
  detail: string
}

type Variant = {
  key: string
  value: string
  count: number
  entries: TranslationSessionEntry[]
  latest: number
  allVerified: boolean
  verifiedCount: number
  issues: IssueReason[]
}

type ConsistencyGroup = {
  sourceKey: string
  source: string
  variants: Variant[]
  total: number
  latest: number
  category: string
  speaker: string | null
  hasUntranslated: boolean
  hasUnverified: boolean
  searchTexts: string[]
}

const IGNORED_STORAGE_KEY = 'polyhedron:consistency-ignored'
const PAGE_SIZE_STORAGE_KEY = 'polyhedron:consistency-page-size'
const TAG_RE = /(<[^>]+>|\{[^}]+\}|\[[^\]]+\])/g

function readPageSize(): 25 | 50 | 100 {
  try {
    const value = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
    if (value === 25 || value === 50 || value === 100) return value
  } catch {
    // ignore storage errors
  }
  return 50
}

function readIgnoredIssues(): Set<string> {
  try {
    const raw = window.localStorage.getItem(IGNORED_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [])
  } catch {
    return new Set()
  }
}

function normalizeFormatting(value: string): string {
  return normalizeSearchText(
    value
      .replace(/<\/?(?:i|br|b)\b[^>]*>/gi, '')
      .replace(/<LSTag\b[^>]*>.*?<\/LSTag>/gi, (tag) => tag.replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim()
  )
}

function categoryFor(entry: TranslationSessionEntry): string {
  if (entry.matchType === 'mod-text' || entry.matchType === 'text') return 'Dictionary'
  if (entry.matchType === 'manual') return 'Manual'
  return entry.source.includes('<LSTag') ? 'Tagged' : 'Dialogue'
}

function countSentences(cleanText: string): number {
  return Math.max(1, cleanText.split(/[.!?]+/).filter((part) => part.trim().length > 0).length)
}

function getVariantIssueReasons(
  source: string,
  cleanSource: string,
  total: number,
  target: string,
  count: number
): IssueReason[] {
  if (!target) return []
  const reasons: IssueReason[] = []

  const sourceTags = source.match(TAG_RE) ?? []
  const targetTags = target.match(TAG_RE) ?? []
  if (sourceTags.length !== targetTags.length) {
    reasons.push({
      code: 'tag',
      label: 'Tag mismatch',
      detail: `Source has ${sourceTags.length} ${sourceTags.length === 1 ? 'tag' : 'tags'}, translation has ${targetTags.length}`
    })
  }

  const cleanTarget = normalizeFormatting(target)
  const sourceLen = Math.max(cleanSource.length, 1)
  const targetLen = cleanTarget.length
  const ratio = targetLen / sourceLen
  const minority = total >= 3 && count <= Math.max(1, Math.floor(total * 0.25))

  if (ratio >= 3.2 || (minority && ratio >= 2.1 && targetLen >= 16)) {
    reasons.push({
      code: 'length',
      label: 'Too long',
      detail: `${ratio.toFixed(1)}× longer than source`
    })
  } else if (ratio <= 0.25 && sourceLen >= 8) {
    reasons.push({
      code: 'length',
      label: 'Too short',
      detail: `Only ${Math.round(ratio * 100)}% of source length`
    })
  }

  const sourceSentences = countSentences(cleanSource)
  const targetSentences = countSentences(cleanTarget)
  if (sourceSentences !== targetSentences) {
    reasons.push({
      code: 'sentences',
      label: 'Sentences',
      detail: `Source has ${sourceSentences} ${sourceSentences === 1 ? 'sentence' : 'sentences'}, translation has ${targetSentences}`
    })
  }

  return reasons
}

function renderTaggedText(text: string): React.ReactNode {
  if (!text || !/[<{[]/.test(text)) return text
  const parts: React.ReactNode[] = []
  const re = new RegExp(TAG_RE.source, 'g')
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<Fragment key={`t${lastIndex}`}>{text.slice(lastIndex, match.index)}</Fragment>)
    }
    const token = match[0]
    const isHtmlOrLarian = token.startsWith('<')
    parts.push(
      <span
        key={`m${match.index}`}
        className={
          isHtmlOrLarian
            ? 'poly-larian-tag rounded-sm px-1 py-px text-[0.91em]'
            : 'poly-placeholder-tag rounded-sm px-1 py-px font-mono text-[0.9em]'
        }
      >
        {token}
      </span>
    )
    lastIndex = match.index + token.length
  }
  if (lastIndex < text.length) {
    parts.push(<Fragment key={`t${lastIndex}`}>{text.slice(lastIndex)}</Fragment>)
  }
  return parts.length > 0 ? parts : text
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ConsistencyMobilePageMenu = memo(function ConsistencyMobilePageMenu({
  safePage,
  totalPages,
  pageSize,
  onSelect
}: {
  safePage: number
  totalPages: number
  pageSize: 25 | 50 | 100
  onSelect: (size: 25 | 50 | 100) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="translation-page-menu-trigger relative z-20 font-mono text-[11px] tabular-nums text-neutral-400"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        {safePage} of {totalPages}
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="translation-page-menu-popover poly-dropdown-in-up" role="menu" aria-label="Groups per page">
          {([25, 50, 100] as const).map((size) => (
            <button
              key={size}
              type="button"
              role="menuitem"
              className={cn(size === pageSize && 'is-selected')}
              onClick={() => {
                setOpen(false)
                onSelect(size)
              }}
            >
              {size}
            </button>
          ))}
        </div>
      )}
    </>
  )
})

const PageSizeMenuButton = memo(function PageSizeMenuButton({
  pageSize,
  onSelect
}: {
  pageSize: 25 | 50 | 100
  onSelect: (size: 25 | 50 | 100) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <AppTooltip label={`Groups per page (${pageSize})`} placement="bottom" focusable={false} disabled={open}>
        <button
          type="button"
          aria-label="Groups per page"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className={cn(
            'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors',
            open
              ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#f1f1f1)]'
              : 'border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] text-[#8b8d98] hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#f1f1f1)]'
          )}
        >
          <Rows3 size={13.5} strokeWidth={1.85} />
        </button>
      </AppTooltip>
      {open && (
        <div
          role="menu"
          aria-label="Groups per page"
          className="poly-dropdown-in origin-top-right absolute right-0 top-full z-40 mt-1.5 w-38 overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.22)]"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#7c7e8a]">
            Groups per page
          </div>
          {([25, 50, 100] as const).map((size) => {
            const active = size === pageSize
            return (
              <button
                key={size}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setOpen(false)
                  onSelect(size)
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] transition-colors',
                  active
                    ? 'bg-[var(--poly-surface-elevated,#23232c)] font-medium text-[var(--poly-fg,#f1f1f1)]'
                    : 'text-[var(--poly-fg-soft,#c8c9d4)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-[var(--poly-fg,#f1f1f1)]'
                )}
              >
                <span className="tabular-nums">{size} groups</span>
                {active && <Check size={12.5} className="shrink-0 text-[var(--poly-fg,#f1f1f1)]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
})

const ConsistencyGroupCard = memo(function ConsistencyGroupCard({
  group,
  isLight,
  ignoredIssues,
  makeVariantId,
  onUnify,
  onVerify,
  onOpenEntry,
  onDismissIssue
}: {
  group: ConsistencyGroup
  isLight: boolean
  ignoredIssues: Set<string>
  makeVariantId: (sourceKey: string, variantKey: string) => string
  onUnify: (group: ConsistencyGroup, targetValue: string) => void
  onVerify: (variant: Variant) => void
  onOpenEntry: (entry: TranslationSessionEntry) => void
  onDismissIssue: (id: string) => void
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customDraft, setCustomDraft] = useState('')
  const topTranslated = group.variants.find((v) => v.value) ?? group.variants[0]

  return (
    <article className="overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] transition-colors hover:border-[var(--poly-border-strong,#2b2b34)]">
      {/* Card Header: Source string + compact metadata + card actions */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="translation-source-text whitespace-pre-wrap break-words text-[13.5px] leading-[1.6] text-[var(--poly-fg,#e8e9ef)]">
            {renderTaggedText(group.source)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 select-none">
            <span className="inline-flex h-5 cursor-default items-center gap-1 rounded-md border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] px-1.5 font-mono text-[10.5px] tabular-nums text-[#8d8f9c]">
              <ArrowLeftRight size={10} className="opacity-70" />
              {group.total.toLocaleString()}×
            </span>
            <span className="inline-flex h-5 cursor-default items-center rounded-md border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] px-1.5 text-[10.5px] font-medium text-[#8d8f9c]">
              {group.variants.length} variants
            </span>
            <span className="inline-flex h-5 cursor-default items-center rounded-md border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] px-1.5 text-[10.5px] text-[#7c7e8a]">
              {group.category}
            </span>
            {group.speaker && (
              <span className="inline-flex h-5 cursor-default items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2 text-[10.5px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
                />
                {group.speaker}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 select-none">
          <AppTooltip label="Write a custom translation for all occurrences" placement="top" focusable={false}>
            <button
              type="button"
              onClick={() => {
                if (customOpen) {
                  setCustomOpen(false)
                } else {
                  setCustomDraft(topTranslated?.value ?? '')
                  setCustomOpen(true)
                }
              }}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                customOpen
                  ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#f1f1f1)]'
                  : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#8b8d98] hover:border-[var(--poly-border-strong,#343440)] hover:text-[var(--poly-fg,#f1f1f1)]'
              )}
            >
              <Pencil size={11.5} />
              <span>Custom</span>
            </button>
          </AppTooltip>

          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
              expanded
                ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#f1f1f1)]'
                : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#8b8d98] hover:border-[var(--poly-border-strong,#343440)] hover:text-[var(--poly-fg,#f1f1f1)]'
            )}
          >
            <span>Occurrences</span>
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {/* Inline Custom Translation Input */}
      {customOpen && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!customDraft.trim()) return
            onUnify(group, customDraft)
            setCustomOpen(false)
          }}
          className="flex flex-wrap items-center gap-2 border-t border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0b0b0f)] px-4 py-2.5"
        >
          <input
            type="text"
            autoFocus
            value={customDraft}
            onChange={(event) => setCustomDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setCustomOpen(false)
            }}
            placeholder="Type unified translation…"
            className="h-8 min-w-[200px] flex-1 rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#121216)] px-3.5 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#6d6e78] focus:border-[var(--poly-accent,#2F71E3)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!customDraft.trim()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              backgroundColor: 'var(--poly-accent, #2F71E3)',
              color: 'var(--poly-accent-contrast, #ffffff)'
            }}
          >
            <Check size={12} strokeWidth={2.3} />
            <span>Apply to all {group.total.toLocaleString()}</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomOpen(false)}
            className="inline-flex h-8 cursor-pointer items-center rounded-full border border-[var(--poly-border,#222229)] px-3 text-[11.5px] font-medium text-[#8b8d98] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Vertical Variant Comparison List */}
      <div className="divide-y divide-[var(--poly-border,#18181f)] border-t border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0c0c10)]/55">
        {group.variants.map((variant, index) => {
          const id = makeVariantId(group.sourceKey, variant.key)
          const ignored = ignoredIssues.has(id)
          const activeIssues = ignored ? [] : variant.issues
          const isSuspicious = activeIssues.length > 0
          const pct = Math.round((variant.count / group.total) * 100)
          const isTopMajority =
            index === 0 &&
            Boolean(variant.value) &&
            group.variants.length > 1 &&
            variant.count > group.variants[1].count

          return (
            <div
              key={variant.key}
              className={cn(
                'group/row flex flex-wrap items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--poly-surface-elevated,#18181f)]/55 sm:flex-nowrap',
                isSuspicious && (isLight ? 'bg-red-500/[0.04]' : 'bg-red-500/[0.05]')
              )}
            >
              {/* Variant Translation Text + Semantic Badges */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  {variant.value ? (
                    <span className="break-words text-[13px] leading-[1.5] text-[var(--poly-fg,#e8e9ef)]">
                      {renderTaggedText(variant.value)}
                    </span>
                  ) : (
                    <span className="text-[13px] italic text-[#7c7e8a]">Untranslated</span>
                  )}

                  {isTopMajority && (
                    <span className="inline-flex h-4.5 shrink-0 cursor-default items-center rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] px-1.5 text-[10px] font-medium text-[#8b8d98] select-none">
                      Most used
                    </span>
                  )}

                  {variant.allVerified && variant.value && (
                    <span
                      className={cn(
                        'inline-flex h-4.5 shrink-0 cursor-default items-center gap-1 rounded-full border px-1.5 text-[10px] font-medium select-none',
                        isLight
                          ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700'
                          : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                      )}
                    >
                      <CheckCircle2 size={10} />
                      Verified
                    </span>
                  )}

                  {activeIssues.map((reason) => (
                    <AppTooltip
                      key={reason.code}
                      label={reason.detail}
                      placement="top"
                      focusable={false}
                    >
                      <span
                        className={cn(
                          'inline-flex h-4.5 shrink-0 cursor-default items-center gap-1 rounded-full border px-1.5 text-[10px] font-medium select-none',
                          isLight
                            ? 'border-red-500/25 bg-red-500/10 text-red-700'
                            : 'border-red-400/30 bg-red-500/14 text-red-300'
                        )}
                      >
                        <TriangleAlert size={9.5} />
                        {reason.label}
                      </span>
                    </AppTooltip>
                  ))}
                </div>
              </div>

              {/* Proportional Distribution Bar + Count */}
              <div className="flex shrink-0 items-center gap-2.5 select-none">
                <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--poly-border,#22222a)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-200"
                    style={{
                      width: `${Math.max(8, pct)}%`,
                      backgroundColor: isSuspicious
                        ? '#ef4444'
                        : index === 0 && variant.value
                          ? 'var(--poly-accent, #2F71E3)'
                          : '#71717a'
                    }}
                  />
                </div>
                <div className="w-[74px] text-right font-mono text-[11px] tabular-nums">
                  <span className="font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                    {variant.count.toLocaleString()}×
                  </span>
                  <span className="ml-1 text-[#7c7e8a]">{pct}%</span>
                </div>
              </div>

              {/* Direct Row Actions */}
              <div className="flex shrink-0 items-center gap-1 select-none">
                {variant.value ? (
                  <AppTooltip
                    label={`Replace all ${group.total.toLocaleString()} occurrences with this translation`}
                    placement="top"
                    focusable={false}
                  >
                    <button
                      type="button"
                      onClick={() => onUnify(group, variant.value)}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2c2c36)] bg-[var(--poly-surface,#141418)] px-2.5 text-[11px] font-medium text-[var(--poly-fg,#e8e9ef)] transition-colors hover:border-[var(--poly-accent)] hover:bg-[var(--poly-surface-elevated,#23232c)]"
                    >
                      <span>Use for all</span>
                    </button>
                  </AppTooltip>
                ) : (
                  <span className="w-[74px]" aria-hidden="true" />
                )}

                {variant.value && (
                  <AppTooltip
                    label={
                      variant.allVerified
                        ? 'All occurrences verified'
                        : `Verify all ${variant.count.toLocaleString()} occurrences`
                    }
                    placement="top"
                    focusable={false}
                  >
                    <button
                      type="button"
                      disabled={variant.allVerified}
                      onClick={() => onVerify(variant)}
                      className={cn(
                        'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-default',
                        variant.allVerified
                          ? isLight
                            ? 'text-emerald-600'
                            : 'text-emerald-400'
                          : 'text-[#7c7e8a] hover:bg-emerald-500/12 hover:text-emerald-500'
                      )}
                    >
                      <CheckCircle2 size={13.5} />
                    </button>
                  </AppTooltip>
                )}

                <AppTooltip label="Inspect in Translate" placement="top" focusable={false}>
                  <button
                    type="button"
                    onClick={() => onOpenEntry(variant.entries[0])}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <ExternalLink size={12.5} />
                  </button>
                </AppTooltip>

                {isSuspicious && (
                  <AppTooltip label="Dismiss warning" placement="top" focusable={false}>
                    <button
                      type="button"
                      onClick={() => onDismissIssue(id)}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)]"
                    >
                      <X size={13} />
                    </button>
                  </AppTooltip>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Expandable Occurrences Inspector */}
      {expanded && (
        <div className="border-t border-[var(--poly-border,#1c1c23)] bg-[var(--poly-bg,#070709)]/65 px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-medium text-[#7c7e8a] select-none">
            <span>
              Showing {Math.min(group.total, 100)} of {group.total.toLocaleString()} occurrences
            </span>
            <span>Click any row to open in Translate</span>
          </div>
          <div className="polyhedron-scroll max-h-48 space-y-0.5 overflow-y-auto">
            {group.variants
              .flatMap((variant) => variant.entries)
              .slice(0, 100)
              .map((entry) => (
                <button
                  key={entry.rowId}
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--poly-surface-elevated,#1d1d24)]"
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      entry.reviewStatus === 'verified'
                        ? 'bg-emerald-500'
                        : entry.target.trim()
                          ? 'bg-[#6b6d78]'
                          : 'bg-amber-500/70'
                    )}
                  />
                  <span className="shrink-0 font-mono text-[10.5px] text-[#7c7e8a]">
                    #{entry.uid.slice(-8)}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate',
                      entry.target.trim()
                        ? 'text-[var(--poly-fg,#e8e9ef)]'
                        : 'italic text-[#7c7e8a]'
                    )}
                  >
                    {entry.target.trim() || 'Untranslated'}
                  </span>
                  <ExternalLink size={11} className="shrink-0 text-[#7c7e8a] opacity-60" />
                </button>
              ))}
          </div>
        </div>
      )}
    </article>
  )
})

export function buildConsistencyGroups(activeEntries: TranslationSessionEntry[]): ConsistencyGroup[] {
  const normalizedCache = new Map<string, string>()
  const normalizeOnce = (value: string) => {
    let key = normalizedCache.get(value)
    if (key === undefined) {
      key = normalizeFormatting(value)
      normalizedCache.set(value, key)
    }
    return key
  }

  const grouped = new Map<
    string,
    {
      sourceKey: string
      source: string
      variants: Map<
        string,
        {
          key: string
          value: string
          count: number
          entries: TranslationSessionEntry[]
          latest: number
          verifiedCount: number
        }
      >
      total: number
      latest: number
      category: string
    }
  >()

  for (const entry of activeEntries) {
    const source = entry.source.trim()
    if (!source) continue
    const sourceKey = normalizeOnce(source)
    let group = grouped.get(sourceKey)
    if (!group) {
      group = {
        sourceKey,
        source,
        variants: new Map(),
        total: 0,
        latest: 0,
        category: categoryFor(entry)
      }
      grouped.set(sourceKey, group)
    }
    const value = entry.target.trim()
    const normalizedValue = normalizeOnce(value)
    const variantKey = normalizedValue || '__untranslated__'
    const changedAt = entry.history?.at(-1)?.changedAt ?? 0
    const isVerified = entry.reviewStatus === 'verified'
    const existing = group.variants.get(variantKey)
    if (existing) {
      existing.count += 1
      existing.entries.push(entry)
      existing.latest = Math.max(existing.latest, changedAt)
      if (isVerified) existing.verifiedCount += 1
    } else {
      group.variants.set(variantKey, {
        key: variantKey,
        value,
        count: 1,
        entries: [entry],
        latest: changedAt,
        verifiedCount: isVerified ? 1 : 0
      })
    }
    group.total += 1
    group.latest = Math.max(group.latest, changedAt)
  }

  const result: ConsistencyGroup[] = []
  for (const raw of grouped.values()) {
    if (raw.variants.size <= 1) continue
    let hasAnyTranslation = false
    let hasUntranslated = false
    let hasUnverified = false
    const searchTexts: string[] = [raw.source]
    const rawVariants = [...raw.variants.values()].sort((a, b) => {
      if (!a.value && b.value) return 1
      if (a.value && !b.value) return -1
      return b.count - a.count || b.verifiedCount - a.verifiedCount
    })

    const variants: Variant[] = rawVariants.map((variant) => {
      if (variant.value) {
        hasAnyTranslation = true
        searchTexts.push(variant.value)
      } else {
        hasUntranslated = true
      }
      const allVerified = variant.entries.length > 0 && variant.verifiedCount === variant.entries.length
      if (!allVerified) hasUnverified = true
      return {
        ...variant,
        allVerified,
        issues: getVariantIssueReasons(raw.source, raw.sourceKey, raw.total, variant.value, variant.count)
      }
    })

    if (!hasAnyTranslation) continue

    result.push({
      sourceKey: raw.sourceKey,
      source: raw.source,
      variants,
      total: raw.total,
      latest: raw.latest,
      category: raw.category,
      speaker: getSpeakerForDialogue(raw.source)?.name ?? null,
      hasUntranslated,
      hasUnverified,
      searchTexts
    })
  }

  result.sort((a, b) => b.total - a.total || a.source.localeCompare(b.source))
  return result
}

export function prewarmConsistencyIndexes(entries: TranslationSessionEntry[]): void {
  seedRetainedMemo('consistency:groups', [entries], () => buildConsistencyGroups(entries))
}

export function ConsistencyPage(): React.JSX.Element {
  const session = useTranslationSession()
  const { resolvedColorMode } = useTheme()
  const isLight = resolvedColorMode === 'light'
  const location = useLocation()
  const navigate = useNavigate()

  const activeEntriesRef = useRef(session.entries)
  if (location.pathname === '/consistency') {
    activeEntriesRef.current = session.entries
  }
  const activeEntries = activeEntriesRef.current

  const parentRef = useRef<HTMLDivElement>(null)
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all')
  const [sortMode, setSortMode] = useState<SortMode>('occurrences')
  const [query, setQuery] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [matchWholeWord, setMatchWholeWord] = useState(false)
  const [minOccurrences, setMinOccurrences] = useState(2)
  const [pageSize, setPageSize] = useState<25 | 50 | 100>(readPageSize)
  const [currentPage, setCurrentPage] = useState(1)
  const [ignoredIssues, setIgnoredIssues] = useState<Set<string>>(readIgnoredIssues)

  const groups = useRetainedMemo<ConsistencyGroup[]>(
    'consistency:groups',
    () => buildConsistencyGroups(activeEntries),
    [activeEntries]
  )

  const makeVariantId = useCallback(
    (sourceKey: string, variantKey: string) => `${sourceKey}\u0000${variantKey}`,
    []
  )

  const hasActiveIssues = useCallback(
    (group: ConsistencyGroup) =>
      group.variants.some(
        (variant) => variant.issues.length > 0 && !ignoredIssues.has(makeVariantId(group.sourceKey, variant.key))
      ),
    [ignoredIssues, makeVariantId]
  )

  const counts = useMemo(() => {
    let issues = 0
    let untranslated = 0
    let unverified = 0
    for (const group of groups) {
      if (hasActiveIssues(group)) issues += 1
      if (group.hasUntranslated) untranslated += 1
      if (group.hasUnverified) unverified += 1
    }
    return { all: groups.length, issues, untranslated, unverified }
  }, [groups, hasActiveIssues])

  const visibleGroups = useMemo(() => {
    const trimmedQuery = query.trim()
    const normalizedQuery = matchCase ? trimmedQuery : trimmedQuery.toLocaleLowerCase()
    const wholeWordRe =
      trimmedQuery && matchWholeWord
        ? new RegExp(`\\b${escapeRegExp(normalizedQuery)}\\b`, matchCase ? '' : 'i')
        : null

    return groups
      .filter((group) => {
        if (group.total < minOccurrences) return false
        if (reviewFilter === 'issues' && !hasActiveIssues(group)) return false
        if (reviewFilter === 'untranslated' && !group.hasUntranslated) return false
        if (reviewFilter === 'unverified' && !group.hasUnverified) return false
        if (trimmedQuery) {
          const matched = group.searchTexts.some((text) => {
            if (wholeWordRe) return wholeWordRe.test(text)
            const haystack = matchCase ? text : text.toLocaleLowerCase()
            return haystack.includes(normalizedQuery)
          })
          if (!matched) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortMode === 'variants') return b.variants.length - a.variants.length || b.total - a.total
        if (sortMode === 'recent') return b.latest - a.latest || b.total - a.total
        if (sortMode === 'impact') return b.total * b.variants.length - a.total * a.variants.length
        return b.total - a.total || b.variants.length - a.variants.length
      })
  }, [groups, query, matchCase, matchWholeWord, reviewFilter, sortMode, minOccurrences, hasActiveIssues])

  const totalPages = Math.max(1, Math.ceil(visibleGroups.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)

  useEffect(() => {
    setCurrentPage(1)
  }, [query, matchCase, matchWholeWord, reviewFilter, sortMode, minOccurrences, pageSize])

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const selectPageSize = useCallback((size: 25 | 50 | 100) => {
    setPageSize(size)
    setCurrentPage(1)
    try {
      window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(size))
    } catch {
      // ignore storage errors
    }
  }, [])

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage))
      setCurrentPage(clamped)
      parentRef.current?.scrollTo({ top: 0 })
    },
    [totalPages]
  )

  const pageGroups = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return visibleGroups.slice(start, start + pageSize)
  }, [visibleGroups, safePage, pageSize])

  const pageStart = visibleGroups.length === 0 ? 0 : (safePage - 1) * pageSize + 1
  const pageEnd = Math.min(safePage * pageSize, visibleGroups.length)

  const openEntry = useCallback(
    (entry: TranslationSessionEntry) => {
      window.sessionStorage.setItem('polyhedron:reveal-uid', entry.uid)
      window.dispatchEvent(new CustomEvent('polyhedron:reveal-translation', { detail: { uid: entry.uid } }))
      navigate('/translate')
    },
    [navigate]
  )

  const unifyGroupTo = useCallback(
    (group: ConsistencyGroup, targetValue: string) => {
      const nextValue = targetValue.trim()
      if (!nextValue) return

      const changes: Array<{ rowId: string; prevTarget: string }> = []
      for (const variant of group.variants) {
        for (const entry of variant.entries) {
          if (entry.target !== nextValue) {
            changes.push({ rowId: entry.rowId, prevTarget: entry.target })
          }
        }
      }

      if (changes.length === 0) {
        toast.info('All occurrences already use this translation.')
        return
      }

      for (const change of changes) {
        session.updateEntry(change.rowId, nextValue)
        session.markManual(change.rowId)
      }

      const preview = nextValue.length > 72 ? `${nextValue.slice(0, 72)}…` : nextValue
      toast.success(
        `Unified ${changes.length.toLocaleString()} ${changes.length === 1 ? 'occurrence' : 'occurrences'}`,
        {
          description: preview,
          duration: 6500,
          action: {
            label: 'Undo',
            onClick: () => {
              for (const change of changes) {
                session.updateEntry(change.rowId, change.prevTarget)
              }
              toast.info(
                `Restored ${changes.length.toLocaleString()} ${changes.length === 1 ? 'occurrence' : 'occurrences'}`
              )
            }
          }
        }
      )
    },
    [session]
  )

  const verifyVariant = useCallback(
    (variant: Variant) => {
      let updated = 0
      for (const entry of variant.entries) {
        if (entry.target.trim() && entry.reviewStatus !== 'verified') {
          session.setReviewStatus(entry.rowId, 'verified')
          updated += 1
        }
      }
      if (updated > 0) {
        toast.success(
          `Marked ${updated.toLocaleString()} ${updated === 1 ? 'occurrence' : 'occurrences'} as verified`
        )
      }
    },
    [session]
  )

  const dismissIssue = useCallback((id: string) => {
    setIgnoredIssues((current) => {
      const next = new Set(current)
      next.add(id)
      window.localStorage.setItem(IGNORED_STORAGE_KEY, JSON.stringify([...next]))
      return next
    })
  }, [])

  const resetIgnoredIssues = useCallback(() => {
    setIgnoredIssues(new Set())
    window.localStorage.removeItem(IGNORED_STORAGE_KEY)
    toast.info('Restored dismissed warnings.')
  }, [])

  if (session.phase !== 'loaded') {
    return <EmptySessionState title="Consistency" />
  }

  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'

  const filterTabs: Array<{ id: ReviewFilter; label: string; count: number; alert?: boolean }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'issues', label: 'Issues', count: counts.issues, alert: counts.issues > 0 },
    { id: 'untranslated', label: 'Untranslated', count: counts.untranslated },
    { id: 'unverified', label: 'Unverified', count: counts.unverified }
  ]

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)] text-[var(--poly-fg,#e8e9ef)]">
      {/* Row 1: Segmented filter tabs + Save status & Session progress */}
      <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] select-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--poly-border,#17171d)] px-5 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Consistency filter"
              className="inline-flex h-7.5 items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] p-[2px]"
            >
              {filterTabs.map((tab) => {
                const active = reviewFilter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setReviewFilter(tab.id)}
                    className={cn(
                      'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] transition-colors',
                      active
                        ? cn(
                            'bg-[var(--poly-surface-elevated,#24242a)] font-medium text-[var(--poly-fg,#f1f1f1)]',
                            isLight && 'shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          )
                        : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                    )}
                  >
                    {tab.alert && (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 shrink-0 rounded-full',
                          isLight ? 'bg-red-500' : 'bg-red-400'
                        )}
                      />
                    )}
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'font-mono text-[10.5px] tabular-nums',
                        active ? 'text-[var(--poly-fg-soft,#c8c9d4)]' : 'text-[#70727e]'
                      )}
                    >
                      {tab.count.toLocaleString()}
                    </span>
                  </button>
                )
              })}
            </div>

            {ignoredIssues.size > 0 && (
              <AppTooltip label="Restore all dismissed warnings" placement="bottom" focusable={false}>
                <button
                  type="button"
                  onClick={resetIgnoredIssues}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-2.5 text-[11px] font-medium text-[#8b8d98] transition-colors hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <RotateCcw size={11} />
                  <span>{ignoredIssues.size} dismissed</span>
                </button>
              </AppTooltip>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AppTooltip
              label={saving ? 'Saving…' : pendingSave ? 'Unsaved · Save' : 'Save now'}
              placement="bottom"
              focusable={false}
            >
              <button
                type="button"
                onClick={() => void session.saveNow()}
                disabled={saving}
                className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#83858f] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-[var(--poly-fg,#f1f1f1)] disabled:cursor-wait"
              >
                {saving ? (
                  <>
                    <Loader2 size={12} className="animate-spin text-[#bcbdc5]" />
                    <span>Saving…</span>
                  </>
                ) : pendingSave ? (
                  <>
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
                    />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Check size={12} strokeWidth={2.2} className="text-emerald-500" />
                    <span>Saved</span>
                  </>
                )}
              </button>
            </AppTooltip>
            <span className="h-4 w-px bg-[var(--poly-border,#22222a)]" aria-hidden="true" />
            <SessionProgressPill />
          </div>
        </div>

        {/* Row 2: Search + Min occurrences + Sort + live match count */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-2">
          <TextSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search source or translation…"
            matchCase={matchCase}
            onMatchCaseChange={setMatchCase}
            matchWholeWord={matchWholeWord}
            onMatchWholeWordChange={setMatchWholeWord}
            className="w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0"
          />
          <ThemedSelect
            value={String(minOccurrences)}
            onChange={(value) => setMinOccurrences(Number(value))}
            options={[
              { value: '2', label: '2+ occurrences' },
              { value: '5', label: '5+ occurrences' },
              { value: '10', label: '10+ occurrences' },
              { value: '20', label: '20+ occurrences' }
            ]}
            className="w-36 shrink-0"
            triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#f1f1f1)]"
          />
          <ThemedSelect
            value={sortMode}
            onChange={(value) => setSortMode(value as SortMode)}
            options={[
              { value: 'occurrences', label: 'Most occurrences' },
              { value: 'variants', label: 'Most variants' },
              { value: 'impact', label: 'Highest impact' },
              { value: 'recent', label: 'Recently changed' }
            ]}
            className="w-40 shrink-0"
            triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-[var(--poly-fg,#f1f1f1)]"
          />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums text-[#7c7e8a]">
              {visibleGroups.length === 0
                ? '0 groups'
                : `${pageStart.toLocaleString()}–${pageEnd.toLocaleString()} of ${visibleGroups.length.toLocaleString()}`}
            </span>
            <PageSizeMenuButton pageSize={pageSize} onSelect={selectPageSize} />
          </div>
        </div>
      </header>

      {/* Paginated Group List */}
      <div ref={parentRef} className="app-dock-scroll polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {visibleGroups.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <CheckCircle2 size={24} className="text-emerald-500/70" />
            <p className="text-[13.5px] font-medium text-[var(--poly-fg,#e8e9ef)]">
              {groups.length === 0
                ? 'All repeated strings are consistent'
                : 'No groups match the current filters'}
            </p>
            <p className="text-[12px] text-[#7c7e8a]">
              {groups.length === 0
                ? 'Every repeated source string in this project shares a single translation.'
                : 'Try adjusting your search query or switching back to All.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pageGroups.map((group) => (
              <ConsistencyGroupCard
                key={group.sourceKey}
                group={group}
                isLight={isLight}
                ignoredIssues={ignoredIssues}
                makeVariantId={makeVariantId}
                onUnify={unifyGroupTo}
                onVerify={verifyVariant}
                onOpenEntry={openEntry}
                onDismissIssue={dismissIssue}
              />
            ))}
          </div>
        )}
      </div>

      {/* Floating Pagination Footer — matches Translate */}
      {visibleGroups.length > pageSize && (
        <div className="translation-pagination-footer flex shrink-0 items-center justify-between gap-4">
          <div className="translation-pagination-controls relative flex items-center gap-2">
            <SeasonalSearchFrost frostOnly pillInset />
            <span className="translation-page-indicator relative z-20 font-mono text-[11px] tabular-nums text-neutral-400">
              {safePage} of {totalPages}
            </span>
            <ConsistencyMobilePageMenu
              safePage={safePage}
              totalPages={totalPages}
              pageSize={pageSize}
              onSelect={selectPageSize}
            />
            <div className="relative z-20 flex items-center gap-1">
              <button
                type="button"
                className="inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={safePage === 1}
                onClick={() => goToPage(1)}
                aria-label="First page"
              >
                <ChevronsLeft size={15} strokeWidth={1.65} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={safePage === 1}
                onClick={() => goToPage(safePage - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft size={15} strokeWidth={1.65} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={safePage === totalPages}
                onClick={() => goToPage(safePage + 1)}
                aria-label="Next page"
              >
                <ChevronRight size={15} strokeWidth={1.65} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={safePage === totalPages}
                onClick={() => goToPage(totalPages)}
                aria-label="Last page"
              >
                <ChevronsRight size={15} strokeWidth={1.65} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
