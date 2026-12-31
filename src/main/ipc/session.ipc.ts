import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ipcMain } from 'electron'
import { projectPath } from '../utils/app-paths'
import { runFileTask } from '../services/file-task.service'
import {
  appendSessionPatchSync,
  compactAllSessionDeltasSync
} from '../utils/session-files'

interface SessionEntry {
  uid: string
  version?: string
  source?: string
  target: string
  genderVariant?: 'default' | 'female' | 'neutral'
  genderTargets?: Partial<Record<'default' | 'female' | 'neutral', string>>
  matchType: 'none' | 'mod-text' | 'text' | 'manual'
  needsReview: boolean
  needsReviewReason?: string
  reviewStatus?: 'untranslated' | 'not-verified' | 'needs-review' | 'verified'
  history?: Array<Record<string, unknown>>
}

const COMPACT_DELTA_THRESHOLD = 400
const EXTERNAL_DICT_STAMP_FILE = '.external-dict-stamp'

function sessionPath(key: string): string {
  const id = crypto.createHash('sha256').update(key).digest('hex')
  return projectPath('sessions', `${id}.json`)
}

function readExternalDictStamp(): string {
  const stampFile = projectPath('sessions', EXTERNAL_DICT_STAMP_FILE)
  try {
    return fs.existsSync(stampFile) ? fs.readFileSync(stampFile, 'utf8').trim() || '0' : '0'
  } catch {
    return '0'
  }
}

/**
 * Call whenever an external dictionary/workspace import adds reusable translations
 * so cached session fast-paths re-run dictionary matching once on next open.
 */
export function bumpExternalDictionaryStamp(): void {
  const stampFile = projectPath('sessions', EXTERNAL_DICT_STAMP_FILE)
  try {
    fs.mkdirSync(path.dirname(stampFile), { recursive: true })
    fs.writeFileSync(stampFile, String(Date.now()), 'utf8')
  } catch {
    // Non-fatal: worst case next load still runs normally.
  }
}

function computeSourceStamp(sourcePath?: string): string | null {
  if (!sourcePath || !fs.existsSync(sourcePath)) return null
  try {
    const stat = fs.statSync(sourcePath)
    return `${stat.mtimeMs}:${stat.size}|${readExternalDictStamp()}`
  } catch {
    return null
  }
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
  ipcMain.handle(
    'session:save',
    (_event, payload: { key: string; sourcePath?: string; entries: SessionEntry[] }) => {
      const filePath = sessionPath(payload.key)
      const sourceStamp = computeSourceStamp(payload.sourcePath) ?? undefined
      deltaCounts.delete(filePath)
      return queueSessionTask(filePath, async () => {
        await runFileTask({
          kind: 'save-session',
          filePath,
          sourceStamp,
          entries: payload.entries
        })
        return { success: true }
      })
    }
  )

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

  ipcMain.handle(
    'session:loadFast',
    async (_event, payload: { key: string; sourcePath?: string }) => {
      const filePath = sessionPath(payload.key)
      await pending.get(filePath)
      const expectedStamp = computeSourceStamp(payload.sourcePath)
      return runFileTask<{ fast: boolean; entries: SessionEntry[] | null }>({
        kind: 'load-session-fast',
        filePath,
        expectedStamp
      })
    }
  )
}
