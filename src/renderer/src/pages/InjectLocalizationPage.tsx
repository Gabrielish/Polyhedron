import { Apple, FolderOpen, HardDriveDownload, Loader2, Monitor, Package } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useTranslationSession } from '@/context/TranslationSession'
import type { GameProfileId } from '@/features/translate/gameProfiles'

type TargetPlatform = 'windows' | 'macos'
type RunningJob = `${'base' | 'mod'}:${TargetPlatform}`

const INJECTION_GAMES: Array<{
  id: GameProfileId
  label: string
  baseTitle: string
  baseButton: string
  baseWinDesc: string
  baseMacDesc: string
  modWinPath: string
  modMacPath: string
  supportsModSettings: boolean
}> = [
  {
    id: 'bg3',
    label: "Baldur's Gate 3",
    baseTitle: 'Base Game (English.pak)',
    baseButton: 'Inject English.pak',
    baseWinDesc: "Installs the current translation into Baldur's Gate 3 English.pak on Windows.",
    baseMacDesc: "Installs the current translation into Baldur's Gate 3 English.pak on macOS.",
    modWinPath: "AppData\\Local\\Larian Studios\\Baldur's Gate 3\\Mods",
    modMacPath: "~/Documents/Larian Studios/Baldur's Gate 3/Mods",
    supportsModSettings: true
  },
  {
    id: 'dos2',
    label: 'Divinity: Original Sin 2',
    baseTitle: 'Base Game (Localization)',
    baseButton: 'Inject Localization',
    baseWinDesc: 'Installs english.xml & english.loca into Divinity: Original Sin 2 DefEd\\Data\\Localization\\English.',
    baseMacDesc: 'Installs english.xml & english.loca into Divinity: Original Sin 2 Data/Localization/English.',
    modWinPath: 'Documents\\Larian Studios\\Divinity Original Sin 2 Definitive Edition\\Mods',
    modMacPath: '~/Documents/Larian Studios/Divinity Original Sin 2 Definitive Edition/Mods',
    supportsModSettings: true
  },
  {
    id: 'dos1',
    label: 'Divinity: Original Sin',
    baseTitle: 'Base Game (Localization)',
    baseButton: 'Inject Localization',
    baseWinDesc: 'Installs english.xml into Divinity: Original Sin Enhanced Edition Data\\Localization\\English.',
    baseMacDesc: 'Installs english.xml into Divinity: Original Sin Enhanced Edition Data/Localization/English.',
    modWinPath: 'Documents\\Larian Studios\\Divinity Original Sin Enhanced Edition\\Mods',
    modMacPath: '~/Documents/Larian Studios/Divinity Original Sin Enhanced Edition/Mods',
    supportsModSettings: false
  }
]

