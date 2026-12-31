import { BookOpen, BookText, Check, Copy, Loader2, Settings2, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { PromptEditor } from '@/components/shared/PromptEditor'
import { useTranslationSession } from '@/context/TranslationSession'
import { getProviderMeta } from '@/features/settings/aiProviders'
import { useAISettings } from '@/hooks/useAISettings'
import { usePromptSlots } from '@/hooks/usePromptSlots'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import {
  OPTIONAL_PROMPT_VARS,
  REQUIRED_PROMPT_VARS,
  type SimilarEntry
} from '@/types'
import { renderSource } from '@/utils/renderSource'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  matchGlossaryTermsInText,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'

interface AITranslateModalProps {
  open: boolean
  source: string
  currentTranslation?: string
  sourceLang: string
  targetLang: string
  onApply: (result: string) => void
  onClose: () => void
}

const MAX_VISIBLE_SIMS = 8
const VARIANT_COUNT_STORAGE_KEY = 'polyhedron.ai-variant-count'

function readSavedVariantCount(): 1 | 2 | 3 {
  try {
    const raw = Number(window.localStorage.getItem(VARIANT_COUNT_STORAGE_KEY))
    if (raw === 1 || raw === 2 || raw === 3) return raw
  } catch {
    // Ignore storage errors
  }
  return 1
}

function scoreClass(similarity: number): string {
  if (similarity >= 0.75) return 'text-emerald-400'
  if (similarity >= 0.5) return 'text-amber-400'
  return 'text-[#83858f]'
}

export function AITranslateModal({
  open,
  source,
  currentTranslation = '',
  sourceLang,
  targetLang,
  onApply,
  onClose
}: AITranslateModalProps): React.JSX.Element | null {
  const { t } = useAppTranslation(['ai', 'common', 'toasts'])
  const session = useTranslationSession()
  const { provider, similarity, activePromptSlotId, set } = useAISettings()
  const { slots, create, update } = usePromptSlots()

  const projectKey = session.storedPath ?? session.inputPath ?? session.modName ?? 'current'
  const glossaryKey = getTermGlossaryStorageKey(projectKey, sourceLang, targetLang)
  const [glossaryEntries, setGlossaryEntries] = useState<TermGlossaryEntry[]>(() =>
    loadTermGlossary(glossaryKey)
  )

  useEffect(() => {
    setGlossaryEntries(loadTermGlossary(glossaryKey))
  }, [glossaryKey, open])

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (!detail?.key || detail.key === glossaryKey) {
        setGlossaryEntries(loadTermGlossary(glossaryKey))
      }
    }
    window.addEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
    return () => window.removeEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
  }, [glossaryKey])

  const matchedGlossary = useMemo(
    () => (open ? matchGlossaryTermsInText(source, glossaryEntries) : []),
    [open, source, glossaryEntries]
  )
  const [checkedGlossary, setCheckedGlossary] = useState<Record<number, boolean>>({})

  useEffect(() => {
    if (!open || matchedGlossary.length === 0) {
      setCheckedGlossary({})
      return
    }
    const next: Record<number, boolean> = {}
    matchedGlossary.forEach((_, index) => {
      next[index] = true
    })
    setCheckedGlossary(next)
  }, [open, matchedGlossary])

  const chosenGlossaryCount = Object.values(checkedGlossary).filter(Boolean).length

  const toggleGlossary = (index: number): void => {
    setCheckedGlossary((prev) => ({ ...prev, [index]: !prev[index] }))
  }

  const providerMeta = getProviderMeta(provider)
  const askLabel = `Ask ${providerMeta.short}`

  const activeTemplate = useMemo(() => {
    const active = activePromptSlotId
      ? slots.find((s) => s.id === activePromptSlotId)
      : slots.find((s) => s.isDefault)
    return (active ?? slots.find((s) => s.isDefault))?.prompt ?? ''
  }, [slots, activePromptSlotId])

  const [prompt, setPrompt] = useState('')
  const [persist, setPersist] = useState(false)
  const [sims, setSims] = useState<SimilarEntry[]>([])
  const [simsLoading, setSimsLoading] = useState(false)
  const [checked, setChecked] = useState<Record<number, boolean>>({})
  const [translating, setTranslating] = useState(false)
  const [variants, setVariants] = useState<string[]>([])
  const [variantCount, setVariantCount] = useState<1 | 2 | 3>(readSavedVariantCount)
  const [showPromptEditor, setShowPromptEditor] = useState(false)
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null)

  const insertPromptVariable = (variable: string): void => {
    const token = `{${variable}}`
    const el = promptTextareaRef.current
    if (!el) {
      setPrompt((prev) => (prev ? `${prev}\n${token}` : token))
      return
    }
    const start = el.selectionStart ?? prompt.length
    const end = el.selectionEnd ?? start
    const next = prompt.slice(0, start) + token + prompt.slice(end)
    setPrompt(next)
    const nextPos = start + token.length
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(nextPos, nextPos)
    })
  }

  const selectVariantCount = (next: 1 | 2 | 3) => {
    setVariantCount(next)
    try {
      window.localStorage.setItem(VARIANT_COUNT_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors
    }
  }
  const promptInitialized = useRef(false)

  // Load the active prompt into the editor once slots are available.
  useEffect(() => {
    if (!open) {
      promptInitialized.current = false
      setVariants([])
      setShowPromptEditor(false)
      return
    }
    if (!promptInitialized.current && activeTemplate) {
      setPrompt(activeTemplate)
      promptInitialized.current = true
    }
  }, [open, activeTemplate])

  // Escape closes modal; Cmd/Ctrl+Enter triggers Ask.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  // Fetch similarity candidates (fast inverted-index lookup) and pre-check passing top-N.
  useEffect(() => {
    if (!open || !similarity.enabled) {
      setSims([])
      setSimsLoading(false)
      setChecked({})
      return
    }
    let cancelled = false
    setSimsLoading(true)
    window.api.dictionary
      .similar({ text: source, lang1: sourceLang, lang2: targetLang, limit: MAX_VISIBLE_SIMS })
      .then((results) => {
        if (cancelled) return
        setSims(results)
        const preChecked: Record<number, boolean> = {}
        results
          .map((r, index) => ({ index, similarity: 1 - r.score }))
          .filter((r) => r.similarity >= similarity.minScore)
          .slice(0, similarity.count)
          .forEach((r) => {
            preChecked[r.index] = true
          })
        setChecked(preChecked)
      })
      .catch(() => {
        if (!cancelled) setSims([])
      })
      .finally(() => {
        if (!cancelled) setSimsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [
    open,
    similarity.enabled,
    similarity.minScore,
    similarity.count,
    source,
    sourceLang,
    targetLang
  ])

  const chosenCount = Object.values(checked).filter(Boolean).length

  const toggle = (index: number): void => {
    setChecked((prev) => ({ ...prev, [index]: !prev[index] }))
  }

  const persistPrompt = async (): Promise<void> => {
    const active = activePromptSlotId
      ? slots.find((s) => s.id === activePromptSlotId)
      : slots.find((s) => s.isDefault)
    try {
      if (!active || active.isDefault) {
        const slot = await create(t('slots.copyName'), prompt)
        await set('ai_active_prompt_slot', String(slot.id))
      } else {
        await update(active.id, { prompt })
      }
      toast.success(t('ai.promptSaved', { ns: 'toasts' }))
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    }
  }

  const handleAskAI = async (): Promise<void> => {
    setTranslating(true)
    try {
      const examples = sims
        .filter((_, index) => checked[index])
        .map((s) => ({ src: s.original, tgt: s.translated }))
      const glossaryTerms = matchedGlossary.filter((_, index) => checkedGlossary[index])
      if (typeof window.api.ai.variants === 'function') {
        const result = await window.api.ai.variants({
          provider,
          modName: session.modName || null,
          text: source,
          currentTranslation,
          variantCount,
          sourceLang,
          targetLang,
          prompt,
          examples,
          glossaryTerms
        })
        setVariants(result.variants)
      } else {
        const fallbackPrompt = prompt.replaceAll('{TARGET_TEXT}', currentTranslation)
        const styles = [
          'Return the closest, strictest translation of the source.',
          'Return a natural translation without adding any information.',
          'Return an alternative phrasing with exactly the same meaning.'
        ].slice(0, variantCount)
        const fallbackVariants = await Promise.all(
          styles.map((style) =>
            window.api.ai.translate({
              provider,
              modName: session.modName || null,
              text: source,
              sourceLang,
              targetLang,
              prompt: `${fallbackPrompt}\n\n${style}\nOutput only the translated text.`,
              examples,
              glossaryTerms
            })
          )
        )
        setVariants(fallbackVariants)
      }
      if (persist) await persistPrompt()
    } catch (err) {
      toast.error(getLocalizedErrorMessage(err, t))
    } finally {
      setTranslating(false)
    }
  }

  if (!open) return null

  return createPortal(
    <div
      className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/68 px-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={askLabel}
        className="poly-settings-modal app-modal-panel flex max-h-[84vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#09090c)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.82)]"
      >
        {/* Clean Antigravity Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Sparkles size={16} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--poly-fg,#f1f1f1)]">
              {askLabel}
            </h2>
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium text-[#8b8d98]">
              {sourceLang} → {targetLang}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('actions.close', { ns: 'common' })}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#232328)] hover:text-[var(--poly-fg,#ffffff)]"
          >
            <X size={17} strokeWidth={1.7} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Source Text */}
          <div>
            <div className="mb-1.5 text-[12px] font-medium text-[#8b8d98]">Source</div>
            <div className="rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-[var(--poly-fg,#f1f1f1)]">
              {renderSource(source, { termGlossary: glossaryEntries, floatingGlossary: true })}
            </div>
          </div>

          {/* Matched Glossary Terms (only shown when this string contains glossary terms) */}
          {matchedGlossary.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#8b8d98]">
                  <BookText size={12.5} />
                  <span>Glossary terms</span>
                </div>
                <span className="text-[11px] text-[#7c7e8a] tabular-nums">
                  {chosenGlossaryCount} of {matchedGlossary.length} included
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)]">
                <div className="divide-y divide-[var(--poly-border,#181920)]">
                  {matchedGlossary.map((term, index) => {
                    const isChecked = !!checkedGlossary[index]
                    return (
                      <label
                        key={`${term.src}-${term.tgt}-${index}`}
                        className={`flex cursor-pointer items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-[var(--poly-surface,#15161c)] ${
                          isChecked ? 'bg-[var(--poly-surface,#13141a)]' : 'opacity-65'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleGlossary(index)}
                          className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--poly-accent)]"
                        />
                        <span className="truncate text-[12.5px] font-medium text-[var(--poly-fg,#e5e7eb)]">
                          {term.src}
                        </span>
                        <span className="shrink-0 text-[11px] text-[#6f727d]">→</span>
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#9fa2ae]">
                          {term.tgt}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Generated Variants (shown right beneath Source for immediate review) */}
          {variants.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[#8b8d98]">
                <Sparkles size={12.5} />
                <span>Suggestions</span>
              </div>
              <div className="divide-y divide-[var(--poly-border,#1a1b22)] overflow-hidden rounded-2xl border border-[var(--poly-border,#1e1f27)] bg-[var(--poly-surface-deep,#0e0f13)]">
                {variants.map((variant, index) => (
                  <div key={`${index}-${variant}`} className="px-3.5 py-3">
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="text-[11px] font-medium text-[#8b8d98]">
                        {t(`modal.variantLabels.${index}`)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(variant)
                            toast.success(t('ai.copied', { ns: 'toasts' }))
                          }}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border,#24262f)] bg-transparent px-2.5 text-[11px] font-medium text-[#a3a5b0] transition-colors hover:bg-[var(--poly-surface,#171820)] hover:text-[var(--poly-fg,#f1f1f1)]"
                        >
                          <Copy size={11} />
                          {t('modal.copy')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApply(variant)
                            onClose()
                          }}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--poly-border-strong,#2e303b)] bg-[var(--poly-surface,#181920)] px-3 text-[11px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#252732)]"
                        >
                          <Check size={11.5} />
                          {t('modal.useThis')}
                        </button>
                      </div>
                    </div>
                    <div className="max-h-24 overflow-y-auto whitespace-pre-wrap text-[13.5px] leading-relaxed text-[var(--poly-fg,#f1f1f1)]">
                      {renderSource(variant)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Similarity Examples */}
          {similarity.enabled && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#8b8d98]">
                  <BookOpen size={12.5} />
                  <span>Reference examples</span>
                </div>
                {!simsLoading && sims.length > 0 && (
                  <span className="text-[11px] text-[#7c7e8a] tabular-nums">
                    {chosenCount} of {sims.length} selected
                  </span>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto rounded-2xl border border-[var(--poly-border,#1d1e25)] bg-[var(--poly-surface-deep,#0e0f13)]">
                {simsLoading ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-5 text-xs text-[#83858f]">
                    <Loader2 size={13} className="animate-spin" />
                    <span>Finding similar translations…</span>
                  </div>
                ) : sims.length === 0 ? (
                  <div className="px-4 py-4 text-center text-xs text-[#7c7e8a]">
                    {t('modal.noExamples')}
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--poly-border,#181920)]">
                    {sims.map((sim, index) => {
                      const similarityPct = 1 - sim.score
                      const low = similarityPct < similarity.minScore
                      const isChecked = !!checked[index]
                      return (
                        <label
                          key={`${sim.original}-${index}`}
                          className={`flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--poly-surface,#15161c)] ${
                            isChecked ? 'bg-[var(--poly-surface,#13141a)]' : ''
                          } ${low ? 'opacity-65' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggle(index)}
                            className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--poly-accent)]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12.5px] text-[var(--poly-fg,#e5e7eb)]">
                              {sim.original}
                            </div>
                            <div className="mt-0.5 truncate text-[12px] text-[#83858f]">
                              {sim.translated}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[11px] tabular-nums ${scoreClass(similarityPct)}`}
                          >
                            {(similarityPct * 100).toFixed(0)}%
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Optional Prompt Editor */}
          {showPromptEditor && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <div className="text-[12px] font-medium text-[#8b8d98]">
                  {t('modal.linePrompt')}
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[#9a9ca8] select-none">
                  <input
                    type="checkbox"
                    checked={persist}
                    onChange={() => setPersist((p) => !p)}
                    className="h-3.5 w-3.5 cursor-pointer accent-[var(--poly-accent)]"
                  />
                  {t('modal.alsoUpdate')}
                </label>
              </div>
              <PromptEditor
                value={prompt}
                onChange={setPrompt}
                minHeightClassName="min-h-[160px]"
                textareaRef={promptTextareaRef}
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {REQUIRED_PROMPT_VARS.map((v) => {
                  const present = prompt.includes(`{${v}}`)
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertPromptVariable(v)}
                      title={`Insert {${v}} at cursor`}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition-colors hover:border-[var(--poly-border-strong,#3a3a46)] hover:text-[var(--poly-fg,#f1f1f1)] ${
                        present
                          ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#9a9ba6]'
                          : 'border-red-500/40 bg-red-500/10 text-red-400'
                      }`}
                    >
                      {present && <Check size={9.5} className="opacity-70" />}
                      {`{${v}}`}
                    </button>
                  )
                })}
                {OPTIONAL_PROMPT_VARS.map((v) => {
                  const present = prompt.includes(`{${v}}`)
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertPromptVariable(v)}
                      title="Insert optional {GLOSSARY} at cursor (matching terms are also appended automatically when omitted)"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition-colors hover:border-[var(--poly-border-strong,#3a3a46)] hover:text-[var(--poly-fg,#f1f1f1)] ${
                        present
                          ? 'border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#9a9ba6]'
                          : 'border-dashed border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] text-[#7d7f8a]'
                      }`}
                    >
                      {present && <Check size={9.5} className="opacity-70" />}
                      {`{${v}}`}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Clean Antigravity Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-sidebar,#101116)] px-5 py-3">
          <span className="text-[12px] text-[#83858f]">
            {providerMeta.name}
          </span>

          <div className="flex items-center gap-2">
            {/* Variant count segmented pill */}
            <div
              role="group"
              aria-label="Variant count"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-bg,#0a0b0e)] p-[2px]"
            >
              {(
                [
                  { count: 1 as const, tip: '1 variant (strict)' },
                  { count: 2 as const, tip: '2 variants (strict + natural)' },
                  { count: 3 as const, tip: '3 variants (strict + natural + alternative)' }
                ]
              ).map(({ count, tip }) => {
                const active = variantCount === count
                return (
                  <AppTooltip key={count} label={tip} placement="top" focusable={false}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectVariantCount(count)}
                      aria-label={t('modal.variantCount', { count })}
                      className={`inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-full px-2 text-[11.5px] transition-colors ${
                        active
                          ? 'border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface-elevated,#23252f)] font-medium text-[var(--poly-fg,#ffffff)]'
                          : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                      }`}
                    >
                      {count}
                    </button>
                  </AppTooltip>
                )
              })}
            </div>

            <AppTooltip label={t('modal.editPrompt')} placement="top" focusable={false}>
              <button
                type="button"
                onClick={() => setShowPromptEditor((value) => !value)}
                aria-label={t('modal.editPrompt')}
                className={`flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                  showPromptEditor
                    ? 'border-[var(--poly-border-strong,#343642)] bg-[var(--poly-surface-elevated,#23252f)] text-[var(--poly-fg,#ffffff)]'
                    : 'border-[var(--poly-border,#24262f)] bg-[var(--poly-surface,#15161c)] text-[#9a9ca8] hover:bg-[var(--poly-surface-elevated,#22242d)] hover:text-[var(--poly-fg,#ffffff)]'
                }`}
              >
                <Settings2 size={14} />
              </button>
            </AppTooltip>

            <button
              type="button"
              onClick={() => void handleAskAI()}
              disabled={translating}
              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#323440)] bg-[var(--poly-surface,#181920)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#242630)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {translating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {translating ? t('modal.asking') : askLabel}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  )
}
