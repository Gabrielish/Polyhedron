import { ArrowRight, Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { UpdateState } from '../../../../preload/api-types'

export function TitleBarUpdatePill(): React.JSX.Element | null {
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const [updateState, setUpdateState] = useState<UpdateState | null>(null)

  useEffect(() => {
    let active = true
    const unsub = window.api?.update?.onState?.((state) => {
      if (!active) return
      setUpdateState(state)
    })
    return () => {
      active = false
      unsub?.()
    }
  }, [])

  if (
    !updateState ||
    (updateState.status !== 'available' &&
      updateState.status !== 'downloading' &&
      updateState.status !== 'downloaded' &&
      updateState.status !== 'force-downloaded')
  ) {
    return null
  }

  const version = 'version' in updateState && updateState.version ? updateState.version : ''

  const handleClick = () => {
    if (updateState.status === 'available') {
      void window.api.update.download().catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Unable to download the update.')
      })
    } else if (updateState.status === 'downloaded') {
      void window.api.update.install().catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Unable to restart and install the update.')
      })
    } else if (updateState.status === 'force-downloaded') {
      if (isMacOS) {
        void window.api.update.download().catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Unable to open the latest release.')
        })
      } else {
        void window.api.update.installForceUpdate().catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Unable to start the installer.')
        })
      }
    }
  }

  if (updateState.status === 'available') {
    const label = isMacOS && version ? `Update v${version}` : 'New version available'
    return (
      <button
        type="button"
        onClick={handleClick}
        style={{
          borderColor: 'color-mix(in srgb, var(--poly-accent, #2F71E3) 48%, var(--poly-border-strong, #2c2c35))',
          backgroundColor: 'color-mix(in srgb, var(--poly-accent, #2F71E3) 14%, var(--poly-surface, #15151a))'
        }}
        className="poly-dropdown-in group flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] leading-none font-medium text-[var(--poly-fg,#f1f1f1)] transition-all duration-200 hover:brightness-115"
      >
        <Download
          size={13}
          strokeWidth={2}
          className="shrink-0 transition-transform duration-200 group-hover:translate-y-0.5"
          style={{ color: 'var(--poly-accent, #2F71E3)' }}
        />
        <span>{label}</span>
      </button>
    )
  }

  if (updateState.status === 'downloading') {
    const percent = Math.max(0, Math.min(100, updateState.percent))
    const rounded = Math.round(percent)
    return (
      <div
        role="progressbar"
        aria-label={version ? `Downloading Polyhedron v${version}` : 'Downloading update'}
        aria-valuenow={rounded}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative isolate flex h-[30px] min-w-[164px] items-center justify-center overflow-hidden rounded-full border text-[12px] leading-none font-medium select-none transition-all duration-200"
        style={{
          borderColor: 'color-mix(in srgb, var(--poly-accent, #2F71E3) 55%, var(--poly-border-strong, #2c2c35))',
          background: `linear-gradient(to right, var(--poly-accent, #2F71E3) ${percent}%, var(--poly-surface, #17171c) ${percent}%)`
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5 text-[var(--poly-fg,#f1f1f1)]"
          style={{ clipPath: `inset(0 0 0 ${percent}%)` }}
        >
          <span className="flex items-center gap-1.5">
            <Download size={12} strokeWidth={2} />
            <span>Downloading…</span>
          </span>
          <span className="tabular-nums">{rounded}%</span>
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5 font-semibold"
          style={{
            clipPath: `inset(0 ${100 - percent}% 0 0)`,
            color: 'var(--poly-accent-foreground, #ffffff)'
          }}
        >
          <span className="flex items-center gap-1.5">
            <Download size={12} strokeWidth={2.2} />
            <span>Downloading…</span>
          </span>
          <span className="tabular-nums">{rounded}%</span>
        </span>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      style={{
        backgroundColor: 'var(--poly-accent, #2F71E3)',
        color: 'var(--poly-accent-foreground, #ffffff)',
        boxShadow: '0 2px 10px color-mix(in srgb, var(--poly-accent, #2F71E3) 34%, transparent)'
      }}
      className="poly-dropdown-in group flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-3.5 text-[12.5px] leading-none font-medium transition-all duration-150 hover:brightness-110"
    >
      <span>Restart to Update</span>
      <ArrowRight
        size={13.5}
        strokeWidth={2.1}
        className="shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
      />
    </button>
  )
}
