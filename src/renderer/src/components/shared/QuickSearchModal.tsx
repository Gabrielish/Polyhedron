import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  CaseSensitive,
  Check,
  Copy,
  Equal,
  Hash,
  ScanSearch,
  Search,
  SlidersHorizontal,
  WholeWord,
  X
} from 'lucide-react'
import type { TranslationSessionEntry } from '@/context/TranslationSession'
import { AppTooltip } from './AppTooltip'
import { ModalShell } from './ModalShell'
import { SeasonalSearchFrost } from './SeasonalSearchFrost'

// Persistent warm worker so reopening Quick Search is instant (<20ms) instead of
// re-serializing 230k+ strings every time the modal opens.
let sharedWorker: Worker | null = null
let indexedEntriesRef: TranslationSessionEntry[] | null = null
let sharedWorkerReady = false
let nextRequestId = 1

function getWarmQuickSearchWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./quickSearch.worker.ts', import.meta.url), {
      type: 'module'
    })
  }
  return sharedWorker
}

export function QuickSearchModal(props: {
  open: boolean
  initialQuery: string
  entries: TranslationSessionEntry[]
  onClose: () => void
}): React.JSX.Element | null {
  if (!props.open) return null
  return <QuickSearchModalContent {...props} />
}

function QuickSearchModalContent({
  open,
  initialQuery,
  entries,
  onClose
}: {
  open: boolean
  initialQuery: string
  entries: TranslationSessionEntry[]
  onClose: () => void
}): React.JSX.Element | null {
  const [query, setQuery] = useState(initialQuery)
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [exactMatch, setExactMatch] = useState(false)
  const [startsWith, setStartsWith] = useState(false)
  const [endsWith, setEndsWith] = useState(false)
  const [showContentId, setShowContentId] = useState(false)
  const [toolbarOpen, setToolbarOpen] = useState(false)
  const [ready, setReady] = useState(() => sharedWorkerReady && indexedEntriesRef === entries)
  const [resultIds, setResultIds] = useState<string[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const latestRequestIdRef = useRef(0)
  const resultsRef = useRef<HTMLDivElement>(null)
  const optionsMenuRef = useRef<HTMLDivElement>(null)
  const optionsTriggerRef = useRef<HTMLButtonElement>(null)

  const entriesById = useMemo(
    () => new Map(entries.map((entry) => [entry.rowId, entry] as const)),
    [entries]
  )

  useEffect(() => {
    if (!open) return
    setQuery(initialQuery)
    setMatchCase(false)
    setWholeWord(false)
    setExactMatch(false)
    setStartsWith(false)
    setEndsWith(false)
    setShowContentId(false)
    setToolbarOpen(false)
  }, [initialQuery, open])

  useEffect(() => {
    if (!open) return
    const worker = getWarmQuickSearchWorker()
    const handleMessage = (
      event: MessageEvent<
        { type: 'ready' } | { type: 'results'; requestId: number; rowIds: string[] }
      >
    ) => {
      if (event.data.type === 'ready') {
        sharedWorkerReady = true
        setReady(true)
      } else if (event.data.requestId === latestRequestIdRef.current) {
        setResultIds(event.data.rowIds)
      }
    }
    worker.addEventListener('message', handleMessage)

    if (indexedEntriesRef !== entries) {
      indexedEntriesRef = entries
      sharedWorkerReady = false
      setReady(false)
      worker.postMessage({
        type: 'index',
        rows: entries.map(({ rowId, uid, source, target }) => ({ rowId, uid, source, target }))
      })
    } else if (sharedWorkerReady) {
      setReady(true)
    }

    return () => {
      worker.removeEventListener('message', handleMessage)
    }
  }, [entries, open])

  useEffect(() => {
    if (!open || !ready) return
    if (!query.trim()) {
      latestRequestIdRef.current = nextRequestId++
      setResultIds([])
      return
    }
    const timeout = window.setTimeout(() => {
      const requestId = nextRequestId++
      latestRequestIdRef.current = requestId
      getWarmQuickSearchWorker().postMessage({
        type: 'search',
        requestId,
        query,
        matchCase,
        wholeWord,
        exactMatch,
        startsWith,
        endsWith
      })
    }, 55)
    return () => window.clearTimeout(timeout)
  }, [endsWith, exactMatch, matchCase, open, query, ready, startsWith, wholeWord])

  useEffect(() => {
    if (!toolbarOpen) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (optionsMenuRef.current?.contains(target) || optionsTriggerRef.current?.contains(target)) return
      setToolbarOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [toolbarOpen])

  const results = useMemo(
    () =>
      resultIds.flatMap((id) => {
        const entry = entriesById.get(id)
        return entry ? [entry] : []
      }),
    [entriesById, resultIds]
  )

  const virtualizer = useVirtualizer({
    count: results.length,
    getScrollElement: () => resultsRef.current,
    estimateSize: () => 74,
    gap: 6,
    getItemKey: (index) => results[index]!.rowId,
    overscan: 7
  })

  const activeAdvancedCount =
    (exactMatch ? 1 : 0) + (startsWith ? 1 : 0) + (endsWith ? 1 : 0) + (showContentId ? 1 : 0)

  const handleCopy = (rowId: string, text: string) => {
    if (!text) return
    void navigator.clipboard?.writeText(text)
    setCopiedId(rowId)
    window.setTimeout(() => {
      setCopiedId((current) => (current === rowId ? null : current))
    }, 900)
  }

  if (!open) return null

  return (
    <ModalShell
      open
      title="Quick search"
      description="Search matching EN–RO entries from the loaded source."
      sizeClassName="max-w-3xl"
      panelClassName="game-data-source-modal flex max-h-[min(720px,90vh)] flex-col"
      headerClassName="items-center"
      iconClassName="mt-0"
      descriptionClassName="mt-0"
      contentClassName="px-5 pb-4 pt-4"
      icon={<ScanSearch size={20} />}
      onClose={onClose}
    >
      <div className="flex min-h-0 flex-col gap-3">
        <div className="relative shrink-0">
          <div className="game-data-source-search quick-search-search-shell relative flex h-10 w-full items-center overflow-hidden rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors">
            <SeasonalSearchFrost frostOnly />
            <Search className="relative z-20 mr-2 shrink-0 text-[#7c7d85]" size={15} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search source, translation or ID…"
              aria-label="Search source, translation or ID"
              className="quick-search-input relative z-20 min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
            />
            <span
              aria-label={`${results.length.toLocaleString()} matching entries`}
              className="relative z-20 mr-1.5 shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[#8b8d98]"
            >
              {results.length.toLocaleString()}
            </span>
            {query && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="quick-search-clear relative z-20 mr-2 shrink-0 cursor-pointer text-[#8b8d98] transition-colors hover:text-white"
              >
                <X size={14} />
              </button>
            )}
            <div className="relative z-20 flex shrink-0 items-center gap-1 border-l border-[var(--poly-border,#22222a)] pl-2">
              <AppTooltip label="Match case" placement="bottom" focusable={false}>
                <button
                  type="button"
                  aria-label="Match case"
                  aria-pressed={matchCase}
                  onClick={() => setMatchCase((value) => !value)}
                  className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    matchCase
                      ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
                      : 'text-[#b4b6c4] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <CaseSensitive size={15} />
                </button>
              </AppTooltip>
              <AppTooltip label="Whole word" placement="bottom" focusable={false}>
                <button
                  type="button"
                  aria-label="Whole word"
                  aria-pressed={wholeWord}
                  onClick={() => setWholeWord((value) => !value)}
                  className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    wholeWord
                      ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
                      : 'text-[#b4b6c4] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <WholeWord size={14} />
                </button>
              </AppTooltip>
              <span className="mx-0.5 h-3.5 border-l border-[var(--poly-border,#22222a)]" />
              <AppTooltip label="Search options" placement="bottom" focusable={false}>
                <button
                  ref={optionsTriggerRef}
                  type="button"
                  aria-label="Search options"
                  aria-haspopup="menu"
                  aria-expanded={toolbarOpen}
                  onClick={() => setToolbarOpen((value) => !value)}
                  className={`relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    toolbarOpen || activeAdvancedCount > 0
                      ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
                      : 'text-[#b4b6c4] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal size={14} />
                </button>
              </AppTooltip>
            </div>
          </div>

          {toolbarOpen && (
            <div
              ref={optionsMenuRef}
              role="menu"
              aria-label="Search options"
              className="poly-dropdown-in absolute right-0 top-[calc(100%+6px)] z-50 flex w-fit items-center gap-1 rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.22)]"
            >
              <SearchOption
                label="Exact match"
                active={exactMatch}
                onClick={() => {
                  setExactMatch((value) => !value)
                  setStartsWith(false)
                  setEndsWith(false)
                }}
              >
                <Equal size={14} />
              </SearchOption>
              <SearchOption
                label="Starts with"
                active={startsWith}
                onClick={() => {
                  setStartsWith((value) => !value)
                  setExactMatch(false)
                  setEndsWith(false)
                }}
              >
                <ArrowRightToLine size={14} />
              </SearchOption>
              <SearchOption
                label="Ends with"
                active={endsWith}
                onClick={() => {
                  setEndsWith((value) => !value)
                  setExactMatch(false)
                  setStartsWith(false)
                }}
              >
                <ArrowLeftToLine size={14} />
              </SearchOption>
              <SearchOption
                label="Content IDs"
                active={showContentId}
                onClick={() => setShowContentId((value) => !value)}
              >
                <Hash size={14} />
              </SearchOption>
            </div>
          )}
        </div>

        <div
          ref={resultsRef}
          className="game-data-source-results polyhedron-scroll max-h-[min(52vh,500px)] overflow-y-auto rounded-2xl"
        >
          {!query.trim() ? (
            <p className="px-3 py-8 text-center text-[13px] text-[#83858f]">
              Type to search or select text and right-click.
            </p>
          ) : !ready ? (
            <p className="px-3 py-8 text-center text-[13px] text-[#83858f]">Preparing search…</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-[#83858f]">No matching entries.</p>
          ) : (
            <div
              className="game-data-source-result-list relative w-full"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((item) => {
                const entry = results[item.index]!
                const copyText = entry.target.trim() || entry.source.trim()
                const isCopied = copiedId === entry.rowId
                return (
                  <div
                    key={item.key}
                    ref={virtualizer.measureElement}
                    data-index={item.index}
                    className="group game-data-source-result quick-search-result flex w-full select-text items-start justify-between gap-3 rounded-2xl border border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0c0c10)] px-4 py-3 text-left transition-colors hover:border-[var(--poly-border-strong,#2b2b34)]"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      transform: `translateY(${item.start}px)`
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="w-full break-words text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                        {entry.source || '(empty source)'}
                      </div>
                      <div
                        className="w-full break-words text-[13px]"
                        style={{ color: 'var(--poly-accent, #93c5fd)' }}
                      >
                        {entry.target || '(untranslated)'}
                      </div>
                      {showContentId && (
                        <div className="break-all font-mono text-[11px] text-[#7c7d85]">
                          {entry.uid}
                        </div>
                      )}
                    </div>
                    {copyText && (
                      <button
                        type="button"
                        aria-label="Copy translation"
                        onClick={() => handleCopy(entry.rowId, copyText)}
                        className={`mt-0.5 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity ${
                          isCopied
                            ? 'text-emerald-400 opacity-100'
                            : 'text-[#8b8d98] opacity-0 hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white group-hover:opacity-100'
                        }`}
                      >
                        {isCopied ? <Check size={13.5} /> : <Copy size={13.5} />}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  )
}

function SearchOption({
  label,
  active,
  onClick,
  children
}: {
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <AppTooltip label={label} placement="bottom" focusable={false}>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-label={label}
        aria-checked={active}
        onClick={onClick}
        className={`inline-flex h-7.5 w-7.5 shrink-0 cursor-pointer items-center justify-center rounded-[9px] transition-colors ${
          active
            ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
            : 'text-[#9ea1ae] hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white'
        }`}
      >
        {children}
      </button>
    </AppTooltip>
  )
}
