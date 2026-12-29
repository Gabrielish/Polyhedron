import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { eq } from 'drizzle-orm'
import { app } from 'electron'
import type { RepositoryRegistry } from '../database/repositories/registry'
import { config } from '../database/schema'
import { findPakFiles } from '../utils/findPakFiles'
import { cleanupTempDir, createTempDir } from '../utils/tempDir'
import { packMod, unpackMod } from './lslib.service'
import {
  calculateVersion64,
  formatVersion,
  isValidMetaFolder,
  type MetaInfo,
  parseVersionString,
  readMetaInfo,
  sanitizeMetaFolder,
  writeMeta
} from './lsx-parser.service'
import { encodeEntities } from './xml-entities.service'
import { parseLocalizationXml, writeLocalizationXml } from './xml-parser.service'
import { createZip, extract } from './zip.service'
import { writePackage } from './pak/pak-writer'
import { readLoca } from './pak/loca-reader'
import { writeLoca } from './pak/loca-writer'
import { projectPath } from '../utils/app-paths'

export type TranslationGameProfile = 'bg3' | 'dos1' | 'dos2'

export interface TranslationXmlCandidate {
  id: string
  absolutePath: string
  relativePath: string
  stringCount: number
  sizeKb: number
  valid: boolean
  status: 'valid' | 'invalid'
}

export interface PreparedTranslationInput {
  importId: string
  requiresSelection: boolean
  candidates: TranslationXmlCandidate[]
}

export interface CompleteTranslationImportResult {
  xmlPath: string
  meta: MetaInfo
}

export interface ExportPackagePayload {
  outputPath: string
  format: 'pak' | 'zip'
  modName: string
  entries: ExportPackageEntry[]
  meta: MetaInfo
  bg3LanguageFolder: string
}

export interface ExportPackageEntry {
  uid: string
  version: string
  source: string
  target: string
  genderVariant?: 'default' | 'female' | 'neutral'
  genderTargets?: Partial<Record<'default' | 'female' | 'neutral', string>>
}

interface StagedImport {
  inputPath: string
  tempDirs: string[]
  candidates: TranslationXmlCandidate[]
  metaPath: string | null
}

const stagedImports = new Map<string, StagedImport>()
const execFileAsync = promisify(execFile)

function bundledAssetPath(relativePath: string): string {
  if (!app.isPackaged) return path.join(app.getAppPath(), relativePath)

  const unpackedPath = path.join(process.resourcesPath, 'app.asar.unpacked', relativePath)
  return fs.existsSync(unpackedPath) ? unpackedPath : path.join(process.resourcesPath, relativePath)
}

async function runDivine(args: string[]): Promise<void> {
  const divineDir = bundledAssetPath(path.join('resources/tools', 'lslib', 'Tools'))
  const divinePath = path.join(divineDir, 'Divine.exe')
  if (!fs.existsSync(divinePath)) {
    throw new Error(`Divine.exe was not found at ${divinePath}`)
  }

  try {
    await execFileAsync(divinePath, args, {
      cwd: divineDir,
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024
    })
  } catch (error) {
    const details = error as { stderr?: string; stdout?: string; message?: string }
    throw new Error(
      `Divine failed: ${details.stderr?.trim() || details.stdout?.trim() || details.message || 'unknown error'}`
    )
  }
}

