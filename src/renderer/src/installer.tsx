import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  Check,
  Download,
  FolderOpen,
  Minus,
  ShieldCheck,
  X
} from 'lucide-react'
import { PolyhedronMark } from './components/shared/PolyhedronMark'
import { applyTheme } from './context/ThemeContext'
import type { InstallerAPI, InstallerStatus } from '../../preload/installer-types'
import { installerProgress } from '../../preload/installer-progress'
import './assets/main.css'
import './installer.css'

declare global {
  interface Window {
    installer: InstallerAPI
  }
}

applyTheme('liquid-glass', '#A7F175', 'black')

const PHASES: Array<{ id: NonNullable<InstallerStatus['phase']>; label: string; headline: string }> = [
  { id: 'preparing', label: 'Preparing', headline: 'Preparing installation' },
  { id: 'extracting', label: 'Extracting', headline: 'Extracting application files' },
  { id: 'copying', label: 'Copying', headline: 'Copying files to destination' },
  { id: 'finalizing', label: 'Finalizing', headline: 'Creating shortcuts & finalizing' }
]

function phaseIndex(phase: InstallerStatus['phase']): number {
  const index = PHASES.findIndex((item) => item.id === phase)
  return index >= 0 ? index : 0
}

function Installer(): React.JSX.Element {
  const [status, setStatus] = useState<InstallerStatus | null>(null)
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const poll = (): void => {
      void window.installer
        .status()
        .then((next) => {
          if (!active) return
          setStatus(next)
          setTarget((previous) => previous || next.target)
        })
        .catch(() => {
          if (active) setError('Unable to contact Setup. Please open the installer again.')
        })
    }
    poll()
    const timer = setInterval(poll, 100)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const visualProgress = status ? installerProgress(status.state, status.progress) : undefined
  const installing = status?.state === 'installing'
  const done = status?.state === 'done'
  const failed = status?.state === 'error'
  const pct = done ? 100 : Math.round(visualProgress ?? 0)
  const activePhaseIndex = done ? PHASES.length : phaseIndex(status?.phase)
  const currentPhase = PHASES[Math.min(activePhaseIndex, PHASES.length - 1)]

  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message.replace(/^Error invoking remote method '[^']+': Error: /, '')
          : String(cause)
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="setup-shell flex h-screen flex-col">
      <header className="setup-title flex h-11 shrink-0 items-center justify-between border-b border-white/[0.06] pl-4">
        <div className="flex items-center gap-2.5 text-[12.5px] font-medium text-[#b5b8c2]">
          <PolyhedronMark className="h-4 w-4 text-[var(--poly-accent)]" />
          <span>Polyhedron Setup</span>
        </div>
        <div className="setup-no-drag flex h-full items-stretch">
          <button
            type="button"
            className="setup-win-btn"
            aria-label="Minimize"
            onClick={() => void window.installer.minimize()}
          >
            <Minus size={13} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="setup-win-btn setup-win-btn--close"
            disabled={installing}
            aria-label="Close"
            onClick={() => void window.installer.close()}
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-5 px-7 py-6">
        <div className="flex items-center gap-4">
          <div className="setup-icon-badge flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px]">
            <PolyhedronMark className="h-8 w-8 text-[var(--poly-accent)]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight text-[#f3f4f6]">
              {done
                ? 'Ready to translate'
                : failed
                  ? 'Installation interrupted'
                  : installing
                    ? 'Installing Polyhedron'
                    : 'Welcome to Polyhedron'}
            </h1>
            <p className="mt-0.5 text-[13px] text-[#8e929e]">
              {done
                ? 'Polyhedron is installed and ready to open.'
                : installing
                  ? 'Setting up your translation workspace.'
                  : 'Your workspace for game translations.'}
            </p>
          </div>
        </div>

        <section className="setup-card app-panel-surface flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#e8eaef]">
              <FolderOpen size={15} className="text-[var(--poly-accent)]" />
              <span>
                {done
                  ? 'Installation complete'
                  : installing
                    ? 'Installation progress'
                    : 'Installation folder'}
              </span>
            </div>
            {(installing || done) && (
              <span className="text-[12.5px] font-semibold tabular-nums text-[#f3f4f6]">
                {pct}%
              </span>
            )}
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4 p-5">
            {installing ? (
              <>
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-[#e8eaef]">{currentPhase.headline}</span>
                    <span className="text-[12px] text-[#8e929e]">
                      Step {Math.min(activePhaseIndex + 1, PHASES.length)} of {PHASES.length}
                    </span>
                  </div>

                  <div
                    className="setup-progress-track bg-neutral-800"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={
                        visualProgress === undefined
                          ? 'setup-progress h-full rounded-full bg-amber-500'
                          : 'setup-progress-fill bg-amber-500'
                      }
                      style={{ width: visualProgress === undefined ? '33.333%' : `${Math.max(2, pct)}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {PHASES.map((step, index) => {
                      const completed = index < activePhaseIndex
                      const current = index === activePhaseIndex
                      return (
                        <div
                          key={step.id}
                          className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[11.5px]"
                        >
                          {completed ? (
                            <Check size={12} className="shrink-0 text-[var(--poly-accent)]" />
                          ) : (
                            <span
                              className={
                                current
                                  ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--poly-accent)] animate-pulse'
                                  : 'h-1.5 w-1.5 shrink-0 rounded-full bg-white/20'
                              }
                            />
                          )}
                          <span
                            className={
                              completed || current
                                ? 'truncate font-medium text-[#e8eaef]'
                                : 'truncate text-[#6e7280]'
                            }
                          >
                            {step.label}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <p className="flex items-center gap-2 text-[12px] text-[#7c808e]">
                  <ShieldCheck size={14} className="shrink-0 text-[#8e929e]" />
                  Existing projects and settings are preserved.
                </p>
              </>
            ) : done ? (
              <>
                <div className="space-y-4">
                  <div className="setup-progress-track bg-neutral-800">
                    <div className="setup-progress-fill bg-amber-500" style={{ width: '100%' }} />
                  </div>
                  <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#f3f4f6]">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--poly-accent)]/15 text-[var(--poly-accent)]">
                      <Check size={14} strokeWidth={2.5} />
                    </span>
                    <span>Successfully installed</span>
                  </div>
                  <p className="break-all rounded-xl border border-white/[0.06] bg-[#0c0c10] px-3.5 py-2.5 font-mono text-[11.5px] text-[#9ea3b0]">
                    {status?.target}
                  </p>
                </div>
                <p className="flex items-center gap-2 text-[12px] text-[#7c808e]">
                  <ShieldCheck size={14} className="shrink-0 text-[#8e929e]" />
                  All existing projects and settings were preserved.
                </p>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  <p className="text-[12.5px] text-[#9ea3b0]">
                    Install for your Windows account. Choose where to keep the application.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Installation folder"
                      value={target}
                      disabled={busy || failed || !status}
                      onChange={(event) => setTarget(event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#0c0c10] px-3.5 text-[12.5px] text-[#e8eaef] outline-none transition-colors focus:border-white/[0.22]"
                    />
                    <button
                      type="button"
                      className="setup-pill-btn shrink-0"
                      disabled={busy || failed || !status}
                      onClick={() =>
                        void run(async () => {
                          const folder = await window.installer.browse()
                          if (folder) setTarget(folder)
                        })
                      }
                    >
                      <FolderOpen size={14} />
                      Browse
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[12px] text-[#7c808e]">
                  <ShieldCheck size={14} className="shrink-0 text-[#8e929e]" />
                  Existing projects and settings are preserved.
                </div>
              </>
            )}

            {(error || status?.error || failed) && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2 text-[12px] text-red-300"
              >
                {error || status?.error || 'Setup could not complete. Close it and run the installer again.'}
              </p>
            )}
          </div>
        </section>
      </main>

      <footer className="flex h-[68px] shrink-0 items-center justify-between border-t border-white/[0.06] px-7">
        <span className="text-[12px] text-[#7c808e]">
          Polyhedron {status?.version ?? ''}
          {status?.preview ? ' · Preview' : ''}
        </span>
        <div className="flex items-center gap-2">
          {failed ? (
            <button
              type="button"
              className="setup-pill-btn"
              disabled={busy}
              onClick={() => void window.installer.close()}
            >
              Close
            </button>
          ) : (
            <button
              type="button"
              className="setup-cta-btn"
              disabled={installing || busy || !status}
              onClick={() =>
                void run(() =>
                  done ? window.installer.launch() : window.installer.install(target)
                )
              }
            >
              {done ? <ArrowRight size={14} /> : <Download size={14} />}
              {done ? 'Open Polyhedron' : installing ? `Installing ${pct}%` : 'Install'}
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Installer />)
