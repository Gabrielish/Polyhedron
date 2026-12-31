import { BookOpen, Check, Copy, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { useAISettings } from '@/hooks/useAISettings'
import type { SimilarEntry } from '@/types'
import { renderSource } from '@/utils/renderSource'

interface SimilarityExamplesModalProps {
  open: boolean
  source: string
  sourceLang: string
  targetLang: string
  onClose: () => void
}

function scoreClass(score: number): string {
  if (score >= 0.75) return 'text-emerald-400'
  if (score >= 0.5) return 'text-amber-400'
  return 'text-[#83858f]'
}

export function SimilarityExamplesModal({
  open,
  source,
  sourceLang,
  targetLang,
  onClose
}: SimilarityExamplesModalProps): React.JSX.Element | null {
  const { similarity } = useAISettings()
  const [examples, setExamples] = useState<SimilarEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !source.trim()) {
      setExamples([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    window.api.dictionary
      .similar({ text: source, lang1: sourceLang, lang2: targetLang, limit: 10 })
      .then((results) => {
        if (!cancelled) setExamples(results)
      })
      .catch(() => {
        if (!cancelled) setExamples([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, source, sourceLang, targetLang])

  if (!open) return null

  const copyTranslation = (text: string, index: number) => {
    void navigator.clipboard.writeText(text)
    setCopiedIndex(index)
    toast.success('Translation copied.')
    window.setTimeout(() => setCopiedIndex((cur) => (cur === index ? null : cur)), 1400)
  }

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
        aria-label="Similarity examples"
        className="poly-settings-modal app-modal-panel flex max-h-[84vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        {/* Clean Antigravity Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BookOpen size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
              Similarity examples
            </h2>
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium text-[#8b8d98]">
              {sourceLang} → {targetLang}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <div className="mb-1.5 text-[12px] font-medium text-[#8b8d98]">Source</div>
            <div className="rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-[var(--poly-fg,#f1f1f1)]">
              {renderSource(source)}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#8b8d98]">Matches</span>
              {!loading && examples.length > 0 && (
                <span className="text-[11px] text-[#7c7e8a] tabular-nums">
                  {examples.length} found
                </span>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)]">
              {loading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-[#83858f]">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Finding similar examples…</span>
                </div>
              ) : examples.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#7c7e8a]">
                  No similar examples found.
                </div>
              ) : (
                <div className="divide-y divide-[var(--poly-border,#181920)]">
                  {examples.map((example, index) => {
                    const score = 1 - example.score
                    const low = score < similarity.minScore
                    return (
                      <div
                        key={`${example.original}-${index}`}
                        className={`group flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--poly-surface,#15161c)] ${
                          low ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="break-words text-[13px] leading-snug text-[var(--poly-fg,#eceef4)]">
                            {renderSource(example.original)}
                          </div>
                          <div className="break-words text-[12.5px] leading-snug text-[#83858f]">
                            {renderSource(example.translated)}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => copyTranslation(example.translated, index)}
                            title="Copy translation"
                            aria-label="Copy translation"
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] opacity-0 transition-all hover:bg-[var(--poly-surface-elevated,#23252f)] hover:text-[var(--poly-fg,#ffffff)] group-hover:opacity-100 focus:opacity-100"
                          >
                            {copiedIndex === index ? (
                              <Check size={12.5} className="text-emerald-400" />
                            ) : (
                              <Copy size={12.5} />
                            )}
                          </button>
                          <span
                            className={`rounded-full border border-[var(--poly-border,#242630)] bg-[var(--poly-surface,#14151b)] px-2 py-0.5 font-mono text-[11px] tabular-nums ${scoreClass(score)}`}
                          >
                            {(score * 100).toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-sidebar,#101116)] px-5 py-2.5 text-[11.5px] text-[#7c7e8a]">
          <span>
            {similarity.enabled
              ? `Configured for ${similarity.count} examples above ${Math.round(similarity.minScore * 100)}% similarity.`
              : 'Similarity examples are disabled for AI prompts.'}
          </span>
        </footer>
      </div>
    </div>,
    document.body
  )
}
