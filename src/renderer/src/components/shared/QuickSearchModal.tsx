import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowUpRight,
  CaseSensitive,
  Check,
  Copy,
  ScanSearch,
  Search,
  WholeWord,
  X
} from 'lucide-react'
import type { TranslationSessionEntry } from '@/context/TranslationSession'
import { renderSource } from '@/utils/renderSource'
import { AppTooltip } from './AppTooltip'
import { ModalShell } from './ModalShell'
import { SeasonalSearchFrost } from './SeasonalSearchFrost'

type SearchMatchDisplayMode = 'off' | 'underline' | 'select'

const TRANSLATE_VIEW_STATE_KEY = 'polyhedron.translate.view'

function readSearchMatchDisplayMode(): SearchMatchDisplayMode {
  try {
    const raw = JSON.parse(
      window.sessionStorage.getItem(TRANSLATE_VIEW_STATE_KEY) ?? '{}'
    ) as { searchMatchDisplayMode?: SearchMatchDisplayMode; highlightMatches?: boolean }
    if (
      raw.searchMatchDisplayMode === 'underline' ||
      raw.searchMatchDisplayMode === 'select' ||
      raw.searchMatchDisplayMode === 'off'
    ) {
      return raw.searchMatchDisplayMode
    }
    return raw.highlightMatches === false ? 'select' : 'underline'
  } catch {
    return 'underline'
  }
}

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
  const [searchHighlightMode, setSearchHighlightMode] = useState<SearchMatchDisplayMode>(
    readSearchMatchDisplayMode
  )
  const [ready, setReady] = useState(() => sharedWorkerReady && indexedEntriesRef === entries)
  const [resultIds, setResultIds] = useState<string[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const latestRequestIdRef = useRef(0)
  const resultsRef = useRef<HTMLDivElement>(null)

  const entriesById = useMemo(
    () => new Map(entries.map((entry) => [entry.rowId, entry] as const)),
    [entries]
  )

  useEffect(() => {
    if (!open) return
    setQuery(initialQuery)
    setMatchCase(false)
    setWholeWord(false)
    setSearchHighlightMode(readSearchMatchDisplayMode())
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
        exactMatch: false,
        startsWith: false,
        endsWith: false
      })
    }, 55)
    return () => window.clearTimeout(timeout)
  }, [matchCase, open, query, ready, wholeWord])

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
    estimateSize: () => 88,
    gap: 8,
    getItemKey: (index) => results[index]!.rowId,
    overscan: 7
  })

  const handleCopy = (rowId: string, text: string) => {
    if (!text) return
    void navigator.clipboard?.writeText(text)
    setCopiedId(rowId)
    window.setTimeout(() => {
      setCopiedId((current) => (current === rowId ? null : current))
    }, 900)
  }

  const handleRevealInTranslate = (uid: string) => {
    if (!uid) return
    window.sessionStorage.setItem('polyhedron:reveal-uid', uid)
    window.dispatchEvent(new CustomEvent('polyhedron:reveal-translation', { detail: { uid } }))
    window.location.hash = '#/translate'
    onClose()
  }

  if (!open) return null

  return (
    <ModalShell
      open
      title={
        <span className="inline-flex items-center gap-2">
          <span>Quick search</span>
          {query.trim() && (
            <span className="inline-flex items-center rounded-full border border-[var(--poly-border,#24242d)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8b8d98]">
              {results.length.toLocaleString()} {results.length === 1 ? 'match' : 'matches'}
            </span>
          )}
        </span>
      }
      sizeClassName="max-w-3xl"
      panelClassName="game-data-source-modal flex max-h-[min(720px,88vh)] flex-col"
      headerClassName="items-center"
      iconClassName="mt-0"
      contentClassName="flex min-h-0 flex-1 flex-col gap-3 px-5 pb-5 pt-4"
      icon={<ScanSearch size={18} />}
      onClose={onClose}
    >
      <div className="game-data-source-search quick-search-search-shell relative flex h-10 w-full shrink-0 items-center gap-1.5 overflow-hidden rounded-full border border-[var(--poly-border,#23232c)] bg-[var(--poly-surface,#131317)] px-3.5 transition-colors">
        <SeasonalSearchFrost frostOnly />
        <Search className="relative z-20 shrink-0 text-[#7c7e8a]" size={15} />
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search source, translation or ID…"
          aria-label="Search source, translation or ID"
          className="quick-search-input relative z-20 min-w-0 flex-1 bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
        />
        {query && (
          <AppTooltip label="Clear search" placement="bottom" focusable={false}>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="quick-search-clear relative z-20 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[var(--poly-fg,#ffffff)]"
            >
              <X size={13.5} />
            </button>
          </AppTooltip>
        )}
        <span className="relative z-20 mx-0.5 h-4 w-px shrink-0 bg-[var(--poly-border,#22222a)]" />
        <div className="relative z-20 flex shrink-0 items-center gap-0.5">
          <AppTooltip label="Match case" placement="bottom" focusable={false}>
            <button
              type="button"
              aria-label="Match case"
              aria-pressed={matchCase}
              onClick={() => setMatchCase((value) => !value)}
              className={`inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors ${
                matchCase
                  ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
                  : 'text-[#8b8d98] hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[var(--poly-fg,#ffffff)]'
              }`}
            >
              <CaseSensitive size={14.5} />
            </button>
          </AppTooltip>
          <AppTooltip label="Whole word" placement="bottom" focusable={false}>
            <button
              type="button"
              aria-label="Whole word"
              aria-pressed={wholeWord}
              onClick={() => setWholeWord((value) => !value)}
              className={`inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors ${
                wholeWord
                  ? 'bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]'
                  : 'text-[#8b8d98] hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[var(--poly-fg,#ffffff)]'
              }`}
            >
              <WholeWord size={14} />
            </button>
          </AppTooltip>
        </div>
      </div>

      <div
        ref={resultsRef}
        className="polyhedron-scroll min-h-[220px] max-h-[min(56vh,520px)] flex-1 overflow-y-auto pr-0.5"
      >
        {!query.trim() ? (
          <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-1.5 text-center">
            <Search size={18} className="text-[#5c5e69]" />
            <p className="text-[13px] text-[#83858f]">
              Type to search or right-click selected text anywhere.
            </p>
          </div>
        ) : !ready ? (
          <div className="flex h-full min-h-[220px] items-center justify-center text-[13px] text-[#83858f]">
            Preparing search…
          </div>
        ) : results.length === 0 ? (
          <div className="flex h-full min-h-[220px] items-center justify-center text-[13px] text-[#83858f]">
            No matching entries found.
          </div>
        ) : (
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const entry = results[item.index]!
              const copyText = entry.target.trim() || entry.source.trim()
              const isCopied = copiedId === entry.rowId
              return (
                <div
                  key={item.key}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  className="group w-full select-text rounded-2xl border border-[var(--poly-border,#1c1c24)] bg-[var(--poly-surface-deep,#0c0c10)] px-4 py-3 text-left transition-colors hover:border-[var(--poly-border-strong,#2e2e3a)]"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    transform: `translateY(${item.start}px)`
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[13px] leading-[1.6] text-[var(--poly-fg,#eceef5)]">
                      {entry.source ? (
                        renderSource(entry.source, {
                          highlightQuery: query,
                          highlightWholeWords: wholeWord,
                          searchHighlight: searchHighlightMode
                        })
                      ) : (
                        <span className="italic text-[#6b6d78]">(empty source)</span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      {copyText && (
                        <AppTooltip
                          label={isCopied ? 'Copied!' : 'Copy translation'}
                          placement="top"
                          focusable={false}
                        >
                          <button
                            type="button"
                            aria-label="Copy translation"
                            onClick={() => handleCopy(entry.rowId, copyText)}
                            className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                              isCopied
                                ? 'bg-emerald-500/15 text-emerald-400 opacity-100'
                                : 'text-[#8b8d98] hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[var(--poly-fg,#ffffff)]'
                            }`}
                          >
                            {isCopied ? <Check size={13} strokeWidth={2.3} /> : <Copy size={13} />}
                          </button>
                        </AppTooltip>
                      )}
                      {entry.uid && (
                        <AppTooltip label="Open in Translate" placement="top" focusable={false}>
                          <button
                            type="button"
                            aria-label="Open in Translate"
                            onClick={() => handleRevealInTranslate(entry.uid)}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[var(--poly-fg,#ffffff)]"
                          >
                            <ArrowUpRight size={13.5} strokeWidth={1.9} />
                          </button>
                        </AppTooltip>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 border-t border-[var(--poly-border,#1b1b23)] pt-2">
                    <div
                      className={`whitespace-pre-wrap break-words text-[12.5px] leading-[1.6] ${
                        entry.target.trim()
                          ? 'text-[var(--poly-fg-soft,#b9bcc8)]'
                          : 'italic text-[#676974]'
                      }`}
                    >
                      {entry.target.trim() ? (
                        renderSource(entry.target, {
                          highlightQuery: query,
                          highlightWholeWords: wholeWord,
                          searchHighlight: searchHighlightMode
                        })
                      ) : (
                        'Untranslated'
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </ModalShell>
  )
}
