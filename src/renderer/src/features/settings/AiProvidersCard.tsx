import { BrainCircuit, Check, Eye, EyeOff, KeyRound, Languages, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useAISettings } from '@/hooks/useAISettings'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { AiProviderId, ConfigKey } from '@/types'
import { AI_PROVIDERS, type AiProviderMeta, getProviderMeta } from './aiProviders'
import { SettingsSectionCard } from './SettingsSectionCard'
import { isUsefulChatModel } from '../../../../shared/ai-model-filter'
import { STORED_SECRET_MARKER } from '../../../../shared/secret-config'

const KEY_SAVE_DEBOUNCE_MS = 600

function AntigravityKeyRow({
  name,
  placeholder,
  keyConfigKey,
  keyValue,
  isActive,
  onSaveKey
}: {
  name: string
  placeholder: string
  keyConfigKey: ConfigKey
  keyValue: string
  isActive?: boolean
  onSaveKey: (key: ConfigKey, value: string) => Promise<void>
}): React.JSX.Element {
  const { t } = useAppTranslation(['ai'])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const connected = keyValue.trim().length > 6

  useEffect(() => {
    if (editing) {
      setDraft(keyValue === STORED_SECRET_MARKER ? '' : keyValue)
      setShow(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [editing, keyValue])

  const commit = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSaveKey(keyConfigKey, draft.trim())
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const removeKey = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSaveKey(keyConfigKey, '')
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
              {name}
            </span>
            {isActive && (
              <span className="rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#17171c)] px-2 py-0.5 text-[10.5px] font-medium text-[#b4b5be]">
                Default
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#83858f]">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{
                backgroundColor: connected ? 'var(--poly-accent, #2F71E3)' : '#4c4e58'
              }}
            />
            <span>{connected ? 'API key saved securely' : 'Not configured'}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {connected && !editing && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void removeKey()}
              title={`Remove ${name} API key`}
              aria-label={`Remove ${name} API key`}
              className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-red-500/12 hover:text-red-400 disabled:opacity-45"
            >
              <Trash2 size={13} />
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditing((v) => !v)}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:opacity-45"
          >
            <KeyRound size={12} />
            <span>{editing ? 'Close' : connected ? 'Update key' : 'Set key'}</span>
          </button>
        </div>
      </div>

      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--poly-border,#15151a)] pt-3">
          <div className="provider-api-key-field flex h-8.5 min-w-[200px] flex-1 items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#121216)] px-3.5 transition-colors focus-within:border-[var(--poly-fg,#f1f1f1)]/40">
            <input
              ref={inputRef}
              type={show ? 'text' : 'password'}
              value={draft}
              aria-label={`${name} API key`}
              placeholder={connected ? 'Paste a new API key to replace…' : placeholder}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && draft.trim()) void commit()
                if (e.key === 'Escape') setEditing(false)
              }}
              className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="cursor-pointer text-[#7c7d85] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
              title={show ? t('providers.hideKey') : t('providers.showKey')}
            >
              {show ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
          </div>
          <button
            type="button"
            disabled={saving || !draft.trim()}
            onClick={() => void commit()}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface-elevated,#23232a)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check size={12} />
            <span>Save</span>
          </button>
        </div>
      )}
    </div>
  )
}

interface ProviderRowProps {
  meta: Pick<AiProviderMeta, 'name' | 'color' | 'mark' | 'keyConfigKey' | 'keyPlaceholder'> & { models?: string[] }
  active?: boolean
  keyValue: string
  model?: string
  onSelect?: () => void
  onSaveKey: (key: ConfigKey, value: string) => Promise<void>
  onSaveModel?: (value: string) => void
}

