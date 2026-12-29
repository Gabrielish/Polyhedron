/**
 * Builds `src/renderer/src/data/bg3SpellsCatalog.json` directly from
 * Baldur's Gate 3 game files (Shared.pak, Gustav.pak, GustavX.pak, English.pak).
 *
 * Usage:
 *   npx tsx scripts/build-bg3-spells-catalog.ts
 *   npx tsx scripts/build-bg3-spells-catalog.ts --bg3-data "/path/to/Data" --english-pak "/path/to/English.pak"
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { parseFileEntries, readHeader } from '../src/main/services/pak/pak-binio'
import { decompress } from '../src/main/services/pak/pak-compression'
import {
  FILE_ENTRY_SIZE,
  HEADER_TOTAL_SIZE,
  LSPK_SIGNATURE,
  type FileEntry
} from '../src/main/services/pak/pak-format'

export type CatalogSpellKind = 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'

export interface CatalogAppliedStatus {
  id: string
  name: string
  turns: number | null
}

export interface CatalogSubEntry {
  id: string
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
  icon?: string
}

export interface Bg3CatalogSpellEntry {
  id: string
  kind: CatalogSpellKind
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
  school?: string
  level?: string
  spellType?: string
  icon?: string
  useCosts?: string
  flags?: string
  damage?: string
  range?: string
  attackSave?: string
  appliedStatuses?: CatalogAppliedStatus[]
  variants?: CatalogSubEntry[]
  conditions?: CatalogSubEntry[]
}

const DELETION_OFFSET_MASK = 0x0000ffffffffffffn
const DELETION_MARKER = 0xbeefdeadbeefn

function argVal(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 ? process.argv[idx + 1] : undefined
}

async function extractMatching(
  pakPath: string,
  filter: (name: string) => boolean
): Promise<Array<{ name: string; data: Buffer }>> {
  const handle = await fs.open(pakPath, 'r')
  try {
    const headerBuf = Buffer.alloc(HEADER_TOTAL_SIZE)
    await handle.read(headerBuf, 0, HEADER_TOTAL_SIZE, 0)
    if (headerBuf.readUInt32LE(0) !== LSPK_SIGNATURE) {
      throw new Error(`Invalid LSPK signature: ${pakPath}`)
    }
    const header = readHeader(headerBuf, 4)
    const numFilesBuf = Buffer.alloc(8)
    await handle.read(numFilesBuf, 0, 8, Number(header.fileListOffset))
    const numFiles = numFilesBuf.readUInt32LE(0)
    const compressedSize = numFilesBuf.readUInt32LE(4)
    const compressed = Buffer.alloc(compressedSize)
    await handle.read(compressed, 0, compressedSize, Number(header.fileListOffset) + 8)
    const tableBuf = await decompress(compressed, numFiles * FILE_ENTRY_SIZE, 0x02)
    const entries: FileEntry[] = parseFileEntries(tableBuf, numFiles)

    const results: Array<{ name: string; data: Buffer }> = []
    for (const entry of entries) {
      if ((entry.offsetInFile & DELETION_OFFSET_MASK) === DELETION_MARKER) continue
      const norm = entry.name.replace(/\\/g, '/')
      if (!filter(norm)) continue
      const buf = Buffer.alloc(entry.sizeOnDisk)
      if (entry.sizeOnDisk > 0) {
        await handle.read(buf, 0, entry.sizeOnDisk, Number(entry.offsetInFile))
      }
      const decompressedSize = entry.uncompressedSize > 0 ? entry.uncompressedSize : entry.sizeOnDisk
      const data = await decompress(buf, decompressedSize, entry.flags)
      results.push({ name: norm, data })
    }
    return results
  } finally {
    await handle.close()
  }
}

function parseLoca(buffer: Buffer): Map<string, string> {
  const map = new Map<string, string>()
  const count = buffer.readUInt32LE(4)
  const textOffset = buffer.readUInt32LE(8)
  let cursor = textOffset
  for (let i = 0; i < count; i++) {
    const rowOffset = 12 + i * 70
    const uid = buffer.subarray(rowOffset, rowOffset + 64).toString('utf8').split('\0', 1)[0]
    const length = buffer.readUInt32LE(rowOffset + 66)
    const text = buffer.subarray(cursor, cursor + Math.max(0, length - 1)).toString('utf8')
    cursor += length
    if (uid) map.set(uid, text)
  }
  return map
}

interface RawStat {
  id: string
  type: string
  using?: string
  data: Record<string, string>
  sourceFile: string
}

function parseStatFile(text: string, sourceFile: string, map: Map<string, RawStat>) {
  const lines = text.split(/\r?\n/)
  let current: RawStat | null = null
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('//')) continue
    const entryMatch = /^new entry "([^"]+)"/.exec(line)
    if (entryMatch) {
      const id = entryMatch[1]
      current = map.get(id) ?? { id, type: '', data: {}, sourceFile }
      current.sourceFile = sourceFile
      map.set(id, current)
      continue
    }
    if (!current) continue
    const typeMatch = /^type "([^"]+)"/.exec(line)
    if (typeMatch) {
      current.type = typeMatch[1]
      continue
    }
    const usingMatch = /^using "([^"]+)"/.exec(line)
    if (usingMatch) {
      current.using = usingMatch[1]
      continue
    }
    const dataMatch = /^data "([^"]+)" "(.*)"$/.exec(line)
    if (dataMatch) {
      current.data[dataMatch[1]] = dataMatch[2]
    }
  }
}

function resolveStat(
  id: string,
  map: Map<string, RawStat>,
  cache: Map<string, Record<string, string>>,
  visited = new Set<string>()
): Record<string, string> {
  const cached = cache.get(id)
  if (cached) return cached
  if (visited.has(id)) return {}
  visited.add(id)
  const entry = map.get(id)
  if (!entry) return {}
  const parent = entry.using ? resolveStat(entry.using, map, cache, visited) : {}
  const merged = { ...parent, ...entry.data }
  cache.set(id, merged)
  return merged
}

const stripHandle = (val?: string) => (val ?? '').split(';')[0].trim()

function isJunkText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return true
  if (/^%%%/i.test(trimmed)) return true
  if (/^(?:<br\s*\/?>|\s)+$/i.test(trimmed)) return true
  if (/\|[^|\n]{1,120}\|/.test(trimmed)) return true
  if (/^\[(TEMP|DEBUG|TODO|WIP|DEV|CUT|PLACEHOLDER)\b/i.test(trimmed)) return true
  if (/^(TODO|TEMP|DEBUG|PLACEHOLDER|DO NOT TRANSLATE|NOT IMPLEMENTED)\b/i.test(trimmed)) return true
  if (trimmed === '/' || trimmed === '-' || trimmed === 'N/A') return true
  return false
}

const cleanNorm = (s: string) =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

function splitTopLevelArgs(expr: string): string[] {
  const args: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      args.push(expr.slice(start, i).trim())
      start = i + 1
    }
  }
  const tail = expr.slice(start).trim()
  if (tail) args.push(tail)
  return args
}

function extractCallArgs(text: string, fnName: string): string[][] {
  const results: string[][] = []
  const token = `${fnName}(`
  let idx = 0
  while ((idx = text.indexOf(token, idx)) !== -1) {
    let pos = idx + token.length
    let depth = 1
    while (pos < text.length && depth > 0) {
      if (text[pos] === '(') depth++
      else if (text[pos] === ')') depth--
      pos++
    }
    if (depth === 0) {
      const inner = text.slice(idx + token.length, pos - 1)
      results.push(splitTopLevelArgs(inner))
    }
    idx = pos
  }
  return results
}

function humanizeDiceExpr(expr: string): string {
  const clean = expr
    .replace(/LevelMapValue\(D(\d+)Cantrip\)/gi, '1d$1')
    .replace(/LevelMapValue\(([^)]+)\)/gi, '$1')
    .replace(/MainMeleeWeapon/gi, 'Weapon')
    .replace(/MainRangedWeapon/gi, 'Weapon')
    .replace(/OffhandMeleeWeapon/gi, 'Offhand')
    .replace(/UnarmedDamage/gi, 'Unarmed')
    .replace(/SpellCastingAbilityModifier/gi, 'Spell Mod')
    .replace(/Cause\.CharismaModifier/gi, 'CHA')
    .replace(/Cause\.WisdomModifier/gi, 'WIS')
    .replace(/Cause\.IntelligenceModifier/gi, 'INT')
    .replace(/ClassLevel\(([^)]+)\)/gi, '$1 Lvl')
    .replace(/ProficiencyBonus/gi, 'Prof')
    .replace(/\s*\+\s*/g, ' + ')
    .trim()
  return clean
}

