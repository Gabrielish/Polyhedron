import { AlertTriangle, Check, Copy, Layers, Lock, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { PromptEditor } from '@/components/shared/PromptEditor'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useAISettings } from '@/hooks/useAISettings'
import { usePromptSlots } from '@/hooks/usePromptSlots'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import {
  missingPromptVars,
  OPTIONAL_PROMPT_VARS,
  REQUIRED_PROMPT_VARS,
  reservedPromptHeadings,
  unknownPromptVars
} from '@/types'
import { SettingsSectionCard } from './SettingsSectionCard'

function VarChecklist({ prompt }: { prompt: string }): React.JSX.Element {
  // Derive from the same validators used to gate saving, so badges and validation can't drift.
  const missing = new Set(missingPromptVars(prompt))
  const unknown = unknownPromptVars(prompt)
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {REQUIRED_PROMPT_VARS.map((v) => {
        const present = !missing.has(v)
        return (
          <span
            key={v}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] ${
              present
                ? 'bg-amber-500/12 text-amber-400'
                : 'border border-red-500/40 bg-red-500/10 text-red-400'
            }`}
          >
            {present ? <Check size={11} /> : <AlertTriangle size={11} />}
            {`{${v}}`}
          </span>
        )
      })}
      {unknown.map((v) => (
        <span
          key={`unknown-${v}`}
          className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 font-mono text-[11px] text-red-400 line-through"
        >
          <AlertTriangle size={11} />
          {`{${v}}`}
        </span>
      ))}
    </div>
  )
}

function PromptTip(): React.JSX.Element {
  const { t } = useAppTranslation(['ai'])
  return (
    <AppTooltip
      label={t('slots.tooltip.text')}
      content={
        <span className="block max-w-[300px] whitespace-normal text-left leading-relaxed">
          <span className="block">{t('slots.tooltip.text')}</span>
          <span className="mt-2 block rounded-lg border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface-deep,#0c0c10)] px-2.5 py-2 font-mono text-[10.5px] whitespace-pre-wrap text-[#9b9da7]">
            {t('slots.tooltip.example')}
          </span>
        </span>
      }
      placement="bottom"
      multiline
      focusable
    >
      <span
        tabIndex={0}
        aria-label="Prompt variable help"
        className="inline-flex h-4.5 w-4.5 cursor-help items-center justify-center rounded-full border border-[var(--poly-border-strong,#32323c)] bg-[var(--poly-surface,#17171c)] font-mono text-[10.5px] font-semibold text-[#8b8d98] transition-colors hover:text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
      >
        ?
      </span>
    </AppTooltip>
  )
}

export function PromptSlotsCard({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation(['ai', 'common', 'toasts'])
  const { slots, create, update, remove } = usePromptSlots()
  const { activePromptSlotId, set, loading: configLoading } = useAISettings()

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [dirty, setDirty] = useState(false)
  const [naming, setNaming] = useState(false)
  const [nameVal, setNameVal] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameVal, setRenameVal] = useState('')
  const [deletedUndo, setDeletedUndo] = useState<{ name: string; prompt: string } | null>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const editorTextareaRef = useRef<HTMLTextAreaElement>(null)
  const undoTimerRef = useRef<number | null>(null)
  // confirmName fires from both Enter and the input's blur (which follows the unmount after
  // Enter) - this ref makes sure only one slot is created per naming session.
  const nameSubmittedRef = useRef(false)

  const defaultSlot = slots.find((s) => s.isDefault)

  useEffect(() => {
    if (naming) nameInputRef.current?.focus()
  }, [naming])

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }
  }, [renaming])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    }
  }, [])

  // Initialise selection once slots and config have loaded.
  useEffect(() => {
    if (configLoading || slots.length === 0 || selectedId !== null) return
    const preferred =
      activePromptSlotId && slots.some((s) => s.id === activePromptSlotId)
        ? activePromptSlotId
        : (defaultSlot?.id ?? slots[0].id)
    setSelectedId(preferred)
    setDraft(slots.find((s) => s.id === preferred)?.prompt ?? '')
  }, [configLoading, slots, selectedId, activePromptSlotId, defaultSlot])

  const current = slots.find((s) => s.id === selectedId) ?? null
  const isReady = selectedId !== null && current !== null
  const isLocked = current?.isDefault ?? false
  const missing = isReady ? missingPromptVars(draft) : []
  const unknown = isReady ? unknownPromptVars(draft) : []
  const reserved = isReady ? reservedPromptHeadings(draft) : []
  // Live validation: only validate once the active slot has loaded so switching tabs
  // never flashes an empty-draft red error border.
  const varsInvalid = missing.length > 0 || unknown.length > 0 || reserved.length > 0
  const showVarsError = isReady && !isLocked && varsInvalid

  const selectSlot = (id: number, prompt: string): void => {
    setSelectedId(id)
    setDraft(prompt)
    setDirty(false)
    setRenaming(false)
    void set('ai_active_prompt_slot', String(id))
  }

  const pickSlot = async (id: number): Promise<void> => {
    if (id === selectedId) return
    const target = slots.find((s) => s.id === id)
    if (!target) return
    if (dirty && selectedId !== null && !isLocked) {
      if (varsInvalid) {
        toast.error('Fix invalid placeholders before switching templates.')
        return
      }
      try {
        await update(selectedId, { prompt: draft })
        toast.success(`Saved changes to “${current?.name ?? 'template'}”`)
      } catch (err) {
        toast.error(getLocalizedErrorMessage(err, t))
        return
      }
    }
    selectSlot(id, target.prompt)
  }

  const duplicateCurrent = async (): Promise<void> => {
    const baseName = current?.name?.trim() || 'Custom'
    const copyName = isLocked ? t('slots.copyName') : `${baseName} (Copy)`
    try {
      const slot = await create(copyName, draft)
      selectSlot(slot.id, slot.prompt)
      toast.success(`Created “${slot.name}”`)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const openRenaming = (): void => {
    if (!current || isLocked) return
    setNaming(false)
    setRenameVal(current.name)
    setRenaming(true)
  }

  const cancelRenaming = (): void => {
    setRenaming(false)
    setRenameVal('')
  }

  const confirmRename = async (): Promise<void> => {
    if (selectedId === null || !current) return
    const trimmed = renameVal.trim()
    setRenaming(false)
    if (!trimmed || trimmed === current.name) return
    try {
      await update(selectedId, { name: trimmed })
      toast.success(`Renamed template to “${trimmed}”`)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const openNaming = (): void => {
    nameSubmittedRef.current = false
    setRenaming(false)
    setNameVal('')
    setNaming(true)
  }

  const cancelNaming = (): void => {
    nameSubmittedRef.current = true
    setNaming(false)
    setNameVal('')
  }

  const confirmName = async (): Promise<void> => {
    if (nameSubmittedRef.current) return
    nameSubmittedRef.current = true
    const name = nameVal.trim() || t('slots.newSlotName')
    const seed = defaultSlot?.prompt ?? draft
    setNaming(false)
    setNameVal('')
    try {
      const slot = await create(name, seed)
      selectSlot(slot.id, slot.prompt)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const saveSlot = async (): Promise<void> => {
    if (selectedId === null || varsInvalid) return
    try {
      await update(selectedId, { prompt: draft })
      setDirty(false)
      toast.success(t('ai.promptSaved', { ns: 'toasts' }))
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const deleteSlot = async (): Promise<void> => {
    if (selectedId === null || !current || isLocked) return
    const snapshot = { name: current.name, prompt: draft }
    try {
      await remove(selectedId)
      if (defaultSlot) selectSlot(defaultSlot.id, defaultSlot.prompt)
      setDeletedUndo(snapshot)
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = window.setTimeout(() => {
        setDeletedUndo(null)
        undoTimerRef.current = null
      }, 6500)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const undoDeleteSlot = async (): Promise<void> => {
    if (!deletedUndo) return
    const restore = deletedUndo
    setDeletedUndo(null)
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    try {
      const slot = await create(restore.name, restore.prompt)
      selectSlot(slot.id, slot.prompt)
      toast.success(`Restored “${slot.name}”`)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const onDraft = (value: string): void => {
    setDraft(value)
    setDirty(true)
  }

  const insertVariableAtCursor = (variable: string): void => {
    if (isLocked) return
    const token = `{${variable}}`
    const el = editorTextareaRef.current
    if (!el) {
      onDraft(draft ? `${draft}\n${token}` : token)
      return
    }
    const start = el.selectionStart ?? draft.length
    const end = el.selectionEnd ?? start
    const next = draft.slice(0, start) + token + draft.slice(end)
    onDraft(next)
    const nextPos = start + token.length
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(nextPos, nextPos)
    })
  }

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!isLocked && dirty && !varsInvalid) {
        void saveSlot()
      }
    }
  }

  if (embedded) {
    const validVarCount = REQUIRED_PROMPT_VARS.length - missing.length

    return (
      <div>
        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
          Prompt Template
        </h3>

        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          {/* Row 1: Active template selector */}
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                Active template
              </div>
              <p className="mt-0.5 text-[12px] text-[#83858f]">
                {isLocked
                  ? 'Built-in default template (read-only).'
                  : `Editing custom template “${current?.name ?? ''}”.`}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {naming ? (
                <div className="flex items-center gap-1.5">
                  <input
                    ref={nameInputRef}
                    value={nameVal}
                    placeholder={t('slots.namePlaceholder')}
                    onChange={(e) => setNameVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void confirmName()
                      if (e.key === 'Escape') cancelNaming()
                    }}
                    className="h-8.5 w-44 rounded-full border border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface,#121216)] px-3.5 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void confirmName()}
                    title="Create template"
                    aria-label="Create template"
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface-elevated,#23232a)] text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-white/15"
                  >
                    <Check size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={cancelNaming}
                    title="Cancel"
                    aria-label="Cancel"
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : renaming ? (
                <div className="flex items-center gap-1.5">
                  <input
                    ref={renameInputRef}
                    value={renameVal}
                    placeholder="Template name"
                    onChange={(e) => setRenameVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void confirmRename()
                      if (e.key === 'Escape') cancelRenaming()
                    }}
                    className="h-8.5 w-44 rounded-full border border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface,#121216)] px-3.5 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void confirmRename()}
                    title="Save name"
                    aria-label="Save name"
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface-elevated,#23232a)] text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-white/15"
                  >
                    <Check size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={cancelRenaming}
                    title="Cancel"
                    aria-label="Cancel"
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <>
                  <ThemedSelect
                    value={selectedId !== null ? String(selectedId) : ''}
                    onChange={(val) => void pickSlot(Number(val))}
                    options={slots.map((slot) => ({
                      value: String(slot.id),
                      label:
                        slot.isDefault && !/default/i.test(slot.name)
                          ? `${slot.name} (Default)`
                          : slot.name
                    }))}
                    className="w-52 shrink-0"
                    triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
                    menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
                  />
                  {!isLocked && (
                    <>
                      <AppTooltip label="Rename template" placement="top" focusable={false}>
                        <button
                          type="button"
                          onClick={openRenaming}
                          aria-label="Rename template"
                          className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]"
                        >
                          <Pencil size={12} />
                        </button>
                      </AppTooltip>
                      <AppTooltip label="Duplicate template" placement="top" focusable={false}>
                        <button
                          type="button"
                          onClick={() => void duplicateCurrent()}
                          aria-label="Duplicate template"
                          className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]"
                        >
                          <Copy size={12} />
                        </button>
                      </AppTooltip>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={openNaming}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                  >
                    <Plus size={12} />
                    <span>New</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Row 2: Clean instructions editor */}
          <div className="px-4 py-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  System instructions
                </span>
                <PromptTip />
              </div>
              <span
                className={`text-[11.5px] ${showVarsError ? 'text-red-400' : 'text-[#7c7d85]'}`}
              >
                {!isReady
                  ? ''
                  : showVarsError
                    ? 'Invalid placeholders'
                    : `${validVarCount}/${REQUIRED_PROMPT_VARS.length} variables valid`}
              </span>
            </div>

            <PromptEditor
              value={draft}
              onChange={onDraft}
              readOnly={isLocked}
              error={showVarsError}
              minHeightClassName="min-h-[250px]"
              textareaRef={editorTextareaRef}
              onKeyDown={handleEditorKeyDown}
            />

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {REQUIRED_PROMPT_VARS.map((v) => {
                const present = !missing.includes(v)
                const chipClasses = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition-colors ${
                  present
                    ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#9a9ba6]'
                    : 'border-red-500/40 bg-red-500/10 text-red-400'
                }`
                if (isLocked) {
                  return (
                    <span key={v} className={chipClasses}>
                      {present ? <Check size={9.5} className="opacity-70" /> : <AlertTriangle size={9.5} />}
                      {`{${v}}`}
                    </span>
                  )
                }
                return (
                  <AppTooltip key={v} label={`Insert {${v}} at cursor`} placement="top" focusable={false}>
                    <button
                      type="button"
                      onClick={() => insertVariableAtCursor(v)}
                      className={`${chipClasses} cursor-pointer hover:border-[var(--poly-border-strong,#3a3a46)] hover:text-[var(--poly-fg,#f1f1f1)]`}
                    >
                      {present ? <Check size={9.5} className="opacity-70" /> : <AlertTriangle size={9.5} />}
                      {`{${v}}`}
                    </button>
                  </AppTooltip>
                )
              })}
              {OPTIONAL_PROMPT_VARS.map((v) => {
                const present = draft.includes(`{${v}}`)
                const chipClasses = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition-colors ${
                  present
                    ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#9a9ba6]'
                    : 'border-dashed border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#7d7f8a]'
                }`
                const tooltipText =
                  'Optional — matched glossary terms are also appended automatically when omitted'
                if (isLocked) {
                  return (
                    <AppTooltip key={v} label={tooltipText} placement="top" focusable={false}>
                      <span className={chipClasses}>
                        {present && <Check size={9.5} className="opacity-70" />}
                        {`{${v}}`}
                      </span>
                    </AppTooltip>
                  )
                }
                return (
                  <AppTooltip key={v} label={`Insert optional {${v}} (${tooltipText})`} placement="top" focusable={false}>
                    <button
                      type="button"
                      onClick={() => insertVariableAtCursor(v)}
                      className={`${chipClasses} cursor-pointer hover:border-[var(--poly-border-strong,#3a3a46)] hover:text-[var(--poly-fg,#f1f1f1)]`}
                    >
                      {present && <Check size={9.5} className="opacity-70" />}
                      {`{${v}}`}
                    </button>
                  </AppTooltip>
                )
              })}
              {unknown.map((v) => (
                <span
                  key={`unknown-${v}`}
                  className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 font-mono text-[10.5px] text-red-400 line-through"
                >
                  <AlertTriangle size={9.5} />
                  {`{${v}}`}
                </span>
              ))}
            </div>

            {showVarsError && (
              <div
                className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/8 px-3.5 py-2.5 text-xs text-red-300"
                role="alert"
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-400" />
                <div className="flex flex-col gap-0.5">
                  <strong className="font-medium">{t('slots.cannotSave')}</strong>
                  {missing.length > 0 && (
                    <span>
                      {t('slots.missingVarsError', { vars: missing.map((v) => `{${v}}`).join(', ') })}
                    </span>
                  )}
                  {unknown.length > 0 && (
                    <span>
                      {t('slots.unknownVarsError', { vars: unknown.map((v) => `{${v}}`).join(', ') })}
                    </span>
                  )}
                  {reserved.length > 0 && (
                    <span>{t('slots.reservedError', { sections: reserved.join(', ') })}</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Row 3: Calm footer actions + inline Undo when deleted */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2 text-[12px] text-[#83858f]">
              {deletedUndo ? (
                <>
                  <span className="truncate">Deleted “{deletedUndo.name}”.</span>
                  <button
                    type="button"
                    onClick={() => void undoDeleteSlot()}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                  >
                    <RotateCcw size={11} />
                    <span>Undo</span>
                  </button>
                </>
              ) : isLocked ? (
                <>
                  <Lock size={12} className="shrink-0 opacity-70" />
                  <span className="truncate">Duplicate to customize this prompt.</span>
                </>
              ) : (
                <span>{dirty ? 'Unsaved changes · ⌘S to save' : 'Saved'}</span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isLocked ? (
                <button
                  type="button"
                  onClick={() => void duplicateCurrent()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  <Copy size={12} /> Duplicate &amp; Edit
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void deleteSlot()}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveSlot()}
                    disabled={!dirty || varsInvalid}
                    title="Save template (⌘S)"
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Check size={12} /> Save
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <SettingsSectionCard
      title={t('slots.title')}
      contentTitle="Translation instructions"
      subtitle={t('slots.subtitle')}
      icon={<Layers size={18} />}
    >
      {/* slot bar */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {slots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            onClick={() => pickSlot(slot.id)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm transition-colors ${
              selectedId === slot.id
                ? 'border-amber-500/60 bg-amber-500/10 text-amber-400'
                : 'border-neutral-800 bg-[#0a0a0c] text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <span className="font-mono text-[10px] text-neutral-500">
              {`P${String(slot.id).padStart(2, '0')}`}
            </span>
            {slot.name}
            {slot.isDefault && <Lock size={11} />}
          </button>
        ))}
        {naming ? (
          <input
            ref={nameInputRef}
            value={nameVal}
            placeholder={t('slots.namePlaceholder')}
            onChange={(e) => setNameVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void confirmName()
              if (e.key === 'Escape') cancelNaming()
            }}
            onBlur={() => void confirmName()}
            className="w-44 rounded-md border border-amber-500 bg-[#0a0a0c] px-2.5 py-1.5 text-sm text-neutral-200 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={openNaming}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-neutral-700 px-2.5 py-1.5 text-sm text-neutral-400 transition-colors hover:border-amber-500 hover:text-amber-400"
          >
            <Plus size={13} /> {t('slots.newSlot')}
          </button>
        )}
      </div>

      <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-wide text-neutral-400 uppercase">
        {isLocked ? t('slots.defaultReadOnly') : t('slots.editing', { name: current?.name ?? '' })}
        <PromptTip />
      </div>

      <PromptEditor value={draft} onChange={onDraft} readOnly={isLocked} error={showVarsError} />

      <VarChecklist prompt={draft} />

      {showVarsError && (
        <div className="app-message mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm" data-message-tone="error" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-400" />
          <div className="flex flex-col gap-0.5">
            <strong>{t('slots.cannotSave')}</strong>
            {missing.length > 0 && (
              <span>
                {t('slots.missingVarsError', { vars: missing.map((v) => `{${v}}`).join(', ') })}
              </span>
            )}
            {unknown.length > 0 && (
              <span>
                {t('slots.unknownVarsError', { vars: unknown.map((v) => `{${v}}`).join(', ') })}
              </span>
            )}
            {reserved.length > 0 && (
              <span>{t('slots.reservedError', { sections: reserved.join(', ') })}</span>
            )}
          </div>
        </div>
      )}

      {isLocked && (
        <div className="app-message mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm" data-message-tone="info" role="status">
          <Lock size={14} className="mt-0.5 shrink-0 text-amber-400" />
          <div>{t('slots.lockedNotice')}</div>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2.5">
        {isLocked ? (
          <button
            type="button"
            onClick={() => void duplicateCurrent()}
            className="accent-solid-control inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-amber-500/90 px-4 py-2 text-sm font-medium text-neutral-950 transition-colors hover:bg-amber-500"
          >
            <Pencil size={13} /> {t('slots.editCreateCopy')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void saveSlot()}
              disabled={!dirty || varsInvalid}
              className="prompt-slot-save-action accent-solid-control inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-amber-500/90 px-4 py-2 text-sm font-medium text-neutral-950 transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check size={13} /> {t('slots.save')}
            </button>
            <button
              type="button"
              onClick={() => void deleteSlot()}
              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
            >
              <Trash2 size={13} /> {t('slots.delete')}
            </button>
          </>
        )}
        <span className="ml-auto text-xs">
          {!varsInvalid ? (
            <span className="text-amber-400">{t('slots.allVarsPresent')}</span>
          ) : missing.length > 0 ? (
            <span className="text-neutral-500">
              {t('slots.missingCount', { count: missing.length })}
            </span>
          ) : unknown.length > 0 ? (
            <span className="text-neutral-500">
              {t('slots.unknownCount', { count: unknown.length })}
            </span>
          ) : (
            <span className="text-neutral-500">
              {t('slots.reservedCount', { count: reserved.length })}
            </span>
          )}
        </span>
      </div>
    </SettingsSectionCard>
  )
}
