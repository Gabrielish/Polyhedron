import { ChevronRight, FolderOpen, FolderPlus, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import logoSvg from '@/assets/polyhedron-logo.svg?raw'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { ModInfo } from '@/types'
import type { TranslationSession } from '../types'

interface TranslateIdleScreenProps {
  session: TranslationSession
}

const LOGO_PATH = logoSvg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1] ?? ''

export function TranslateIdleScreen({ session }: TranslateIdleScreenProps): React.JSX.Element {
  const { t } = useAppTranslation(['translate', 'common'])
  const [recentMods, setRecentMods] = useState<ModInfo[]>([])

  const isLoading = session.phase === 'loading' || session.autoOpening
  const loadingProgress = session.loadingProgress

  useEffect(() => {
    if (isLoading) return
    let active = true
    void window.api.mod
      .getAll({ lang1: session.sourceLang, lang2: session.targetLang })
      .then((mods) => {
        if (active) setRecentMods(mods.filter((m) => Boolean(m.lastFilePath)).slice(0, 6))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [isLoading, session.sourceLang, session.targetLang])

  const loadingLabel = (() => {
    if (session.autoOpening && session.phase !== 'loading') {
      return 'Opening last project…'
    }
    const baseLabel = session.loadingLabel || t('setup.loadingEditor', { ns: 'translate' })
    if (!loadingProgress) return baseLabel
    if (loadingProgress.phase === 'unpacking')
      return t('setup.loadingUnpacking', { ns: 'translate' })
    if (loadingProgress.phase === 'parsing') return t('setup.loadingParsing', { ns: 'translate' })
    if (loadingProgress.phase === 'loading-cache')
      return t('setup.loadingCache', { ns: 'translate' })
    if (loadingProgress.phase === 'matching')
      return t('setup.loadingMatching', {
        ns: 'translate',
        processed: loadingProgress.processed.toLocaleString(),
        total: loadingProgress.total.toLocaleString()
      })
    return baseLabel
  })()

  const openProjectModal = (mode: 'new' | 'manage') => {
    window.dispatchEvent(new CustomEvent('polyhedron:open-project-modal', { detail: { mode } }))
  }

  const quickOpenMod = async (mod: ModInfo) => {
    if (!mod.lastFilePath) {
      openProjectModal('manage')
      return
    }
    try {
      await session.loadSession(
        mod.lastFilePath,
        session.sourceLang,
        session.targetLang,
        mod.name,
        { storedPath: mod.lastFilePath, gameProfile: session.gameProfile }
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to open project.')
      session.resetSession()
    }
  }

  if (isLoading) {
    const matchPercent =
      loadingProgress?.phase === 'matching' && loadingProgress.total > 0
        ? Math.min(100, Math.max(2, (loadingProgress.processed / loadingProgress.total) * 100))
        : null

    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-[var(--poly-bg,#0c0c0f)] p-6">
        <div className="translate-loading-card w-full max-w-sm rounded-[20px] border border-[var(--poly-border-strong,#25252e)] bg-[var(--poly-surface,#121216)] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface-deep,#0c0c10)] text-[var(--poly-accent)]">
              <Loader2 size={17} className="animate-spin" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {session.modName || 'Polyhedron'}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-[#83858f]">{loadingLabel}</div>
            </div>
          </div>
          <div className="mt-4">
            {matchPercent !== null ? (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--poly-surface-deep,#0a0a0d)]">
                <div
                  className="h-full rounded-full bg-[var(--poly-accent)] transition-[width] duration-150"
                  style={{ width: `${matchPercent}%` }}
                />
              </div>
            ) : (
              <div className="poly-loading-bar rounded-full" />
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-[var(--poly-bg,#0c0c0f)] p-6">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <div
          className="mb-7 select-none text-[64px] leading-none tracking-[0.02em] text-[#bcbdc5]"
          style={{ fontFamily: '"Breathe Fire III", serif' }}
        >
          Polyhedron
        </div>

        <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
          No project open
        </h1>
        <p className="mt-1.5 flex flex-wrap items-center justify-center gap-1 text-[13px] text-[#83858f]">
          <span>Create a new translation project or open one from</span>
          <span className="inline-flex h-[20px] w-[20px] select-none items-center justify-center rounded-md border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#16161c)] text-[var(--poly-fg,#e5e5e8)]">
            <svg
              aria-hidden="true"
              className="h-3 w-3 shrink-0"
              viewBox="0 0 1551 1814"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path fill="currentColor" d={LOGO_PATH} />
            </svg>
          </span>
          <ChevronRight size={12} className="shrink-0 opacity-60" aria-hidden="true" />
          <span>
            <span className="font-medium text-[var(--poly-fg,#e5e5e8)]">File</span>.
          </span>
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => openProjectModal('new')}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
          >
            <FolderPlus size={14} />
            New Project
          </button>
          {recentMods.length > 0 && (
            <button
              type="button"
              onClick={() => openProjectModal('manage')}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border,#23232b)] bg-transparent px-4 text-[12.5px] font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-[var(--poly-fg,#f1f1f1)]"
            >
              <FolderOpen size={14} />
              Manage Projects
            </button>
          )}
        </div>

        {recentMods.length > 0 && (
          <div className="mt-7 w-full space-y-1.5 text-left">
            <div className="px-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#6d6f79]">
              Local projects
            </div>
            <div className="divide-y divide-[var(--poly-border,#1e1e26)] overflow-hidden rounded-2xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)]">
              {recentMods.map((mod) => {
                const percent =
                  mod.totalStrings > 0
                    ? ((mod.translatedStrings / mod.totalStrings) * 100).toFixed(2)
                    : null
                return (
                  <button
                    key={mod.name}
                    type="button"
                    onClick={() => void quickOpenMod(mod)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--poly-surface-elevated,#1d1d24)]"
                  >
                    <span className="truncate text-[13px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                      {mod.name}
                    </span>
                    {percent !== null && (
                      <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-[#83858f]">
                        {percent}%
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
