import { FileText, Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import type { SuggestionSource } from '../../../shared/translation-suggestions'

export function TranslationSuggestionsPage({
  onReady,
  embedded = false
}: {
  onReady?: () => void
  embedded?: boolean
}): React.JSX.Element {
  const [sources, setSources] = useState<SuggestionSource[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [pendingRemoval, setPendingRemoval] = useState<SuggestionSource | null>(null)
  useEffect(() => {
    let mounted = true
    void window.api.translationSuggestions.list()
      .then(result => { if (mounted) setSources(result) })
      .catch(error => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (!loading) onReady?.()
  }, [loading, onReady])

  const run = async (operation: () => Promise<SuggestionSource[]>, message?: string): Promise<void> => {
    setBusy(true)
    try {
      setSources(await operation())
      if (message) toast.success(message)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally { setBusy(false) }
  }

  if (embedded) {
    return (
      <div className="space-y-4">
        <ConfirmDialog
          open={pendingRemoval !== null}
          title="Remove suggestion file"
          description={`Remove ${pendingRemoval?.name ?? 'this file'} from translation suggestions? Your original file will not be changed.`}
          confirmLabel="Remove"
          destructive
          onClose={() => setPendingRemoval(null)}
          onConfirm={async () => {
            if (!pendingRemoval || busy) return
            const id = pendingRemoval.id
            setPendingRemoval(null)
            await run(() => window.api.translationSuggestions.remove({ id }), 'Suggestion file removed.')
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              Suggestion Files
            </h3>
            <p className="mt-0.5 text-[12px] text-[#83858f]">
              Choose which XML files provide inline suggestions in Translate.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void run(() => window.api.translationSuggestions.add())}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
            <span>Add files</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-8 text-[13px] text-[#83858f]">
              <Loader2 size={14} className="animate-spin" />
              <span>Loading files…</span>
            </div>
          ) : sources.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-[#83858f]">
              No suggestion files added yet. Add a localization XML to get started.
            </div>
          ) : (
            sources.map((source) => (
              <div
                key={source.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]" title={source.name}>
                    {source.name}
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    {!source.available
                      ? 'File unavailable'
                      : source.enabled
                        ? 'Enabled'
                        : 'Disabled — kept for later'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={source.enabled}
                    disabled={busy || !source.available}
                    aria-label={`Enable suggestions from ${source.name}`}
                    onClick={() =>
                      void run(() =>
                        window.api.translationSuggestions.setEnabled({
                          id: source.id,
                          enabled: !source.enabled
                        })
                      )
                    }
                    className="relative inline-flex h-[24px] w-[42px] shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                    style={{
                      backgroundColor: source.enabled
                        ? 'var(--poly-accent, #2F71E3)'
                        : 'var(--poly-surface-elevated, #25262d)'
                    }}
                  >
                    <span
                      className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                        source.enabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    title={`Remove ${source.name}`}
                    aria-label={`Remove ${source.name}`}
                    onClick={() => setPendingRemoval(source)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-transparent text-[#7c7d85] transition-colors hover:border-red-500/25 hover:bg-red-500/10 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="flex min-h-0 flex-col">
      <ConfirmDialog open={pendingRemoval !== null} title="Remove suggestion file"
        description={`Remove ${pendingRemoval?.name ?? 'this file'} from translation suggestions? Your original file will not be changed.`}
        confirmLabel="Remove" destructive
        onClose={() => setPendingRemoval(null)}
        onConfirm={async () => {
          if (!pendingRemoval || busy) return
          const id = pendingRemoval.id
          setPendingRemoval(null)
          await run(() => window.api.translationSuggestions.remove({ id }), 'Suggestion file removed.')
        }} />
      <header className="flex items-center justify-between gap-4 border-b border-neutral-800/50 px-6 py-4">
        <h2 className="text-sm font-medium text-neutral-200">Translation suggestions</h2>
        <span className="font-mono text-[11px] text-neutral-600">
          {loading ? 'Loading…' : `${sources.length} ${sources.length === 1 ? 'File' : 'Files'}`}
        </span>
      </header>
      <div className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-neutral-200">Suggestion files</h3>
          <p className="mt-1 text-xs leading-5 text-neutral-500">Choose which XML files provide suggestions in Translate. Disabled files stay available to enable again.</p>
        </div>
      {loading ? <div className="flex items-center gap-2 py-5 text-xs text-neutral-500"><Loader2 size={14} className="animate-spin" /> Loading files…</div>
        : sources.length === 0 ? <div className="rounded-lg border border-neutral-800 p-6 text-center text-sm text-neutral-500">No suggestion files. Add a localization XML to get started.</div>
        : <div className="space-y-2">{sources.map(source => (
          <div key={source.id} className="flex items-center gap-3 rounded-lg border border-neutral-800/80 bg-transparent px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-neutral-800/40 text-neutral-400"><FileText size={17} /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-neutral-200" title={source.name}>{source.name}</div>
              <div className="text-xs text-neutral-500">{!source.available ? 'File unavailable' : source.enabled ? 'Enabled' : 'Disabled — kept for later'}</div>
            </div>
            <button type="button" role="switch" aria-checked={source.enabled} disabled={busy || !source.available}
                aria-label={`Enable suggestions from ${source.name}`}
                onClick={() => void run(() => window.api.translationSuggestions.setEnabled({ id: source.id, enabled: !source.enabled }))}
                className={`relative h-5.5 w-9.5 shrink-0 cursor-pointer rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${source.enabled ? 'border-amber-500 bg-amber-500' : 'border-neutral-600 bg-neutral-800'}`}>
              <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${source.enabled ? 'translate-x-4' : ''}`} />
            </button>
            <button type="button" disabled={busy} title={`Remove ${source.name}`} aria-label={`Remove ${source.name}`}
              onClick={() => setPendingRemoval(source)}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-500 transition-colors hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-45"><Trash2 size={15} /></button>
          </div>
        ))}</div>}
      </div>
      <footer className="flex shrink-0 items-center justify-end border-t border-neutral-800/50 px-6 py-4">
        <button type="button" disabled={busy || loading}
          onClick={() => void run(() => window.api.translationSuggestions.add())}
          className="accent-solid-control inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add files
        </button>
      </footer>
    </section>
  )
}