function parseDamageSummary(r: Record<string, string>): string | undefined {
  const list = r.TooltipDamageList || ''
  const parts: string[] = []
  for (const args of extractCallArgs(list, 'DealDamage')) {
    const amount = humanizeDiceExpr(args[0] ?? '')
    const rawType = (args[1] ?? '').trim()
    const cleanType = /DamageType|MainMeleeWeapon|MainRangedWeapon|OffhandMeleeWeapon|UnarmedDamage/i.test(rawType)
      ? ''
      : rawType
    if (amount && amount.length <= 28) {
      parts.push(
        cleanType && !/Magical|Nonlethal/i.test(cleanType)
          ? `${amount} ${cleanType}`
          : amount === 'Weapon'
            ? 'Weapon Damage'
            : amount
      )
    }
  }
  if (parts.length === 0) {
    for (const args of extractCallArgs(list || r.DescriptionParams || '', 'RegainHitPoints')) {
      const amount = humanizeDiceExpr(args[0] ?? '')
      if (amount) {
        parts.push(amount.length <= 22 ? `${amount} Healing` : 'Healing')
      }
    }
  }
  if (parts.length === 0) return undefined
  return [...new Set(parts)].slice(0, 2).join(' + ')
}

function parseRangeSummary(r: Record<string, string>): string | undefined {
  const radius = (r.TargetRadius ?? '').trim()
  if (radius) {
    if (/MeleeMainWeaponRange|MeleeUnarmedRange/i.test(radius)) return 'Melee'
    if (/RangedMainWeaponRange/i.test(radius)) return 'Weapon Range'
    const num = Number(radius)
    if (Number.isFinite(num) && num > 0) return `${num}m`
  }
  const area = (r.AreaRadius ?? '').trim()
  const areaNum = Number(area)
  if (Number.isFinite(areaNum) && areaNum > 0) return `${areaNum}m`
  const range = (r.Range ?? '').trim()
  const rangeNum = Number(range)
  if (Number.isFinite(rangeNum) && rangeNum > 0) return `${rangeNum}m`
  return undefined
}

