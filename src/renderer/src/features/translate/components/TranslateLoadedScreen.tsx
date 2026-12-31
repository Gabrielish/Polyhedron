import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { materializeSelectedEntries } from '@/context/TranslationSession'
import { formatSelectionForClipboard, type SelectionCopyFormat } from '../utils/selectionClipboard'
import { AlreadyTranslatedDialog } from '@/components/translation/AlreadyTranslatedDialog'
import { BatchActionBar } from '@/components/translation/BatchActionBar'
import { QuotaExceededDialog } from '@/components/translation/QuotaExceededDialog'
import { TranslationGrid } from '@/components/translation/TranslationGrid'
import { useRetainedMemo } from '@/hooks/useRetainedMemo'
import { analyzeTranslateEntries } from '../utils/entryStats'
import { getProviderMeta } from '@/features/settings/aiProviders'
import { useAISettings } from '@/hooks/useAISettings'
import { useConfig } from '@/hooks/useConfig'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { Language } from '@/types'
import { useTranslateLayout } from '@/context/ThemeContext'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'
import { useBatchTranslation } from '../hooks/useBatchTranslation'
import { DatabaseSaveError } from '../utils/saveTranslations'
import { useLoadedEditorShortcuts } from '../hooks/useLoadedEditorShortcuts'
import { useTranslationExport } from '../hooks/useTranslationExport'
import type { TranslationSession } from '../types'
import { EditorHeader } from './EditorHeader'
import { PackageExportModal } from './PackageExportModal'

interface TranslateLoadedScreenProps {
  session: TranslationSession
}