export async function exportLocalizationPak(
  entries: ExportPackageEntry[],
  outputPath: string,
  gameProfile: TranslationGameProfile = 'bg3'
): Promise<{ outputPath: string }> {
  if (gameProfile === 'dos1' || gameProfile === 'dos2') {
    const tempDir = createTempDir('polyhedron_divinity_export')
    const wantsZip = outputPath.toLowerCase().endsWith('.zip') || process.platform === 'darwin'
    const packageRoot = path.join(tempDir, 'package')
    const languageDir = wantsZip
      ? path.join(packageRoot, 'Data', 'Localization', 'English')
      : path.join(packageRoot, 'Localization', 'English')

    try {
      fs.mkdirSync(languageDir, { recursive: true })
      const defaults = entries
        .filter((entry) => !entry.genderVariant || entry.genderVariant === 'default')
        .map((entry) => ({
          uid: entry.uid,
          version: entry.version || '1',
          text: entry.target || entry.source
        }))

      const xmlPath = path.join(languageDir, 'english.xml')
      writeLocalizationXml(
        defaults.map((entry) => ({
          contentuid: entry.uid,
          version: entry.version,
          text: encodeEntities(entry.text)
        })),
        xmlPath
      )

      if (gameProfile === 'dos2') {
        writeLoca(
          defaults.map((entry) => ({
            key: entry.uid,
            version: Number(entry.version) || 1,
            text: entry.text
          })),
          path.join(languageDir, 'english.loca')
        )
      }

      fs.mkdirSync(path.dirname(outputPath), { recursive: true })
      if (wantsZip) {
        createZip(packageRoot, outputPath)
      } else {
        const divineGame = gameProfile === 'dos2' ? 'dos2de' : 'dosee'
        await runDivine(['-g', divineGame, '-s', packageRoot, '-d', outputPath, '-a', 'create-package'])
      }

      if (!fs.existsSync(outputPath)) {
        throw new Error('Failed to create the Divinity localization package')
      }
      return { outputPath }
    } finally {
      cleanupTempDir(tempDir)
    }
  }

  const templateRoot = bundledAssetPath(path.join('resources/localization-template'))
  if (!fs.existsSync(templateRoot)) throw new Error(`PAK template was not found at ${templateRoot}`)

  const tempDir = createTempDir('polyhedron_pak_export')
  const packageRoot = path.join(tempDir, 'pak')
  const languageDir = path.join(packageRoot, 'Localization', 'English')
  // Stage 1 gender workflow: Female/Neutral represent the player/addressee,
  // not the speaker. BG3 reads these files from the language root.
  const variantPaths = {
    female: path.join(languageDir, 'english_to_F.loca'),
    neutral: path.join(languageDir, 'english_M_to_X.loca')
  }

  const writeEntries = async (items: ExportPackageEntry[], locaPath: string, xmlPath: string) => {
    const nonEmpty = items.filter((entry) => entry.target.trim())
    if (process.platform === 'darwin') {
      writeLoca(
        nonEmpty.map((entry) => ({ key: entry.uid, version: entry.version, text: entry.target })),
        locaPath
      )
    } else {
      writeLocalizationXml(
        nonEmpty.map((entry) => ({
          contentuid: entry.uid,
          version: entry.version,
          text: encodeEntities(entry.target)
        })),
        xmlPath
      )
      await runDivine(['-g', 'bg3', '-s', xmlPath, '-d', locaPath, '-a', 'convert-loca'])
      fs.rmSync(xmlPath, { force: true })
    }
  }

  try {
    fs.cpSync(templateRoot, packageRoot, { recursive: true })
    fs.mkdirSync(languageDir, { recursive: true })
    const defaults = entries
      .filter((entry) => !entry.genderVariant || entry.genderVariant === 'default')
      .map((entry) => ({ ...entry, target: entry.target || entry.source }))
    const female = entries.filter((entry) => entry.genderVariant === 'female')
    const neutral = entries.filter((entry) => entry.genderVariant === 'neutral')
    const femaleFromTargets = entries.flatMap((entry) =>
      entry.genderTargets?.female?.trim()
        ? [{ ...entry, target: entry.genderTargets.female, genderVariant: 'female' as const }]
        : []
    )
    const neutralFromTargets = entries.flatMap((entry) =>
      entry.genderTargets?.neutral?.trim()
        ? [{ ...entry, target: entry.genderTargets.neutral, genderVariant: 'neutral' as const }]
        : []
    )
    await writeEntries(
      defaults,
      path.join(languageDir, 'english.loca'),
      path.join(languageDir, 'english.xml')
    )
    await writeEntries(
      [...female, ...femaleFromTargets],
      variantPaths.female,
      path.join(languageDir, 'english_to_F.xml')
    )
    await writeEntries(
      [...neutral, ...neutralFromTargets],
      variantPaths.neutral,
      path.join(languageDir, 'english_M_to_X.xml')
    )
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    if (process.platform === 'darwin') await writePackage(packageRoot, outputPath)
    else await runDivine(['-g', 'bg3', '-s', packageRoot, '-d', outputPath, '-a', 'create-package'])
    if (!fs.existsSync(outputPath))
      throw new Error(
        process.platform === 'darwin'
          ? 'PAK writer did not create the PAK file'
          : 'Divine did not create the PAK file'
      )
    return { outputPath }
  } finally {
    cleanupTempDir(tempDir)
  }
}

