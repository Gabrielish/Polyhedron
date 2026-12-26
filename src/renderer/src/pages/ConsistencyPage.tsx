import {
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  ListChecks,
  Loader2,
  Lock,
  Square,
  TriangleAlert,
  WandSparkles,
  X
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useRetainedMemo } from '@/hooks/useRetainedMemo'
import { useLocation, useNavigate } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useTranslationSession, type TranslationSessionEntry } from '@/context/TranslationSession'
import { normalizeSearchText } from '@/utils/search'
import { getSpeakerForDialogue } from '@/utils/speakerMetadata'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SessionProgressPill } from '@/features/translate/components/TranslationStats'
import { TextSearchInput } from '@/components/shared/TextSearchInput'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { cn } from '@/lib/utils'

type ReviewFilter = 'all' | 'untranslated' | 'not-verified' | 'suspicious'
type SortMode = 'occurrences' | 'variants' | 'recent' | 'priority'
type Variant = {
  key: string
  value: string
  count: number
  entries: TranslationSessionEntry[]
  latest: number
}
type ConsistencyGroup = {
  source: string
  variants: Variant[]
  total: number
  latest: number
  category: string
  speaker: string | null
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
function normalizeSource(value: string): string {
  return normalizeFormatting(value)
}
function categoryFor(entry: TranslationSessionEntry): string {
  if (entry.matchType === 'mod-text' || entry.matchType === 'text') return 'Dictionary'
  if (entry.matchType === 'manual') return 'Manual'
  return entry.source.includes('<LSTag') ? 'Tagged' : 'Dialogue / text'
}
function countSentences(value: string): number {
  return Math.max(1, value.split(/[.!?]+/).filter(Boolean).length)
}
function hasStructuralMismatch(source: string, target: string): boolean {
  const sourceTags = (source.match(/<[^>]+>|\[[^\]]+\]|\{[^}]+\}/g) ?? []).length
  const targetTags = (target.match(/<[^>]+>|\[[^\]]+\]|\{[^}]+\}/g) ?? []).length
  return sourceTags !== targetTags || countSentences(source) !== countSentences(target)
}
function isSuspicious(group: ConsistencyGroup, variant: Variant): boolean {
  if (!variant.value) return false
  const sourceLength = Math.max(normalizeFormatting(group.source).length, 1)
  const targetLength = normalizeFormatting(variant.value).length
  const ratio = targetLength / sourceLength
  const minority = group.total >= 3 && variant.count <= Math.max(1, Math.floor(group.total * 0.25))
  return (
    ratio >= 3.2 ||
    ratio <= 0.25 ||
    hasStructuralMismatch(group.source, variant.value) ||
    (minority && ratio >= 2)
  )
}