// One line per provider: radio (active AI) · badge + name/status · key input · model select.
// There is no save button — the key is persisted automatically while typing (debounced).
function ProviderRow({
  meta,
  active,
  keyValue,
  model,
  onSelect,
  onSaveKey,
  onSaveModel
}: ProviderRowProps): React.JSX.Element {
  const { t } = useAppTranslation(['ai'])
  const [draft, setDraft] = useState(keyValue)
  const [show, setShow] = useState(false)
  const [focused, setFocused] = useState(false)
  const timerRef = useRef<number | null>(null)
  const lastSavedRef = useRef(keyValue)
  const connected = draft.trim().length > 6

  // Config loads asynchronously - adopt the stored key unless the user is typing.
  useEffect(() => {
    if (!focused && timerRef.current === null) {
      setDraft(keyValue)
      lastSavedRef.current = keyValue
    }
  }, [keyValue, focused])

  const persist = (value: string): void => {
    const trimmed = value.trim()
    if (trimmed === lastSavedRef.current) return
    lastSavedRef.current = trimmed
    void onSaveKey(meta.keyConfigKey, trimmed)
  }

  const onKeyInput = (value: string): void => {
    setDraft(value)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      persist(value)
    }, KEY_SAVE_DEBOUNCE_MS)
  }

  const flush = (): void => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    persist(draft)
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  return (
    <div
      className={`grid grid-cols-[18px_170px_1fr_150px] items-center gap-3 rounded-lg border p-3 transition-colors ${
        active ? 'border-amber-500/60 bg-amber-500/5' : 'border-neutral-800 bg-[#0a0a0c]'
      }`}
    >
      {onSelect ? <button
        type="button"
        onClick={onSelect}
        title={t('providers.useThis')}
        className={`flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-full border transition-colors ${
          active ? 'border-amber-500' : 'border-neutral-600 hover:border-neutral-400'
        }`}
      >
        {active && <span className="h-2 w-2 rounded-full bg-amber-500" />}
      </button> : <span aria-hidden="true" />}

      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white"
          style={{ background: meta.color }}
        >
          {meta.mark}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-neutral-200">{meta.name}</div>
          <div
            className={`flex items-center gap-1 text-[10px] ${connected ? 'text-amber-400' : 'text-neutral-500'}`}
          >
            {connected && <Check size={10} />}
            {connected ? t('providers.connected') : t('providers.noKey')}
          </div>
        </div>
      </div>

      <div className={`provider-api-key-field flex min-w-0 items-center gap-1 rounded-md border border-neutral-800 bg-[#0a0a0c] px-3 transition-colors focus-within:border-amber-500 ${!onSaveModel ? 'col-span-2' : ''}`}>
        <input
          type={show ? 'text' : 'password'}
          value={draft === STORED_SECRET_MARKER ? '' : draft}
          aria-label={`${meta.name} API key`}
          placeholder={draft === STORED_SECRET_MARKER ? 'Saved securely — enter a new key to replace' : meta.keyPlaceholder}
          onChange={(e) => onKeyInput(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false)
            flush()
          }}
          className="min-w-0 flex-1 bg-transparent py-2 font-mono text-xs text-neutral-200 placeholder-neutral-600 focus:outline-none"
        />
        <button
          type="button"
          disabled={draft === STORED_SECRET_MARKER}
          onClick={() => setShow((s) => !s)}
          className="cursor-pointer text-neutral-500 transition-colors hover:text-neutral-300"
          title={show ? t('providers.hideKey') : t('providers.showKey')}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>

      {onSaveModel && <ThemedSelect
        value={model ?? ''}
        onChange={onSaveModel}
        options={(meta.models ?? []).map((m) => ({ value: m, label: m }))}
      />}
    </div>
  )
}