export async function injectLocalizationPak(
  entries: ExportPackageEntry[],
  platform: 'windows' | 'macos',
  gameProfile: TranslationGameProfile = 'bg3'
): Promise<{ pakPath: string; backupCreated: boolean }> {
  const home = os.homedir()
  if (gameProfile === 'dos1' || gameProfile === 'dos2') {
    const isDos2 = gameProfile === 'dos2'
    const candidates =
      platform === 'macos'
        ? isDos2
          ? [
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'Divinity - Original Sin 2.app', 'Contents', 'Data', 'Localization'),
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'Divinity - Original Sin 2.app', 'Contents', 'Resources', 'Data', 'Localization'),
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'Data', 'Localization')
            ]
          : [
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin Enhanced Edition', 'Divinity - Original Sin Enhanced Edition.app', 'Contents', 'Resources', 'Data', 'Localization'),
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin Enhanced Edition', 'Divinity - Original Sin Enhanced Edition.app', 'Contents', 'Data', 'Localization'),
              path.join(home, 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Divinity Original Sin Enhanced Edition', 'Data', 'Localization')
            ]
        : isDos2
          ? [
              path.join('C:', 'Program Files (x86)', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'DefEd', 'Data', 'Localization'),
              path.join('C:', 'Program Files', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'DefEd', 'Data', 'Localization'),
              path.join('C:', 'Program Files (x86)', 'Steam', 'steamapps', 'common', 'Divinity Original Sin 2', 'Data', 'Localization')
            ]
          : [
              path.join('C:', 'Program Files (x86)', 'Steam', 'steamapps', 'common', 'Divinity Original Sin Enhanced Edition', 'Data', 'Localization'),
              path.join('C:', 'Program Files', 'Steam', 'steamapps', 'common', 'Divinity Original Sin Enhanced Edition', 'Data', 'Localization')
            ]

    const localizationDir = candidates.find((candidate) => fs.existsSync(candidate))
    if (!localizationDir) {
      const label = isDos2 ? 'Divinity: Original Sin 2' : 'Divinity: Original Sin'
      throw new Error(`${label} Localization folder was not found. Checked: ${candidates.join(' | ')}`)
    }

    const englishDir = path.join(localizationDir, 'English')
    fs.mkdirSync(englishDir, { recursive: true })
    const xmlOutPath = path.join(englishDir, 'english.xml')
    const locaOutPath = path.join(englishDir, 'english.loca')
    const xmlBackupPath = `${xmlOutPath}.bak`
    let backupCreated = false
    if (fs.existsSync(xmlOutPath) && !fs.existsSync(xmlBackupPath)) {
      fs.copyFileSync(xmlOutPath, xmlBackupPath)
      backupCreated = true
    }
    const locEntries = entries.map((entry) => ({
      contentuid: entry.uid,
      version: entry.version || '1',
      text: encodeEntities(entry.target || entry.source)
    }))
    writeLocalizationXml(locEntries, xmlOutPath)
    if (isDos2) {
      writeLoca(
        entries.map((entry) => ({
          key: entry.uid,
          version: Number(entry.version) || 1,
          text: entry.target || entry.source
        })),
        locaOutPath
      )
    }
    return { pakPath: xmlOutPath, backupCreated }
  }

  const candidates =
    platform === 'macos'
      ? [
          path.join(
            home,
            'Library',
            'Application Support',
            'Steam',
            'steamapps',
            'common',
            'Baldurs Gate 3',
            "Baldur's Gate 3.app",
            'Contents',
            'Data',
            'Localization'
          ),
          path.join(
            home,
            'Library',
            'Application Support',
            'Steam',
            'steamapps',
            'common',
            'Baldurs Gate 3',
            "Baldur's Gate 3.app",
            'Contents',
            'Resources',
            'Data',
            'Localization'
          ),
          path.join(
            home,
            'Library',
            'Application Support',
            'Steam',
            'steamapps',
            'common',
            "Baldur's Gate 3",
            "Baldur's Gate 3.app",
            'Contents',
            'Data',
            'Localization'
          ),
          path.join(
            home,
            'Library',
            'Application Support',
            'Steam',
            'steamapps',
            'common',
            "Baldur's Gate 3",
            'Data',
            'Localization'
          )
        ]
      : [
          path.join(
            'C:',
            'Program Files (x86)',
            'Steam',
            'steamapps',
            'common',
            'Baldurs Gate 3',
            'Data',
            'Localization'
          ),
          path.join(
            'C:',
            'Program Files',
            'Steam',
            'steamapps',
            'common',
            'Baldurs Gate 3',
            'Data',
            'Localization'
          ),
          path.join(
            home,
            'AppData',
            'Local',
            'Programs',
            'Steam',
            'steamapps',
            'common',
            'Baldurs Gate 3',
            'Data',
            'Localization'
          )
        ]

  const localizationDir = candidates.find((candidate) => fs.existsSync(candidate))
  if (!localizationDir) {
    throw new Error(
      `Baldur's Gate 3 Localization folder was not found. Checked: ${candidates.join(' | ')}`
    )
  }

  const englishPath = path.join(localizationDir, 'English.pak')
  // Keep the backup outside the game's .pak scan. BG3 can load every .pak in
  // this directory, so an `EnglishOld.pak` backup may override translations.
  const backupPath = path.join(localizationDir, 'EnglishOld.pak.bak')
  const legacyBackupPath = path.join(localizationDir, 'EnglishOld.pak')
  const tempDir = createTempDir('polyhedron_inject')
  const tempPak = path.join(tempDir, 'English.pak')
  let backupCreated = false

  try {
    await exportLocalizationPak(entries, tempPak)
    if (fs.existsSync(legacyBackupPath) && !fs.existsSync(backupPath)) {
      fs.renameSync(legacyBackupPath, backupPath)
    }
    if (fs.existsSync(englishPath) && !fs.existsSync(backupPath)) {
      fs.renameSync(englishPath, backupPath)
      backupCreated = true
    } else if (fs.existsSync(englishPath)) {
      fs.rmSync(englishPath, { force: true })
    }
    fs.copyFileSync(tempPak, englishPath)
    return { pakPath: englishPath, backupCreated }
  } finally {
    cleanupTempDir(tempDir)
  }
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function resolveGameUserDataDir(
  platform: 'windows' | 'macos',
  gameProfile: TranslationGameProfile = 'bg3'
): string {
  const home = os.homedir()
  if (gameProfile === 'dos2') {
    const defEd = path.join(home, 'Documents', 'Larian Studios', 'Divinity Original Sin 2 Definitive Edition')
    const classic = path.join(home, 'Documents', 'Larian Studios', 'Divinity Original Sin 2')
    return fs.existsSync(defEd) || !fs.existsSync(classic) ? defEd : classic
  }
  if (gameProfile === 'dos1') {
    const ee = path.join(home, 'Documents', 'Larian Studios', 'Divinity Original Sin Enhanced Edition')
    const classic = path.join(home, 'Documents', 'Larian Studios', 'Divinity Original Sin')
    return fs.existsSync(ee) || !fs.existsSync(classic) ? ee : classic
  }
  if (platform === 'macos') {
    return path.join(home, 'Documents', 'Larian Studios', "Baldur's Gate 3")
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  return path.join(localAppData, 'Larian Studios', "Baldur's Gate 3")
}

export function resolveGameModsDir(
  platform: 'windows' | 'macos',
  gameProfile: TranslationGameProfile = 'bg3'
): string {
  return path.join(resolveGameUserDataDir(platform, gameProfile), 'Mods')
}

function findModSettingsPaths(
  platform: 'windows' | 'macos',
  gameProfile: TranslationGameProfile
): string[] {
  const userDataDir = resolveGameUserDataDir(platform, gameProfile)
  const profilesDir = path.join(userDataDir, 'PlayerProfiles')
  if (gameProfile === 'bg3') {
    return [path.join(profilesDir, 'Public', 'modsettings.lsx')]
  }
  if (!fs.existsSync(profilesDir)) return []
  const found: string[] = []
  for (const entry of fs.readdirSync(profilesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const candidate = path.join(profilesDir, entry.name, 'modsettings.lsx')
    if (fs.existsSync(candidate)) found.push(candidate)
  }
  return found
}

function upsertModSettingsEntry(
  modSettingsPath: string,
  meta: MetaInfo,
  md5: string
): { updated: boolean; backupCreated: boolean } {
  if (!fs.existsSync(modSettingsPath)) {
    return { updated: false, backupCreated: false }
  }

  let xml = fs.readFileSync(modSettingsPath, 'utf8')
  const modsOpenMatch = xml.match(/<node\s+id="Mods"[^>]*>\s*<children>/)
  if (!modsOpenMatch || modsOpenMatch.index === undefined) {
    return { updated: false, backupCreated: false }
  }

  const backupPath = `${modSettingsPath}.bak`
  let backupCreated = false
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(modSettingsPath, backupPath)
    backupCreated = true
  }

  const shortDescNode = [
    '                        <node id="ModuleShortDesc">',
    `                            <attribute id="Folder" type="LSString" value="${escapeXmlAttr(meta.folder)}"/>`,
    `                            <attribute id="MD5" type="LSString" value="${escapeXmlAttr(md5)}"/>`,
    `                            <attribute id="Name" type="LSString" value="${escapeXmlAttr(meta.name)}"/>`,
    `                            <attribute id="UUID" type="FixedString" value="${escapeXmlAttr(meta.uuid)}"/>`,
    `                            <attribute id="Version64" type="int64" value="${escapeXmlAttr(meta.version64)}"/>`,
    '                        </node>'
  ].join('\n')

  const modsStart = modsOpenMatch.index + modsOpenMatch[0].length
  const modsCloseIndex = xml.indexOf('</children>', modsStart)
  if (modsCloseIndex === -1) return { updated: false, backupCreated }

  const modsBody = xml.slice(modsStart, modsCloseIndex)
  const existingNodeRegex = /<node\s+id="ModuleShortDesc"[\s\S]*?<\/node>/g
  let replaced = false
  const nextModsBody = modsBody.replace(existingNodeRegex, (block) => {
    const matchesUuid = block.includes(`value="${escapeXmlAttr(meta.uuid)}"`)
    const matchesFolder = block.includes(`id="Folder"`) && block.includes(`value="${escapeXmlAttr(meta.folder)}"`)
    if (matchesUuid || matchesFolder) {
      replaced = true
      return shortDescNode.trim()
    }
    return block
  })

  if (replaced) {
    xml = xml.slice(0, modsStart) + nextModsBody + xml.slice(modsCloseIndex)
  } else {
    xml = `${xml.slice(0, modsCloseIndex)}\n${shortDescNode}\n                    ${xml.slice(modsCloseIndex)}`
  }

  // Also register in ModOrder if the file uses a ModOrder children block.
  const orderOpenMatch = xml.match(/<node\s+id="ModOrder"[^>]*>\s*<children>/)
  if (orderOpenMatch && orderOpenMatch.index !== undefined) {
    const orderStart = orderOpenMatch.index + orderOpenMatch[0].length
    const orderClose = xml.indexOf('</children>', orderStart)
    if (orderClose !== -1) {
      const orderBody = xml.slice(orderStart, orderClose)
      if (!orderBody.includes(`value="${escapeXmlAttr(meta.uuid)}"`)) {
        const orderNode = [
          '                        <node id="Module">',
          `                            <attribute id="UUID" type="FixedString" value="${escapeXmlAttr(meta.uuid)}"/>`,
          '                        </node>'
        ].join('\n')
        xml = `${xml.slice(0, orderClose)}\n${orderNode}\n                    ${xml.slice(orderClose)}`
      }
    }
  }

  fs.writeFileSync(modSettingsPath, xml, 'utf8')
  return { updated: true, backupCreated }
}

export async function injectModPak(
  repos: RepositoryRegistry,
  payload: {
    platform: 'windows' | 'macos'
    gameProfile?: TranslationGameProfile
    modName: string
    targetLang: string
    bg3LanguageFolder: string
    autoEnable?: boolean
    entries: ExportPackageEntry[]
  }
): Promise<{
  pakPath: string
  modsDir: string
  enabledInModSettings: boolean
  backupCreated: boolean
}> {
  const gameProfile = payload.gameProfile ?? 'bg3'
  const modsDir = resolveGameModsDir(payload.platform, gameProfile)
  fs.mkdirSync(modsDir, { recursive: true })

  const meta = getMetaForMod(repos, {
    modName: payload.modName,
    targetLang: payload.targetLang
  })
  const pakPath = path.join(modsDir, `${meta.folder}.pak`)

  await exportTranslatedPackage(repos, {
    outputPath: pakPath,
    format: 'pak',
    modName: payload.modName,
    entries: payload.entries,
    meta,
    bg3LanguageFolder: payload.bg3LanguageFolder || 'English'
  })

  let enabledInModSettings = false
  let backupCreated = false
  if (payload.autoEnable !== false && gameProfile !== 'dos1') {
    const md5 = createHash('md5').update(fs.readFileSync(pakPath)).digest('hex')
    for (const modSettingsPath of findModSettingsPaths(payload.platform, gameProfile)) {
      const result = upsertModSettingsEntry(modSettingsPath, meta, md5)
      if (result.updated) enabledInModSettings = true
      if (result.backupCreated) backupCreated = true
    }
  }

  return { pakPath, modsDir, enabledInModSettings, backupCreated }
}

export async function prepareTranslationInput(
  inputPath: string,
  gameProfile: TranslationGameProfile
): Promise<PreparedTranslationInput> {
  const ext = path.extname(inputPath).toLowerCase()
  const importId = randomUUID()

  if (ext === '.xml' || ext === '.loca') {
    const candidate =
      ext === '.loca'
        ? inspectLocaCandidate(inputPath, inputPath, 'direct')
        : inspectXmlCandidate(inputPath, inputPath, 'direct', gameProfile)
    stagedImports.set(importId, {
      inputPath,
      tempDirs: [],
      candidates: [candidate],
      metaPath: null
    })
    return { importId, requiresSelection: false, candidates: [candidate] }
  }

  const tempDir = createTempDir('polyhedron_import')
  const tempDirs = [tempDir]
  fs.mkdirSync(tempDir, { recursive: true })

  try {
    let scanRoot: string
    if (ext === '.zip') {
      const archiveDir = path.join(tempDir, 'archive')
      extract(inputPath, archiveDir)
      const pak = findPakFiles(archiveDir)[0]
      if (pak) {
        const unpackedDir = path.join(tempDir, 'unpacked')
        fs.mkdirSync(unpackedDir, { recursive: true })
        await unpackMod(pak, unpackedDir)
        scanRoot = unpackedDir
      } else {
        scanRoot = archiveDir
      }
    } else if (ext === '.pak') {
      const unpackedDir = path.join(tempDir, 'unpacked')
      fs.mkdirSync(unpackedDir, { recursive: true })
      await unpackMod(inputPath, unpackedDir)
      scanRoot = unpackedDir
    } else {
      throw new Error(`Unsupported file type: ${ext}. Use .xml, .loca, .pak, or .zip`)
    }

    const localizationPaths = findLocalizationFilesDeep(scanRoot, ext === '.zip' && scanRoot.endsWith('archive'))
    const candidates = localizationPaths.map((filePath, index) =>
      filePath.toLowerCase().endsWith('.loca')
        ? inspectLocaCandidate(filePath, scanRoot, `candidate-${index}`)
        : inspectXmlCandidate(filePath, scanRoot, `candidate-${index}`, gameProfile)
    )
    const metaPath = findMetaLsx(scanRoot)

    if (candidates.length === 0) {
      throw new Error('No localization XML or LOCA files found in package')
    }

    stagedImports.set(importId, {
      inputPath,
      tempDirs,
      candidates,
      metaPath
    })

    return { importId, requiresSelection: true, candidates }
  } catch (err) {
    cleanupTempDir(tempDir)
    throw err
  }
}

export function getStagedCandidate(
  importId: string,
  candidateId: string
): TranslationXmlCandidate | undefined {
  const staged = stagedImports.get(importId)
  if (!staged) return undefined
  return staged.candidates.find((candidate) => candidate.id === candidateId)
}

export function discardTranslationInput(importId: string): void {
  const staged = stagedImports.get(importId)
  if (!staged) return
  stagedImports.delete(importId)
  for (const dir of staged.tempDirs) cleanupTempDir(dir)
}

export function completeTranslationImport(
  repos: RepositoryRegistry,
  params: {
    importId: string
    candidateIds: string[]
    modName: string
    targetLang: string
  }
): CompleteTranslationImportResult {
  const staged = stagedImports.get(params.importId)
  if (!staged) throw new Error('Import session expired. Select the file again.')

  const requestedIds = new Set(params.candidateIds)
  if (requestedIds.size === 0) throw new Error('No valid XML found')

  const candidates = staged.candidates.filter((candidate) => requestedIds.has(candidate.id))
  if (candidates.length !== requestedIds.size) throw new Error('Selected XML was not found')
  if (candidates.some((candidate) => !candidate.valid)) {
    throw new Error('Selected XML has an invalid format')
  }

  const modDir = getStoredModDir(params.modName)
  fs.mkdirSync(modDir, { recursive: true })

  const mergedEntries = candidates.flatMap((candidate) =>
    candidate.absolutePath.toLowerCase().endsWith('.loca')
      ? readLoca(candidate.absolutePath).map((entry) => ({
          contentuid: entry.key,
          version: String(entry.version || 1),
          text: encodeEntities(entry.text)
        }))
      : parseLocalizationXml(candidate.absolutePath)
  )
  const xmlPath = path.join(modDir, 'translation_merged.xml')
  writeLocalizationXml(mergedEntries, xmlPath)

  repos.mod.upsert(params.modName, {
    totalStrings: mergedEntries.length,
    lastFilePath: xmlPath
  })

  const meta = buildDefaultMeta(repos, {
    modName: params.modName,
    targetLang: params.targetLang,
    sourceMetaPath: staged.metaPath,
    outputPath: path.join(modDir, 'meta.lsx')
  })
  const savedMeta = repos.modMeta.upsertForModName(params.modName, meta)

  discardTranslationInput(params.importId)
  return { xmlPath, meta: savedMeta }
}

export function getMetaForMod(
  repos: RepositoryRegistry,
  params: { modName: string; targetLang: string }
): MetaInfo {
  const existing = repos.modMeta.findByModName(params.modName)
  if (existing) return existing

  return buildDefaultMeta(repos, {
    modName: params.modName,
    targetLang: params.targetLang,
    outputPath: path.join(getStoredModDir(params.modName), 'meta.lsx')
  })
}

export function upsertMetaForMod(
  repos: RepositoryRegistry,
  modName: string,
  input: MetaInfo
): MetaInfo {
  validateMetaInput(input)
  repos.mod.upsert(modName)
  const version = {
    major: input.versionMajor,
    minor: input.versionMinor,
    revision: input.versionRevision,
    build: input.versionBuild
  }
  const meta = writeMeta({
    sourcePath: input.metaFilePath,
    outputPath: input.metaFilePath,
    name: input.name,
    folder: input.folder,
    author: input.author,
    description: input.description,
    uuid: input.uuid,
    version,
    version64: calculateVersion64(version)
  })
  return repos.modMeta.upsertForModName(modName, meta)
}

export async function exportTranslatedPackage(
  repos: RepositoryRegistry,
  payload: ExportPackagePayload
): Promise<{ outputPath: string }> {
  const meta = upsertMetaForMod(repos, payload.modName, payload.meta)
  if (!/^[a-zA-Z0-9]+$/.test(payload.bg3LanguageFolder)) {
    throw new Error('BG3 language folder must not contain spaces or special characters')
  }

  const tempDir = createTempDir('polyhedron_export')
  fs.mkdirSync(tempDir, { recursive: true })

  try {
    const packageRoot = path.join(tempDir, meta.folder)
    const modRoot = path.join(packageRoot, 'Mods', meta.folder)
    const localizationDir = path.join(modRoot, 'Localization', payload.bg3LanguageFolder)
    const originalXmlName = readOriginalXmlName(repos, payload.modName, meta.folder)
    const exportXmlPath = path.join(localizationDir, originalXmlName)
    const exportMetaPath = path.join(modRoot, 'meta.lsx')

    const locEntries = payload.entries.map((entry) => ({
      contentuid: entry.uid,
      version: entry.version,
      text: encodeEntities(entry.target || entry.source)
    }))
    writeLocalizationXml(locEntries, exportXmlPath)
    const exportLocaPath = exportXmlPath.replace(/\.xml$/i, '.loca')
    writeLoca(
      payload.entries.map((entry) => ({
        key: entry.uid,
        version: Number(entry.version) || 1,
        text: entry.target || entry.source
      })),
      exportLocaPath
    )
    writeMeta({
      sourcePath: meta.metaFilePath,
      outputPath: exportMetaPath,
      name: meta.name,
      folder: meta.folder,
      author: meta.author,
      description: meta.description,
      uuid: meta.uuid,
      version: {
        major: meta.versionMajor,
        minor: meta.versionMinor,
        revision: meta.versionRevision,
        build: meta.versionBuild
      },
      version64: meta.version64
    })

    const pakOutput =
      payload.format === 'pak'
        ? payload.outputPath
        : path.join(tempDir, 'zipRoot', `${meta.folder}.pak`)
    fs.mkdirSync(path.dirname(pakOutput), { recursive: true })
    await packMod(packageRoot, pakOutput)

    if (payload.format === 'zip') {
      createZip(path.dirname(pakOutput), payload.outputPath)
    }

    return { outputPath: payload.outputPath }
  } finally {
    cleanupTempDir(tempDir)
  }
}

function buildDefaultMeta(
  repos: RepositoryRegistry,
  params: {
    modName: string
    targetLang: string
    outputPath: string
    sourceMetaPath?: string | null
  }
): MetaInfo {
  const targetLanguage = repos.language.findByCode(params.targetLang)
  const targetName = targetLanguage?.name ?? params.targetLang
  const targetSuffix = params.targetLang.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const defaultName = `${params.modName} ${targetSuffix}`.trim()
  const defaultFolder = sanitizeMetaFolder(defaultName)
  const original =
    params.sourceMetaPath && fs.existsSync(params.sourceMetaPath)
      ? readMetaInfo(params.sourceMetaPath)
      : null
  const version = original
    ? {
        major: original.versionMajor,
        minor: original.versionMinor,
        revision: original.versionRevision,
        build: original.versionBuild
      }
    : { major: 1, minor: 0, revision: 0, build: 1 }
  const version64 = original?.version64 ?? calculateVersion64(version)

  return writeMeta({
    sourcePath: params.sourceMetaPath ?? undefined,
    outputPath: params.outputPath,
    name: defaultName,
    folder: defaultFolder,
    author: readDefaultAuthor(repos),
    description: `${targetName} Translation`,
    uuid: randomUUID(),
    version,
    version64
  })
}

function validateMetaInput(meta: MetaInfo): void {
  if (!isValidMetaFolder(meta.folder)) {
    throw new Error('Folder must contain only letters, numbers, underscores, or hyphens')
  }
  const versionText = formatVersion({
    major: meta.versionMajor,
    minor: meta.versionMinor,
    revision: meta.versionRevision,
    build: meta.versionBuild
  })
  parseVersionString(versionText)
}

function readDefaultAuthor(repos: RepositoryRegistry): string {
  const row = repos.db.select().from(config).where(eq(config.key, 'author')).get() as
    | { value: string | null }
    | undefined
  return row?.value?.trim() || 'Polyhedron'
}

function readOriginalXmlName(
  repos: RepositoryRegistry,
  modName: string,
  fallbackFolder: string
): string {
  const lastFilePath = repos.mod.findByName(modName)?.lastFilePath
  const fileName = lastFilePath ? path.basename(lastFilePath) : ''
  return fileName.toLowerCase().endsWith('.xml') ? fileName : `${fallbackFolder}.xml`
}

export function getStoredModDir(modName: string): string {
  return projectPath('mods', sanitizeStoredModName(modName))
}

function sanitizeStoredModName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100)
}

