import { CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { FeedbackType, TranslationGameProfile } from '../../../../preload/api-types'

interface FeedbackPanelProps {
  appVersion: string
  gameProfile: TranslationGameProfile
}

const FEEDBACK_TYPES: Array<{
  id: FeedbackType
  label: string
  placeholder: string
  showSteps: boolean
}> = [
  {
    id: 'bug',
    label: 'Bug Report',
    placeholder: 'Describe what happened, what you expected, and any error messages...',
    showSteps: true
  },
  {
    id: 'feature',
    label: 'Feature Request',
    placeholder: 'Describe the feature or improvement and how it helps your workflow...',
    showSteps: false
  },
  {
    id: 'game-issue',
    label: 'Game / File Issue',
    placeholder: 'Describe the .xml, .loca, .pak, mod, or game injection issue...',
    showSteps: true
  },
  {
    id: 'general',
    label: 'General',
    placeholder: 'Share your thoughts, questions, or suggestions...',
    showSteps: false
  }
]

const GAME_LABELS: Record<TranslationGameProfile, string> = {
  bg3: "Baldur's Gate 3",
  dos2: 'Divinity: Original Sin 2',
  dos1: 'Divinity: Original Sin'
}

export function FeedbackPanel({
  appVersion,
  gameProfile
}: FeedbackPanelProps): React.JSX.Element {
  const [type, setType] = useState<FeedbackType>('bug')
  const [description, setDescription] = useState('')
  const [steps, setSteps] = useState('')
  const [contact, setContact] = useState('')
  const [includeSystemInfo, setIncludeSystemInfo] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submittedVia, setSubmittedVia] = useState<'email' | 'github' | null>(null)

  const selected = FEEDBACK_TYPES.find((item) => item.id === type) ?? FEEDBACK_TYPES[0]!
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const envSummary = `v${appVersion || '1.0.5'} · ${isMacOS ? 'macOS' : 'Windows'} · ${GAME_LABELS[gameProfile]}`
  const canSubmit = description.trim().length >= 4 && !submitting

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    try {
      const result = await window.api.app.submitFeedback({
        type,
        description: description.trim(),
        steps: selected.showSteps ? steps.trim() || undefined : undefined,
        contact: contact.trim() || undefined,
        includeSystemInfo,
        gameProfile
      })
      setSubmittedVia(result.deliveredVia)
      setDescription('')
      setSteps('')
      toast.success(
        result.deliveredVia === 'email'
          ? 'Feedback sent — thank you!'
          : 'Opened pre-filled feedback draft on GitHub.'
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to send feedback right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleOpenGitHub = async () => {
    try {
      await window.api.app.openFeedbackGitHub({
        type,
        description: description.trim() || '(Describe your feedback here)',
        steps: selected.showSteps ? steps.trim() || undefined : undefined,
        contact: contact.trim() || undefined,
        includeSystemInfo,
        gameProfile
      })
    } catch {
      toast.error('Unable to open GitHub Issues.')
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      {submittedVia === 'email' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] text-emerald-300">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>Thanks! Your feedback was sent directly to the developer.</span>
        </div>
      )}

      {/* Feedback Type */}
      <div>
        <div className="mb-2 text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
          Feedback Type
        </div>
        <div
          role="radiogroup"
          aria-label="Feedback Type"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0e0e11)] p-[3px]"
        >
          {FEEDBACK_TYPES.map((option) => {
            const active = type === option.id
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setType(option.id)
                  setSubmittedVia(null)
                }}
                className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3.5 text-[12px] transition-colors ${
                  active
                    ? 'border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] font-medium text-[var(--poly-fg,#ffffff)]'
                    : 'border border-transparent text-[#8b8d98] hover:text-[var(--poly-fg,#ffffff)]'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Description */}
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="poly-feedback-description"
            className="block text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]"
          >
            Description <span className="text-red-400" aria-hidden="true">*</span>
          </label>
          {description.trim().length > 0 && description.trim().length < 4 && (
            <span className="text-[11px] text-[#7c7d85]">At least 4 characters</span>
          )}
        </div>
        <textarea
          id="poly-feedback-description"
          required
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            if (submittedVia) setSubmittedVia(null)
          }}
          placeholder={selected.placeholder}
          rows={selected.showSteps ? 4 : 6}
          maxLength={6000}
          className="mt-1.5 w-full resize-none rounded-xl border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0c0c0f)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#6f717c] transition-colors focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
        />
      </div>

      {/* Steps to Reproduce */}
      {selected.showSteps && (
        <div>
          <label
            htmlFor="poly-feedback-steps"
            className="block text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]"
          >
            Steps to Reproduce <span className="font-normal text-[#7c7d85]">(optional)</span>
          </label>
          <textarea
            id="poly-feedback-steps"
            value={steps}
            onChange={(event) => setSteps(event.target.value)}
            placeholder="1. Open...  2. Click...  3. See error"
            rows={2}
            maxLength={3000}
            className="mt-1.5 w-full resize-none rounded-xl border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0c0c0f)] px-3.5 py-2 text-[13px] leading-relaxed text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#6f717c] transition-colors focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
          />
        </div>
      )}

      {/* Optional Contact */}
      <div>
        <label
          htmlFor="poly-feedback-contact"
          className="block text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]"
        >
          Contact <span className="font-normal text-[#7c7d85]">(optional — no email required)</span>
        </label>
        <input
          id="poly-feedback-contact"
          type="text"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          placeholder="Discord, Nexus username, or email if you'd like a reply"
          maxLength={160}
          className="mt-1.5 h-9 w-full rounded-xl border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0c0c0f)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#6f717c] transition-colors focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
        />
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--poly-border,#1b1b22)] pt-3.5">
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#8b8d98] select-none">
          <input
            type="checkbox"
            checked={includeSystemInfo}
            onChange={(event) => setIncludeSystemInfo(event.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-[var(--poly-border-strong)] accent-[var(--poly-accent)]"
          />
          <span>
            Include diagnostics <span className="font-mono text-[11px] text-[#6f717c]">({envSummary})</span>
          </span>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleOpenGitHub()}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-3.5 text-xs font-medium text-[#a3a5b0] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-[var(--poly-fg,#f1f1f1)]"
          >
            <ExternalLink size={12.5} />
            GitHub Issue
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            title={!canSubmit && !submitting ? 'Add a description first (at least 4 characters)' : undefined}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <Send size={12.5} />}
            {submitting ? 'Sending…' : 'Send Feedback'}
          </button>
        </div>
      </div>
    </form>
  )
}
