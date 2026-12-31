import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowUpDown, BookText, Check, Pencil, Plus, Search, Trash2, Undo2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { useTranslationSession } from '@/context/TranslationSession'
import { useSessionStructure } from '@/hooks/useSessionStructure'
import type { TermGlossaryEntry } from '@/utils/termGlossary'
import { normalizeSearchText } from '@/utils/search'
import { getDiacriticsProfile, LanguageDiacritics } from './RomanianDiacritics'

interface TermGlossaryModalProps {
  open: boolean
  sourceLang: string
  targetLang: string
  entries: TermGlossaryEntry[]
  onChange: (entries: TermGlossaryEntry[]) => void
  onClose: () => void
}

interface IndexedGlossaryEntry {
  entry: TermGlossaryEntry
  normSource: string
  normTranslation: string
  orderIndex: number
  createdAt: number
}

type GlossarySortMode = 'alpha-asc' | 'alpha-desc' | 'newest' | 'oldest' | 'most-used'

const GLOSSARY_SORT_STORAGE_KEY = 'polyhedron.term-glossary.sort'
const GLOSSARY_SORT_OPTIONS: Array<{ id: GlossarySortMode; label: string }> = [
  { id: 'alpha-asc', label: 'A → Z' },
  { id: 'alpha-desc', label: 'Z → A' },
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'most-used', label: 'Most used' }
]

function extractCreatedAt(entry: TermGlossaryEntry, fallbackIndex: number): number {
  if (typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)) {
    return entry.createdAt
  }
  const match = /^(\d{13})-/.exec(entry.id)
  if (match) {
    const parsed = Number(match[1])
    if (Number.isFinite(parsed)) return parsed
  }
  return fallbackIndex
}

function readGlossarySort(): GlossarySortMode {
  try {
    const raw = window.localStorage.getItem(GLOSSARY_SORT_STORAGE_KEY)
    if (raw === 'alpha-asc' || raw === 'alpha-desc' || raw === 'newest' || raw === 'oldest' || raw === 'most-used') {
      return raw
    }
  } catch {
    // Ignore storage errors
  }
  return 'alpha-asc'
}

const COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' })

// Persistent module-level cache & warm worker so reopening Glossary or adding
// a single term never re-transfers the 231k-string corpus or recounts 3.5k terms.
let sharedWorker: Worker | null = null
let initializedCorpusKey = ''
let cachedCorpusKey = ''
let cachedCountsBySource = new Map<string, number>()
let nextRequestId = 1

function getCounterWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./termGlossaryCounter.worker.ts', import.meta.url), {
      type: 'module'
    })
  }
  return sharedWorker
}

export function TermGlossaryModal(props: TermGlossaryModalProps): React.JSX.Element | null {
  if (!props.open) return null
  return <TermGlossaryModalContent {...props} />
}