export function ConsistencyPage(): React.JSX.Element {
  const session = useTranslationSession()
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
  const [minOccurrences, setMinOccurrences] = useState(1)
  const [expandedSource, setExpandedSource] = useState<string | null>(null)
  const [selectedVariants, setSelectedVariants] = useState<Set<string>>(new Set())
  const [pendingVariant, setPendingVariant] = useState<{ group: ConsistencyGroup; variant: Variant } | null>(null)
  const [ignoredIssues, setIgnoredIssues] = useState<Set<string>>(
    () =>
      new Set(
        JSON.parse(
          window.localStorage.getItem('polyhedron:consistency-ignored') ?? '[]'
        ) as string[]
      )
  )
  const [lockedVariants, setLockedVariants] = useState<Record<string, string>>(
    () =>
      JSON.parse(window.localStorage.getItem('polyhedron:consistency-preferred') ?? '{}') as Record<
        string,
        string
      >
  )
  const groups = useRetainedMemo<ConsistencyGroup[]>('consistency:groups', () => {
    const normalized = new Map<string, string>()
    const normalizeOnce = (value: string) => {
      let key = normalized.get(value)
      if (key === undefined) {
        key = normalizeFormatting(value)
        normalized.set(value, key)
      }
      return key
    }
    const grouped = new Map<
      string,
      {
        source: string
        variants: Map<string, Variant>
        total: number
        latest: number
        category: string
        speaker: string | null
      }
    >()
    for (const entry of activeEntries) {
      const source = entry.source.trim()
      if (!source) continue
      const key = normalizeOnce(source)
      const group = grouped.get(key) ?? {
        source,
        variants: new Map(),
        total: 0,
        latest: 0,
        category: categoryFor(entry),
        speaker: null
      }
      const value = entry.target.trim()
      const normalizedValue = normalizeOnce(value)
      const variantKey = normalizedValue || '__untranslated__'
      const existing = group.variants.get(variantKey)
      const changedAt = entry.history?.at(-1)?.changedAt ?? 0
      if (existing) {
        existing.count += 1
        existing.entries.push(entry)
        existing.latest = Math.max(existing.latest, changedAt)
      } else
        group.variants.set(variantKey, {
          key: variantKey,
          value,
          count: 1,
          entries: [entry],
          latest: changedAt
        })
      group.total += 1
      group.latest = Math.max(group.latest, changedAt)
      grouped.set(key, group)
    }
    return [...grouped.values()]
      .filter(
        (group) =>
          group.variants.size > 1 && [...group.variants.values()].some((variant) => variant.value)
      )
      .map((group) => ({
        ...group,
        speaker: getSpeakerForDialogue(group.source)?.name ?? null,
        variants: [...group.variants.values()].sort((a, b) => b.count - a.count)
      }))
      .sort((a, b) => b.total - a.total || a.source.localeCompare(b.source))
  }, [activeEntries])
  const visibleGroups = useMemo(
    () =>
      groups
        .filter((group) => {
          if (group.total < minOccurrences) return false
          if (query) {
            const source = matchCase ? group.source : group.source.toLocaleLowerCase()
            const search = matchCase ? query : query.toLocaleLowerCase()
            const matches = matchWholeWord
              ? new RegExp(`\\b${search.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\b`).test(
                  source
                )
              : source.includes(search)
            if (!matches) return false
          }
          if (reviewFilter === 'untranslated' && !group.variants.some((variant) => !variant.value))
            return false
          if (
            reviewFilter === 'not-verified' &&
            !group.variants.some((variant) =>
              variant.entries.some((entry) => entry.reviewStatus !== 'verified')
            )
          )
            return false
          if (
            reviewFilter === 'suspicious' &&
            !group.variants.some((variant) => isSuspicious(group, variant))
          )
            return false
          if (
            reviewFilter === 'suspicious' &&
            group.variants.every((variant) =>
              ignoredIssues.has(`${normalizeSource(group.source)}\u0000${variant.key}`)
            )
          )
            return false
          return true
        })
        .sort((a, b) =>
          sortMode === 'variants'
            ? b.variants.length - a.variants.length
            : sortMode === 'recent'
              ? b.latest - a.latest
              : sortMode === 'priority'
                ? b.total * b.variants.length - a.total * a.variants.length
                : b.total - a.total
        ),
    [groups, query, matchCase, matchWholeWord, reviewFilter, sortMode, minOccurrences, ignoredIssues]
  )
  const suspiciousCount = useRetainedMemo(
    'consistency:suspicious', () =>
      groups.reduce(
        (sum, group) =>
          sum + group.variants.filter((variant) => isSuspicious(group, variant)).length,
        0
      ),
    [groups]
  )
  const virtualizer = useVirtualizer({
    count: visibleGroups.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 126,
    gap: 10,
    overscan: 8
  })
  const openEntry = (entry: TranslationSessionEntry) => {
    if (entry.target.trim()) window.sessionStorage.setItem('polyhedron:reveal-search', entry.target)
    else window.sessionStorage.setItem('polyhedron:reveal-uid', entry.uid)
    navigate('/translate')
  }
  const applyVariant = (group: ConsistencyGroup, variant: Variant) => {
    setPendingVariant({ group, variant })
  }
  const confirmApplyVariant = () => {
    if (!pendingVariant) return
    const { group, variant } = pendingVariant
    setPendingVariant(null)
    for (const entry of group.variants.flatMap((item) => item.entries))
      if (entry.target !== variant.value) {
        session.updateEntry(entry.rowId, variant.value)
        session.markManual(entry.rowId)
      }
  }
  const verifyVariant = (variant: Variant) => {
    for (const entry of variant.entries)
      if (entry.target.trim()) session.setReviewStatus(entry.rowId, 'verified')
  }
  const variantId = (group: ConsistencyGroup, variant: Variant) =>
    `${normalizeSource(group.source)}\u0000${variant.key}`
  const toggleSelected = (id: string) =>
    setSelectedVariants((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const dismissIssue = (id: string) =>
    setIgnoredIssues((current) => {
      const next = new Set(current)
      next.add(id)
      window.localStorage.setItem('polyhedron:consistency-ignored', JSON.stringify([...next]))
      return next
    })
  const lockVariant = (group: ConsistencyGroup, variant: Variant) => {
    const id = normalizeSource(group.source)
    const next = { ...lockedVariants, [id]: variant.key }
    setLockedVariants(next)
    window.localStorage.setItem('polyhedron:consistency-preferred', JSON.stringify(next))
  }
  const bulkVerify = () => {
    for (const group of groups)
      for (const variant of group.variants)
        if (selectedVariants.has(variantId(group, variant))) verifyVariant(variant)
    setSelectedVariants(new Set())
  }
  const bulkApply = () => {
    for (const group of groups)
      for (const variant of group.variants)
        if (selectedVariants.has(variantId(group, variant))) applyVariant(group, variant)
    setSelectedVariants(new Set())
  }
  const bulkDismiss = () => {
    const next = new Set(ignoredIssues)
    for (const group of groups)
      for (const variant of group.variants)
        if (selectedVariants.has(variantId(group, variant))) next.add(variantId(group, variant))
    setIgnoredIssues(next)
    window.localStorage.setItem('polyhedron:consistency-ignored', JSON.stringify([...next]))
    setSelectedVariants(new Set())
  }
  if (session.phase !== 'loaded')
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div className="rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface,#111115)] px-8 py-7">
          <ListChecks className="mx-auto mb-3 text-[var(--poly-muted,#83858f)]" size={24} />
          <h1 className="mb-1.5 text-[15px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Consistency</h1>
          <p className="text-[13px] text-[var(--poly-muted,#83858f)]">Load a localization XML in Translate first.</p>
        </div>
      </div>
    )
  const saving = session.autoSaveStatus === 'saving'
  const pendingSave = !saving && session.autoSaveStatus === 'pending'
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--poly-bg,#070709)] text-[var(--poly-fg,#e8e9ef)]">
      <ConfirmDialog
        open={pendingVariant !== null}
        title="Apply translation variant"
        description={pendingVariant ? `Apply “${pendingVariant.variant.value}” to all ${pendingVariant.group.total} occurrences of this source?` : ''}
        confirmLabel="Apply"
        onConfirm={confirmApplyVariant}
        onClose={() => setPendingVariant(null)}
      />
      <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] px-5 py-2.5 select-none">
        <div className="flex flex-wrap items-center gap-2.5">
          <TextSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search repeated sources…"
            matchCase={matchCase}
            onMatchCaseChange={setMatchCase}
            matchWholeWord={matchWholeWord}
            onMatchWholeWordChange={setMatchWholeWord}
            className="w-[clamp(260px,30vw,440px)] min-w-[200px] max-w-full shrink-0"
          />
          <ThemedSelect
            value={reviewFilter}
            onChange={(value) => setReviewFilter(value as ReviewFilter)}
            options={[
              { value: 'all', label: 'All groups' },
              { value: 'untranslated', label: 'With untranslated' },
              { value: 'not-verified', label: 'Not verified' },
              { value: 'suspicious', label: 'Potential issues' }
            ]}
            className="w-40 shrink-0"
            triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
          />
          <ThemedSelect
            value={String(minOccurrences)}
            onChange={(value) => setMinOccurrences(Number(value))}
            options={[
              { value: '1', label: 'Min 1 occurrence' },
              { value: '2', label: 'Min 2 occurrences' },
              { value: '5', label: 'Min 5 occurrences' },
              { value: '10', label: 'Min 10 occurrences' },
              { value: '20', label: 'Min 20 occurrences' }
            ]}
            className="w-40 shrink-0"
            triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
          />
          <ThemedSelect
            value={sortMode}
            onChange={(value) => setSortMode(value as SortMode)}
            options={[
              { value: 'occurrences', label: 'Most occurrences' },
              { value: 'variants', label: 'Most variants' },
              { value: 'priority', label: 'Highest priority' },
              { value: 'recent', label: 'Recently changed' }
            ]}
            className="w-40 shrink-0"
            triggerClassName="!h-8 !rounded-full border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 text-[12px] font-medium text-[var(--poly-fg-soft,#d4d5df)] shadow-none hover:border-[var(--poly-border-strong,#32323b)] hover:text-white"
          />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="hidden items-center rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-[#8b8d98] xl:inline-flex">
              {visibleGroups.length.toLocaleString()} groups
            </span>
            {suspiciousCount > 0 && (
              <button
                type="button"
                onClick={() => setReviewFilter((current) => (current === 'suspicious' ? 'all' : 'suspicious'))}
                className={cn(
                  'translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium tabular-nums transition-colors',
                  reviewFilter === 'suspicious'
                    ? 'border-red-400/50 bg-red-500/18 text-red-200'
                    : 'border-red-400/25 bg-red-500/10 text-red-300 hover:border-red-400/45 hover:bg-red-500/15'
                )}
              >
                <TriangleAlert size={12} />
                {suspiciousCount.toLocaleString()}
              </button>
            )}
            <AppTooltip
              label={saving ? 'Saving…' : pendingSave ? 'Unsaved · Save' : 'Save now'}
              placement="bottom"
              focusable={false}
            >
              <button
                type="button"
                onClick={() => void session.saveNow()}
                disabled={saving}
                className="translate-row-ghost-btn flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#83858f] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white disabled:cursor-wait"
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
                    <Check size={12} strokeWidth={2.2} className="text-emerald-400/85" />
                    <span>Saved</span>
                  </>
                )}
              </button>
            </AppTooltip>
            <span className="h-4 w-px bg-[var(--poly-border,#22222a)]" aria-hidden="true" />
            <SessionProgressPill />
          </div>
        </div>
      </header>
      {selectedVariants.size > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] px-5 py-2">
          <button
            type="button"
            onClick={() => setSelectedVariants(new Set())}
            title="Clear selection"
            className="translate-row-ghost-btn -ml-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#22222a)] hover:text-white"
          >
            <X size={14} strokeWidth={1.85} />
          </button>
          <span className="inline-flex h-7.5 items-center gap-2 rounded-full border border-[var(--poly-border-strong,#282832)] bg-[var(--poly-surface,#131318)] px-3 text-[11.5px] font-medium tabular-nums text-[var(--poly-fg,#f1f1f1)]">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
            />
            {selectedVariants.size.toLocaleString()} selected
          </span>
          <button
            type="button"
            onClick={bulkVerify}
            className="translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 text-[11.5px] font-medium text-emerald-300 transition-colors hover:border-emerald-400/50 hover:bg-emerald-500/18"
          >
            <CheckCircle2 size={12.5} />
            Verify selected
          </button>
          <button
            type="button"
            onClick={bulkApply}
            className="translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#30303c)] bg-[var(--poly-surface,#131318)] px-3 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#1d1d24)]"
          >
            <WandSparkles size={12.5} />
            Apply selected
          </button>
          <button
            type="button"
            onClick={bulkDismiss}
            className="translate-batch-pill inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#222229)] bg-transparent px-3 text-[11.5px] font-medium text-[#9a9ca8] transition-colors hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
          >
            Ignore selected
          </button>
        </div>
      )}
      <div ref={parentRef} className="app-dock-scroll polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {visibleGroups.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-[#6d6f7b]">
            No inconsistent repeated translations found.
          </div>
        ) : (
          <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const group = visibleGroups[item.index]
              const lockedKey = lockedVariants[normalizeSource(group.source)]
              const suggested =
                (lockedKey
                  ? group.variants.find((variant) => variant.key === lockedKey)
                  : group.variants.find((variant) =>
                      variant.entries.some((entry) => entry.reviewStatus === 'verified')
                    )) ?? group.variants[0]
              const expanded = expandedSource === normalizeSource(group.source)
              return (
                <article
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  key={`${group.source}:${item.index}`}
                  className="absolute left-0 w-full rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4 transition-colors hover:border-[var(--poly-border-strong,#2b2b34)]"
                  style={{ transform: `translateY(${item.start}px)` }}
                >
                  <div className="mb-3 flex flex-wrap items-start gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="translation-source-text whitespace-pre-wrap break-words text-[13.5px] leading-[1.6] text-[var(--poly-fg,#e8e9ef)]">
                        {group.source}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#7c7e8a]">
                        <span className="font-mono tabular-nums text-[#9a9ca8]">
                          {group.total}×
                        </span>
                        <span>·</span>
                        <span>{group.variants.length} variants</span>
                        <span>·</span>
                        <span>{group.category}</span>
                        {group.speaker && (
                          <span className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#272730)] bg-[var(--poly-surface-deep,#0c0c10)] px-2 py-0.5 text-[10px] font-medium text-[var(--poly-fg-soft,#d2d3dc)]">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: 'var(--poly-accent, #60a5fa)' }}
                            />
                            {group.speaker}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSource(expanded ? null : normalizeSource(group.source))
                        }
                        title="Show context"
                        className={cn(
                          'translate-batch-pill inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors',
                          expanded
                            ? 'border-[var(--poly-border-strong,#353542)] bg-[var(--poly-surface-elevated,#23232c)] text-white'
                            : 'border-[var(--poly-border,#222229)] bg-[var(--poly-surface-deep,#0c0c10)] text-[#9a9ca8] hover:border-[var(--poly-border-strong,#343440)] hover:text-white'
                        )}
                      >
                        <Eye size={12} /> Context
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVariant(group, suggested)}
                        title="Apply suggested translation to all occurrences"
                        className="translate-batch-pill inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2e2e3a)] bg-[var(--poly-surface-elevated,#1b1b22)] px-3 text-[11px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-hover,#25252f)] hover:text-white"
                      >
                        <WandSparkles size={12} className="text-[var(--poly-accent)]" /> Apply suggested
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="polyhedron-scroll mb-3 max-h-40 space-y-0.5 overflow-y-auto rounded-xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface-deep,#0b0b0f)] p-2">
                      {group.variants
                        .flatMap((variant) => variant.entries)
                        .map((entry) => (
                          <button
                            key={entry.rowId}
                            type="button"
                            onClick={() => openEntry(entry)}
                            className="translate-row-ghost-btn block w-full cursor-pointer truncate rounded-lg px-2 py-1 text-left text-[11.5px] text-[#9a9ca8] transition-colors hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
                          >
                            <span className="font-mono text-[10.5px] text-[#5e606c]">{entry.uid.slice(-8)} · </span>
                            {entry.target || 'Untranslated'}
                          </button>
                        ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {group.variants.map((variant, index) => {
                      const suspicious = isSuspicious(group, variant)
                      const id = variantId(group, variant)
                      const ignored = ignoredIssues.has(id)
                      const locked = lockedVariants[normalizeSource(group.source)] === variant.key
                      const isSelectedVariant = selectedVariants.has(id)
                      return (
                        <div
                          key={variant.key}
                          className={cn(
                            'inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pr-1 pl-1 transition-colors',
                            ignored && 'opacity-45',
                            suspicious
                              ? 'border-red-400/35 bg-red-500/[0.08]'
                              : index === 0
                                ? 'border-[var(--poly-border-strong,#2d2d38)] bg-[var(--poly-surface-deep,#0c0c10)]'
                                : variant.value
                                  ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)]'
                                  : 'border-dashed border-[var(--poly-border,#24242c)] bg-transparent'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSelected(id)}
                            title="Select variant"
                            className={cn(
                              'translate-status-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors',
                              isSelectedVariant
                                ? 'bg-[var(--poly-surface-elevated,#25252f)] text-[var(--poly-accent)]'
                                : 'text-[#62646f] hover:bg-white/[0.06] hover:text-white'
                            )}
                          >
                            {isSelectedVariant ? <Check size={12} strokeWidth={2.3} /> : <Square size={11.5} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEntry(variant.entries[0])}
                            className={cn(
                              'translate-gender-btn inline-flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-full px-1.5 py-0.5 text-left text-[12px] transition-colors',
                              suspicious
                                ? 'text-red-200 hover:text-white'
                                : variant.value
                                  ? 'text-[var(--poly-fg,#e8e9ef)] hover:text-white'
                                  : 'italic text-[#7c7e8a] hover:text-neutral-200'
                            )}
                            title={
                              suspicious
                                ? 'Potential translation issue — open in Translate'
                                : 'Open in Translate'
                            }
                          >
                            <span className="max-w-[min(54vw,480px)] truncate">
                              {variant.value || 'Untranslated'}
                            </span>
                            <span className="h-1 w-9 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: `${Math.max(10, Math.round((variant.count / group.total) * 100))}%`,
                                  backgroundColor: suspicious
                                    ? '#f87171'
                                    : index === 0
                                      ? 'var(--poly-accent, #2F71E3)'
                                      : '#34d399'
                                }}
                              />
                            </span>
                            <span className="font-mono text-[10.5px] tabular-nums text-[#838592]">
                              ×{variant.count}
                            </span>
                            {suspicious && <TriangleAlert size={11.5} className="shrink-0 text-red-400" />}
                            <ExternalLink size={10.5} className="shrink-0 opacity-45" />
                          </button>
                          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--poly-border,#22222a)]" aria-hidden="true" />
                          {variant.value && (
                            <button
                              type="button"
                              onClick={() => verifyVariant(variant)}
                              title="Mark all occurrences as verified"
                              className="translate-status-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6f717c] transition-colors hover:bg-emerald-500/15 hover:text-emerald-400"
                            >
                              <CheckCircle2 size={12.5} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => lockVariant(group, variant)}
                            title="Lock preferred translation"
                            className={cn(
                              'translate-status-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors',
                              locked
                                ? 'bg-[var(--poly-surface-elevated,#25252f)] text-[var(--poly-accent)]'
                                : 'text-[#6f717c] hover:bg-white/[0.08] hover:text-white'
                            )}
                          >
                            <Lock size={11.5} />
                          </button>
                          {suspicious && (
                            <button
                              type="button"
                              onClick={() => dismissIssue(id)}
                              title="Ignore this warning"
                              className="translate-status-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6f717c] transition-colors hover:bg-white/[0.08] hover:text-white"
                            >
                              <X size={11.5} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