const SAVE_SHORT: Record<string, string> = {
  Strength: 'STR Save',
  Dexterity: 'DEX Save',
  Constitution: 'CON Save',
  Intelligence: 'INT Save',
  Wisdom: 'WIS Save',
  Charisma: 'CHA Save'
}

function parseAttackSaveSummary(r: Record<string, string>): string | undefined {
  const hint = (r.TooltipAttackSave ?? '').trim()
  if (hint) {
    if (SAVE_SHORT[hint]) return SAVE_SHORT[hint]
    if (/RangedSpellAttack/i.test(hint)) return 'Ranged Spell Attack'
    if (/MeleeSpellAttack/i.test(hint)) return 'Melee Spell Attack'
    if (/MeleeWeaponAttack/i.test(hint)) return 'Melee Attack'
    if (/RangedWeaponAttack/i.test(hint)) return 'Ranged Attack'
    if (/MeleeUnarmedAttack/i.test(hint)) return 'Unarmed Attack'
  }
  const roll = r.SpellRoll ?? ''
  const saveMatch = /SavingThrow\(\s*Ability\.([A-Za-z]+)/i.exec(roll)
  if (saveMatch && SAVE_SHORT[saveMatch[1]]) return SAVE_SHORT[saveMatch[1]]
  if (/RangedSpellAttack/i.test(roll)) return 'Ranged Spell Attack'
  if (/MeleeSpellAttack/i.test(roll)) return 'Melee Spell Attack'
  if (/MeleeWeaponAttack/i.test(roll)) return 'Melee Attack'
  if (/RangedWeaponAttack/i.test(roll)) return 'Ranged Attack'
  return undefined
}

function parseAppliedStatuses(
  r: Record<string, string>,
  statusNameById: Map<string, string>
): CatalogAppliedStatus[] {
  const blob = [r.TooltipStatusApply, r.SpellSuccess, r.SpellProperties].filter(Boolean).join(';')
  const found: CatalogAppliedStatus[] = []
  const seen = new Set<string>()
  const re = /ApplyStatus\(\s*(?:(?:SELF|TARGET|SWAP)\s*,\s*)?([A-Z0-9_]+)\s*,\s*([^,)]+)\s*,\s*([^,)]+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(blob)) !== null) {
    const statusId = m[1].trim()
    if (/^(AI_HELPER|TECHNICAL|DUMMY|TUT_|GLO_)/i.test(statusId)) continue
    const statusName = statusNameById.get(statusId)
    if (!statusName) continue
    if (seen.has(statusId)) continue
    seen.add(statusId)
    const turnsRaw = Number(m[3].trim())
    const turns = Number.isFinite(turnsRaw) && turnsRaw > 0 ? turnsRaw : null
    found.push({ id: statusId, name: statusName, turns })
  }
  return found.slice(0, 6)
}

