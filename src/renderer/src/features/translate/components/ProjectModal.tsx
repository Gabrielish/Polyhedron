import { FolderOpen, FolderPlus, Loader2, SquarePen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ModalShell } from '@/components/shared/ModalShell'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useTranslationSession } from '@/context/TranslationSession'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'
import { GAME_PROFILES } from '../gameProfiles'
import { useTranslateSetup } from '../hooks/useTranslateSetup'
import { useTranslationImport } from '../hooks/useTranslationImport'
import { FileInputCard } from './FileInputCard'
import { LanguagePicker } from './LanguagePicker'
import { ModSelectionCard } from './ModSelectionCard'
import { XmlSelectionModal } from './XmlSelectionModal'

export type ProjectModalMode = 'new' | 'manage'

interface ProjectModalProps {
  open: boolean
  initialMode: ProjectModalMode
  onClose: () => void
}

export function ProjectModal({
  open,
  initialMode,
  onClose
}: ProjectModalProps): React.JSX.Element | null {
  if (!open) return null
  return <ProjectModalContent initialMode={initialMode} onClose={onClose} />
}

function ProjectModalContent({
  initialMode,
  onClose
}: {
  initialMode: ProjectModalMode
  onClose: () => void
}): React.JSX.Element {
  const session = useTranslationSession()
  const navigate = useNavigate()
  const { t } = useAppTranslation(['translate', 'common', 'toasts'])
  const [mode, setMode] = useState<ProjectModalMode>(initialMode)
  const [openingDirect, setOpeningDirect] = useState(false)

  const setup = useTranslateSetup(session)
  const importFlow = useTranslationImport({
    session,
    sourceLang: setup.sourceLang,
    targetLang: setup.targetLang,
    modName: setup.modName,
    gameProfile: setup.gameProfile
  })

  useEffect(() => {
    setMode(initialMode)
    if (initialMode === 'new') {
      setup.setIsNewMod(true)
      setup.setNewModName('')
      setup.clearFile()
    } else {
      setup.setIsNewMod(false)
    }
    // Sync modal state when initialMode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode])

  const switchMode = (nextMode: ProjectModalMode) => {
    setMode(nextMode)
    if (nextMode === 'new') {
      setup.setIsNewMod(true)
      setup.clearFile()
    } else {
      setup.setIsNewMod(false)
      const currentMod = setup.mods.find((m) => m.name === setup.selectedMod) ?? setup.mods[0]
      if (currentMod) setup.handleModSelect(currentMod)
    }
  }

  const isBusy = openingDirect || importFlow.isPreparing || session.phase === 'loading'
  const canSubmit = setup.ready && !isBusy

  const handleSubmit = async () => {
    if (!canSubmit || !setup.filePath) return
    try {
      if (session.phase === 'loaded') {
        await session.saveNow().catch(() => undefined)
      }
      const existingMod = !setup.isNewMod
        ? setup.mods.find((m) => m.name === setup.selectedMod)
        : undefined
      const isAlreadyStoredXml =
        Boolean(existingMod?.lastFilePath) &&
        existingMod?.lastFilePath === setup.filePath &&
        setup.filePath.toLowerCase().endsWith('.xml')

      if (isAlreadyStoredXml && existingMod?.lastFilePath) {
        setOpeningDirect(true)
        onClose()
        navigate('/translate')
        await session.loadSession(
          existingMod.lastFilePath,
          setup.sourceLang,
          setup.targetLang,
          existingMod.name,
          { storedPath: existingMod.lastFilePath, gameProfile: setup.gameProfile }
        )
        return
      }

      navigate('/translate')
      const outcome = await importFlow.openFile(setup.filePath, true)
      if (outcome === 'completed') onClose()
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    } finally {
      setOpeningDirect(false)
    }
  }

  const title = mode === 'new' ? 'New Project' : 'Projects'
  const description =
    mode === 'new'
      ? 'Choose your game profile, language pair, and localization file.'
      : 'Open, rename, delete, or re-import localization files for your projects.'

  return (
    <>
      <ModalShell
        open={!importFlow.preparedImport}
        title={title}
        description={description}
        icon={mode === 'new' ? <FolderPlus size={17} /> : <FolderOpen size={17} />}
        sizeClassName="max-w-2xl"
        panelClassName="flex max-h-[min(86vh,720px)] flex-col"
        contentClassName="polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4"
        onClose={onClose}
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="truncate text-[12px] text-[#83858f]">
              {setup.ready
                ? t('setup.ready', {
                    ns: 'translate',
                    source: setup.srcLang?.name ?? setup.sourceLang,
                    target: setup.tgtLang?.name ?? setup.targetLang
                  })
                : t('setup.idle', { ns: 'translate' })}
            </span>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void handleSubmit()}
              className={cn(
                'inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-[12.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]',
                !canSubmit && 'cursor-not-allowed opacity-40'
              )}
            >
              {isBusy ? (
                <Loader2 size={13} className="animate-spin" />
              ) : mode === 'new' ? (
                <FolderPlus size={13.5} />
              ) : (
                <SquarePen size={13} />
              )}
              {mode === 'new' ? 'Create & Open' : 'Open Project'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Segmented mode switch + Game profile */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface-deep,#0c0c10)] p-0.5">
              <button
                type="button"
                onClick={() => switchMode('new')}
                className={cn(
                  'h-7 cursor-pointer rounded-full px-3.5 text-[12px] font-medium transition-colors',
                  mode === 'new'
                    ? 'bg-[var(--poly-surface-elevated,#22222b)] text-[var(--poly-fg,#f1f1f1)]'
                    : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                )}
              >
                New Project
              </button>
              <button
                type="button"
                onClick={() => switchMode('manage')}
                className={cn(
                  'h-7 cursor-pointer rounded-full px-3.5 text-[12px] font-medium transition-colors',
                  mode === 'manage'
                    ? 'bg-[var(--poly-surface-elevated,#22222b)] text-[var(--poly-fg,#f1f1f1)]'
                    : 'text-[#8b8d98] hover:text-[var(--poly-fg,#f1f1f1)]'
                )}
              >
                Existing ({setup.mods.length})
              </button>
            </div>

            <div className="w-56">
              <ThemedSelect
                value={setup.gameProfile}
                onChange={setup.handleGameProfileChange}
                options={GAME_PROFILES.map((profile) => ({
                  value: profile.id,
                  label: profile.name,
                  searchText: `${profile.name} ${profile.id}`
                }))}
              />
            </div>
          </div>

          {/* Project name (New) or Project list (Manage) */}
          {mode === 'new' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="new-project-name"
                className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7d85]"
              >
                Project name
              </label>
              <input
                id="new-project-name"
                autoFocus
                value={setup.newModName}
                onChange={(event) => setup.setNewModName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && canSubmit) void handleSubmit()
                }}
                placeholder="e.g. Baldur's Gate 3 RO"
                className="h-9.5 w-full rounded-xl border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--poly-border,#1f1f26)] bg-[var(--poly-surface-deep,#0c0c10)] p-3.5">
              <ModSelectionCard
                showHeader={false}
                showModeToggle={false}
                showInlineModeToggle={false}
                isNewMod={false}
                selectedMod={setup.selectedMod}
                newModName={setup.newModName}
                mods={setup.mods}
                filteredMods={setup.filteredMods}
                modSearch={setup.modSearch}
                onExistingMode={() => switchMode('manage')}
                onNewMode={() => switchMode('new')}
                onNewModNameChange={setup.setNewModName}
                onModSearchChange={setup.handleModSearchChange}
                onModSelect={setup.handleModSelect}
                onModRename={setup.handleModRename}
                onModDelete={setup.handleModDelete}
              />
            </div>
          )}

          {/* Language pair */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7d85]">
                {t('setup.languagePair.source', { ns: 'translate' })}
              </span>
              <LanguagePicker
                value={setup.sourceLang}
                onChange={setup.handleSourceChange}
                languages={setup.languages}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7d85]">
                {t('setup.languagePair.target', { ns: 'translate' })}
              </span>
              <LanguagePicker
                value={setup.targetLang}
                onChange={setup.handleTargetChange}
                languages={setup.languages}
                accent
              />
            </div>
          </div>

          {/* Localization file */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7d85]">
              Localization file
            </span>
            <FileInputCard
              showHeader={false}
              fileName={setup.fileName}
              acceptedExtensions={setup.gameProfileInfo.extensions}
              isDragging={setup.isDragging}
              onBrowse={setup.handleBrowse}
              onDragOver={(event) => {
                event.preventDefault()
                setup.setIsDragging(true)
              }}
              onDragLeave={() => setup.setIsDragging(false)}
              onDrop={setup.handleDrop}
              onClear={setup.clearFile}
            />
          </div>
        </div>
      </ModalShell>

      {importFlow.preparedImport && (
        <XmlSelectionModal
          prepared={importFlow.preparedImport}
          selectionMode="multi"
          onCancel={importFlow.closeImportModal}
          onSelect={async (candidateIds) => {
            if (!importFlow.preparedImport) return
            await importFlow.completeImport(importFlow.preparedImport.importId, candidateIds)
            onClose()
          }}
        />
      )}
    </>
  )
}
