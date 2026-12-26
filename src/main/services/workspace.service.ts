import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { app } from 'electron'
import { backupDatabase, closeDb, getDb } from '../database/connection'
import { config, mod } from '../database/schema'
import { cleanupTempDir, createTempDir } from '../utils/tempDir'
import { runFileTask } from './file-task.service'
import { databasePath, projectPath } from '../utils/app-paths'
import { sanitizeWorkspaceDatabase, restoreLocalSecrets } from './workspace-security.service'
import { isSensitiveConfigKey } from '../../shared/secret-config'
import { compactAllSessionDeltasSync, readSessionEntriesSync } from '../utils/session-files'

const WORKSPACE_VERSION = 1

export interface WorkspaceTranslationStats {
  translated: number
  total: number
  fingerprint: string
}

export function getWorkspaceTranslationStats(
  sessionsDir: string,
  sessionKey?: string
): WorkspaceTranslationStats {
  const stats: WorkspaceTranslationStats = { translated: 0, total: 0, fingerprint: '' }
  let hash = 2166136261
  if (!fs.existsSync(sessionsDir)) return stats
  const requestedFile = sessionKey
    ? `${crypto.createHash('sha256').update(sessionKey).digest('hex')}.json`
    : null
  for (const fileName of fs.readdirSync(sessionsDir)) {
    if (!fileName.endsWith('.json') || (requestedFile && fileName !== requestedFile)) continue
    try {
      const entries = readSessionEntriesSync<{
        uid?: string
        target?: string
        matchType?: string
        needsReview?: boolean
        needsReviewReason?: string
        reviewStatus?: string
        history?: unknown
      }>(path.join(sessionsDir, fileName))
      if (!Array.isArray(entries)) continue
      stats.total += entries.length
      stats.translated += entries.filter((entry) => Boolean(entry.target?.trim())).length
      for (const entry of entries) {
        const value = `${entry.uid ?? ''}\u0000${entry.target ?? ''}\u0000${entry.matchType ?? ''}\u0000${entry.needsReview ?? false}\u0000${entry.needsReviewReason ?? ''}\u0000${entry.reviewStatus ?? ''}\u0000${JSON.stringify(entry.history ?? [])}`
        for (let index = 0; index < value.length; index += 1) {
          hash ^= value.charCodeAt(index)
          hash = Math.imul(hash, 16777619)
        }
      }
    } catch {
      // Ignore incomplete session files.
    }
  }
  stats.fingerprint = (hash >>> 0).toString(16)
  return stats
}

function sanitizeModName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100)
}

function portableFileName(value: string | null): string {
  if (!value) return ''
  return path.basename(value.replaceAll('\\', '/'))
}

async function copyCurrentSessions(destinationDir: string): Promise<void> {
  const sourceDir = projectPath('sessions')
  if (!fs.existsSync(sourceDir)) return
  compactAllSessionDeltasSync(sourceDir)

  const settings = new Map(
    getDb()
      .select()
      .from(config)
      .all()
      .map((row) => [row.key, row.value ?? ''])
  )
  const sourceLang = settings.get('last_source_lang') || 'en'
  const targetLang = settings.get('last_target_lang') || 'ro'
  const currentMods = getDb().select().from(mod).all()

  await fs.promises.mkdir(destinationDir, { recursive: true })
  const copied = new Set<string>()
  for (const currentMod of currentMods) {
    if (!currentMod.lastFilePath) continue
    const sessionKey = `${currentMod.lastFilePath}|${sourceLang}|${targetLang}`
    const fileName = `${crypto.createHash('sha256').update(sessionKey).digest('hex')}.json`
    if (copied.has(fileName)) continue
    const sourcePath = path.join(sourceDir, fileName)
    if (!fs.existsSync(sourcePath)) continue
    await fs.promises.copyFile(sourcePath, path.join(destinationDir, fileName))
    copied.add(fileName)
  }
}