function inspectXmlCandidate(
  xmlPath: string,
  rootDir: string,
  id: string,
  gameProfile: TranslationGameProfile
): TranslationXmlCandidate {
  const stat = fs.statSync(xmlPath)
  let stringCount = 0
  try {
    stringCount = parseLocalizationXml(xmlPath).length
  } catch {
    stringCount = 0
  }
  const raw = fs.readFileSync(xmlPath, 'utf-8')
  const hasVersionAttributes = /<content\b[^>]*\bversion="[^"]+"/.test(raw)
  const divinity2Markers =
    (raw.match(/&lt;(?:i|b)&gt;/gi) ?? []).length +
    (raw.match(/\[(?:IFAN|SCHOLAR|SEBILLE|FANE|LOHSE|UNDEAD|OUTLAW|MYSTIC|VILLAIN|BARBARIAN)\]/g) ?? []).length
  const looksLikeDivinity2 = divinity2Markers >= 3
  const matchesProfile =
    gameProfile === 'bg3'
      ? hasVersionAttributes
      : !hasVersionAttributes &&
        (gameProfile === 'dos2' ? looksLikeDivinity2 : !looksLikeDivinity2)
  const valid = stringCount > 0 && matchesProfile
  return {
    id,
    absolutePath: xmlPath,
    relativePath: relativeFromLocalization(xmlPath, rootDir),
    stringCount,
    sizeKb: Number((stat.size / 1024).toFixed(1)),
    valid,
    status: valid ? 'valid' : 'invalid'
  }
}

