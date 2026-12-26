import { FileArchive, FileUp, FolderOpen, Loader2, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { DragDrop } from '@/components/shared/DragDrop'
import { LanguageSelect } from '@/components/shared/LanguageSelect'
import { btnBase, btnPrimary } from '@/features/translate/components/styles'
import { cn } from '@/lib/utils'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'

export function ExtractPage({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation(['extract', 'common', 'toasts'])
  const [inputPath, setInputPath] = useState('')
  const [outputPath, setOutputPath] = useState('')
  const [sourceLang, setSourceLang] = useState('')
  const [log, setLog] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [dragging, setDragging] = useState(false)

  const pickArchive = async () => {
    const paths = await window.api.fs.openDialog({
      filters: [{ name: 'Mod files', extensions: ['zip', 'pak'] }]
    })
    if (paths[0]) setInputPath(paths[0])
  }

  const pickOutput = async () => {
    const folder = await window.api.fs.openFolder()
    if (folder) setOutputPath(folder)
  }

  const handleExtract = async () => {
    if (!inputPath || !outputPath || !sourceLang) return
    setRunning(true)
    setLog([])
    try {
      const result = await window.api.mod.extract({ inputPath, outputPath, sourceLang })
      const lines = [
        t('logs.success'),
        t('logs.foundXml', { count: result.xmlFiles.length }),
        ...result.xmlFiles.map((f) => `  ${f}`)
      ]
      setLog(lines)
      toast.success(t('extract.success', { ns: 'toasts', count: result.xmlFiles.length }))
    } catch (err) {
      const msg = getLocalizedErrorMessage(err, t)
      setLog([t('logs.error', { message: msg })])
      toast.error(msg)
    } finally {
      setRunning(false)
    }
  }

  if (embedded) {
    const archiveName = inputPath ? inputPath.split(/[/\\]/).pop() || inputPath : ''
    const ready = Boolean(inputPath && outputPath && sourceLang)

    return (
      <div className="space-y-6">
        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            {t('title')}
          </h3>
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  {t('fields.sourceLanguage', { ns: 'common' })}
                </div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  Language folder to extract from the mod archive.
                </p>
              </div>
              <LanguageSelect
                value={sourceLang}
                onChange={setSourceLang}
                className="w-44 shrink-0"
                triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
                menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
              />
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                const file = event.dataTransfer.files[0]
                if (!file) return
                const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
                if (!['zip', 'pak'].includes(ext)) {
                  toast.error('Please drop a .pak or .zip file.')
                  return
                }
                setInputPath(window.api.fs.getPathForFile(file))
              }}
              className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors ${
                dragging ? 'bg-[var(--poly-surface-elevated,#1b1b22)]' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  Mod archive
                </div>
                {archiveName ? (
                  <p className="mt-0.5 truncate font-mono text-[11.5px] text-[#b4b5be]" title={inputPath}>
                    {archiveName}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    {dragging ? 'Drop .pak or .zip archive here…' : 'Drop or choose a .pak or .zip mod archive.'}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {inputPath && (
                  <button
                    type="button"
                    onClick={() => setInputPath('')}
                    aria-label="Clear mod archive"
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
                  >
                    <X size={13} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void pickArchive()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  <FileUp size={12} />
                  <span>{inputPath ? 'Change' : 'Choose file'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  {t('outputFolder')}
                </div>
                <p
                  className={`mt-0.5 truncate text-[12px] ${outputPath ? 'font-mono text-[#b4b5be]' : 'text-[#83858f]'}`}
                  title={outputPath || undefined}
                >
                  {outputPath || t('selectOutputFolder')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void pickOutput()}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
              >
                <FolderOpen size={12} />
                <span>{t('actions.browse', { ns: 'common' })}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <span className="text-[12px] text-[#83858f]">
                {ready ? 'Ready to extract localization files.' : 'Select language, archive, and output folder.'}
              </span>
              <button
                type="button"
                onClick={() => void handleExtract()}
                disabled={running || !ready}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {running ? <Loader2 size={12} className="animate-spin" /> : <FileArchive size={12} />}
                <span>{running ? t('extracting') : t('extract')}</span>
              </button>
            </div>
          </div>
        </div>

        {log.length > 0 && (
          <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5 font-mono text-[11.5px] leading-relaxed text-[#b4b5be]">
            {log.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="extract-tool-screen flex min-h-0 flex-col">
      <header className="flex shrink-0 items-center border-b border-neutral-800/50 px-6 py-4">
        <h2 className="text-sm font-medium text-neutral-200">{t('title')}</h2>
      </header>

      <div className="flex flex-col gap-5 px-6 py-6">
        <div className="grid grid-cols-1 items-end gap-5 md:grid-cols-[minmax(220px,0.42fr)_minmax(0,1fr)]">
          <LanguageSelect
            label={t('fields.sourceLanguage', { ns: 'common' })}
            value={sourceLang}
            onChange={setSourceLang}
            className="w-full"
          />
          <DragDrop
            accept={['zip', 'pak']}
            onFile={setInputPath}
            label={t('dropLabel')}
            appearance="localization"
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="extract-output-folder" className="text-xs text-neutral-400">
            {t('outputFolder')}
          </label>
          <div className="flex gap-2">
            <input
              readOnly
              id="extract-output-folder"
              value={outputPath}
              placeholder={t('selectOutputFolder')}
              className="flex-1 rounded-md border border-[#1f2329] bg-transparent px-3 py-2 text-sm text-neutral-400 outline-none"
            />
            <button type="button" onClick={pickOutput} className={`${btnBase} h-[34px]`}>
              {t('actions.browse', { ns: 'common' })}
            </button>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleExtract}
            disabled={running || !inputPath || !outputPath || !sourceLang}
            className={cn(btnPrimary, (running || !inputPath || !outputPath || !sourceLang) && 'cursor-not-allowed opacity-40')}
          >
            {running ? <Loader2 size={13} className="animate-spin" /> : <FileArchive size={13} aria-hidden="true" />}
            {running ? t('extracting') : t('extract')}
          </button>
        </div>

        {log.length > 0 && (
          <div className="rounded-lg border border-[#1f2329] bg-transparent p-3 font-mono text-xs text-neutral-300">
            {log.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
