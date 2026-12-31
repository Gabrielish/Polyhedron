import { Check, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { TranslationSession } from '../types'
import { getDiacriticsProfile, LanguageDiacritics } from './RomanianDiacritics'
import { TranslationStats } from './TranslationStats'

interface EditorHeaderProps {
  session: TranslationSession
  fileName: string
  isSaving: boolean
  translatedCount: number
  total: number
  pct: number
  batchCompleted: number
  batchTotal: number
  verifiedCount: number
  onSave: () => Promise<void>
}

export function EditorHeader({
  session,
  fileName,
  isSaving,
  translatedCount,
  total,
  pct,
  batchCompleted,
  batchTotal,
  verifiedCount,
  onSave
}: EditorHeaderProps): React.JSX.Element {
  const { t } = useAppTranslation(['translate', 'common'])
  const [showDiacritics, setShowDiacritics] = useState(false)
  const diacriticsProfile = getDiacriticsProfile(session.targetLang)
  const saving = isSaving || session.autoSaveStatus === 'saving'
  const pending = !saving && session.autoSaveStatus === 'pending'

  useEffect(() => {
    window.dispatchEvent(new Event('polyhedron:status-tabs-host-ready'))
  }, [])

  return (
    <div
      className="app-page-header editor-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)] px-5 py-2 select-none"
      data-file={fileName}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Compact filter segmented pill + Filters popover portal */}
        <div id="translation-status-tabs" className="flex min-h-7.5 min-w-0 flex-1 flex-wrap items-center gap-1.5" />

        {/* Right: Language diacritics + quiet auto-save + progress bar on far right */}
        <div className="flex shrink-0 items-center gap-2">
          {diacriticsProfile && (
            <div className="flex items-center gap-1.5">
              {showDiacritics && <LanguageDiacritics targetLang={session.targetLang} />}
              <AppTooltip
                label={`${diacriticsProfile.language} diacritics`}
                placement="bottom"
                focusable={false}
              >
                <button
                  type="button"
                  onClick={() => setShowDiacritics((visible) => !visible)}
                  aria-expanded={showDiacritics}
                  className={`flex h-7 cursor-pointer items-center rounded-full border px-2.5 font-mono text-[11px] font-medium transition-colors ${
                    showDiacritics
                      ? 'border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] text-[var(--poly-fg,#ffffff)]'
                      : 'border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#141418)] text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                  }`}
                >
                  {diacriticsProfile.badge}
                </button>
              </AppTooltip>
            </div>
          )}

          {/* Quiet Auto-Save status chip */}
          <AppTooltip
            label={saving ? 'Saving…' : pending ? 'Unsaved · Save' : 'Save now'}
            placement="bottom"
            focusable={false}
          >
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={saving}
              aria-label={t('editor.save')}
              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#83858f] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white disabled:cursor-wait"
            >
              {saving ? (
                <>
                  <Loader2 size={12} className="animate-spin text-[#bcbdc5]" />
                  <span>Saving…</span>
                </>
              ) : pending ? (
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

          <TranslationStats
            translatedCount={translatedCount}
            total={total}
            pct={pct}
            verifiedCount={verifiedCount}
            batchCompleted={batchCompleted}
            batchTotal={batchTotal}
          />
        </div>
      </div>
    </div>
  )
}
