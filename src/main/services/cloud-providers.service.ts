import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { eq } from 'drizzle-orm'
import { getDb } from '../database/connection'
import { config } from '../database/schema'
import { projectPath, WORKSPACE_FILE_NAME } from '../utils/app-paths'
import { compactAllSessionDeltasSync } from '../utils/session-files'
import { cleanupTempDir, createTempDir } from '../utils/tempDir'
import {
  connectCloudAccount as connectGoogleDrive,
  disconnectCloudAccount as disconnectGoogleDrive,
  downloadWorkspaceFromDrive,
  getCloudAccount as getGoogleDriveAccount,
  getCloudWorkspaceStatus as getGoogleDriveStatus,
  getPwaSyncModifiedTime as getGoogleDriveSyncStamp,
  uploadWorkspaceToDrive,
  type CloudAccount,
  type CloudTermGlossaryEntry,
  type CloudUserNote
} from './cloud-drive.service'
import { decryptSecret } from './secret-storage.service'
import {
  exportWorkspace,
  getWorkspaceTranslationStats,
  importWorkspace,
  type WorkspaceTranslationStats
} from './workspace.service'

export type CloudProviderId = 'google-drive' | 'folder' | 'webdav' | 'github'

export type CloudAccountWithProvider = CloudAccount & {
  provider: CloudProviderId
  providerLabel: string
}

const SYNC_META_FILE_NAME = 'polyhedron-sync-meta.json'
const GITHUB_BACKUP_TAG = 'polyhedron-backup'

const PROVIDER_LABELS: Record<CloudProviderId, string> = {
  'google-drive': 'Google Drive',
  folder: 'Sync Folder',
  webdav: 'WebDAV',
  github: 'GitHub'
}

interface CloudSyncMetaDocument {
  version: 1
  modifiedTime: string
  stats: WorkspaceTranslationStats
  glossaries?: Record<string, CloudTermGlossaryEntry[]>
  gameDataOverrides?: Record<string, unknown>
  notes?: Record<string, CloudUserNote[]>
}

function readConfigValue(key: string): string {
  const row = getDb().select().from(config).where(eq(config.key, key)).get() as
    | { value: string | null }
    | undefined
  return row?.value?.trim() ?? ''
}

function readSecretConfigValue(key: string): string {
  const raw = readConfigValue(key)
  if (!raw) return ''
  try {
    return decryptSecret(raw).trim()
  } catch {
    return ''
  }
}

function deleteConfigKey(key: string): void {
  getDb().delete(config).where(eq(config.key, key)).run()
}

export function getActiveCloudProvider(): CloudProviderId {
  const raw = readConfigValue('cloud_sync_provider')
  if (raw === 'folder' || raw === 'webdav' || raw === 'github') return raw
  return 'google-drive'
}

function normalizeWebDavBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) throw new Error('WebDAV server URL is required.')
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Enter a valid WebDAV server URL (e.g. https://cloud.example.com/remote.php/dav/files/user/Polyhedron).')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('WebDAV URL must start with https:// or http://.')
  }
  return trimmed.replace(/\/+$/, '')
}

function normalizeGitHubRepo(rawRepo: string): string {
  const trimmed = rawRepo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '')
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(trimmed)) {
    throw new Error('Enter a GitHub repository in owner/repo format (e.g. username/polyhedron-backup).')
  }
  return trimmed
}

function webDavHeaders(username: string, password: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'Polyhedron',
    ...extra
  }
  if (username || password) {
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
  }
  return headers
}

function githubHeaders(token: string, accept = 'application/vnd.github+json'): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Polyhedron'
  }
}

