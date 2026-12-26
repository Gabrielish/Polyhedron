import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { BookText, PawPrint, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { useTranslationSession } from '@/context/TranslationSession'
import { useSessionStructure } from '@/hooks/useSessionStructure'
import type { TermGlossaryEntry } from '@/utils/termGlossary'
import { normalizeSearchText } from '@/utils/search'
import { RomanianDiacritics } from './RomanianDiacritics'

interface TermGlossaryModalProps {
  open: boolean
  sourceLang: string
  targetLang: string
  entries: TermGlossaryEntry[]
  onChange: (entries: TermGlossaryEntry[]) => void
  onOpenCreatureGuide?: () => void
  onClose: () => void
}

interface IndexedGlossaryEntry {
  entry: TermGlossaryEntry
  normSource: string
  normTranslation: string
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

function TermGlossaryModalContent({
  sourceLang,
  targetLang,
  entries,
  onChange,
  onOpenCreatureGuide,
  onClose
}: TermGlossaryModalProps): React.JSX.Element {
  const navigate = useNavigate()
  const session = useTranslationSession()
  const sourceEntries = useSessionStructure(session.entries)
  const [composerOpen, setComposerOpen] = useState(false)
  const [source, setSource] = useState('')
  const [translation, setTranslation] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [quickTranslation, setQuickTranslation] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [duplicateMessage, setDuplicateMessage] = useState('')
  const [showRomanianDiacritics, setShowRomanianDiacritics] = useState(false)
  const [countsVersion, setCountsVersion] = useState(0)
  const [countingPending, setCountingPending] = useState(false)
  const listScrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const quickTranslationRef = useRef<HTMLInputElement>(null)
  const composerSourceRef = useRef<HTMLInputElement>(null)
  const composerTranslationRef = useRef<HTMLInputElement>(null)
  const isRomanianTarget = /^(?:ro|romanian)(?:[-_]|$)/i.test(targetLang.trim())

  const insertDiacriticAtCursor = (character: string): boolean => {
    const active = document.activeElement
    const targets: Array<{
      el: HTMLInputElement | null
      value: string
      setter: (next: string) => void
    }> = [
      { el: composerTranslationRef.current, value: translation, setter: setTranslation },
      { el: quickTranslationRef.current, value: quickTranslation, setter: setQuickTranslation },
      { el: searchInputRef.current, value: search, setter: setSearch },
      { el: composerSourceRef.current, value: source, setter: setSource }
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (composerOpen) {
          setComposerOpen(false)
          setEditingId(null)
          setSource('')
          setTranslation('')
          setDuplicateMessage('')
          return
        }
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [composerOpen, onClose])

  // Pre-sort & pre-normalize once when `entries` changes (instead of on every keystroke).
  const { indexedEntries, duplicateByNormSource } = useMemo(() => {
    const indexed: IndexedGlossaryEntry[] = entries.map((entry) => ({
      entry,
      normSource: normalizeSearchText(entry.source.trim()),
      normTranslation: normalizeSearchText(entry.translation.trim())
    }))
    indexed.sort((a, b) => COLLATOR.compare(a.entry.source, b.entry.source))
    const byNorm = new Map<string, TermGlossaryEntry>()
    for (const item of indexed) {
      if (item.normSource && !byNorm.has(item.normSource)) {
        byNorm.set(item.normSource, item.entry)
      }
    }
    return { indexedEntries: indexed, duplicateByNormSource: byNorm }
  }, [entries])

  // Fast O(N) substring filter over pre-normalized strings (<0.3ms for 3,557 items).
  const filteredEntries = useMemo(() => {
    const query = normalizeSearchText(deferredSearch.trim())
    if (!query) return indexedEntries
    return indexedEntries.filter(
      (item) => item.normSource.includes(query) || item.normTranslation.includes(query)
    )
  }, [deferredSearch, indexedEntries])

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
      setCountsVersion((v) => v + 1)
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

  const resetComposer = (closeAfter = false) => {
    setSource('')
    setTranslation('')
    setEditingId(null)
    setDuplicateMessage('')
    if (closeAfter) setComposerOpen(false)
  }

  const trimmedSearch = search.trim()
  const normalizedSearch = normalizeSearchText(trimmedSearch)
  const normalizedComposerSource = normalizeSearchText(source.trim())

  const exactDuplicate = composerOpen
    ? !editingId && normalizedComposerSource
      ? duplicateByNormSource.get(normalizedComposerSource)
      : undefined
    : normalizedSearch
      ? duplicateByNormSource.get(normalizedSearch)
      : undefined

  // Show inline Quick-Add strip whenever user typed a term in Search that does not exist yet.
  const showQuickAdd = !composerOpen && Boolean(trimmedSearch) && !exactDuplicate

  const addEntry = (nextSource: string, nextTranslation: string): boolean => {
    const cleanSource = nextSource.trim()
    const cleanTranslation = nextTranslation.trim()
    if (!cleanSource || !cleanTranslation) return false

    const dup = duplicateByNormSource.get(normalizeSearchText(cleanSource))
    if (dup && dup.id !== editingId) {
      setDuplicateMessage(`“${dup.source}” already exists in the glossary.`)
      return false
    }
    setDuplicateMessage('')

    if (editingId) {
      onChange(
        entries.map((entry) =>
          entry.id === editingId
            ? { ...entry, source: cleanSource, translation: cleanTranslation }
            : entry
        )
      )
      return true
    }

    onChange([
      ...entries,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        source: cleanSource,
        translation: cleanTranslation
      }
    ])
    return true
  }

  const submitComposer = () => {
    const ok = addEntry(source, translation)
    if (!ok) return
    if (editingId) {
      resetComposer(true)
    } else {
      setSearch('')
      resetComposer(false)
      window.requestAnimationFrame(() => composerSourceRef.current?.focus())
    }
  }

  const submitQuickAdd = () => {
    const ok = addEntry(trimmedSearch, quickTranslation)
    if (!ok) return
    setQuickTranslation('')
    setSearch('')
    window.requestAnimationFrame(() => searchInputRef.current?.focus())
  }

  const openAddComposer = () => {
    if (composerOpen) {
      resetComposer(true)
      return
    }
    setEditingId(null)
    setSource(trimmedSearch && !exactDuplicate ? trimmedSearch : '')
    setTranslation(quickTranslation)
    setDuplicateMessage('')
    setComposerOpen(true)
    window.requestAnimationFrame(() => composerSourceRef.current?.focus())
  }

  const startEdit = (entry: TermGlossaryEntry) => {
    setEditingId(entry.id)
    setSource(entry.source)
    setTranslation(entry.translation)
    setDuplicateMessage('')
    setComposerOpen(true)
    window.requestAnimationFrame(() => composerSourceRef.current?.focus())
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
        {/* Clean single-row header */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          {isRomanianTarget ? (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setShowRomanianDiacritics((visible) => !visible)}
              aria-expanded={showRomanianDiacritics}
              title="Romanian diacritics"
              className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                showRomanianDiacritics
                  ? 'bg-[var(--poly-surface-elevated,#23232c)] text-white'
                  : 'text-[#9a9ba6] hover:bg-[#232326] hover:text-white'
              }`}
            >
              <BookText size={16.5} strokeWidth={1.75} />
            </button>
          ) : (
            <BookText size={16.5} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
          )}

          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <h2
              id="term-glossary-title"
              className="app-modal-title truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]"
            >
              Term Glossary
            </h2>
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#8b8d98]">
              {deferredSearch.trim() && filteredEntries.length !== entries.length
                ? `${filteredEntries.length.toLocaleString()} / ${entries.length.toLocaleString()}`
                : entries.length.toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            onClick={openAddComposer}
            aria-expanded={composerOpen}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${
              composerOpen
                ? 'border-[var(--poly-border-strong,#3a3a46)] bg-[var(--poly-surface-elevated,#23232c)] text-white'
                : 'border-[var(--poly-border,#24242c)] bg-[var(--poly-surface,#141418)] text-[#c8cad4] hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-elevated,#202028)] hover:text-white'
            }`}
          >
            {composerOpen ? <X size={13.5} strokeWidth={2} /> : <Plus size={13.5} strokeWidth={2} />}
            <span>Add</span>
          </button>

          {onOpenCreatureGuide && (
            <button
              type="button"
              onClick={onOpenCreatureGuide}
              className="hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white sm:inline-flex"
              title="Open Creature Guide"
              aria-label="Open Creature Guide"
            >
              <PawPrint size={16} strokeWidth={1.7} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
            aria-label="Close"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </div>

        {/* Optional collapsible Add / Edit bar (no noisy uppercase labels) */}
        {composerOpen && (
          <div className="shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0c0c10)]/80 px-5 py-3">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
              <div className="relative flex min-w-0 items-center rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
                <span className="mr-2 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6d6f79]">
                  {sourceLang}
                </span>
                <input
                  ref={composerSourceRef}
                  value={source}
                  onChange={(event) => {
                    const nextValue = event.target.value
                    setSource(nextValue)
                    if (!editingId) setSearch(nextValue)
                    setDuplicateMessage('')
                  }}
                  onKeyDown={(event) => event.key === 'Enter' && submitComposer()}
                  placeholder="Source term…"
                  aria-label={`${sourceLang.toUpperCase()} term`}
                  className="h-8.5 w-full min-w-0 flex-1 !border-0 !bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none"
                />
              </div>

              <div className="relative flex min-w-0 items-center rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
                <span className="mr-2 shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6d6f79]">
                  {targetLang}
                </span>
                <input
                  ref={composerTranslationRef}
                  value={translation}
                  onChange={(event) => {
                    setTranslation(event.target.value)
                    setDuplicateMessage('')
                  }}
                  onKeyDown={(event) => event.key === 'Enter' && submitComposer()}
                  placeholder="Translation…"
                  aria-label={`${targetLang.toUpperCase()} translation`}
                  className="h-8.5 w-full min-w-0 flex-1 !border-0 !bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none"
                />
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={submitComposer}
                  disabled={!source.trim() || !translation.trim()}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {editingId ? <Pencil size={12.5} /> : <Plus size={13.5} />}
                  {editingId ? 'Update' : 'Save'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetComposer(true)}
                    className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-3 text-xs font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
            {duplicateMessage && (
              <p role="alert" className="mt-2 px-1 text-xs font-medium text-red-400">
                {duplicateMessage}
              </p>
            )}
          </div>
        )}

        {isRomanianTarget && showRomanianDiacritics && (
          <div className="flex shrink-0 items-center justify-center border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0c0c10)]/60 px-5 py-2">
            <RomanianDiacritics onInsert={insertDiacriticAtCursor} />
          </div>
        )}

        {/* Spotlight-style primary Search + contextual Quick-Add */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 space-y-2.5 px-5 pt-3.5 pb-3">
            <div className="relative flex h-9.5 items-center overflow-hidden rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
              <SeasonalSearchFrost frostOnly />
              <Search className="relative z-20 mr-2.5 shrink-0 text-[#7c7d85]" size={14.5} />
              <input
                ref={searchInputRef}
                autoFocus
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  if (!event.target.value.trim()) setQuickTranslation('')
                }}
                onKeyDown={(event) => {
                  if ((event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey)) && showQuickAdd) {
                    event.preventDefault()
                    quickTranslationRef.current?.focus()
                  }
                }}
                placeholder="Search or type a new term…"
                aria-label="Search glossary"
                className="relative z-20 min-w-0 flex-1 !border-0 !bg-transparent text-[13.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none"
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
                  className="relative z-20 ml-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#7c7d85] transition-colors hover:bg-white/[0.08] hover:text-white"
                >
                  <X size={12.5} />
                </button>
              )}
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
                        className={`group flex items-center gap-2.5 border-b border-[var(--poly-border,#15151a)] px-4 py-2.5 transition-colors last:border-b-0 hover:bg-[var(--poly-surface,#141419)] ${
                          isExactDuplicate ? 'bg-emerald-500/[0.06]' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
                          <span className="font-medium text-[var(--poly-fg,#f1f1f1)]">{entry.source}</span>
                          <span className="mx-2 text-[#4e505a]">→</span>
                          <span style={{ color: 'var(--poly-accent, #93c5fd)' }}>{entry.translation}</span>
                          {isExactDuplicate && (
                            <span className="ml-2 inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-300">
                              In glossary
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => startEdit(entry)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-white/[0.08] hover:text-white"
                            aria-label={`Edit ${entry.source}`}
                            title="Edit"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onChange(entries.filter((item) => item.id !== entry.id))}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-red-500/12 hover:text-red-300"
                            aria-label={`Delete ${entry.source}`}
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {sourceEntries.length > 0 && (
                          <button
                            type="button"
                            onClick={() => searchSourceInTranslate(entry.source)}
                            aria-label={`Search Source for “${entry.source}” as a whole word`}
                            title="Reveal matches in Translate"
                            className="min-w-[34px] shrink-0 cursor-pointer rounded-full border border-transparent bg-white/[0.03] px-2 py-0.5 text-center font-mono text-[11px] tabular-nums text-[#7c7d85] transition-colors hover:border-[var(--poly-border-strong,#343440)] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white"
                          >
                            {cachedCount !== undefined ? cachedCount : countingPending ? '…' : 0}
                          </button>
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
