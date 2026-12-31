import fs from 'node:fs'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import AdmZip from 'adm-zip'
import type { FileTask } from '../services/file-task.service'
import {
  compactSessionFileSync,
  readSessionEntriesSync,
  readSessionFileSync,
  removeSessionDeltaSync
} from '../utils/session-files'

const task = workerData as FileTask
let result: unknown = null
if (task.kind === 'save-session') {
  fs.mkdirSync(path.dirname(task.filePath), { recursive: true })
  const temporaryPath = `${task.filePath}.pending`
  try {
    const payload = task.sourceStamp
      ? { version: 1, sourceStamp: task.sourceStamp, entries: task.entries }
      : { version: 1, entries: task.entries }
    fs.writeFileSync(temporaryPath, JSON.stringify(payload), 'utf8')
    fs.renameSync(temporaryPath, task.filePath)
    removeSessionDeltaSync(task.filePath)
  } finally {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath)
  }
} else if (task.kind === 'load-session') {
  result = readSessionEntriesSync(task.filePath)
} else if (task.kind === 'load-session-fast') {
  const snapshot = readSessionFileSync<{
    uid?: string
    version?: string
    source?: string
    target?: string
  }>(task.filePath)
  if (!snapshot) {
    result = { fast: false, entries: null }
  } else {
    const stampMatches = Boolean(task.expectedStamp && snapshot.sourceStamp === task.expectedStamp)
    const canUseFast =
      stampMatches &&
      snapshot.entries.length > 0 &&
      snapshot.entries.every(
        (entry) =>
          typeof entry.uid === 'string' &&
          typeof entry.version === 'string' &&
          typeof entry.source === 'string' &&
          typeof entry.target === 'string'
      )
    result = { fast: canUseFast, entries: snapshot.entries }
  }
} else if (task.kind === 'compact-session') {
  result = compactSessionFileSync(task.filePath)
} else if (task.kind === 'session-progress') {
  const entries = readSessionEntriesSync<{ uid?: string; source?: string; target?: string }>(
    task.filePath
  )
  if (
    Array.isArray(entries) &&
    !entries.some((entry) => typeof entry.source !== 'string')
  ) {
    let total = 0
    let translated = 0
    for (const entry of entries) {
      const source = (entry.source ?? '').trim()
      if (source.startsWith('%%%') || (source.startsWith('|') && source.indexOf('|', 1) > 0)) {
        continue
      }
      total += 1
      if ((entry.target ?? '').trim() !== '') translated += 1
    }
    result = { total, translated }
  } else {
    result = null
  }
} else if (task.kind === 'zip') {
  const zip = new AdmZip()
  zip.addLocalFolder(task.sourceDir)
  zip.writeZip(task.outputPath)
} else {
  new AdmZip(task.inputPath).extractAllTo(task.destinationDir, true)
}
parentPort!.postMessage(result)