function parseMetaDocument(raw: string): CloudSyncMetaDocument | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CloudSyncMetaDocument>
    if (parsed && typeof parsed === 'object' && parsed.stats && typeof parsed.stats.total === 'number') {
      return {
        version: 1,
        modifiedTime: typeof parsed.modifiedTime === 'string' ? parsed.modifiedTime : new Date().toISOString(),
        stats: {
          translated: typeof parsed.stats.translated === 'number' ? parsed.stats.translated : 0,
          total: parsed.stats.total,
          fingerprint: typeof parsed.stats.fingerprint === 'string' ? parsed.stats.fingerprint : ''
        },
        glossaries: parsed.glossaries && typeof parsed.glossaries === 'object' ? parsed.glossaries : undefined,
        gameDataOverrides:
          parsed.gameDataOverrides && typeof parsed.gameDataOverrides === 'object'
            ? parsed.gameDataOverrides
            : undefined,
        notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : undefined
      }
    }
  } catch {
    // Ignore malformed metadata
  }
  return null
}

function buildMetaDocument(
  existing: CloudSyncMetaDocument | null,
  stats: WorkspaceTranslationStats,
  modifiedTime: string,
  termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] },
  gameDataOverrides?: Record<string, unknown>,
  notes?: Record<string, CloudUserNote[]>
): CloudSyncMetaDocument {
  const glossaries: Record<string, CloudTermGlossaryEntry[]> = { ...(existing?.glossaries ?? {}) }
  if (termGlossary) {
    glossaries[termGlossary.key] = termGlossary.entries
  }
  return {
    version: 1,
    modifiedTime,
    stats,
    glossaries: Object.keys(glossaries).length > 0 ? glossaries : undefined,
    gameDataOverrides: gameDataOverrides ?? existing?.gameDataOverrides,
    notes: notes ?? existing?.notes
  }
}

function extractGlossaryFromMeta(
  meta: CloudSyncMetaDocument | null,
  termGlossaryKey?: string
): CloudTermGlossaryEntry[] | undefined {
  if (!meta?.glossaries) return undefined
  if (termGlossaryKey && Array.isArray(meta.glossaries[termGlossaryKey])) {
    return meta.glossaries[termGlossaryKey]
  }
  const first = Object.values(meta.glossaries).find((entries) => Array.isArray(entries))
  return first
}

async function moveOrCopyFile(sourcePath: string, destinationPath: string): Promise<void> {
  const stagingPath = `${destinationPath}.tmp-${Date.now()}`
  await fsp.copyFile(sourcePath, stagingPath)
  await fsp.rename(stagingPath, destinationPath)
}

/* ============================================================================
   Sync Folder Provider (iCloud Drive / OneDrive / Dropbox / Proton / Local)
   ============================================================================ */

function getConfiguredFolderPath(): string {
  const folderPath = readConfigValue('cloud_folder_path')
  if (!folderPath) throw new Error('Choose a sync folder in Settings → Cloud Sync first.')
  if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
    throw new Error('The selected sync folder does not exist or is unavailable.')
  }
  return folderPath
}

async function readFolderMeta(folderPath: string): Promise<CloudSyncMetaDocument | null> {
  const metaPath = path.join(folderPath, SYNC_META_FILE_NAME)
  try {
    const raw = await fsp.readFile(metaPath, 'utf8')
    return parseMetaDocument(raw)
  } catch {
    return null
  }
}

async function uploadToFolder(
  sessionKey?: string,
  termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] },
  gameDataOverrides?: Record<string, unknown>,
  notes?: Record<string, CloudUserNote[]>
): Promise<{ fileName: string; modifiedTime?: string; stats: WorkspaceTranslationStats }> {
  const folderPath = getConfiguredFolderPath()
  compactAllSessionDeltasSync(projectPath('sessions'))
  const stats = getWorkspaceTranslationStats(projectPath('sessions'), sessionKey)
  const tempDir = createTempDir('polyhedron_folder_upload')
  const workspaceTempPath = path.join(tempDir, WORKSPACE_FILE_NAME)
  const modifiedTime = new Date().toISOString()

  try {
    await exportWorkspace(workspaceTempPath)
    await moveOrCopyFile(workspaceTempPath, path.join(folderPath, WORKSPACE_FILE_NAME))
    const existingMeta = await readFolderMeta(folderPath)
    const nextMeta = buildMetaDocument(existingMeta, stats, modifiedTime, termGlossary, gameDataOverrides, notes)
    const metaTempPath = path.join(tempDir, SYNC_META_FILE_NAME)
    await fsp.writeFile(metaTempPath, JSON.stringify(nextMeta, null, 2), 'utf8')
    await moveOrCopyFile(metaTempPath, path.join(folderPath, SYNC_META_FILE_NAME))
    return { fileName: WORKSPACE_FILE_NAME, modifiedTime, stats }
  } finally {
    cleanupTempDir(tempDir)
  }
}

