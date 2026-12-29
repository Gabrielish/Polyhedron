import { Archive, Download, FileDown, FileUp, FolderSync, Loader2, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useTranslationSession } from '@/context/TranslationSession'
import { ExportControls } from '@/features/translate/components/ExportControls'
import { PackageExportModal } from '@/features/translate/components/PackageExportModal'
import type { GameProfileId } from '@/features/translate/gameProfiles'
import { useTranslationExport } from '@/features/translate/hooks/useTranslationExport'
import type { Language } from '@/types'
import { InjectLocalizationPage } from './InjectLocalizationPage'
import { ModsPage } from './ModsPage'

const QUICK_EXPORT_GAMES: Array<{
  id: GameProfileId
  label: string
  winDescription: string
  macDescription: string
  winButton: string
  macButton: string
}> = [
  {
    id: 'bg3',
    label: "Baldur's Gate 3",
    winDescription: 'Builds a standalone English.pak for the base game without mod metadata (meta.lsx). Drop into Data\\Localization\\ or share directly.',
    macDescription: 'Builds a standalone English.pak for the base game without mod metadata (meta.lsx). Drop into Data/Localization/ or share directly.',
    winButton: 'Export English.pak',
    macButton: 'Export English.pak'
  },
  {
    id: 'dos2',
    label: 'Divinity: Original Sin 2',
    winDescription: 'Builds a base-game localization package (english.xml & english.loca) for DOS2 Definitive Edition without mod metadata.',
    macDescription: 'Builds a ready-to-extract .zip (Data/Localization/English/english.xml & english.loca) for DOS2 Definitive Edition.',
    winButton: 'Export English.pak',
    macButton: 'Export Localization .zip'
  },
  {
    id: 'dos1',
    label: 'Divinity: Original Sin',
    winDescription: 'Builds a base-game localization package (english.xml) for DOS1 Enhanced Edition without mod metadata.',
    macDescription: 'Builds a ready-to-extract .zip (Data/Localization/English/english.xml) for DOS1 Enhanced Edition.',
    winButton: 'Export English.pak',
    macButton: 'Export Localization .zip'
  }
]