function inspectLocaCandidate(
  locaPath: string,
  rootDir: string,
  id: string
): TranslationXmlCandidate {
  const stat = fs.statSync(locaPath)
  let stringCount = 0
  try {
    stringCount = readLoca(locaPath).length
  } catch {
    stringCount = 0
  }
  const valid = stringCount > 0
  return {
    id,
    absolutePath: locaPath,
    relativePath: relativeFromLocalization(locaPath, rootDir),
    stringCount,
    sizeKb: Number((stat.size / 1024).toFixed(1)),
    valid,
    status: valid ? 'valid' : 'invalid'
  }
}

function findLocalizationFilesDeep(dir: string, allowOutsideLocalization = false): string[] {
  const results: string[] = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...findLocalizationFilesDeep(full, allowOutsideLocalization))
    } else {
      const lower = entry.name.toLowerCase()
      if ((lower.endsWith('.xml') || lower.endsWith('.loca')) && (allowOutsideLocalization || isInsideLocalization(full))) {
        results.push(full)
      }
    }
  }
  return results.sort((a, b) => a.localeCompare(b))
}

function isInsideLocalization(filePath: string): boolean {
  return filePath.split(/[\\/]/).includes('Localization')
}

function relativeFromLocalization(filePath: string, rootDir: string): string {
  const parts = path.relative(rootDir, filePath).split(/[\\/]/)
  const localizationIndex = parts.indexOf('Localization')
  if (localizationIndex === -1) return path.basename(filePath)
  return parts.slice(localizationIndex).join(path.sep)
}

function findMetaLsx(dir: string): string | null {
  if (!fs.existsSync(dir)) return null
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const found = findMetaLsx(full)
      if (found) return found
    } else if (entry.name === 'meta.lsx') {
      return full
    }
  }
  return null
}