async function downloadFromFolder(termGlossaryKey?: string): Promise<{
  fileName: string
  restartRequired: boolean
  stats: WorkspaceTranslationStats
  termGlossary?: CloudTermGlossaryEntry[]
  gameDataOverrides?: Record<string, unknown>
  notes?: Record<string, CloudUserNote[]>
}> {
  const folderPath = getConfiguredFolderPath()
  const sourceFile = path.join(folderPath, WORKSPACE_FILE_NAME)
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`No ${WORKSPACE_FILE_NAME} file was found in the selected sync folder.`)
  }
  const imported = await importWorkspace(sourceFile)
  const meta = await readFolderMeta(folderPath)
  return {
    fileName: WORKSPACE_FILE_NAME,
    restartRequired: true,
    stats: meta?.stats ?? imported.stats,
    termGlossary: extractGlossaryFromMeta(meta, termGlossaryKey),
    gameDataOverrides: meta?.gameDataOverrides,
    notes: meta?.notes
  }
}

async function getFolderStatus(): Promise<{
  modifiedTime: string | null
  translated: number | null
  total: number | null
  fingerprint: string | null
}> {
  const folderPath = readConfigValue('cloud_folder_path')
  if (!folderPath || !fs.existsSync(folderPath)) {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
  const meta = await readFolderMeta(folderPath)
  if (meta) {
    return {
      modifiedTime: meta.modifiedTime,
      translated: meta.stats.translated,
      total: meta.stats.total,
      fingerprint: meta.stats.fingerprint || null
    }
  }
  const workspaceFile = path.join(folderPath, WORKSPACE_FILE_NAME)
  if (!fs.existsSync(workspaceFile)) {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
  const stat = await fsp.stat(workspaceFile)
  return { modifiedTime: stat.mtime.toISOString(), translated: null, total: null, fingerprint: null }
}

/* ============================================================================
   WebDAV Provider (Nextcloud, ownCloud, Koofr, pCloud, Box, Synology NAS)
   ============================================================================ */

function getConfiguredWebDav(): { baseUrl: string; username: string; password: string } {
  const baseUrl = normalizeWebDavBaseUrl(readConfigValue('cloud_webdav_url'))
  const username = readConfigValue('cloud_webdav_username')
  const password = readSecretConfigValue('cloud_webdav_password')
  if (!username || !password) {
    throw new Error('Configure WebDAV username and password in Settings → Cloud Sync.')
  }
  return { baseUrl, username, password }
}

async function readWebDavMeta(
  baseUrl: string,
  username: string,
  password: string
): Promise<CloudSyncMetaDocument | null> {
  try {
    const response = await fetch(`${baseUrl}/${SYNC_META_FILE_NAME}`, {
      method: 'GET',
      headers: webDavHeaders(username, password),
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) return null
    return parseMetaDocument(await response.text())
  } catch {
    return null
  }
}

async function testWebDavConnection(): Promise<CloudAccountWithProvider> {
  const { baseUrl, username, password } = getConfiguredWebDav()
  const response = await fetch(`${baseUrl}/`, {
    method: 'PROPFIND',
    headers: webDavHeaders(username, password, { Depth: '0' }),
    signal: AbortSignal.timeout(15000)
  }).catch(() => null)

  if (!response) {
    throw new Error('Could not reach the WebDAV server. Check the URL and network connection.')
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error('WebDAV authentication failed. Verify your username and app password.')
  }
  if (response.status === 405) {
    // Some WebDAV hosts reject PROPFIND on root; verify via OPTIONS/HEAD.
    const fallback = await fetch(`${baseUrl}/`, {
      method: 'OPTIONS',
      headers: webDavHeaders(username, password),
      signal: AbortSignal.timeout(15000)
    })
    if (fallback.status === 401 || fallback.status === 403) {
      throw new Error('WebDAV authentication failed. Verify your username and app password.')
    }
    if (!fallback.ok && fallback.status !== 204) {
      throw new Error(`WebDAV server returned HTTP ${fallback.status}.`)
    }
  } else if (!response.ok && response.status !== 207) {
    throw new Error(`WebDAV server returned HTTP ${response.status}. Make sure the target folder exists.`)
  }

  return {
    connected: true,
    provider: 'webdav',
    providerLabel: PROVIDER_LABELS.webdav,
    displayName: new URL(baseUrl).host,
    emailAddress: username
  }
}

async function uploadToWebDav(
  sessionKey?: string,
  termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] },
  gameDataOverrides?: Record<string, unknown>,
  notes?: Record<string, CloudUserNote[]>
): Promise<{ fileName: string; modifiedTime?: string; stats: WorkspaceTranslationStats }> {
  const { baseUrl, username, password } = getConfiguredWebDav()
  compactAllSessionDeltasSync(projectPath('sessions'))
  const stats = getWorkspaceTranslationStats(projectPath('sessions'), sessionKey)
  const tempDir = createTempDir('polyhedron_webdav_upload')
  const workspaceTempPath = path.join(tempDir, WORKSPACE_FILE_NAME)
  const modifiedTime = new Date().toISOString()

  try {
    await exportWorkspace(workspaceTempPath)
    const payload = await fsp.readFile(workspaceTempPath)
    const uploadRes = await fetch(`${baseUrl}/${WORKSPACE_FILE_NAME}`, {
      method: 'PUT',
      headers: webDavHeaders(username, password, { 'Content-Type': 'application/octet-stream' }),
      body: payload,
      signal: AbortSignal.timeout(10 * 60 * 1000)
    })
    if (!uploadRes.ok) {
      throw new Error(`WebDAV upload failed with HTTP ${uploadRes.status}.`)
    }

    const existingMeta = await readWebDavMeta(baseUrl, username, password)
    const nextMeta = buildMetaDocument(existingMeta, stats, modifiedTime, termGlossary, gameDataOverrides, notes)
    const metaRes = await fetch(`${baseUrl}/${SYNC_META_FILE_NAME}`, {
      method: 'PUT',
      headers: webDavHeaders(username, password, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(nextMeta),
      signal: AbortSignal.timeout(30000)
    })
    if (!metaRes.ok) {
      throw new Error(`WebDAV metadata upload failed with HTTP ${metaRes.status}.`)
    }

    return { fileName: WORKSPACE_FILE_NAME, modifiedTime, stats }
  } finally {
    cleanupTempDir(tempDir)
  }
}

async function downloadFromWebDav(termGlossaryKey?: string): Promise<{
  fileName: string
  restartRequired: boolean
  stats: WorkspaceTranslationStats
  termGlossary?: CloudTermGlossaryEntry[]
  gameDataOverrides?: Record<string, unknown>
  notes?: Record<string, CloudUserNote[]>
}> {
  const { baseUrl, username, password } = getConfiguredWebDav()
  const response = await fetch(`${baseUrl}/${WORKSPACE_FILE_NAME}`, {
    method: 'GET',
    headers: webDavHeaders(username, password),
    signal: AbortSignal.timeout(10 * 60 * 1000)
  })
  if (response.status === 404) {
    throw new Error(`No ${WORKSPACE_FILE_NAME} file was found on the WebDAV server.`)
  }
  if (!response.ok || !response.body) {
    throw new Error(`WebDAV download failed with HTTP ${response.status}.`)
  }

  const tempDir = createTempDir('polyhedron_webdav_download')
  const workspacePath = path.join(tempDir, WORKSPACE_FILE_NAME)
  try {
    await pipeline(Readable.fromWeb(response.body as never), fs.createWriteStream(workspacePath))
    const imported = await importWorkspace(workspacePath)
    const meta = await readWebDavMeta(baseUrl, username, password)
    return {
      fileName: WORKSPACE_FILE_NAME,
      restartRequired: true,
      stats: meta?.stats ?? imported.stats,
      termGlossary: extractGlossaryFromMeta(meta, termGlossaryKey),
      gameDataOverrides: meta?.gameDataOverrides,
      notes: meta?.notes
    }
  } finally {
    cleanupTempDir(tempDir)
  }
}

async function getWebDavStatus(): Promise<{
  modifiedTime: string | null
  translated: number | null
  total: number | null
  fingerprint: string | null
}> {
  const rawUrl = readConfigValue('cloud_webdav_url')
  const username = readConfigValue('cloud_webdav_username')
  const password = readSecretConfigValue('cloud_webdav_password')
  if (!rawUrl || !username || !password) {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
  try {
    const baseUrl = normalizeWebDavBaseUrl(rawUrl)
    const meta = await readWebDavMeta(baseUrl, username, password)
    if (!meta) return { modifiedTime: null, translated: null, total: null, fingerprint: null }
    return {
      modifiedTime: meta.modifiedTime,
      translated: meta.stats.translated,
      total: meta.stats.total,
      fingerprint: meta.stats.fingerprint || null
    }
  } catch {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
}

/* ============================================================================
   GitHub Provider (Private Repository Releases — up to 2 GB per .pws asset)
   ============================================================================ */

interface GitHubReleaseAsset {
  id: number
  name: string
  url: string
  updated_at?: string
}

interface GitHubRelease {
  id: number
  upload_url: string
  assets?: GitHubReleaseAsset[]
}

function getConfiguredGitHub(): { repo: string; token: string } {
  const repo = normalizeGitHubRepo(readConfigValue('cloud_github_repo'))
  const token = readSecretConfigValue('cloud_github_token')
  if (!token) {
    throw new Error('Add a GitHub Personal Access Token in Settings → Cloud Sync.')
  }
  return { repo, token }
}

async function fetchGitHubBackupRelease(repo: string, token: string): Promise<GitHubRelease | null> {
  const response = await fetch(
    `https://api.github.com/repos/${repo}/releases/tags/${GITHUB_BACKUP_TAG}`,
    {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(15000)
    }
  )
  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}.`)
  }
  return (await response.json()) as GitHubRelease
}

async function ensureGitHubBackupRelease(repo: string, token: string): Promise<GitHubRelease> {
  const existing = await fetchGitHubBackupRelease(repo, token)
  if (existing) return existing

  const createRes = await fetch(`https://api.github.com/repos/${repo}/releases`, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      tag_name: GITHUB_BACKUP_TAG,
      name: 'Polyhedron Workspace Backup',
      body: 'Automated workspace backup managed by Polyhedron.',
      draft: false,
      prerelease: false
    }),
    signal: AbortSignal.timeout(20000)
  })
  if (!createRes.ok) {
    const details = await createRes.text().catch(() => '')
    throw new Error(
      `Could not create GitHub backup release (HTTP ${createRes.status}). Make sure the repository has at least one commit and your token has Contents: Read & Write.${details ? ` ${details.slice(0, 140)}` : ''}`
    )
  }
  return (await createRes.json()) as GitHubRelease
}