export function TranslateLoadedScreen({ session }: TranslateLoadedScreenProps): React.JSX.Element {
  const { t } = useAppTranslation('translate')
  const translateLayout = useTranslateLayout()
  const [isCompactViewport, setIsCompactViewport] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 899px)').matches
  )
  const [languages, setLanguages] = useState<Language[]>([])
  const termGlossaryProjectKey =
    session.storedPath ?? session.inputPath ?? session.modName ?? 'current'
  const termGlossaryKey = getTermGlossaryStorageKey(
    termGlossaryProjectKey,
    session.sourceLang,
    session.targetLang
  )
  const [termGlossary, setTermGlossary] = useState<TermGlossaryEntry[]>(() =>
    loadTermGlossary(termGlossaryKey)
  )
  const sessionRef = useRef(session)
  sessionRef.current = session
  const [isSaving, setIsSaving] = useState(false)
  const saveInProgress = useRef(false)
  const batch = useBatchTranslation(session)
  const exportFlow = useTranslationExport(session, languages)
  const { provider: aiProvider } = useAISettings()
  const { config } = useConfig()
  const hideDeveloperNotes = config['hide_developer_notes'] !== 'false'
  const entryStats = useRetainedMemo('translate:entry-stats',
    () => analyzeTranslateEntries(session.entries, hideDeveloperNotes),
    [session.entries, hideDeveloperNotes])
  const visibleEntries = entryStats.visibleEntries
  const translatedCount = entryStats.translated
  const total = visibleEntries.length
  const pct = total > 0 ? (translatedCount / total) * 100 : 0
  const verifiedCount = entryStats.verified
  const fileName = session.inputPath
    ? (session.inputPath.split(/[\\/]/).pop() ?? session.modName)
    : session.modName || t('loaded.defaultFileName')

  useEffect(() => {
    window.api.language.getAll().then(setLanguages)
  }, [])

  useEffect(() => {
    setTermGlossary(loadTermGlossary(termGlossaryKey))
  }, [termGlossaryKey])

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (!detail?.key || detail.key === termGlossaryKey) {
        setTermGlossary(loadTermGlossary(termGlossaryKey))
      }
    }
    window.addEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
    return () => window.removeEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
  }, [termGlossaryKey])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 899px)')
    const handleViewportChange = () => setIsCompactViewport(mediaQuery.matches)
    handleViewportChange()
    mediaQuery.addEventListener('change', handleViewportChange)
    return () => mediaQuery.removeEventListener('change', handleViewportChange)
  }, [])

  const handleEntryManualEdit = useCallback(
    (rowId: string) => {
      session.markManual(rowId)
    },
    [session]
  )

  const handleSaveSession = useCallback(async () => {
    if (saveInProgress.current) return
    saveInProgress.current = true
    setIsSaving(true)
    try {
      const count = await sessionRef.current.saveNow()
      toast.success(t(count > 0 ? 'translate.sessionAndDatabaseSaved' : 'translate.sessionSaved', { ns: 'toasts' }))
    } catch (error) {
      toast.error(error instanceof DatabaseSaveError
        ? `${t('translate.sessionSavedDatabaseFailed', { ns: 'toasts' })} ${String(error.cause)}`
        : String(error))
    } finally {
      saveInProgress.current = false
      setIsSaving(false)
    }
  }, [t])

  const handleCopySelection = async (format: SelectionCopyFormat): Promise<void> => {
    const selected = materializeSelectedEntries(sessionRef.current)
    if (selected.length === 0) return
    try {
      await navigator.clipboard.writeText(formatSelectionForClipboard(selected, format))
      const count = selected.length
      const message =
        format === 'ids'
          ? `${count} content ${count === 1 ? 'ID' : 'IDs'} copied to clipboard`
          : format === 'translation'
            ? `${count} ${count === 1 ? 'translation' : 'translations'} copied to clipboard`
            : format === 'source'
              ? `${count} source ${count === 1 ? 'text' : 'texts'} copied to clipboard`
              : format === 'source-target'
                ? `${count} source and translation ${count === 1 ? 'pair' : 'pairs'} copied to clipboard`
                : format === 'source-target-ids'
                  ? `Source, translation, and IDs for ${count} ${count === 1 ? 'entry' : 'entries'} copied to clipboard`
                  : `${count} source ${count === 1 ? 'entry' : 'entries'} with IDs copied to clipboard`
      toast.success(message, { position: 'bottom-right' })
    } catch {
      toast.error('Could not copy the selected entries to clipboard.', { position: 'bottom-right' })
    }
  }

  useLoadedEditorShortcuts({
    onSave: handleSaveSession,
    onCycleExportFormat: exportFlow.cycleExportFormat,
    onOpenExport: exportFlow.openExport
  })

  return (
    <div className="translate-page flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden">
      <EditorHeader
        session={session}
        fileName={fileName}
        isSaving={isSaving}
        translatedCount={translatedCount}
        total={total}
        pct={pct}
        verifiedCount={verifiedCount}
        batchCompleted={batch.batchCompleted}
        batchTotal={batch.batchTotal}
        onSave={handleSaveSession}
      />

      <div className="flex-1 min-h-0">
        <TranslationGrid
          entries={visibleEntries}
          entryStats={entryStats}
          onEntryChange={session.updateEntry}
          onEntryManualEdit={handleEntryManualEdit}
          termGlossary={termGlossary}
          viewMode={isCompactViewport ? 'stacked' : translateLayout}
          selectionActions={({
            currentFilterWarningCount,
            currentFilterWarningCategory,
            onApproveCurrentFilterWarnings,
            onChangeSelectedReviewStatus
          }) => (
            <BatchActionBar
              selectedCount={session.selectedCount}
              batchCompleted={batch.batchCompleted}
              batchTotal={batch.batchTotal}
              onTranslateDeepL={() => batch.batchTranslate('deepl')}
              onTranslateGoogle={() => batch.batchTranslate('google')}
              onCopySelection={format => { void handleCopySelection(format) }}
              onTranslateAI={() => batch.batchTranslate(aiProvider)}
              aiProviderName={getProviderMeta(aiProvider).name}
              currentFilterWarningCount={currentFilterWarningCount}
              currentFilterWarningCategory={currentFilterWarningCategory}
              onApproveCurrentFilterWarnings={onApproveCurrentFilterWarnings}
              onChangeSelectedReviewStatus={onChangeSelectedReviewStatus}
              onCancelTranslation={batch.cancelBatch}
              onClearSelection={session.clearSelection}
              isTranslating={batch.isBatchTranslating}
            />
          )}
        />
      </div>

      <AlreadyTranslatedDialog
        open={batch.pendingDecision}
        providerLabel={
          batch.pendingProvider === 'deepl'
            ? 'DeepL'
            : batch.pendingProvider === 'google'
              ? 'Google Translate'
              : getProviderMeta(batch.pendingProvider).name
        }
        translatedCount={batch.pendingTranslatedCount}
        untranslatedCount={batch.pendingUntranslatedCount}
        totalChars={batch.pendingTotalChars}
        onProceedAll={batch.confirmProceedAll}
        onSendOnlyUntranslated={batch.confirmSendOnlyUntranslated}
        onClose={batch.cancelPending}
      />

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

      <QuotaExceededDialog
        open={batch.quotaExceeded !== null}
        service={batch.quotaExceeded?.service ?? ''}
        remaining={batch.quotaExceeded?.remaining ?? 0}
        requested={batch.quotaExceeded?.requested ?? 0}
        allowedEntries={batch.quotaExceeded?.allowedEntries}
        totalEntries={batch.quotaExceeded?.totalEntries}
        renewalAt={batch.quotaExceeded?.renewalAt}
        onConfirmPartial={
          batch.quotaExceeded && batch.quotaExceeded.allowedEntries > 0
            ? batch.confirmPartialBatch
            : undefined
        }
        onClose={batch.dismissQuotaExceeded}
      />
    </div>
  )
}