function rewriteImportedPaths(dbPath: string): void {
  const sqlite = new Database(dbPath)
  try {
    const mods = sqlite.prepare('SELECT id, name, last_file_path FROM mod').all() as Array<{
      id: number
      name: string
      last_file_path: string | null
    }>
    const updateMod = sqlite.prepare('UPDATE mod SET last_file_path = ? WHERE id = ?')
    const updateMeta = sqlite.prepare('UPDATE mod_meta SET meta_file_path = ? WHERE mod_id = ?')
    sqlite.transaction(() => {
      for (const mod of mods) {
        const modDir = projectPath('mods', sanitizeModName(mod.name))
        const fileName = portableFileName(mod.last_file_path) || 'translation_merged.xml'
        updateMod.run(path.join(modDir, fileName), mod.id)
        updateMeta.run(path.join(modDir, 'meta.lsx'), mod.id)
      }
    })()
  } finally {
    sqlite.close()
  }
}

export async function exportWorkspace(outputPath: string): Promise<{ outputPath: string }> {
  const tempDir = createTempDir('polyhedron_workspace_export')
  try {
    await fs.promises.mkdir(tempDir, { recursive: true })
    await backupDatabase(path.join(tempDir, 'polyhedron.db'))
    sanitizeWorkspaceDatabase(path.join(tempDir, 'polyhedron.db'))
    const modsDir = projectPath('mods')
    if (fs.existsSync(modsDir)) await fs.promises.cp(modsDir, path.join(tempDir, 'mods'), { recursive: true })
    const sessionsDir = projectPath('sessions')
    if (fs.existsSync(sessionsDir)) await copyCurrentSessions(path.join(tempDir, 'sessions'))
    // Suggestion XMLs are private, machine-local references: never export/sync them.
    await fs.promises.writeFile(
      path.join(tempDir, 'workspace.json'),
      JSON.stringify({ version: WORKSPACE_VERSION, createdAt: new Date().toISOString() }, null, 2)
    )
    await runFileTask({ kind: 'zip', sourceDir: tempDir, outputPath })
    return { outputPath }
  } finally {
    cleanupTempDir(tempDir)
  }
}

export async function importWorkspace(
  inputPath: string
): Promise<{ backupPath: string; stats: WorkspaceTranslationStats }> {
  const tempDir = createTempDir('polyhedron_workspace_import')
  const userData = app.getPath('userData')
  const currentDbPath = databasePath()
  const backupPath = path.join(userData, `polyhedron.db.before-import-${Date.now()}`)
  try {
    await runFileTask({ kind: 'extract', inputPath, destinationDir: tempDir })
    const importedDbPath = fs.existsSync(path.join(tempDir, 'polyhedron.db'))
      ? path.join(tempDir, 'polyhedron.db')
      : path.join(tempDir, 'icosa.db')
    if (!fs.existsSync(importedDbPath))
      throw new Error('Invalid workspace: polyhedron.db is missing.')
    // Never adopt another person's credentials (or their machine-bound encrypted
    // values). Keep this computer's own keys across imports instead.
    const localSecrets = getDb().select().from(config).all().filter(row => isSensitiveConfigKey(row.key))
    sanitizeWorkspaceDatabase(importedDbPath)
    restoreLocalSecrets(importedDbPath, localSecrets)
    await backupDatabase(backupPath)
    closeDb()
    fs.copyFileSync(importedDbPath, currentDbPath)
    const importedMods = path.join(tempDir, 'mods')
    const modsDir = projectPath('mods')
    if (fs.existsSync(importedMods)) {
      fs.rmSync(modsDir, { recursive: true, force: true })
      fs.mkdirSync(path.dirname(modsDir), { recursive: true })
      fs.cpSync(importedMods, modsDir, { recursive: true })
    }
    const importedSessions = path.join(tempDir, 'sessions')
    let stats: WorkspaceTranslationStats = { translated: 0, total: 0, fingerprint: '' }
    if (fs.existsSync(importedSessions)) {
      const sessionsDir = projectPath('sessions')
      if (fs.existsSync(sessionsDir)) {
        fs.cpSync(sessionsDir, path.join(userData, `sessions.before-import-${Date.now()}`), {
          recursive: true
        })
        fs.rmSync(sessionsDir, { recursive: true, force: true })
      }
      fs.mkdirSync(path.dirname(sessionsDir), { recursive: true })
      fs.cpSync(importedSessions, sessionsDir, { recursive: true })
      stats = getWorkspaceTranslationStats(sessionsDir)
    }
    rewriteImportedPaths(currentDbPath)
    // Ignore suggestion files in older archives; imports must preserve local references.
    return { backupPath, stats }
  } finally {
    cleanupTempDir(tempDir)
  }
}