async function downloadGitHubAssetText(asset: GitHubReleaseAsset, token: string): Promise<string | null> {
  try {
    const res = await fetch(asset.url, {
      headers: githubHeaders(token, 'application/octet-stream'),
      signal: AbortSignal.timeout(20000)
    })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  }
}

async function replaceGitHubAsset(
  repo: string,
  release: GitHubRelease,
  token: string,
  name: string,
  contentType: string,
  body: Buffer
): Promise<void> {
  const existingAsset = (release.assets ?? []).find((asset) => asset.name === name)
  if (existingAsset) {
    await fetch(`https://api.github.com/repos/${repo}/releases/assets/${existingAsset.id}`, {
      method: 'DELETE',
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(20000)
    })
  }
  const uploadBase = release.upload_url.replace(/\{[^}]*\}/g, '')
  const uploadRes = await fetch(`${uploadBase}?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': contentType
    },
    body: new Uint8Array(body),
    signal: AbortSignal.timeout(10 * 60 * 1000)
  })
  if (!uploadRes.ok) {
    throw new Error(`GitHub asset upload failed for ${name} (HTTP ${uploadRes.status}).`)
  }
}

async function testGitHubConnection(): Promise<CloudAccountWithProvider> {
  const { repo, token } = getConfiguredGitHub()
  const res = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: githubHeaders(token),
    signal: AbortSignal.timeout(15000)
  })
  if (res.status === 401 || res.status === 403) {
    throw new Error('GitHub authentication failed. Check your Personal Access Token permissions.')
  }
  if (res.status === 404) {
    throw new Error(`Repository "${repo}" was not found or your token cannot access it.`)
  }
  if (!res.ok) {
    throw new Error(`GitHub API returned HTTP ${res.status}.`)
  }
  const data = (await res.json()) as { full_name?: string; private?: boolean }
  return {
    connected: true,
    provider: 'github',
    providerLabel: PROVIDER_LABELS.github,
    displayName: data.full_name || repo,
    emailAddress: data.private ? 'Private repository' : 'Public repository'
  }
}

async function uploadToGitHub(
  sessionKey?: string,
  termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] },
  gameDataOverrides?: Record<string, unknown>,
  notes?: Record<string, CloudUserNote[]>
): Promise<{ fileName: string; modifiedTime?: string; stats: WorkspaceTranslationStats }> {
  const { repo, token } = getConfiguredGitHub()
  compactAllSessionDeltasSync(projectPath('sessions'))
  const stats = getWorkspaceTranslationStats(projectPath('sessions'), sessionKey)
  const tempDir = createTempDir('polyhedron_github_upload')
  const workspaceTempPath = path.join(tempDir, WORKSPACE_FILE_NAME)
  const modifiedTime = new Date().toISOString()

  try {
    const release = await ensureGitHubBackupRelease(repo, token)
    const metaAsset = (release.assets ?? []).find((asset) => asset.name === SYNC_META_FILE_NAME)
    const existingMetaRaw = metaAsset ? await downloadGitHubAssetText(metaAsset, token) : null
    const existingMeta = existingMetaRaw ? parseMetaDocument(existingMetaRaw) : null

    await exportWorkspace(workspaceTempPath)
    const archiveBuffer = await fsp.readFile(workspaceTempPath)
    await replaceGitHubAsset(
      repo,
      release,
      token,
      WORKSPACE_FILE_NAME,
      'application/octet-stream',
      archiveBuffer
    )

    const nextMeta = buildMetaDocument(existingMeta, stats, modifiedTime, termGlossary, gameDataOverrides, notes)
    await replaceGitHubAsset(
      repo,
      release,
      token,
      SYNC_META_FILE_NAME,
      'application/json',
      Buffer.from(JSON.stringify(nextMeta), 'utf8')
    )

    return { fileName: WORKSPACE_FILE_NAME, modifiedTime, stats }
  } finally {
    cleanupTempDir(tempDir)
  }
}

async function downloadFromGitHub(termGlossaryKey?: string): Promise<{
  fileName: string
  restartRequired: boolean
  stats: WorkspaceTranslationStats
  termGlossary?: CloudTermGlossaryEntry[]
  gameDataOverrides?: Record<string, unknown>
  notes?: Record<string, CloudUserNote[]>
}> {
  const { repo, token } = getConfiguredGitHub()
  const release = await fetchGitHubBackupRelease(repo, token)
  const workspaceAsset = (release?.assets ?? []).find((asset) => asset.name === WORKSPACE_FILE_NAME)
  if (!workspaceAsset) {
    throw new Error(`No ${WORKSPACE_FILE_NAME} backup was found in GitHub repository ${repo}.`)
  }

  const response = await fetch(workspaceAsset.url, {
    headers: githubHeaders(token, 'application/octet-stream'),
    signal: AbortSignal.timeout(10 * 60 * 1000)
  })
  if (!response.ok || !response.body) {
    throw new Error(`GitHub backup download failed with HTTP ${response.status}.`)
  }

  const tempDir = createTempDir('polyhedron_github_download')
  const workspacePath = path.join(tempDir, WORKSPACE_FILE_NAME)
  try {
    await pipeline(Readable.fromWeb(response.body as never), fs.createWriteStream(workspacePath))
    const imported = await importWorkspace(workspacePath)
    const metaAsset = (release?.assets ?? []).find((asset) => asset.name === SYNC_META_FILE_NAME)
    const metaRaw = metaAsset ? await downloadGitHubAssetText(metaAsset, token) : null
    const meta = metaRaw ? parseMetaDocument(metaRaw) : null
    return {
      fileName: WORKSPACE_FILE_NAME,
      restartRequired: true,
      stats: meta?.stats ?? imported.stats,
      termGlossary: extractGlossaryFromMeta(meta, termGlossaryKey),
      gameDataOverrides: meta?.gameDataOverrides,
      notes: meta?.notes
    }
  } finally {
    cleanupTempDir(tempDir)
  }
}

async function getGitHubStatus(): Promise<{
  modifiedTime: string | null
  translated: number | null
  total: number | null
  fingerprint: string | null
}> {
  const rawRepo = readConfigValue('cloud_github_repo')
  const token = readSecretConfigValue('cloud_github_token')
  if (!rawRepo || !token) {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
  try {
    const repo = normalizeGitHubRepo(rawRepo)
    const release = await fetchGitHubBackupRelease(repo, token)
    if (!release) return { modifiedTime: null, translated: null, total: null, fingerprint: null }
    const metaAsset = (release.assets ?? []).find((asset) => asset.name === SYNC_META_FILE_NAME)
    const metaRaw = metaAsset ? await downloadGitHubAssetText(metaAsset, token) : null
    const meta = metaRaw ? parseMetaDocument(metaRaw) : null
    if (!meta) return { modifiedTime: null, translated: null, total: null, fingerprint: null }
    return {
      modifiedTime: meta.modifiedTime,
      translated: meta.stats.translated,
      total: meta.stats.total,
      fingerprint: meta.stats.fingerprint || null
    }
  } catch {
    return { modifiedTime: null, translated: null, total: null, fingerprint: null }
  }
}

/* ============================================================================
   Unified Dispatcher (Google Drive delegates directly & untouched!)
   ============================================================================ */

export async function getActiveCloudAccount(): Promise<CloudAccountWithProvider> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    const account = await getGoogleDriveAccount()
    return { ...account, provider, providerLabel: PROVIDER_LABELS[provider] }
  }
  if (provider === 'folder') {
    const folderPath = readConfigValue('cloud_folder_path')
    const exists = Boolean(folderPath && fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory())
    return {
      connected: exists,
      provider,
      providerLabel: PROVIDER_LABELS[provider],
      displayName: exists ? path.basename(folderPath) || folderPath : undefined,
      emailAddress: exists ? folderPath : undefined
    }
  }
  if (provider === 'webdav') {
    const rawUrl = readConfigValue('cloud_webdav_url')
    const username = readConfigValue('cloud_webdav_username')
    const password = readSecretConfigValue('cloud_webdav_password')
    let host: string | undefined
    try {
      if (rawUrl) host = new URL(rawUrl).host
    } catch {
      host = undefined
    }
    const configured = Boolean(host && username && password)
    return {
      connected: configured,
      provider,
      providerLabel: PROVIDER_LABELS[provider],
      displayName: host,
      emailAddress: configured ? username : undefined
    }
  }
  const rawRepo = readConfigValue('cloud_github_repo')
  const token = readSecretConfigValue('cloud_github_token')
  let repo: string | undefined
  try {
    if (rawRepo) repo = normalizeGitHubRepo(rawRepo)
  } catch {
    repo = undefined
  }
  const configured = Boolean(repo && token)
  return {
    connected: configured,
    provider,
    providerLabel: PROVIDER_LABELS[provider],
    displayName: repo,
    emailAddress: configured ? 'GitHub Releases backup' : undefined
  }
}

export async function connectActiveCloudAccount(): Promise<CloudAccountWithProvider> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    const account = await connectGoogleDrive()
    return { ...account, provider, providerLabel: PROVIDER_LABELS[provider] }
  }
  if (provider === 'folder') {
    const folderPath = getConfiguredFolderPath()
    return {
      connected: true,
      provider,
      providerLabel: PROVIDER_LABELS[provider],
      displayName: path.basename(folderPath) || folderPath,
      emailAddress: folderPath
    }
  }
  if (provider === 'webdav') {
    return testWebDavConnection()
  }
  return testGitHubConnection()
}

export function disconnectActiveCloudAccount(): { connected: false } {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    return disconnectGoogleDrive()
  }
  if (provider === 'folder') {
    deleteConfigKey('cloud_folder_path')
    return { connected: false }
  }
  if (provider === 'webdav') {
    deleteConfigKey('cloud_webdav_password')
    return { connected: false }
  }
  deleteConfigKey('cloud_github_token')
  return { connected: false }
}

export async function uploadWorkspaceToCloud(
  sessionKey?: string,
  termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] },
  gameDataOverrides?: Record<string, unknown>,
  notes?: Record<string, CloudUserNote[]>
): Promise<{ fileName: string; modifiedTime?: string; stats: WorkspaceTranslationStats }> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    return uploadWorkspaceToDrive(sessionKey, termGlossary, gameDataOverrides, notes)
  }
  if (provider === 'folder') {
    return uploadToFolder(sessionKey, termGlossary, gameDataOverrides, notes)
  }
  if (provider === 'webdav') {
    return uploadToWebDav(sessionKey, termGlossary, gameDataOverrides, notes)
  }
  return uploadToGitHub(sessionKey, termGlossary, gameDataOverrides, notes)
}

export async function downloadWorkspaceFromCloud(
  sessionKey?: string,
  termGlossaryKey?: string
): Promise<{
  fileName: string
  restartRequired: boolean
  stats: WorkspaceTranslationStats
  termGlossary?: CloudTermGlossaryEntry[]
  gameDataOverrides?: Record<string, unknown>
  notes?: Record<string, CloudUserNote[]>
}> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    return downloadWorkspaceFromDrive(sessionKey, termGlossaryKey)
  }
  if (provider === 'folder') {
    return downloadFromFolder(termGlossaryKey)
  }
  if (provider === 'webdav') {
    return downloadFromWebDav(termGlossaryKey)
  }
  return downloadFromGitHub(termGlossaryKey)
}

export async function getActiveCloudWorkspaceStatus(): Promise<{
  modifiedTime: string | null
  translated: number | null
  total: number | null
  fingerprint: string | null
}> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    return getGoogleDriveStatus()
  }
  if (provider === 'folder') {
    return getFolderStatus()
  }
  if (provider === 'webdav') {
    return getWebDavStatus()
  }
  return getGitHubStatus()
}

export async function getActiveCloudSyncStamp(): Promise<string | null> {
  const provider = getActiveCloudProvider()
  if (provider === 'google-drive') {
    return getGoogleDriveSyncStamp()
  }
  const status = await getActiveCloudWorkspaceStatus()
  return status.modifiedTime
}
