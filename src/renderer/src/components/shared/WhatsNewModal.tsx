import {
  BookText,
  FlaskConical,
  History,
  Layers,
  NotebookPen,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Wrench,
  X
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  RELEASE_NOTES,
  type ReleaseChangeTag,
  type ReleaseIconName
} from '@/data/releases'
import { AppIconBadge } from './PolyhedronMark'

function ReleaseIcon({ name }: { name: ReleaseIconName }): React.JSX.Element {
  switch (name) {
    case 'search':
      return <ScanSearch size={15} />
    case 'sliders':
      return <SlidersHorizontal size={15} />
    case 'swords':
      return <Swords size={15} />
    case 'notes':
      return <NotebookPen size={15} />
    case 'history':
      return <History size={15} />
    case 'flask':
      return <FlaskConical size={15} />
    case 'book':
      return <BookText size={15} />
    case 'layers':
      return <Layers size={15} />
    case 'wrench':
      return <Wrench size={15} />
    default:
      return <Sparkles size={15} />
  }
}

function tagClassName(tag: ReleaseChangeTag): string {
  switch (tag) {
    case 'New':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
    case 'Improved':
      return 'border-sky-500/25 bg-sky-500/10 text-sky-300'
    case 'Fixed':
      return 'border-white/[0.1] bg-white/[0.05] text-[#b8bcc8]'
  }
}

export function WhatsNewModal({
  open,
  version,
  onClose
}: {
  open: boolean
  version: string
  onClose: () => void
}): React.JSX.Element | null {
  const defaultVersion =
    RELEASE_NOTES.find((item) => item.version === version)?.version ?? RELEASE_NOTES[0].version
  const [selectedVersion, setSelectedVersion] = useState(defaultVersion)

  useEffect(() => {
    if (open) setSelectedVersion(defaultVersion)
  }, [open, defaultVersion])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  if (!open) return null

  const activeRelease =
    RELEASE_NOTES.find((item) => item.version === selectedVersion) ?? RELEASE_NOTES[0]
  const isCurrentInstalled = activeRelease.version === (version || RELEASE_NOTES[0].version)

  return createPortal(
    <div
      className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="app-modal-panel flex max-h-[min(700px,88vh)] w-full max-w-[680px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
      >
        <header className="shrink-0 border-b border-[var(--poly-border,#1c1c23)] px-6 pt-5 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <AppIconBadge className="h-11 w-11 rounded-[13px]" markClassName="h-6 w-6" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    id="whats-new-title"
                    className="text-[17px] font-semibold tracking-tight text-[var(--poly-fg,#f3f4f6)]"
                  >
                    What&apos;s new in Polyhedron
                  </h2>
                  <span className="rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#15151b)] px-2 py-0.5 font-mono text-[11px] font-medium text-[#c8cbd6]">
                    v{activeRelease.version}
                  </span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-[#8b8e9a]">
                  {activeRelease.date}
                  {isCurrentInstalled ? ' · Installed version' : ' · Previous release'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#222229)] hover:text-white"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Release versions"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--poly-border,#1f1f27)] bg-[var(--poly-surface-deep,#0e0e12)] p-1"
            >
              {RELEASE_NOTES.map((release) => {
                const selected = release.version === activeRelease.version
                return (
                  <button
                    key={release.version}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedVersion(release.version)}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors ${
                      selected
                        ? 'bg-[var(--poly-surface-elevated,#23232c)] text-white'
                        : 'text-[#848794] hover:text-[#d5d7e0]'
                    }`}
                  >
                    <span>v{release.version}</span>
                    {release.version === (version || RELEASE_NOTES[0].version) && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--poly-accent)' }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </header>

        <div className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <p className="mb-4 text-[13.5px] leading-relaxed text-[#b9bcc7]">
            {activeRelease.headline}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {activeRelease.highlights.map((item) => (
              <article
                key={item.title}
                className="flex flex-col gap-2.5 rounded-2xl border border-[var(--poly-border,#1e1e26)] bg-[var(--poly-surface,#121216)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-[#d7dae4]">
                    <ReleaseIcon name={item.icon} />
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${tagClassName(item.tag)}`}
                  >
                    {item.tag}
                  </span>
                </div>
                <div>
                  <h3 className="text-[13.5px] font-medium text-[var(--poly-fg,#f3f4f6)]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#8d909c]">
                    {item.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
