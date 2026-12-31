import { FileUp, Loader2, Play, RotateCcw, X } from 'lucide-react'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { XmlSelectionModal } from '@/features/translate/components/XmlSelectionModal'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { PreparedTranslationInput } from '@/types'
import { useMergeSetup } from '../hooks/useMergeSetup'
import type { SlotKey } from '../types'
import { MergeBottomBar } from './MergeBottomBar'
import { MergeFileStep } from './MergeFileStep'
import { MergeNameStep } from './MergeNameStep'

export function MergeToolScreen({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation(['merge', 'common'])
  const setup = useMergeSetup()
  const pendingSlot =
    setup.pendingSelection === 'source'
      ? setup.source
      : setup.pendingSelection === 'target'
        ? setup.target
        : null

  if (embedded) {
    const langOptions = setup.languages.map((language) => ({
      value: language.code,
      label: language.name,
      badge: language.code.toUpperCase(),
      searchText: `${language.name} ${language.code}`
    }))

    const showProgress =
      setup.isRunning &&
      setup.progress !== null &&
      setup.progress !== undefined &&
      setup.progress.phase !== 'done' &&
      setup.progress.phase !== 'error'

    const progressPct =
      setup.progress?.phase === 'writing' && setup.progress.total > 0
        ? (setup.progress.processed / setup.progress.total) * 100
        : undefined

    const renderFileRow = (
      title: string,
      description: string,
      slotKey: SlotKey,
      slot: typeof setup.source,
      onLangChange: (code: string) => void
    ) => {
      const candidate = slot.prepared?.candidates.find((item) => item.id === slot.candidateId)
      return (
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setup.setDragging(slotKey, true)
          }}
          onDragLeave={() => setup.setDragging(slotKey, false)}
          onDrop={(event) => {
            void setup.dropFile(slotKey, event)
          }}
          className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors ${
            slot.isDragging ? 'bg-[var(--poly-surface-elevated,#1b1b22)]' : ''
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">{title}</div>
            {slot.fileName ? (
              <p className="mt-0.5 truncate font-mono text-[11.5px] text-[#b4b5be]" title={slot.fileName}>
                {slot.fileName}
                {candidate ? ` · ${candidate.stringCount.toLocaleString()} strings` : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-[12px] text-[#83858f]">
                {slot.isDragging ? 'Drop XML, PAK, or ZIP file here…' : description}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemedSelect
              value={slot.lang}
              onChange={onLangChange}
              options={langOptions}
              searchable
              placeholder="Language"
              className="w-44 shrink-0"
              triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3 text-[12.5px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
              menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
            />
            {slot.fileName ? (
              <button
                type="button"
                onClick={() => void setup.clearFile(slotKey)}
                title="Remove file"
                aria-label={`Clear ${title}`}
                className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
              >
                <X size={13} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void setup.browseFile(slotKey)}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
              >
                <FileUp size={12} />
                <span>Choose file</span>
              </button>
            )}
          </div>
        </div>
      )
    }

    return (
      <>
        <div className="space-y-6">
          <div>
            <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              Input Files
            </h3>
            <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
              {renderFileRow(
                t('sourceFile.title'),
                t('sourceFile.description'),
                'source',
                setup.source,
                setup.setSourceLang
              )}
              {renderFileRow(
                t('translatedFile.title'),
                t('translatedFile.description'),
                'target',
                setup.target,
                setup.setTargetLang
              )}
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              Output Project
            </h3>
            <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
              <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                    {t('nameStep.label')}
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">{t('nameStep.description')}</p>
                </div>
                <input
                  type="text"
                  placeholder={t('nameStep.placeholder')}
                  value={setup.modName}
                  onChange={(event) => setup.setModName(event.target.value)}
                  className="h-8.5 w-56 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
                />
              </div>

              <div className="space-y-3 px-4 py-3.5">
                {showProgress && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--poly-surface-elevated,#23232a)]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${progressPct === undefined ? 'w-1/2 animate-pulse' : ''}`}
                      style={{
                        width: progressPct !== undefined ? `${progressPct}%` : undefined,
                        backgroundColor: 'var(--poly-accent, #2F71E3)'
                      }}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[12px] text-[#83858f]">
                    {setup.isRunning
                      ? t('bottomBar.running')
                      : setup.ready
                        ? t('bottomBar.ready')
                        : t('bottomBar.idle')}
                  </span>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={setup.isRunning}
                      onClick={() => void setup.reset()}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-3.5 text-xs font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      disabled={!setup.ready || setup.isRunning}
                      onClick={() => void setup.runMerge()}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {setup.isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                      <span>{setup.isRunning ? t('bottomBar.running') : 'Merge translations'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {pendingSlot?.prepared && setup.pendingSelection && (
          <PendingSelectionModal
            prepared={pendingSlot.prepared}
            slotKey={setup.pendingSelection}
            onCancel={setup.closeSelection}
            onSelect={setup.selectCandidate}
          />
        )}
      </>
    )
  }

  return (
    <>
      <div className="merge-tool-screen flex flex-col">
        <div className="flex shrink-0 items-center gap-3 border-b border-neutral-800/50 px-6 py-4">
          <span className="text-sm font-medium text-neutral-200">{t('title')}</span>
          <span className="flex-1" />
          <span className="flex items-center gap-2 font-mono text-[11px]">
            <span className={setup.step1Done ? 'text-amber-400' : 'text-neutral-600'}>
              1 {t('steps.source')}
            </span>
            <span className="text-neutral-700">-</span>
            <span className={setup.step2Done ? 'text-amber-400' : 'text-neutral-600'}>
              2 {t('steps.translated')}
            </span>
            <span className="text-neutral-700">-</span>
            <span className={setup.step3Done ? 'text-amber-400' : 'text-neutral-600'}>
              3 {t('steps.mod')}
            </span>
          </span>
        </div>

        <div className="merge-tool-scroll px-6">
          <div className="flex flex-col gap-0">
            <div className="grid grid-cols-1 md:grid-cols-2">
              <div className="md:border-r md:border-neutral-800/60 md:pr-6">
                <MergeFileStep
                  step="01"
                  title={t('sourceFile.title')}
                  description={t('sourceFile.description')}
                  slot={setup.source}
                  slotKey="source"
                  languages={setup.languages}
                  onLangChange={setup.setSourceLang}
                  onBrowse={setup.browseFile}
                  onDrop={setup.dropFile}
                  onDragChange={setup.setDragging}
                  onClear={setup.clearFile}
                />
              </div>

              <div className="md:pl-6">
                <MergeFileStep
                  step="02"
                  title={t('translatedFile.title')}
                  description={t('translatedFile.description')}
                  slot={setup.target}
                  slotKey="target"
                  languages={setup.languages}
                  accent
                  onLangChange={setup.setTargetLang}
                  onBrowse={setup.browseFile}
                  onDrop={setup.dropFile}
                  onDragChange={setup.setDragging}
                  onClear={setup.clearFile}
                />
              </div>
            </div>

            <MergeNameStep value={setup.modName} onChange={setup.setModName} />
          </div>
        </div>

        <MergeBottomBar
          ready={setup.ready}
          isRunning={setup.isRunning}
          progress={setup.progress}
          onCancel={() => {
            void setup.reset()
          }}
          onRun={() => {
            void setup.runMerge()
          }}
        />
      </div>

      {pendingSlot?.prepared && setup.pendingSelection && (
        <PendingSelectionModal
          prepared={pendingSlot.prepared}
          slotKey={setup.pendingSelection}
          onCancel={setup.closeSelection}
          onSelect={setup.selectCandidate}
        />
      )}
    </>
  )
}

interface PendingSelectionModalProps {
  prepared: PreparedTranslationInput
  slotKey: SlotKey
  onCancel: () => Promise<void>
  onSelect: (slotKey: SlotKey, candidateId: string) => void
}

function PendingSelectionModal({
  prepared,
  slotKey,
  onCancel,
  onSelect
}: PendingSelectionModalProps): React.JSX.Element {
  return (
    <XmlSelectionModal
      prepared={prepared}
      onCancel={onCancel}
      onSelect={async ([candidateId]) => {
        if (!candidateId) return
        onSelect(slotKey, candidateId)
      }}
    />
  )
}