export function InjectLocalizationPage({
  embedded = false,
  renderGameSelect
}: {
  embedded?: boolean
  renderGameSelect?: (
    value: GameProfileId,
    onChange: (next: GameProfileId) => void,
    options: Array<{ value: string; label: string }>
  ) => React.ReactNode
}): React.JSX.Element {
  const session = useTranslationSession()
  const [selectedGame, setSelectedGame] = useState<GameProfileId>(session.gameProfile ?? 'bg3')
  const [running, setRunning] = useState<RunningJob | null>(null)
  const [autoEnableMod, setAutoEnableMod] = useState(true)
  const isMacOS = navigator.platform.toLowerCase().includes('mac')

  useEffect(() => {
    if (session.gameProfile) setSelectedGame(session.gameProfile)
  }, [session.gameProfile])

  const game = INJECTION_GAMES.find((item) => item.id === selectedGame) ?? INJECTION_GAMES[0]!
  const gameOptions = INJECTION_GAMES.map((item) => ({ value: item.id, label: item.label }))

  const inject = async (platform: TargetPlatform) => {
    if (session.phase !== 'loaded' || session.entries.length === 0) {
      toast.error('Load a localization file in Translate first.')
      return
    }

    setRunning(`base:${platform}`)
    try {
      await window.api.mod.injectLocalizationPak({
        platform,
        gameProfile: selectedGame,
        entries: session.entries
      })
      toast.success(
        selectedGame === 'bg3'
          ? 'English.pak injected successfully.'
          : `${game.label} localization injected successfully.`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.error(message)
    } finally {
      setRunning(null)
    }
  }

  const injectMod = async (platform: TargetPlatform) => {
    if (session.phase !== 'loaded' || session.entries.length === 0) {
      toast.error('Load a localization file in Translate first.')
      return
    }

    setRunning(`mod:${platform}`)
    try {
      const result = await window.api.mod.injectModPak({
        platform,
        gameProfile: selectedGame,
        modName: session.modName || 'PolyhedronMod',
        targetLang: session.targetLang || 'en',
        bg3LanguageFolder: 'English',
        autoEnable: game.supportsModSettings ? autoEnableMod : false,
        entries: session.entries
      })
      const fileName = result.pakPath.split(/[\\/]/).pop() ?? 'mod.pak'
      toast.success(
        result.enabledInModSettings
          ? `${fileName} installed and enabled in modsettings.lsx.`
          : `${fileName} installed into ${game.label} Mods folder.`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.error(message)
    } finally {
      setRunning(null)
    }
  }

  const openModsFolder = async () => {
    try {
      await window.api.mod.openModsFolder({
        platform: isMacOS ? 'macos' : 'windows',
        gameProfile: selectedGame
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to open Mods folder.')
    }
  }

  if (embedded) {
    const winEnabled = !isMacOS
    const macEnabled = isMacOS

    return (
      <div className="inject-localization-page-embedded space-y-7">
        <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Target game</div>
              <p className="mt-0.5 text-[12px] text-[#83858f]">
                Choose which game receives the injected localization or mod package.
              </p>
            </div>
            <div className="shrink-0">
              {renderGameSelect ? (
                renderGameSelect(selectedGame, setSelectedGame, gameOptions)
              ) : (
                <div className="w-52">
                  <ThemedSelect
                    value={selectedGame}
                    onChange={(value) => setSelectedGame(value as GameProfileId)}
                    options={gameOptions}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            {game.baseTitle}
          </h3>
          {session.phase !== 'loaded' ? (
            <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-4 text-[13px] text-[#83858f]">
              Load a project in Translate first to inject into {game.label}.
            </div>
          ) : (
            <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
              <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!winEnabled ? 'opacity-50' : ''}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Monitor size={16} className="shrink-0 text-[#9a9ba6]" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject for Windows</div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">{game.baseWinDesc}</p>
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
                  {running === 'base:windows' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'base:windows' ? 'Injecting…' : isMacOS ? 'Windows only' : game.baseButton}
                </button>
              </div>
              <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!macEnabled ? 'opacity-50' : ''}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Apple size={16} className="shrink-0 text-[#9a9ba6]" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject for macOS</div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">{game.baseMacDesc}</p>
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
                  {running === 'base:macos' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'base:macos' ? 'Injecting…' : !isMacOS ? 'macOS only' : game.baseButton}
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              Mod Translation (.pak)
            </h3>
            <button
              type="button"
              onClick={() => void openModsFolder()}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#141418)] px-3 text-[11.5px] font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
            >
              <FolderOpen size={12.5} />
              Open Mods folder
            </button>
          </div>
          {session.phase !== 'loaded' ? (
            <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-4 text-[13px] text-[#83858f]">
              Load a mod translation project in Translate first to install it into the {game.label} Mods folder.
            </div>
          ) : (
            <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
              <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!winEnabled ? 'opacity-50' : ''}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Monitor size={16} className="shrink-0 text-[#9a9ba6]" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject Mod for Windows</div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                      Builds and installs {session.modName || 'this project'} as a .pak into {game.modWinPath}.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={running !== null || !winEnabled}
                  onClick={() => {
                    if (winEnabled) void injectMod('windows')
                  }}
                  className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {running === 'mod:windows' ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} aria-hidden="true" />}
                  {running === 'mod:windows' ? 'Injecting…' : isMacOS ? 'Windows only' : 'Inject Mod .pak'}
                </button>
              </div>

              <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!macEnabled ? 'opacity-50' : ''}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Apple size={16} className="shrink-0 text-[#9a9ba6]" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Inject Mod for macOS</div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                      Builds and installs {session.modName || 'this project'} as a .pak into {game.modMacPath}.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={running !== null || !macEnabled}
                  onClick={() => {
                    if (macEnabled) void injectMod('macos')
                  }}
                  className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {running === 'mod:macos' ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} aria-hidden="true" />}
                  {running === 'mod:macos' ? 'Injecting…' : !isMacOS ? 'macOS only' : 'Inject Mod .pak'}
                </button>
              </div>

              {game.supportsModSettings && (
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                      Auto-enable in modsettings.lsx
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                      Automatically registers the injected mod in {game.label} (creates a .bak backup first).
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Auto-enable in modsettings.lsx"
                    aria-checked={autoEnableMod}
                    onClick={() => setAutoEnableMod((v) => !v)}
                    style={autoEnableMod ? { backgroundColor: 'var(--poly-accent)', borderColor: 'var(--poly-accent)' } : undefined}
                    className={`relative h-[22px] w-10 shrink-0 cursor-pointer rounded-full border transition-colors ${
                      autoEnableMod ? '' : 'border-[#30303a] bg-[#212128]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                        autoEnableMod ? 'translate-x-[18px]' : ''
                      }`}
                    />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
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
              Install the current translation into {game.label}.
            </p>
          </div>
        </div>

        {session.phase !== 'loaded' ? (
          <div className="rounded-xl border border-[#1f2329] bg-[#131518] p-6 text-sm text-neutral-500">
            Load a localization file in Translate first.
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div
                className={`workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416] p-6 text-left ${isMacOS ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <div className="mb-4 flex items-center justify-between">
                  <Monitor size={24} className="text-amber-400" />
                  <span className="text-xs text-neutral-600">Windows</span>
                </div>
                <div className="font-medium">Inject for Windows</div>
                <div className="mt-1 text-xs leading-5 text-neutral-500">
                  {game.baseWinDesc}
                </div>
                <button
                  type="button"
                  disabled={running !== null || isMacOS}
                  onClick={() => {
                    if (!isMacOS) void inject('windows')
                  }}
                  className="accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {running === 'base:windows' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'base:windows'
                    ? 'Injecting…'
                    : isMacOS
                      ? 'Unavailable on macOS'
                      : game.baseButton}
                </button>
              </div>
              <div
                className={`workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416] p-6 text-left ${!isMacOS ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <div className="mb-4 flex items-center justify-between">
                  <Apple size={24} className="text-amber-400" />
                  <span className="text-xs text-neutral-600">macOS</span>
                </div>
                <div className="font-medium">Inject for macOS</div>
                <div className="mt-1 text-xs leading-5 text-neutral-500">
                  {game.baseMacDesc}
                </div>
                <button
                  type="button"
                  disabled={running !== null || !isMacOS}
                  onClick={() => {
                    if (isMacOS) void inject('macos')
                  }}
                  className="accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {running === 'base:macos' ? <Loader2 size={13} className="animate-spin" /> : <HardDriveDownload size={13} aria-hidden="true" />}
                  {running === 'base:macos'
                    ? 'Injecting…'
                    : isMacOS
                      ? game.baseButton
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