const GlossarySortMenu = memo(function GlossarySortMenu({
  sortMode,
  onSelect
}: {
  sortMode: GlossarySortMode
  onSelect: (mode: GlossarySortMode) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open])

  return (
    <div ref={menuRef} className="relative shrink-0">
      <AppTooltip
        label={`Sort: ${GLOSSARY_SORT_OPTIONS.find((o) => o.id === sortMode)?.label ?? 'A → Z'}`}
        placement="bottom"
        focusable={false}
        disabled={open}
      >
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Sort glossary"
          className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-colors ${
            open || sortMode !== 'alpha-asc'
              ? 'border-[var(--poly-border-strong,#343440)] bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#ffffff)]'
              : 'border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] text-[#8b8d98] hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]'
          }`}
        >
          <ArrowUpDown size={14.5} strokeWidth={1.75} />
        </button>
      </AppTooltip>
      {open && (
        <div
          role="menu"
          className="poly-dropdown-menu poly-dropdown-in origin-top-right absolute right-0 top-[calc(100%+6px)] z-30 min-w-[156px] rounded-[14px] border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
        >
          {GLOSSARY_SORT_OPTIONS.map((option) => {
            const active = sortMode === option.id
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setOpen(false)
                  onSelect(option.id)
                }}
                className={`flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[12.5px] transition-colors ${
                  active
                    ? 'bg-[var(--poly-surface-elevated,#23232b)] font-medium text-[var(--poly-fg,#ffffff)]'
                    : 'text-[var(--poly-fg,#e5e6ec)] hover:bg-[var(--poly-surface-hover,#1d1d24)]'
                }`}
              >
                <span>{option.label}</span>
                {active && <Check size={13} className="shrink-0 text-[var(--poly-fg,#f1f1f1)]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
})

function TermGlossaryModalContent({
  sourceLang,
  targetLang,
  entries,
  onChange,
  onClose
}: TermGlossaryModalProps): React.JSX.Element {
  const navigate = useNavigate()
  const session = useTranslationSession()
  const sourceEntries = useSessionStructure(session.entries)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editSource, setEditSource] = useState('')
  const [editTranslation, setEditTranslation] = useState('')
  const [search, setSearch] = useState('')
  const [quickTranslation, setQuickTranslation] = useState('')
  const [duplicateMessage, setDuplicateMessage] = useState('')
  const [showDiacritics, setShowDiacritics] = useState(false)
  const [sortMode, setSortMode] = useState<GlossarySortMode>(readGlossarySort)
  const [countsVersion, setCountsVersion] = useState(0)
  const [countingPending, setCountingPending] = useState(false)
  const listScrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const quickTranslationRef = useRef<HTMLInputElement>(null)
  const editSourceRef = useRef<HTMLInputElement>(null)
  const editTranslationRef = useRef<HTMLInputElement>(null)
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const diacriticsProfile = getDiacriticsProfile(targetLang)

  const insertDiacriticAtCursor = (character: string): boolean => {
    const active = document.activeElement
    const targets: Array<{
      el: HTMLInputElement | null
      value: string
      setter: (next: string) => void
    }> = [
      { el: editTranslationRef.current, value: editTranslation, setter: setEditTranslation },
      { el: editSourceRef.current, value: editSource, setter: setEditSource },
      { el: quickTranslationRef.current, value: quickTranslation, setter: setQuickTranslation },
      { el: searchInputRef.current, value: search, setter: setSearch }
    ]
    const match = targets.find((t) => t.el && t.el === active)
    if (!match?.el) return false
    const start = match.el.selectionStart ?? match.value.length
    const end = match.el.selectionEnd ?? start
    const next = `${match.value.slice(0, start)}${character}${match.value.slice(end)}`
    match.setter(next)
    window.requestAnimationFrame(() => {
      match.el?.focus()
      match.el?.setSelectionRange(start + character.length, start + character.length)
    })
    return true
  }

  const corpusKey = `${session.storedPath ?? session.inputPath ?? session.modName}|${session.sourceLang}|${session.targetLang}|${sourceEntries.length}`

  const selectSortMode = useCallback((next: GlossarySortMode) => {
    setSortMode(next)
    try {
      window.localStorage.setItem(GLOSSARY_SORT_STORAGE_KEY, next)
    } catch {
      // Ignore storage errors
    }
    listScrollRef.current?.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (editingId) {
          setEditingId(null)
          setEditSource('')
          setEditTranslation('')
          setDuplicateMessage('')
          return
        }
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editingId, onClose])

  const sortCountsVersion = sortMode === 'most-used' ? countsVersion : 0

  // Pre-normalize once when `entries` changes, and sort cleanly by the active sort mode.
  const { indexedEntries, duplicateByNormSource } = useMemo(() => {
    const indexed: IndexedGlossaryEntry[] = entries.map((entry, index) => ({
      entry,
      normSource: normalizeSearchText(entry.source.trim()),
      normTranslation: normalizeSearchText(entry.translation.trim()),
      orderIndex: index,
      createdAt: extractCreatedAt(entry, index)
    }))
    indexed.sort((a, b) => {
      if (sortMode === 'alpha-desc') {
        return COLLATOR.compare(b.entry.source, a.entry.source)
      }
      if (sortMode === 'newest') {
        if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
        return b.orderIndex - a.orderIndex
      }
      if (sortMode === 'oldest') {
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
        return a.orderIndex - b.orderIndex
      }
      if (sortMode === 'most-used') {
        const countA = cachedCountsBySource.get(a.entry.source.trim().toLocaleLowerCase()) ?? -1
        const countB = cachedCountsBySource.get(b.entry.source.trim().toLocaleLowerCase()) ?? -1
        if (countB !== countA) return countB - countA
        return COLLATOR.compare(a.entry.source, b.entry.source)
      }
      return COLLATOR.compare(a.entry.source, b.entry.source)
    })
    const byNorm = new Map<string, TermGlossaryEntry>()
    for (const item of indexed) {
      if (item.normSource && !byNorm.has(item.normSource)) {
        byNorm.set(item.normSource, item.entry)
      }
    }
    return { indexedEntries: indexed, duplicateByNormSource: byNorm }
  }, [entries, sortMode, sortCountsVersion])

  // Fast O(N) substring filter over pre-normalized strings (<0.3ms for 4,200 items).
  const filteredEntries = useMemo(() => {
    const query = normalizeSearchText(search.trim())
    if (!query) return indexedEntries
    return indexedEntries.filter(
      (item) => item.normSource.includes(query) || item.normTranslation.includes(query)
    )
  }, [search, indexedEntries])

  // Virtualizer: only mounts ~15 visible rows instead of 3,557 DOM nodes!
  const virtualizer = useVirtualizer({
    count: filteredEntries.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 42,
    getItemKey: (index) => filteredEntries[index]!.entry.id,
    overscan: 8
  })

  // Incremental off-thread occurrence counting, prioritizing visible/filtered terms first.
  useEffect(() => {
    if (sourceEntries.length === 0 || entries.length === 0) {
      setCountingPending(false)
      return
    }

    if (cachedCorpusKey !== corpusKey) {
      cachedCorpusKey = corpusKey
      cachedCountsBySource = new Map<string, number>()
    }

    const missingTerms: Array<{ id: string; source: string }> = []
    const seenSources = new Set<string>()
    const enqueue = (entry: TermGlossaryEntry) => {
      const key = entry.source.trim().toLocaleLowerCase()
      if (!key || seenSources.has(key) || cachedCountsBySource.has(key)) return
      seenSources.add(key)
      missingTerms.push({ id: key, source: entry.source })
    }
    // Prioritize currently filtered/visible entries first so visible badges populate in <20ms.
    for (const item of filteredEntries) enqueue(item.entry)
    for (const item of indexedEntries) enqueue(item.entry)

    if (missingTerms.length === 0) {
      setCountingPending(false)
      return
    }

    let cancelled = false
    setCountingPending(true)

    const timer = window.setTimeout(() => {
      if (cancelled) return
      const worker = getCounterWorker()
      if (initializedCorpusKey !== corpusKey) {
        const joined = sourceEntries.map((entry) => entry.source).join('\u0000')
        worker.postMessage({ type: 'init', corpusKey, corpus: joined })
        initializedCorpusKey = corpusKey
      }

      const requestId = nextRequestId++
      const handleMessage = (
        event: MessageEvent<{ requestId: number; counts: Record<string, number>; done: boolean }>
      ) => {
        if (event.data.requestId !== requestId) return
        for (const [termKey, count] of Object.entries(event.data.counts)) {
          cachedCountsBySource.set(termKey, count)
        }
        if (!cancelled) {
          setCountsVersion((v) => v + 1)
          if (event.data.done) setCountingPending(false)
        }
        if (event.data.done) {
          worker.removeEventListener('message', handleMessage)
        }
      }

      worker.addEventListener('message', handleMessage)
      worker.postMessage({
        type: 'count',
        requestId,
        corpusKey,
        terms: missingTerms
      })
    }, 24)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [corpusKey, entries.length, filteredEntries, indexedEntries, sourceEntries])

  const cancelEdit = () => {
    setEditingId(null)
    setEditSource('')
    setEditTranslation('')
    setDuplicateMessage('')
  }

  const trimmedSearch = search.trim()
  const normalizedSearch = normalizeSearchText(trimmedSearch)

  const exactDuplicate = normalizedSearch
    ? duplicateByNormSource.get(normalizedSearch)
    : undefined

  // Show inline Quick-Add strip whenever user typed a term in Search that does not exist yet.
  const showQuickAdd = Boolean(trimmedSearch) && !exactDuplicate

  const saveEdit = () => {
    if (!editingId) return
    const cleanSource = editSource.trim()
    const cleanTranslation = editTranslation.trim()
    if (!cleanSource || !cleanTranslation) return

    const dup = duplicateByNormSource.get(normalizeSearchText(cleanSource))
    if (dup && dup.id !== editingId) {
      setDuplicateMessage(`“${dup.source}” already exists in the glossary.`)
      return
    }
    setDuplicateMessage('')
    onChange(
      entries.map((entry) =>
        entry.id === editingId
          ? { ...entry, source: cleanSource, translation: cleanTranslation }
          : entry
      )
    )
    cancelEdit()
  }

  const submitQuickAdd = () => {
    const cleanSource = trimmedSearch
    const cleanTranslation = quickTranslation.trim()
    if (!cleanSource || !cleanTranslation) return
    if (duplicateByNormSource.get(normalizeSearchText(cleanSource))) return

    const now = Date.now()
    onChange([
      ...entries,
      {
        id: `${now}-${Math.random().toString(36).slice(2)}`,
        source: cleanSource,
        translation: cleanTranslation,
        createdAt: now
      }
    ])
    setQuickTranslation('')
    setSearch('')
    window.requestAnimationFrame(() => searchInputRef.current?.focus())
  }

  const deleteEntry = (entry: TermGlossaryEntry) => {
    const previousIndex = entriesRef.current.findIndex((item) => item.id === entry.id)
    if (previousIndex === -1) return
    onChange(entriesRef.current.filter((item) => item.id !== entry.id))
    toast(`Removed “${entry.source}”`, {
      position: 'bottom-right',
      icon: <Trash2 size={15} className="text-rose-400" />,
      action: {
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Undo2 size={12.5} strokeWidth={2} />
            <span>Undo</span>
          </span>
        ),
        onClick: () => {
          const current = entriesRef.current
          if (current.some((item) => item.id === entry.id)) return
          const restored = [...current]
          restored.splice(Math.min(previousIndex, restored.length), 0, entry)
          onChange(restored)
        }
      }
    })
  }

  const startEdit = (entry: TermGlossaryEntry) => {
    setEditingId(entry.id)
    setEditSource(entry.source)
    setEditTranslation(entry.translation)
    setDuplicateMessage('')
    window.requestAnimationFrame(() => {
      editTranslationRef.current?.focus()
      editTranslationRef.current?.select()
    })
  }

  const searchSourceInTranslate = (term: string) => {
    const request = { query: term, wholeWord: true, searchField: 'source' as const }
    window.sessionStorage.setItem('polyhedron:reveal-search', term)
    window.sessionStorage.setItem('polyhedron:reveal-search-options', JSON.stringify(request))
    onClose()
    navigate('/translate')
    window.requestAnimationFrame(() => {
      window.dispatchEvent(
        new CustomEvent('polyhedron:reveal-search-with-options', { detail: request })
      )
    })
  }

  void countsVersion

  return createPortal(
    <div
      className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/68 px-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="term-glossary-title"
        className="app-modal-panel flex h-[min(720px,88vh)] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-bg,#09090c)] shadow-[0_28px_80px_rgba(0,0,0,0.8)]"
      >
        {/* Clean header matching Project History */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {diacriticsProfile ? (
              <AppTooltip
                label={`${diacriticsProfile.language} diacritics`}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowDiacritics((visible) => !visible)}
                  aria-expanded={showDiacritics}
                  aria-label={`${diacriticsProfile.language} diacritics`}
                  className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    showDiacritics
                      ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#ffffff)]'
                      : 'text-[#9a9ba6] hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]'
                  }`}
                >
                  <BookText size={16} strokeWidth={1.75} />
                </button>
              </AppTooltip>
            ) : (
              <BookText size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            )}

            <h2
              id="term-glossary-title"
              className="app-modal-title truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]"
            >
              Glossary
            </h2>

            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8b8d98]">
              {search.trim() && filteredEntries.length !== entries.length
                ? `${filteredEntries.length.toLocaleString()} of ${entries.length.toLocaleString()} terms`
                : `${entries.length.toLocaleString()} ${entries.length === 1 ? 'term' : 'terms'}`}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
            aria-label="Close"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </div>

        {diacriticsProfile && showDiacritics && (
          <div className="flex shrink-0 items-center justify-center border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0c0c10)]/60 px-5 py-2">
            <LanguageDiacritics targetLang={targetLang} onInsert={insertDiacriticAtCursor} />
          </div>
        )}

        {/* Spotlight-style Search + Sort + contextual Quick-Add */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 space-y-2.5 px-5 pt-3.5 pb-3">
            <div className="flex items-center gap-2">
              <div className="relative flex h-9 min-w-0 flex-1 items-center overflow-hidden rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
                <SeasonalSearchFrost frostOnly />
                <Search className="relative z-20 mr-2.5 shrink-0 text-[#7c7d85]" size={14.5} />
                <input
                  ref={searchInputRef}
                  autoFocus
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    if (!event.target.value.trim()) setQuickTranslation('')
                    listScrollRef.current?.scrollTo({ top: 0 })
                  }}
                  onKeyDown={(event) => {
                    if ((event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey)) && showQuickAdd) {
                      event.preventDefault()
                      quickTranslationRef.current?.focus()
                    }
                  }}
                  placeholder="Search or type a new term…"
                  aria-label="Search glossary"
                  className="relative z-20 min-w-0 flex-1 !border-0 !bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none"
                />
                {search && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setSearch('')
                      setQuickTranslation('')
                    }}
                    aria-label="Clear search"
                    className="relative z-20 ml-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#7c7d85] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
                  >
                    <X size={12.5} />
                  </button>
                )}
              </div>

              <GlossarySortMenu sortMode={sortMode} onSelect={selectSortMode} />
            </div>

            {showQuickAdd && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--poly-border,#22222b)] bg-[var(--poly-surface,#121216)]/90 px-3 py-2">
                <div className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
                  <Plus size={13} className="shrink-0 text-[#7c7d85]" />
                  <span className="max-w-[190px] truncate font-medium text-[var(--poly-fg,#f1f1f1)]">
                    {trimmedSearch}
                  </span>
                  <span className="text-[#5f616b]">→</span>
                </div>
                <input
                  ref={quickTranslationRef}
                  value={quickTranslation}
                  onChange={(event) => setQuickTranslation(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      submitQuickAdd()
                    } else if (event.key === 'Tab' && event.shiftKey) {
                      event.preventDefault()
                      searchInputRef.current?.focus()
                    }
                  }}
                  placeholder={`${targetLang.toUpperCase()} translation…`}
                  aria-label={`Add ${targetLang.toUpperCase()} translation for ${trimmedSearch}`}
                  className="h-7.5 min-w-[140px] flex-1 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface-deep,#0c0c10)] px-3 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
                />
                <button
                  type="button"
                  onClick={submitQuickAdd}
                  disabled={!quickTranslation.trim()}
                  className="inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface-elevated,#1d1d24)] px-3 text-[12px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[#282832] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={12.5} />
                  Add
                </button>
              </div>
            )}
          </div>

          <div ref={listScrollRef} className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {filteredEntries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--poly-border,#24242c)] px-4 py-10 text-center text-[13px] text-[#83858f]">
                {trimmedSearch
                  ? `“${trimmedSearch}” isn't in your glossary yet — add its ${targetLang.toUpperCase()} translation above.`
                  : 'No terms yet. Start typing above to add your first preferred translation.'}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0b0b0e)]">
                <div
                  className="relative w-full"
                  style={{ height: virtualizer.getTotalSize() }}
                >
                  {virtualizer.getVirtualItems().map((virtualRow) => {
                    const { entry } = filteredEntries[virtualRow.index]!
                    const isEditing = editingId === entry.id
                    const isExactDuplicate = exactDuplicate?.id === entry.id
                    const countKey = entry.source.trim().toLocaleLowerCase()
                    const cachedCount =
                      cachedCorpusKey === corpusKey ? cachedCountsBySource.get(countKey) : undefined

                    return (
                      <div
                        key={virtualRow.key}
                        ref={virtualizer.measureElement}
                        data-index={virtualRow.index}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualRow.start}px)`
                        }}
                        onDoubleClick={() => {
                          if (!isEditing) startEdit(entry)
                        }}
                        className={`group border-b border-[var(--poly-border,#15151a)] px-4 py-2.5 transition-colors last:border-b-0 ${
                          isEditing
                            ? 'bg-[var(--poly-surface,#141419)]'
                            : 'hover:bg-[var(--poly-surface,#141419)]'
                        } ${isExactDuplicate && !isEditing ? 'bg-emerald-500/[0.06]' : ''}`}
                      >
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <input
                                ref={editSourceRef}
                                value={editSource}
                                onChange={(event) => {
                                  setEditSource(event.target.value)
                                  setDuplicateMessage('')
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    saveEdit()
                                  } else if (event.key === 'Escape') {
                                    event.preventDefault()
                                    event.stopPropagation()
                                    cancelEdit()
                                  }
                                }}
                                placeholder={`${sourceLang.toUpperCase()} term…`}
                                aria-label="Edit source term"
                                className="h-8 min-w-0 flex-1 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface-deep,#0c0c10)] px-3 text-[13px] font-medium text-[var(--poly-fg,#f1f1f1)] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
                              />
                              <span className="shrink-0 text-[#656772]">→</span>
                              <input
                                ref={editTranslationRef}
                                value={editTranslation}
                                onChange={(event) => {
                                  setEditTranslation(event.target.value)
                                  setDuplicateMessage('')
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    saveEdit()
                                  } else if (event.key === 'Escape') {
                                    event.preventDefault()
                                    event.stopPropagation()
                                    cancelEdit()
                                  }
                                }}
                                placeholder={`${targetLang.toUpperCase()} translation…`}
                                aria-label="Edit translation"
                                className="h-8 min-w-0 flex-1 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface-deep,#0c0c10)] px-3 text-[13px] text-[var(--poly-fg,#f1f1f1)] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
                              />
                              <div className="flex shrink-0 items-center gap-1">
                                <AppTooltip label="Save (Enter)" placement="top" focusable={false}>
                                  <button
                                    type="button"
                                    onClick={saveEdit}
                                    disabled={!editSource.trim() || !editTranslation.trim()}
                                    aria-label="Save changes"
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23232b)] text-[var(--poly-fg,#ffffff)] transition-colors hover:bg-[var(--poly-surface-hover,#2c2d38)] disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <Check size={13.5} strokeWidth={2} />
                                  </button>
                                </AppTooltip>
                                <AppTooltip label="Cancel (Esc)" placement="top" focusable={false}>
                                  <button
                                    type="button"
                                    onClick={cancelEdit}
                                    aria-label="Cancel editing"
                                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
                                  >
                                    <X size={13.5} strokeWidth={2} />
                                  </button>
                                </AppTooltip>
                              </div>
                            </div>
                            {duplicateMessage && (
                              <p role="alert" className="px-2 text-[11.5px] font-medium text-red-400">
                                {duplicateMessage}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5">
                            <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
                              <span className="font-medium text-[var(--poly-fg,#f1f1f1)]">{entry.source}</span>
                              <span className="mx-2 text-[#4e505a]">→</span>
                              <span style={{ color: 'var(--poly-accent, #93c5fd)' }}>{entry.translation}</span>
                              {isExactDuplicate && (
                                <span className="glossary-in-pill ml-2 inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-300">
                                  In glossary
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <AppTooltip label="Edit" placement="top" focusable={false}>
                                <button
                                  type="button"
                                  onClick={() => startEdit(entry)}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-hover,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
                                  aria-label={`Edit ${entry.source}`}
                                >
                                  <Pencil size={13} />
                                </button>
                              </AppTooltip>
                              <AppTooltip label="Delete" placement="top" focusable={false}>
                                <button
                                  type="button"
                                  onClick={() => deleteEntry(entry)}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-red-500/12 hover:text-red-400"
                                  aria-label={`Delete ${entry.source}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </AppTooltip>
                            </div>

                            {sourceEntries.length > 0 && (
                              <AppTooltip label="Reveal matches in Translate" placement="top" focusable={false}>
                                <button
                                  type="button"
                                  onClick={() => searchSourceInTranslate(entry.source)}
                                  aria-label={`Search Source for “${entry.source}” as a whole word`}
                                  className="min-w-[34px] shrink-0 cursor-pointer rounded-full border border-transparent bg-[var(--poly-surface,#141418)] px-2 py-0.5 text-center font-mono text-[11px] tabular-nums text-[#7c7d85] transition-colors hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-hover,#1d1d24)] hover:text-[var(--poly-fg,#ffffff)]"
                                >
                                  {cachedCount !== undefined ? cachedCount.toLocaleString() : countingPending ? '…' : 0}
                                </button>
                              </AppTooltip>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
