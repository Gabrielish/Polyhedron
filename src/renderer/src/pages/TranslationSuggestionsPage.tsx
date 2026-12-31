import { Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import type { SuggestionSource } from '../../../shared/translation-suggestions'

export function TranslationSuggestionsPage({
  onReady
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
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-red-500/12 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-45"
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