export function WorkspacePage({
  embedded = false,
  renderGameSelect
}: {
  embedded?: boolean
  renderGameSelect?: (
    value: GameProfileId,
    onChange: (next: GameProfileId) => void,
    options: Array<{ value: string; label: string }>
  ) => React.ReactNode
} = {}): React.JSX.Element {
  const TitleIcon = FolderSync
  const session = useTranslationSession()
  const [running, setRunning] = useState<'import' | 'export' | null>(null)
  const [pendingImportPath, setPendingImportPath] = useState<string | null>(null)
  const [importedStats, setImportedStats] = useState<{ translated: number; total: number } | null>(
    null
  )
  const [languages, setLanguages] = useState<Language[]>([])
  const [quickGame, setQuickGame] = useState<GameProfileId>(session.gameProfile ?? 'bg3')
  const exportFlow = useTranslationExport(session, languages)
  const isMacOS = navigator.platform.toLowerCase().includes('mac')

  useEffect(() => {
    if (session.gameProfile) setQuickGame(session.gameProfile)
  }, [session.gameProfile])
  useEffect(() => {
    if (!importedStats) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setImportedStats(null)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [importedStats])

  useEffect(() => {
    window.api.language.getAll().then(setLanguages)
  }, [])

  const exportWorkspace = async () => {
    if (session.phase !== 'loaded' || session.entries.length === 0) return
    const outputPath = await window.api.fs.saveDialog({
      defaultName: 'PolyhedronWorkspace.pws',
      filters: [{ name: 'Polyhedron Workspace', extensions: ['pws', 'zip'] }]
    })
    if (!outputPath) return
    setRunning('export')
    try {
      await window.api.workspace.export({ outputPath })
      toast.success('Workspace exported successfully.')
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      toast.error(text)
    } finally {
      setRunning(null)
    }
  }

  const canExport = session.phase === 'loaded' && session.entries.length > 0

  const importWorkspace = async () => {
    const files = await window.api.fs.openDialog({
      filters: [{ name: 'Polyhedron Workspace', extensions: ['pws', 'zip'] }]
    })
    const inputPath = files[0]
    if (!inputPath) return
    setPendingImportPath(inputPath)
  }

  const confirmImportWorkspace = async () => {
    const inputPath = pendingImportPath
    if (!inputPath) return
    setPendingImportPath(null)
    setRunning('import')
    try {
      const result = await window.api.workspace.import({ inputPath })
      setImportedStats(result.stats)
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      toast.error(text)
    } finally {
      setRunning(null)
    }
  }

  if (embedded) {
    const formatOptions: Array<{ id: 'xml' | 'loca' | 'pak' | 'zip'; label: string }> = [
      { id: 'xml', label: 'XML' },
      { id: 'loca', label: 'LOCA' },
      ...(exportFlow.packageExportEnabled
        ? ([
            { id: 'pak', label: 'PAK' },
            { id: 'zip', label: 'ZIP' }
          ] as const)
        : [])
    ]

    return (
      <div className="workspace-page-shell space-y-7 text-[var(--poly-fg,#f1f1f1)]">
        <ConfirmDialog
          open={pendingImportPath !== null}
          title="Import workspace"
          description="Importing a workspace will replace the current Polyhedron database. A backup will be created first. Continue?"
          confirmLabel="Import"
          confirmIcon={<FileDown size={13} aria-hidden="true" />}
          onConfirm={confirmImportWorkspace}
          onClose={() => setPendingImportPath(null)}
        />

        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            Workspace Backup
          </h3>
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Import Workspace</div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  Restore the Polyhedron database and mod data from a .pws file.
                </p>
              </div>
              <button
                type="button"
                disabled={running !== null}
                onClick={() => void importWorkspace()}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running === 'import' ? <Loader2 size={13} className="animate-spin" /> : <FileDown size={13} aria-hidden="true" />}
                {running === 'import' ? 'Importing…' : 'Choose .pws'}
              </button>
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!canExport ? 'opacity-50' : ''}`}>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Export Workspace</div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  Create a portable .pws backup containing the full translation database.
                </p>
              </div>
              <button
                type="button"
                disabled={running !== null || !canExport}
                onClick={() => void exportWorkspace()}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running === 'export' ? <Loader2 size={13} className="animate-spin" /> : <FileUp size={13} aria-hidden="true" />}
                {running === 'export' ? 'Exporting…' : canExport ? 'Export .pws' : 'Load project first'}
              </button>
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            Current Translation
          </h3>
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!canExport ? 'opacity-50' : ''}`}>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  Export format
                </div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  Choose the output format when exporting the loaded session.
                </p>
              </div>
              <div
                role="group"
                aria-label="Export format"
                className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] p-[3px]"
              >
                {formatOptions.map((opt) => {
                  const active = exportFlow.exportFormat === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canExport}
                      aria-pressed={active}
                      onClick={() => exportFlow.setExportFormat(opt.id)}
                      className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12px] transition-colors disabled:cursor-not-allowed ${
                        active
                          ? 'border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] font-medium text-white'
                          : 'border border-transparent text-[#8b8d98] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!canExport ? 'opacity-50' : ''}`}>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  Export current translation
                </div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  {canExport
                    ? 'Export as XML, binary LOCA, or a full mod package (PAK/ZIP) with meta.lsx.'
                    : 'Load a localization file in Translate first.'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={!canExport || exportFlow.isExporting}
                  onClick={() => void exportFlow.openExport()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Download size={13} aria-hidden="true" />
                  Export
                </button>
              </div>
            </div>
          </div>
        </div>

        {(() => {
          const activeQuickGame =
            QUICK_EXPORT_GAMES.find((item) => item.id === quickGame) ?? QUICK_EXPORT_GAMES[0]!
          const quickGameOptions = QUICK_EXPORT_GAMES.map((item) => ({ value: item.id, label: item.label }))
          return (
            <div>
              <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                Quick Base Game Package
              </h3>
              <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Target game</div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                      Choose which game to package the base localization for.
                    </p>
                  </div>
                  <div className="shrink-0">
                    {renderGameSelect ? (
                      renderGameSelect(quickGame, setQuickGame, quickGameOptions)
                    ) : (
                      <ThemedSelect
                        value={quickGame}
                        onChange={(value) => setQuickGame(value as GameProfileId)}
                        options={quickGameOptions}
                        className="w-56"
                      />
                    )}
                  </div>
                </div>

                <div className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 ${!canExport ? 'opacity-50' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                      {activeQuickGame.label} base localization
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                      {canExport
                        ? isMacOS
                          ? activeQuickGame.macDescription
                          : activeQuickGame.winDescription
                        : 'Load a localization file in Translate first.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canExport || exportFlow.isExporting}
                    onClick={() => void exportFlow.exportPak(quickGame)}
                    className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {exportFlow.isExporting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Archive size={13} aria-hidden="true" />
                    )}
                    {isMacOS ? activeQuickGame.macButton : activeQuickGame.winButton}
                  </button>
                </div>
              </div>
            </div>
          )
        })()}

        {exportFlow.exportMeta && (
          <PackageExportModal
            meta={exportFlow.exportMeta}
            languages={languages}
            selectedLanguageFolder={exportFlow.bg3LanguageFolder}
            isExporting={exportFlow.isExporting}
            onCancel={exportFlow.closeExportModal}
            onSubmit={exportFlow.submitPackageExport}
          />
        )}

        {importedStats && (
          <div className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/65 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-label="Workspace imported" className="app-modal-panel w-[380px] rounded-[20px] border border-[var(--poly-border-strong)] bg-[var(--poly-bg)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.68)]">
              <div className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg)]">Workspace imported</div>
              <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--poly-muted)]">
                The workspace was imported successfully. Restart Polyhedron now to load it?
              </p>
              <div className="mt-4 rounded-xl border border-[var(--poly-border)] bg-[var(--poly-surface)] px-3.5 py-2.5 text-[13px]">
                <span className="font-semibold text-[var(--poly-fg)]">
                  {importedStats.translated.toLocaleString()}
                </span>
                <span className="text-[var(--poly-muted)]">
                  {' '}
                  / {importedStats.total.toLocaleString()} entries translated
                </span>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportedStats(null)}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border)] bg-transparent px-4 text-[12.5px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
                >
                  Later
                </button>
                <button
                  type="button"
                  onClick={() => void window.api.window.relaunch()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-4 text-[12.5px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)]"
                >
                  <RotateCw size={13} aria-hidden="true" />
                  Restart now
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="workspace-page-shell h-full min-h-0 overflow-y-auto p-8 text-neutral-200">
      <ConfirmDialog
        open={pendingImportPath !== null}
        title="Import workspace"
        description="Importing a workspace will replace the current Polyhedron database. A backup will be created first. Continue?"
        confirmLabel="Import"
        confirmIcon={<FileDown size={13} aria-hidden="true" />}
        onConfirm={confirmImportWorkspace}
        onClose={() => setPendingImportPath(null)}
      />
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="app-page-header mb-8 flex items-center gap-3">
          <TitleIcon className="text-amber-400" size={20} />
          <div>
            <h1 className="text-2xl font-semibold">Workspace</h1>
            <p className="mt-1 text-sm text-neutral-500">
              Import or export your translation projects and mod data.
            </p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416]">
            <div className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <FileDown size={24} className="text-amber-400" />
                <span className="text-xs text-neutral-600">
                  {running === 'import' ? 'Importing…' : 'Import'}
                </span>
              </div>
              <div className="font-medium">Import Workspace</div>
              <div className="mt-1 text-xs leading-5 text-neutral-500">
                Restore the Polyhedron database and mod data from a .pws file.
              </div>
              <button
                type="button"
                disabled={running !== null}
                onClick={() => void importWorkspace()}
                className="accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {running === 'import' ? <Loader2 size={13} className="animate-spin" /> : <FileDown size={13} aria-hidden="true" />}
                {running === 'import' ? 'Importing…' : 'Choose Workspace'}
              </button>
            </div>
          </div>
          <div
            className={`workspace-action-card overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416] ${!canExport ? 'cursor-not-allowed [&_*]:!cursor-not-allowed opacity-45' : ''}`}
          >
            <div className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <FileUp size={24} className="text-amber-400" />
                <span className="text-xs text-neutral-600">
                  {running === 'export' ? 'Exporting…' : canExport ? 'Export' : 'No project loaded'}
                </span>
              </div>
              <div className="font-medium">Export Workspace</div>
              <div className="mt-1 text-xs leading-5 text-neutral-500">
                Create a portable backup containing the full translation database.
              </div>
              <button
                type="button"
                disabled={running !== null || !canExport}
                onClick={() => void exportWorkspace()}
                className="workspace-export-button accent-solid-control mt-5 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-4 py-0 text-xs font-semibold transition-colors hover:border-amber-400 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {running === 'export' ? <Loader2 size={13} className="animate-spin" /> : <FileUp size={13} aria-hidden="true" />}
                {running === 'export'
                  ? 'Exporting…'
                  : canExport
                    ? 'Export Workspace'
                    : 'Load a project first'}
              </button>
            </div>
          </div>
        </div>
        {canExport ? (
          <div className="flex w-full items-center justify-between gap-6 rounded-xl border border-neutral-800/80 bg-[#141416] p-4">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-neutral-200">
                Export current translation
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                Create XML, PAK or ZIP from the loaded session.
              </div>
            </div>
            <ExportControls
              exportFormat={exportFlow.exportFormat}
              onFormatChange={exportFlow.setExportFormat}
              onExport={exportFlow.openExport}
              onPakExport={exportFlow.exportPak}
              packageExportEnabled={exportFlow.packageExportEnabled}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-[#1f2329] bg-[#131518] p-6 text-sm text-neutral-500">
            Load a localization XML in Translate first.
          </div>
        )}
        <div className="border-t border-[#1f2329] pt-4">
          <InjectLocalizationPage embedded />
        </div>
        <div className="border-t border-[#1f2329] pt-4">
          <ModsPage embedded />
        </div>
      </div>

      {exportFlow.exportMeta && (
        <PackageExportModal
          meta={exportFlow.exportMeta}
          languages={languages}
          selectedLanguageFolder={exportFlow.bg3LanguageFolder}
          isExporting={exportFlow.isExporting}
          onCancel={exportFlow.closeExportModal}
          onSubmit={exportFlow.submitPackageExport}
        />
      )}

      {importedStats && (
        <div className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/65 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Workspace imported" className="app-modal-panel w-[380px] rounded-[20px] border border-[var(--poly-border-strong)] bg-[var(--poly-bg)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.68)]">
            <div className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg)]">Workspace imported</div>
            <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--poly-muted)]">
              The workspace was imported successfully. Restart Polyhedron now to load it?
            </p>
            <div className="mt-4 rounded-xl border border-[var(--poly-border)] bg-[var(--poly-surface)] px-3.5 py-2.5 text-[13px]">
              <span className="font-semibold text-[var(--poly-fg)]">
                {importedStats.translated.toLocaleString()}
              </span>
              <span className="text-[var(--poly-muted)]">
                {' '}
                / {importedStats.total.toLocaleString()} entries translated
              </span>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportedStats(null)}
                className="inline-flex h-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border)] bg-transparent px-4 text-[12.5px] font-medium text-[var(--poly-fg-soft)] transition-colors hover:bg-[var(--poly-surface-hover)] hover:text-[var(--poly-fg)]"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => void window.api.window.relaunch()}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong)] bg-[var(--poly-surface)] px-4 text-[12.5px] font-medium text-[var(--poly-fg)] transition-colors hover:bg-[var(--poly-surface-elevated)]"
              >
                <RotateCw size={13} aria-hidden="true" />
                Restart now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