export function AiProvidersCard({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation(['ai'])
  const { set, provider, modelFor, keyFor } = useAISettings()
  const [liveModels, setLiveModels] = useState<Partial<Record<AiProviderId, string[]>>>({})
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [editingCustomModel, setEditingCustomModel] = useState(false)
  const [customModelDraft, setCustomModelDraft] = useState('')
  const customModelInputRef = useRef<HTMLInputElement>(null)

  const selectProvider = (id: AiProviderId): void => {
    setEditingCustomModel(false)
    void set('ai_provider', id)
  }

  const activeMeta = getProviderMeta(provider)
  const activeModel = modelFor(provider)
  const activeHasKey = keyFor(provider).trim().length > 6

  const modelOptionsFor = (id: AiProviderId): string[] => {
    const meta = getProviderMeta(id)
    const saved = modelFor(id)
    const fetched = (liveModels[id] ?? []).filter((m) => isUsefulChatModel(id, m))
    const merged = new Set<string>()
    if (saved) merged.add(saved)
    for (const m of meta.models) merged.add(m)
    for (const m of fetched) merged.add(m)
    return [...merged]
  }

  const activeModelOptions = useMemo(
    () => modelOptionsFor(provider),
    [provider, activeModel, liveModels]
  )

  useEffect(() => {
    if (editingCustomModel) {
      setCustomModelDraft(activeModel)
      requestAnimationFrame(() => customModelInputRef.current?.focus())
    }
  }, [editingCustomModel, activeModel])

  const handleRefreshModels = async (): Promise<void> => {
    if (typeof window.api?.ai?.listModels !== 'function') {
      toast.error('Restart the app to enable live model discovery.')
      return
    }
    setRefreshingModels(true)
    try {
      const rawModels = await window.api.ai.listModels(provider)
      const models = rawModels.filter((m) => isUsefulChatModel(provider, m))
      if (models.length === 0) {
        toast.info(`No additional chat models returned by ${activeMeta.name}.`)
        return
      }
      setLiveModels((prev) => ({ ...prev, [provider]: models }))
      toast.success(`Loaded ${models.length} models from ${activeMeta.name}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Could not fetch models from ${activeMeta.name}`)
    } finally {
      setRefreshingModels(false)
    }
  }

  const commitCustomModel = async (): Promise<void> => {
    const trimmed = customModelDraft.trim()
    if (!trimmed) return
    await set(activeMeta.modelConfigKey, trimmed)
    setEditingCustomModel(false)
    toast.success(`Model set to ${trimmed}`)
  }

  if (embedded) {
    return (
      <div className="space-y-7">
        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            Default Model
          </h3>
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                  Active provider
                </div>
                <p className="mt-0.5 text-[12px] text-[#83858f]">
                  AI provider used when running translations.
                </p>
              </div>
              <ThemedSelect
                value={provider}
                onChange={(val) => selectProvider(val as AiProviderId)}
                options={AI_PROVIDERS.map((p) => ({ value: p.id, label: p.name }))}
                className="w-48 shrink-0"
                triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
                menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
              />
            </div>

            <div className="px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Model</div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    Model selected for {activeMeta.name}.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!activeHasKey || refreshingModels}
                    onClick={() => void handleRefreshModels()}
                    title={
                      activeHasKey
                        ? `Fetch live models from ${activeMeta.name}`
                        : `Set a ${activeMeta.name} API key first to fetch live models`
                    }
                    aria-label={`Fetch live models from ${activeMeta.name}`}
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RefreshCw size={13} className={refreshingModels ? 'animate-spin' : undefined} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCustomModel((v) => !v)}
                    title="Enter a custom model ID"
                    aria-label="Enter a custom model ID"
                    className={`inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                      editingCustomModel
                        ? 'border-[var(--poly-fg,#f1f1f1)]/35 bg-[var(--poly-surface-elevated,#23232a)] text-[var(--poly-fg,#f1f1f1)]'
                        : 'border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] text-[#9b9da7] hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-[var(--poly-fg,#f1f1f1)]'
                    }`}
                  >
                    <Pencil size={12} />
                  </button>
                  <ThemedSelect
                    value={activeModel}
                    onChange={(value) => void set(activeMeta.modelConfigKey, value)}
                    options={activeModelOptions.map((m) => ({ value: m, label: m }))}
                    className="w-56 shrink-0"
                    triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
                    menuClassName="max-h-72 overflow-y-auto rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
                  />
                </div>
              </div>

              {editingCustomModel && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--poly-border,#15151a)] pt-3">
                  <div className="flex h-8.5 min-w-[200px] flex-1 items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#121216)] px-3.5 transition-colors focus-within:border-[var(--poly-fg,#f1f1f1)]/40">
                    <input
                      ref={customModelInputRef}
                      type="text"
                      value={customModelDraft}
                      aria-label={`Custom ${activeMeta.name} model ID`}
                      placeholder={`e.g. ${activeMeta.models[0]}`}
                      onChange={(e) => setCustomModelDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customModelDraft.trim()) void commitCustomModel()
                        if (e.key === 'Escape') setEditingCustomModel(false)
                      }}
                      className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!customModelDraft.trim()}
                    onClick={() => void commitCustomModel()}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface-elevated,#23232a)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Check size={12} />
                    <span>Save</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            AI API Keys
          </h3>
          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
            {AI_PROVIDERS.map((meta) => (
              <AntigravityKeyRow
                key={meta.id}
                name={meta.name}
                placeholder={meta.keyPlaceholder}
                keyConfigKey={meta.keyConfigKey}
                keyValue={keyFor(meta.id)}
                isActive={provider === meta.id}
                onSaveKey={set}
              />
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <SettingsSectionCard
      title={t('providers.title')}
      contentTitle="AI providers"
      subtitle={t('providers.subtitle')}
      icon={<BrainCircuit size={18} />}
    >
      <div className="flex flex-col gap-2">
        {AI_PROVIDERS.map((meta) => (
          <ProviderRow
            key={meta.id}
            meta={{ ...meta, models: modelOptionsFor(meta.id) }}
            active={provider === meta.id}
            keyValue={keyFor(meta.id)}
            model={modelFor(meta.id)}
            onSelect={() => selectProvider(meta.id)}
            onSaveKey={set}
            onSaveModel={(value) => void set(meta.modelConfigKey, value)}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-neutral-500">
        <span className="flex items-center gap-1.5">
          <Check size={12} className="text-amber-500" />
          {t('providers.activeHint', {
            provider: activeMeta.name,
            model: activeModel
          })}
        </span>
        <span>{t('providers.autoSaved')}</span>
      </div>
    </SettingsSectionCard>
  )
}

export function MachineProvidersCard({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { config, set } = useAISettings()

  if (embedded) {
    return (
      <div>
        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
          Machine Translation
        </h3>
        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          <AntigravityKeyRow
            name="DeepL"
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx"
            keyConfigKey="deepl_key"
            keyValue={config['deepl_key'] ?? ''}
            onSaveKey={set}
          />
          <AntigravityKeyRow
            name="Google Translate"
            placeholder="AIza..."
            keyConfigKey="google_key"
            keyValue={config['google_key'] ?? ''}
            onSaveKey={set}
          />
        </div>
      </div>
    )
  }

  return (
    <SettingsSectionCard
      title="Machine translation"
      contentTitle="Translation services"
      subtitle="API keys for DeepL and Google Translate."
      icon={<Languages size={18} />}
    >
        <div className="flex flex-col gap-2">
          <ProviderRow
            meta={{ name: 'DeepL', mark: 'DL', color: '#0f2b46', keyConfigKey: 'deepl_key', keyPlaceholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx' }}
            keyValue={config['deepl_key'] ?? ''}
            onSaveKey={set}
          />
          <ProviderRow
            meta={{ name: 'Google Translate', mark: 'GT', color: '#4285f4', keyConfigKey: 'google_key', keyPlaceholder: 'AIza...' }}
            keyValue={config['google_key'] ?? ''}
            onSaveKey={set}
          />
        </div>
    </SettingsSectionCard>
  )
}
