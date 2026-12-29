import { AlertTriangle, Check, Copy, Layers, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { PromptEditor } from '@/components/shared/PromptEditor'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useAISettings } from '@/hooks/useAISettings'
import { usePromptSlots } from '@/hooks/usePromptSlots'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import {
  missingPromptVars,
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
    <span className="group relative inline-flex">
      <span className="inline-flex h-4.5 w-4.5 cursor-help items-center justify-center rounded-full border border-neutral-600 font-mono text-[11px] font-bold text-neutral-400">
        ?
      </span>
      <span className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 w-80 -translate-x-1/2 rounded-lg border border-neutral-700 bg-neutral-900 px-3.5 py-3 text-xs leading-relaxed text-neutral-300 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
        {t('slots.tooltip.text')}
        <span className="mt-2 block rounded-md border border-neutral-800 bg-[#0a0a0c] px-2.5 py-2 font-mono whitespace-pre-wrap text-neutral-400">
          {t('slots.tooltip.example')}
        </span>
      </span>
    </span>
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
  const nameInputRef = useRef<HTMLInputElement>(null)
  // confirmName fires from both Enter and the input's blur (which follows the unmount after
  // Enter) - this ref makes sure only one slot is created per naming session.
  const nameSubmittedRef = useRef(false)

  const defaultSlot = slots.find((s) => s.isDefault)

  useEffect(() => {
    if (naming) nameInputRef.current?.focus()
  }, [naming])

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
    void set('ai_active_prompt_slot', String(id))
  }

  const pickSlot = (id: number): void => {
    const slot = slots.find((s) => s.id === id)
    if (slot) selectSlot(id, slot.prompt)
  }

  const forkDefault = async (): Promise<void> => {
    try {
      const slot = await create(t('slots.copyName'), draft)
      selectSlot(slot.id, slot.prompt)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const openNaming = (): void => {
    nameSubmittedRef.current = false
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
    if (selectedId === null) return
    try {
      await remove(selectedId)
      if (defaultSlot) selectSlot(defaultSlot.id, defaultSlot.prompt)
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const onDraft = (value: string): void => {
    setDraft(value)
    setDirty(true)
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

            <div className="flex shrink-0 items-center gap-2">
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
                    onBlur={() => void confirmName()}
                    className="h-8.5 w-44 rounded-full border border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface,#121216)] px-3.5 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  <ThemedSelect
                    value={selectedId !== null ? String(selectedId) : ''}
                    onChange={(val) => pickSlot(Number(val))}
                    options={slots.map((slot) => ({
                      value: String(slot.id),
                      label: slot.isDefault ? `${slot.name} (Default)` : slot.name
                    }))}
                    className="w-48 shrink-0"
                    triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
                    menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
                  />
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
              minHeightClassName="min-h-[200px]"
            />

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {REQUIRED_PROMPT_VARS.map((v) => {
                const present = !missing.includes(v)
                return (
                  <span
                    key={v}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                      present
                        ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#9a9ba6]'
                        : 'border-red-500/40 bg-red-500/10 text-red-400'
                    }`}
                  >
                    {present ? <Check size={10} className="opacity-70" /> : <AlertTriangle size={10} />}
                    {`{${v}}`}
                  </span>
                )
              })}
              {unknown.map((v) => (
                <span
                  key={`unknown-${v}`}
                  className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-0.5 font-mono text-[11px] text-red-400 line-through"
                >
                  <AlertTriangle size={10} />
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

          {/* Row 3: Calm footer actions in Restart-to-apply pill style */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-[#83858f]">
              {isLocked ? (
                <>
                  <Lock size={12} className="shrink-0 opacity-70" />
                  <span className="truncate">Duplicate to customize this prompt.</span>
                </>
              ) : (
                <span>{dirty ? 'Unsaved changes' : 'Saved'}</span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isLocked ? (
                <button
                  type="button"
                  onClick={() => void forkDefault()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  <Copy size={12} /> Duplicate &amp; Edit
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void deleteSlot()}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/8 px-3.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/18"
                  >
                    <Trash2 size={12} /> {t('slots.delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveSlot()}
                    disabled={!dirty || varsInvalid}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Check size={12} /> {t('slots.save')}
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
            onClick={() => void forkDefault()}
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-800 px-4 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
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