function classifySpell(id: string, name: string, r: Record<string, string>): CatalogSpellKind {
  const flags = r.SpellFlags ?? ''
  const useCosts = r.UseCosts ?? ''
  const icon = r.Icon ?? ''
  const school = r.SpellSchool ?? ''
  const level = (r.Level ?? '').trim()

  const isEnemyId =
    /IsEnemySpell/i.test(flags) ||
    /(?:^|_)(?:UND|LOW|WYR|SCL|TWN|MOO|SHA|COL|CRE|FOR|DEN|GOB|HAG|PLA|CHA|TUT|ACT\d|END|EPI|BOSS|MONSTER|GOBLIN|GNOLL|GITHYANKI|KUA|MINDFLAYER|DROW|DUERGAR|MEPHIT|OGRE|TROLL|BEHOLDER|SPECTATOR|SPIDER|DRAGON|DEVIL|CAMBION|IMP|ZOMBIE|SKELETON|GHOUL|VAMPIRE|HARPY|MINOTAUR|BULETTE|OWLBEAR|ETTERCAP|PHASE_SPIDER|MYCONID|HOOK_HORROR|GNOLL|RED_CAP|BHAAL|MYRKUL|BANE|ORIN|GORTASH|KETHERIC|RAPHAEL|ANSUR|CAZADOR|VICONIA|ETHEL|LORROAKAN|NETHERBRAIN)_/i.test(
      id
    )

  if (isEnemyId && !/^(?:Target|Projectile|Shout|Zone|Rush|Throw|Teleportation)_[A-Z][a-zA-Z0-9]+(?:_Container)?$/.test(id)) {
    return 'monster'
  }
  if (Boolean((r.RitualCosts ?? '').trim()) || /IsRitual/i.test(flags) || /\britual\b/i.test(name)) {
    return 'ritual'
  }
  const hasSpellSchoolOrSlot =
    Boolean(school && school !== 'None') ||
    /SpellSlotsGroup|WarlockSpellSlots/i.test(useCosts) ||
    (/IsSpell/i.test(flags) && /^Spell_/i.test(icon))

  if (hasSpellSchoolOrSlot) {
    return 'spell'
  }
  if (/BonusActionPoint/i.test(useCosts)) {
    return 'bonus'
  }
  if (/IsEnemySpell/i.test(flags)) {
    return 'monster'
  }
  if (
    /ActionPoint|Movement|Channel|KiPoint|SorceryPoint|SuperiorityDie|BardicInspiration|Rage|WildShape|ReactionActionPoint/i.test(
      useCosts
    ) ||
    /^Action_/i.test(icon) ||
    !level
  ) {
    return 'action'
  }
  return 'spell'
}

// Prefer canonical player IDs over upcast (_2.._6), NPC, or scroll/item variants
function canonicalScore(id: string, r: Record<string, string>): number {
  let score = 0
  if (/_Container$/i.test(id)) score += 35
  if ((r.ContainerSpells ?? '').trim()) score += 30
  if (!/_\d+$/.test(id)) score += 20
  if (!/DUPE_ENTRY|Scroll|Item|Trap|AI_|NPC_|Monster|Hardcore|Honour|Test|Debug/i.test(id)) score += 25
  if (!/IsEnemySpell/i.test(r.SpellFlags ?? '')) score += 20
  if (r.SpellSchool && r.SpellSchool !== 'None') score += 15
  if (r.TooltipDamageList) score += 10
  if (r.TooltipAttackSave) score += 8
  if (r.TooltipStatusApply) score += 8
  if (r.TargetRadius || r.AreaRadius) score += 6
  if (r.Icon && /^Spell_|^Action_/i.test(r.Icon)) score += 10
  // Shorter cleaner IDs are usually the canonical base spell (e.g. Target_ChillTouch vs Target_UND_ChillTouch)
  score -= Math.min(20, Math.floor(id.length / 4))
  return score
}

