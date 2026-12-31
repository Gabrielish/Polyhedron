import fs from 'node:fs'
import path from 'node:path'

export function sessionDeltaPath(filePath: string): string {
  return `${filePath}.delta.ndjson`
}

export interface SessionFileSnapshot<T> {
  sourceStamp?: string
  entries: T[]
}

export function readSessionFileSync<T extends { uid?: string }>(
  filePath: string
): SessionFileSnapshot<T> | null {
  if (!fs.existsSync(filePath)) return null
  let sourceStamp: string | undefined
  let entries: T[]
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      sourceStamp?: string
      entries?: T[]
    }
    if (!Array.isArray(parsed.entries)) return null
    if (typeof parsed.sourceStamp === 'string') sourceStamp = parsed.sourceStamp
    entries = parsed.entries
  } catch {
    return null
  }

  const deltaPath = sessionDeltaPath(filePath)
  if (!fs.existsSync(deltaPath)) return { sourceStamp, entries }

  try {
    const raw = fs.readFileSync(deltaPath, 'utf8')
    if (!raw.trim()) return { sourceStamp, entries }
    const indexByUid = new Map<string, number>()
    for (let i = 0; i < entries.length; i += 1) {
      const uid = entries[i]?.uid
      if (uid) indexByUid.set(uid, i)
    }
    for (const line of raw.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const patch = JSON.parse(trimmed) as T
        if (!patch || typeof patch !== 'object' || !patch.uid) continue
        const existingIndex = indexByUid.get(patch.uid)
        if (existingIndex !== undefined) {
          entries[existingIndex] = patch
        } else {
          indexByUid.set(patch.uid, entries.length)
          entries.push(patch)
        }
      } catch {
        // Ignore a partially written trailing delta line.
      }
    }
  } catch {
    // Keep base entries if delta file is unreadable.
  }

  return { sourceStamp, entries }
}

export function readSessionEntriesSync<T extends { uid?: string }>(filePath: string): T[] | null {
  return readSessionFileSync<T>(filePath)?.entries ?? null
}

export function appendSessionPatchSync(filePath: string, entries: unknown[]): boolean {
  if (!fs.existsSync(filePath)) return false
  if (entries.length === 0) return true
  const deltaPath = sessionDeltaPath(filePath)
  const payload = entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n'
  fs.appendFileSync(deltaPath, payload, 'utf8')
  return true
}

export function removeSessionDeltaSync(filePath: string): void {
  const deltaPath = sessionDeltaPath(filePath)
  try {
    if (fs.existsSync(deltaPath)) fs.unlinkSync(deltaPath)
  } catch {
    // Ignore cleanup errors.
  }
}

export function compactSessionFileSync(filePath: string): boolean {
  const deltaPath = sessionDeltaPath(filePath)
  if (!fs.existsSync(deltaPath)) return false
  const merged = readSessionFileSync(filePath)
  if (!merged) return false

  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.pending`
  try {
    const payload = merged.sourceStamp
      ? { version: 1, sourceStamp: merged.sourceStamp, entries: merged.entries }
      : { version: 1, entries: merged.entries }
    fs.writeFileSync(temporaryPath, JSON.stringify(payload), 'utf8')
    fs.renameSync(temporaryPath, filePath)
    removeSessionDeltaSync(filePath)
    return true
  } finally {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath)
  }
}

export function compactAllSessionDeltasSync(sessionsDir: string): void {
  if (!fs.existsSync(sessionsDir)) return
  const suffix = '.delta.ndjson'
  for (const fileName of fs.readdirSync(sessionsDir)) {
    if (!fileName.endsWith(suffix)) continue
    const basePath = path.join(sessionsDir, fileName.slice(0, -suffix.length))
    try {
      compactSessionFileSync(basePath)
    } catch {
      // Leave delta intact if compaction fails; it will still replay on read.
    }
  }
}
