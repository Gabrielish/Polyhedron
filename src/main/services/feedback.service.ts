import os from 'os'
import { net, shell } from 'electron'
import { version } from '../../../package.json'

export type FeedbackType = 'bug' | 'feature' | 'game-issue' | 'general'

export interface FeedbackSubmissionPayload {
  type: FeedbackType
  description: string
  steps?: string
  contact?: string
  includeSystemInfo?: boolean
  gameProfile?: 'bg3' | 'dos1' | 'dos2'
}

export interface FeedbackSubmissionResult {
  deliveredVia: 'email' | 'github'
}

// Public Web3Forms access key (safe to ship in client apps — it can only deliver messages
// to the owner's inbox and never exposes the email address). Set via web3forms.com.
const BUILT_IN_WEB3FORMS_KEY = '50fff3ca-bac5-461d-ba18-ee80482d0386'
const GITHUB_REPO = 'Gabrielish/Polyhedron'

const TYPE_LABELS: Record<FeedbackType, string> = {
  bug: 'Bug Report',
  feature: 'Feature Request',
  'game-issue': 'Translation / Game Issue',
  general: 'General Feedback'
}

const GAME_LABELS: Record<'bg3' | 'dos1' | 'dos2', string> = {
  bg3: "Baldur's Gate 3",
  dos2: 'Divinity: Original Sin 2',
  dos1: 'Divinity: Original Sin'
}

let lastSubmittedAt = 0

function formatPlatformSummary(gameProfile?: 'bg3' | 'dos1' | 'dos2'): string {
  const platformName =
    process.platform === 'darwin'
      ? `macOS ${os.release()}`
      : process.platform === 'win32'
        ? `Windows ${os.release()}`
        : `${process.platform} ${os.release()}`
  const parts = [`Polyhedron v${version}`, `${platformName} (${process.arch})`]
  if (gameProfile) parts.push(GAME_LABELS[gameProfile])
  return parts.join(' · ')
}

function buildMessageBody(payload: FeedbackSubmissionPayload): string {
  const sections: string[] = [payload.description.trim()]
  if (payload.steps?.trim()) {
    sections.push(`Steps to Reproduce:\n${payload.steps.trim()}`)
  }
  if (payload.contact?.trim()) {
    sections.push(`Contact:\n${payload.contact.trim()}`)
  }
  if (payload.includeSystemInfo !== false) {
    sections.push(`Environment:\n${formatPlatformSummary(payload.gameProfile)}`)
  }
  return sections.join('\n\n')
}

export function openGitHubFeedbackIssue(payload: FeedbackSubmissionPayload): void {
  const label = TYPE_LABELS[payload.type] ?? 'Feedback'
  const firstLine = payload.description.trim().split(/\r?\n/)[0]?.slice(0, 72) || label
  const title = `[${label}] ${firstLine}`
  const body = buildMessageBody(payload)
  const issueLabel =
    payload.type === 'bug' || payload.type === 'game-issue'
      ? 'bug'
      : payload.type === 'feature'
        ? 'enhancement'
        : ''
  const params = new URLSearchParams({ title, body })
  if (issueLabel) params.set('labels', issueLabel)
  void shell.openExternal(`https://github.com/${GITHUB_REPO}/issues/new?${params.toString()}`)
}

export async function submitFeedback(
  payload: FeedbackSubmissionPayload
): Promise<FeedbackSubmissionResult> {
  const description = payload.description?.trim() ?? ''
  if (description.length < 4) {
    throw new Error('Please describe your feedback before submitting.')
  }
  if (description.length > 6000) {
    throw new Error('Feedback description is too long (maximum 6,000 characters).')
  }

  const now = Date.now()
  if (now - lastSubmittedAt < 10_000) {
    throw new Error('Please wait a few seconds before sending another report.')
  }

  const accessKey = (process.env.POLYHEDRON_FEEDBACK_KEY || BUILT_IN_WEB3FORMS_KEY).trim()
  if (!accessKey) {
    openGitHubFeedbackIssue(payload)
    return { deliveredVia: 'github' }
  }

  const typeLabel = TYPE_LABELS[payload.type] ?? 'Feedback'
  const response = await net.fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      access_key: accessKey,
      subject: `[Polyhedron v${version}] ${typeLabel}`,
      from_name: 'Polyhedron',
      feedback_type: typeLabel,
      description,
      ...(payload.steps?.trim() ? { steps_to_reproduce: payload.steps.trim() } : {}),
      ...(payload.contact?.trim() ? { contact: payload.contact.trim() } : {}),
      ...(payload.includeSystemInfo !== false
        ? { environment: formatPlatformSummary(payload.gameProfile) }
        : {})
    }),
    signal: AbortSignal.timeout(15_000)
  })

  const rawText = await response.text()
  let data: { success?: boolean; message?: string } | null = null
  try {
    data = JSON.parse(rawText) as { success?: boolean; message?: string }
  } catch {
    data = null
  }

  if (!response.ok || data?.success === false) {
    throw new Error(data?.message || `Feedback delivery failed (${response.status}).`)
  }

  lastSubmittedAt = Date.now()
  return { deliveredVia: 'email' }
}