async function main() {
  const defaultBg3Data = path.join(
    os.homedir(),
    "Library/Application Support/Steam/steamapps/common/Baldurs Gate 3/Baldur's Gate 3.app/Contents/Data"
  )
  const bg3Data = argVal('--bg3-data') ?? defaultBg3Data
  const englishPak =
    argVal('--english-pak') ??
    path.join(bg3Data, 'Localization/BG3RO-Backups/English-5AECCAE2-CBB5-4CAA-AAF0-F4F900443844.pak')

  console.log(`Reading vanilla English localization from ${englishPak}...`)
  const engFiles = await extractMatching(englishPak, (n) => /english\.loca$/i.test(n))
  const locaMap = new Map<string, string>()
  for (const f of engFiles) {
    for (const [uid, text] of parseLoca(f.data)) locaMap.set(uid, text)
  }
  console.log(`Loaded ${locaMap.size.toLocaleString()} English strings.`)

  const paks = ['Shared.pak', 'Gustav.pak', 'GustavX.pak']
  const statFiles: Array<{ name: string; text: string }> = []
  for (const pak of paks) {
    const files = await extractMatching(path.join(bg3Data, pak), (n) =>
      /Stats\/Generated\/Data\/(Spell_|Status_).*\.txt$/i.test(n)
    )
    for (const f of files) statFiles.push({ name: f.name, text: f.data.toString('utf8') })
  }

  const priority = (n: string) => {
    if (n.includes('/Shared/')) return 1
    if (n.includes('/SharedDev/')) return 2
    if (n.includes('/Gustav/')) return 3
    if (n.includes('/GustavDev/')) return 4
    if (n.includes('/Honour/')) return 5
    if (n.includes('/GustavX/')) return 6
    if (n.includes('/HonourX/')) return 7
    return 8
  }
  statFiles.sort((a, b) => priority(a.name) - priority(b.name))

  const statsMap = new Map<string, RawStat>()
  for (const f of statFiles) parseStatFile(f.text, f.name, statsMap)
  const resolvedCache = new Map<string, Record<string, string>>()

  // 1. Build StatusData lookup first (for linking conditions cleanly to spells)
  const statusById = new Map<string, CatalogSubEntry>()
  const statusNameById = new Map<string, string>()
  const conditionCandidates = new Map<string, { score: number; entry: Bg3CatalogSpellEntry }>()

  for (const [id, raw] of statsMap) {
    if (raw.type !== 'StatusData') continue
    if (/^(?:TEST_|DEBUG_|TECHNICAL_|AI_HELPER)/i.test(id)) continue
    const r = resolveStat(id, statsMap, resolvedCache)
    const nameUid = stripHandle(r.DisplayName)
    const descUid = stripHandle(r.Description)
    const name = (locaMap.get(nameUid) ?? '').trim()
    const description = (locaMap.get(descUid) ?? '').trim()
    if (isJunkText(name)) continue
    statusNameById.set(id, name)

    if (isJunkText(description)) continue
    const sub: CatalogSubEntry = {
      id,
      name,
      nameUid,
      description,
      descUid,
      icon: r.Icon || undefined
    }
    statusById.set(id, sub)

    const dedupeKey = `${cleanNorm(name)}\u0000${cleanNorm(description)}`
    const score =
      (!/DUPE|TECHNICAL|AI_|HELPER|TEST|_\d+$/.test(id) ? 20 : 0) +
      (r.Icon ? 10 : 0) -
      Math.min(15, Math.floor(id.length / 4))
    const existing = conditionCandidates.get(dedupeKey)
    if (!existing || score > existing.score) {
      conditionCandidates.set(dedupeKey, {
        score,
        entry: {
          id,
          kind: 'condition',
          name,
          nameUid,
          description,
          descUid,
          icon: r.Icon || undefined
        }
      })
    }
  }

  // Track which spell IDs are sub-variants of a container so we nest them nicely
  const childSpellIds = new Set<string>()
  for (const [, raw] of statsMap) {
    if (raw.type !== 'SpellData') continue
    const r = resolveStat(raw.id, statsMap, resolvedCache)
    const container = (r.ContainerSpells ?? '').trim()
    if (!container) continue
    for (const childId of container.split(';').map((s) => s.trim()).filter(Boolean)) {
      childSpellIds.add(childId)
    }
  }

  // 2. Build SpellData entries with canonical deduplication
  const spellCandidates = new Map<
    string,
    { score: number; rawId: string; resolved: Record<string, string>; entry: Bg3CatalogSpellEntry }
  >()

  for (const [id, raw] of statsMap) {
    if (raw.type !== 'SpellData') continue
    if (/^(?:TEST_|DEBUG_|TECHNICAL_|AI_HELPER)/i.test(id)) continue
    // Skip pure upcast / AI clones like Target_Command_Container_2 or *_AI when base exists
    if (/(?:_\d+|_AI)$/i.test(id)) {
      const base = id.replace(/(?:_\d+)?(?:_AI)?$/i, '')
      if (base !== id && statsMap.has(base)) continue
    }

    const r = resolveStat(id, statsMap, resolvedCache)
    const nameUid = stripHandle(r.DisplayName)
    const descUid = stripHandle(r.Description)
    const extraDescUid = stripHandle(r.ExtraDescription)
    const name = (locaMap.get(nameUid) ?? '').trim()
    const description = (locaMap.get(descUid) ?? '').trim()
    const rawExtra = (locaMap.get(extraDescUid) ?? '').trim()
    const extraDescription = isJunkText(rawExtra) ? undefined : rawExtra

    if (isJunkText(name) || isJunkText(description)) continue

    const kind = classifySpell(id, name, r)
    const school = r.SpellSchool && r.SpellSchool !== 'None' ? r.SpellSchool : undefined
    const level = (r.Level ?? '').trim() || undefined
    const appliedStatuses = parseAppliedStatuses(r, statusNameById)

    // Resolve container variants directly from BG3 ContainerSpells
    const variants: CatalogSubEntry[] = []
    const seenVar = new Set<string>()
    for (const childId of (r.ContainerSpells ?? '').split(';').map((s) => s.trim()).filter(Boolean)) {
      const cr = resolveStat(childId, statsMap, resolvedCache)
      const cNameUid = stripHandle(cr.DisplayName)
      const cDescUid = stripHandle(cr.Description)
      const cExtraUid = stripHandle(cr.ExtraDescription)
      const cName = (locaMap.get(cNameUid) ?? '').trim()
      const cDesc = (locaMap.get(cDescUid) ?? '').trim()
      const cExtraRaw = (locaMap.get(cExtraUid) ?? '').trim()
      if (isJunkText(cName) || isJunkText(cDesc)) continue
      const vKey = `${cleanNorm(cName)}\u0000${cleanNorm(cDesc)}`
      if (seenVar.has(vKey)) continue
      seenVar.add(vKey)
      variants.push({
        id: childId,
        name: cName,
        nameUid: cNameUid,
        description: cDesc,
        descUid: cDescUid,
        extraDescription: isJunkText(cExtraRaw) ? undefined : cExtraRaw,
        extraDescUid: isJunkText(cExtraRaw) ? undefined : cExtraUid,
        icon: cr.Icon || undefined
      })
    }

    // Resolve linked conditions directly from appliedStatuses
    const conditions: CatalogSubEntry[] = []
    const seenCond = new Set<string>()
    for (const st of appliedStatuses) {
      const sub = statusById.get(st.id)
      if (!sub || seenCond.has(cleanNorm(sub.name))) continue
      seenCond.add(cleanNorm(sub.name))
      conditions.push(sub)
    }

    const entry: Bg3CatalogSpellEntry = {
      id,
      kind,
      name,
      nameUid,
      description,
      descUid,
      ...(extraDescription ? { extraDescription, extraDescUid } : {}),
      ...(school ? { school } : {}),
      ...(level !== undefined ? { level } : {}),
      ...(r.SpellType ? { spellType: r.SpellType } : {}),
      ...(r.Icon ? { icon: r.Icon } : {}),
      ...(r.UseCosts ? { useCosts: r.UseCosts } : {}),
      ...(r.SpellFlags ? { flags: r.SpellFlags } : {}),
      ...(r.RitualCosts ? { flags: [r.SpellFlags, 'IsRitual'].filter(Boolean).join(';') } : {}),
      ...(parseDamageSummary(r) ? { damage: parseDamageSummary(r) } : {}),
      ...(parseRangeSummary(r) ? { range: parseRangeSummary(r) } : {}),
      ...(parseAttackSaveSummary(r) ? { attackSave: parseAttackSaveSummary(r) } : {}),
      ...(appliedStatuses.length > 0 ? { appliedStatuses } : {}),
      ...(variants.length > 0 ? { variants } : {}),
      ...(conditions.length > 0 ? { conditions } : {})
    }

    const dedupeKey = `${kind}\u0000${cleanNorm(name)}\u0000${cleanNorm(description)}`
    const score = canonicalScore(id, r) + (variants.length > 0 ? 40 : 0) + (childSpellIds.has(id) ? -15 : 0)
    const existing = spellCandidates.get(dedupeKey)
    if (!existing || score > existing.score) {
      spellCandidates.set(dedupeKey, { score, rawId: id, resolved: r, entry })
    }
  }

  // Also attach colon-prefixed sub-spells (e.g. "Animate Dead: Ghoul") as variants onto their parent spell if not already present
  const spellsList = [...spellCandidates.values()].map((v) => v.entry)
  const parentByNormName = new Map<string, Bg3CatalogSpellEntry>()
  for (const s of spellsList) {
    const key = cleanNorm(s.name)
    const cur = parentByNormName.get(key)
    if (!cur || (s.variants?.length ?? 0) > (cur.variants?.length ?? 0)) {
      parentByNormName.set(key, s)
    }
  }
  for (const s of spellsList) {
    const colonIdx = s.name.indexOf(':')
    if (colonIdx <= 0) continue
    const baseKey = cleanNorm(s.name.slice(0, colonIdx))
    const parent = parentByNormName.get(baseKey)
    if (!parent || parent.id === s.id) continue
    parent.variants = parent.variants ?? []
    const vKey = `${cleanNorm(s.name)}\u0000${cleanNorm(s.description)}`
    if (!parent.variants.some((v) => `${cleanNorm(v.name)}\u0000${cleanNorm(v.description)}` === vKey)) {
      parent.variants.push({
        id: s.id,
        name: s.name,
        nameUid: s.nameUid,
        description: s.description,
        descUid: s.descUid,
        extraDescription: s.extraDescription,
        extraDescUid: s.extraDescUid,
        icon: s.icon
      })
    }
  }

  const conditionsList = [...conditionCandidates.values()].map((v) => v.entry)
  const finalCatalog = [...spellsList, ...conditionsList]

  // Summary counts
  const countsByKind = new Map<CatalogSpellKind, number>()
  for (const item of finalCatalog) {
    countsByKind.set(item.kind, (countsByKind.get(item.kind) ?? 0) + 1)
  }

  const outPath = path.resolve(process.cwd(), 'src/renderer/src/data/bg3SpellsCatalog.json')
  await fs.writeFile(outPath, JSON.stringify(finalCatalog), 'utf8')
  const stat = await fs.stat(outPath)

  console.log('\n=== GENERATED BG3 SPELLS CATALOG ===')
  console.log(`Output: ${outPath} (${(stat.size / 1024).toFixed(1)} KB)`)
  console.log(`Total entries: ${finalCatalog.length.toLocaleString()}`)
  for (const [k, c] of countsByKind) console.log(`  ${k}: ${c.toLocaleString()}`)

  // Sanity-check key iconic spells
  for (const sample of ['Bone Chill', 'Command', 'Animate Dead', 'Healing Radiance', 'Fireball', 'Blade Ward']) {
    const found = finalCatalog.find((e) => cleanNorm(e.name) === cleanNorm(sample))
    console.log(`\n[${sample}]:`, JSON.stringify(found, null, 2))
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
