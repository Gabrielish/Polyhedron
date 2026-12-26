import crypto from 'node:crypto'
import { ipcMain } from 'electron'
import { projectPath } from '../utils/app-paths'
import { runFileTask } from '../services/file-task.service'
import {
  appendSessionPatchSync,
  compactAllSessionDeltasSync
} from '../utils/session-files'

interface SessionEntry {
  uid: string
  source?: string
  target: string
  genderTargets?: Partial<Record<'default' | 'female' | 'neutral', string>>
  matchType: 'none' | 'mod-text' | 'text' | 'manual'
  needsReview: boolean
  needsReviewReason?: string
  reviewStatus?: 'untranslated' | 'not-verified' | 'needs-review' | 'verified'
  history?: Array<Record<string, unknown>>
}

const COMPACT_DELTA_THRESHOLD = 400

function sessionPath(key: string): string {
  const id = crypto.createHash('sha256').update(key).digest('hex')
  return projectPath('sessions', `${id}.json`)
}

const pending = new Map<string, Promise<unknown>>()
const deltaCounts = new Map<string, number>()

function queueSessionTask<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const chained = (pending.get(filePath) ?? Promise.resolve())
    .catch(() => undefined)
    .then(task)
  pending.set(filePath, chained)
  void chained
    .finally(() => {
      if (pending.get(filePath) === chained) pending.delete(filePath)
    })
    .catch(() => undefined)
  return chained
}

export async function flushSessionSaves(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve))
  while (pending.size > 0) await Promise.allSettled([...pending.values()])
  compactAllSessionDeltasSync(projectPath('sessions'))
  deltaCounts.clear()
}

export function registerSessionHandlers(): void {
  ipcMain.handle('session:save', (_event, payload: { key: string; entries: SessionEntry[] }) => {
    const filePath = sessionPath(payload.key)
    deltaCounts.delete(filePath)
    return queueSessionTask(filePath, async () => {
      await runFileTask({ kind: 'save-session', filePath, entries: payload.entries })
      return { success: true }
    })
  })

  ipcMain.handle('session:patch', (_event, payload: { key: string; entries: SessionEntry[] }) => {
    const filePath = sessionPath(payload.key)
    return queueSessionTask(filePath, async () => {
      const patched = appendSessionPatchSync(filePath, payload.entries)
      if (!patched) return { success: false, needsFullSave: true }
      const nextCount = (deltaCounts.get(filePath) ?? 0) + payload.entries.length
      if (nextCount >= COMPACT_DELTA_THRESHOLD) {
        deltaCounts.delete(filePath)
        void queueSessionTask(filePath, () =>
          runFileTask({ kind: 'compact-session', filePath })
        ).catch(() => undefined)
      } else {
        deltaCounts.set(filePath, nextCount)
      }
      return { success: true, needsFullSave: false }
    })
  })

  ipcMain.handle('session:load', async (_event, payload: { key: string }) => {
    const filePath = sessionPath(payload.key)
    await pending.get(filePath)
    return runFileTask<SessionEntry[] | null>({ kind: 'load-session', filePath })
  })
}
