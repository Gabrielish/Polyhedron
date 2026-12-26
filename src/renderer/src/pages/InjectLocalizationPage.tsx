import { Apple, HardDriveDownload, Loader2, Monitor } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslationSession } from '@/context/TranslationSession'

type TargetPlatform = 'windows' | 'macos'

export function InjectLocalizationPage({
  embedded = false
}: {
  embedded?: boolean
}): React.JSX.Element {
  const session = useTranslationSession()
  const [running, setRunning] = useState<TargetPlatform | null>(null)
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const isBg3Profile = session.gameProfile === 'bg3'

  const inject = async (platform: TargetPlatform) => {
    if (!isBg3Profile) {
      toast.error("Injection is only available for the Baldur's Gate 3 profile.")
      return
    }
    if (session.phase !== 'loaded' || session.entries.length === 0) {
      toast.error('Load a localization XML in Translate first.')
      return
    }

    setRunning(platform)
    try {
      await window.api.mod.injectLocalizationPak({
        platform,
        entries: session.entries
      })
      toast.success('English.pak injected successfully.')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.error(message)
    } finally {
      setRunning(null)
    }
  }

  if (embedded) {
    const winEnabled = !isMacOS && isBg3Profile
    const macEnabled = isMacOS && isBg3Profile

    return (
      <div className="inject-localization-page-embedded">
        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
          Baldur&apos;s Gate 3
        </h3>
        {session.phase !== 'loaded' ? (
          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-4 text-[13px] text-[#83858f]">
            Load a localization XML in Translate first to inject into English.pak.
          </div>
        ) : (
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!winEnabled ? 'opacity-50' : ''}`}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Monitor size={16} className="shrink-0 text-[#9a9ba6]" />
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject for Windows</div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    Installs the current translation into Baldur&apos;s Gate 3 English.pak on Windows.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={running !== null || !winEnabled}
                onClick={() => {
                  if (winEnabled) void inject('windows')
                }}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {running === 'windows' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                {running === 'windows' ? 'Injecting…' : isMacOS ? 'Windows only' : 'Inject English.pak'}
              </button>
            </div>
            <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!macEnabled ? 'opacity-50' : ''}`}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Apple size={16} className="shrink-0 text-[#9a9ba6]" />
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject for macOS</div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    Installs the current translation into Baldur&apos;s Gate 3 English.pak on macOS.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={running !== null || !macEnabled}
                onClick={() => {
                  if (macEnabled) void inject('macos')
                }}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {running === 'macos' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                {running === 'macos' ? 'Injecting…' : !isMacOS ? 'macOS only' : 'Inject English.pak'}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className={`inject-localization-page flex min-h-0 flex-col overflow-y-auto text-neutral-200 ${embedded ? 'inject-localization-page-embedded h-auto p-0' : 'h-full p-8'}`}
    >
      <div className={embedded ? 'w-full' : 'mx-auto w-full max-w-4xl'}>
        <div className="app-page-header mb-8 flex items-center gap-3">
          <HardDriveDownload className="shrink-0 text-amber-400" size={20} />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">Inject Localization</h1>
            <p className="mt-1 text-sm text-neutral-500">
              Install the current translation into the game&apos;s English.pak file.
            </p>
          </div>
        </div>

        {session.phase !== 'loaded' ? (
          <div className="rounded-xl border border-[#1f2329] bg-[#131518] p-6 text-sm text-neutral-500">
            Load a localization XML in Translate first.
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div
                className={`workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416] p-6 text-left ${isMacOS || !isBg3Profile ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <div className="mb-4 flex items-center justify-between">
                  <Monitor size={24} className="text-amber-400" />
                  <span className="text-xs text-neutral-600">Windows</span>
                </div>
                <div className="font-medium">Inject for Windows</div>
                <div className="mt-1 text-xs leading-5 text-neutral-500">
                  Installs the translation in Baldur&apos;s Gate 3 on Windows.
                </div>
                <button
                  type="button"
                  disabled={running !== null || isMacOS || !isBg3Profile}
                  onClick={() => {
                    if (!isMacOS) void inject('windows')
                  }}
                  className="accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {running === 'windows' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'windows'
                    ? 'Injecting…'
                    : isMacOS
                      ? 'Unavailable on macOS'
                      : 'Inject English.pak'}
                </button>
              </div>
              <div
                className={`workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416] p-6 text-left ${!isMacOS || !isBg3Profile ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <div className="mb-4 flex items-center justify-between">
                  <Apple size={24} className="text-amber-400" />
                  <span className="text-xs text-neutral-600">macOS</span>
                </div>
                <div className="font-medium">Inject for macOS</div>
                <div className="mt-1 text-xs leading-5 text-neutral-500">
                  Installs the translation in Baldur&apos;s Gate 3 on macOS.
                </div>
                <button
                  type="button"
                  disabled={running !== null || !isMacOS || !isBg3Profile}
                  onClick={() => {
                    if (isMacOS) void inject('macos')
                  }}
                  className="accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {running === 'macos' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'macos'
                    ? 'Injecting…'
                    : isMacOS
                      ? 'Inject English.pak'
                      : 'Unavailable on Windows'}
                </button>
              </div>
            </div>
          </>
        )}

      </div>
    </div>
  )
}
