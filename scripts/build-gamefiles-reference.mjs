import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const refDir = path.join(root, 'resources', 'reference')
const divine = path.join(root, 'resources', 'tools', 'lslib', 'Tools', 'Divine.exe')
const defaultBg3Data = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Baldurs Gate 3\\Data'

const args = process.argv.slice(2)
const argVal = (flag) => {
  const idx = args.indexOf(flag)
  return idx >= 0 ? args[idx + 1] : undefined
}

const bg3Data = argVal('--bg3-data') ?? defaultBg3Data
const existingMeta1 = argVal('--meta1')
const existingMeta2 = argVal('--meta2')
const englishXmlArg = argVal('--english-xml')

function walkFiles(dir, extRe, out = []) {
  if (!dir || !fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walkFiles(p, extRe, out)
    else if (extRe.test(ent.name)) out.push(p)
  }
  return out
}

function unescapeXml(value) {
  return (value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, '&')
}

function stripMarkup(value) {
  return (value ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalize(value) {
  return stripMarkup(value).toLocaleLowerCase()
}

function isDevJunk(text) {
  const s = (text ?? '').trim()
  if (!s) return true
  if (/^%%%\s*EMPTY/i.test(s)) return true
  if (/\|[^|\n]{1,120}\|/.test(s)) return true
  if (/^\[(TEMP|DEBUG|TODO|WIP|DEV|CUT|PLACEHOLDER)\b/i.test(s)) return true
  if (/^(TODO|TEMP|DEBUG|PLACEHOLDER|DO NOT TRANSLATE|NOT IMPLEMENTED)\b/i.test(s)) return true
  if (/^(BEAST|HYENA|DEV)\s+tooltip$/i.test(s)) return true
  return false
}

function makeShortLabel(text, maxLen = 76) {
  const clean = stripMarkup(text)
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`
}

function humanizeId(id) {
  return (id ?? '')
    .replace(/^(ACT\d+[a-z]?|LOW|WYR|SCL|TWN|MOO|SHA|COL|CRE|UND|FOR|DEN|GOB|HAG|PLA|CHA|TUT|GLO|EPI|END|ORI|INT|HAV|CRE|WAYP|HINT|TUTORIAL)_+/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

// 1. Locate English localization XML (either passed via --english-xml, Polyhedron active mod XML, or extracted from English.pak)
let englishXmlPath = englishXmlArg
if (!englishXmlPath) {
  const polyXml = path.join(os.homedir(), 'AppData', 'Roaming', 'Polyhedron', 'mods', 'Baldur_s_Gate_3_RO', 'translation_merged.xml')
  if (fs.existsSync(polyXml)) {
    englishXmlPath = polyXml
  }
}

const tempExtractDir = path.join(os.tmpdir(), 'polyhedron-bg3-extract')
if (!englishXmlPath) {
  const engPak = path.join(bg3Data, 'Localization', 'English.pak')
  if (!fs.existsSync(engPak)) throw new Error('Could not find English localization XML or BG3 English.pak')
  const engOut = path.join(tempExtractDir, 'english')
  fs.mkdirSync(engOut, { recursive: true })
  spawnSync(divine, ['-g', 'bg3', '-a', 'extract-package', '-s', engPak, '-d', engOut, '-x', '.*english\\.loca$', '--use-regex'], { encoding: 'utf8' })
  const loca = walkFiles(engOut, /english\.loca$/i)[0]
  if (!loca) throw new Error('Failed to extract english.loca from English.pak')
  const xmlOut = path.join(engOut, 'english.xml')
  spawnSync(divine, ['-g', 'bg3', '-a', 'convert-loca', '-s', loca, '-d', xmlOut], { encoding: 'utf8' })
  englishXmlPath = xmlOut
}

console.log(`Loading English strings from ${englishXmlPath}...`)
const xmlMap = new Map()
const xmlRaw = fs.readFileSync(englishXmlPath, 'utf8')
const reContent = /<content\s+contentuid="([^"]+)"[^>]*>([\s\S]*?)<\/content>/g
let match
while ((match = reContent.exec(xmlRaw)) !== null) {
  xmlMap.set(match[1], unescapeXml(match[2]))
}
console.log(`Loaded ${xmlMap.size} English localization strings.`)

const textFor = (handle) => {
  if (!handle || handle === 'ls::TranslatedStringRepository::s_HandleUnknown') return ''
  const v = xmlMap.get(handle)
  if (!v || isDevJunk(v)) return ''
  return v.trim()
}

// 2. Prepare extracted BG3 metadata folders
let meta1Dir = existingMeta1
let meta2Dir = existingMeta2
if (!meta1Dir || !meta2Dir) {
  meta1Dir = path.join(tempExtractDir, 'meta1')
  meta2Dir = path.join(tempExtractDir, 'meta2')
  fs.mkdirSync(meta1Dir, { recursive: true })
  fs.mkdirSync(meta2Dir, { recursive: true })
  const extract = (pak, destBase, sub, regex) => {
    const dest = path.join(destBase, sub)
    fs.mkdirSync(dest, { recursive: true })
    spawnSync(divine, ['-g', 'bg3', '-a', 'extract-package', '-s', path.join(bg3Data, pak), '-d', dest, '-x', regex, '--use-regex'], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
  }
  console.log('Extracting lightweight metadata tables from BG3 PAKs...')
  extract('Shared.pak', meta1Dir, 'Shared', '^(Public|Mods)/(Shared|SharedDev)/(Feats|ClassDescriptions|Races|Gods|TooltipExtras|ActionResourceDefinitions|ErrorDescriptions|Ruleset|Progressions|Origins|Backgrounds|Tutorials|Localization)/.*\\.(lsx|lsf)$')
  extract('Gustav.pak', meta1Dir, 'Gustav', '^(Public|Mods)/(Gustav|GustavDev)/(ActionResourceDefinitions|Backgrounds|Origins|Progressions|ErrorDescriptions|Tutorials|Localization|Story/Journal)/.*\\.(lsx|lsf)$')
  extract('GustavX.pak', meta1Dir, 'GustavX', '^(Public|Mods)/(GustavX|PhotoMode)/(ClassDescriptions|TooltipExtras|ActionResourceDefinitions|ErrorDescriptions|Ruleset|Progressions|PhotoMode|Tutorials)/.*\\.(lsx|lsf)$')
  extract('Game.pak', meta1Dir, 'Game', '^Public/Game/(Hints|Tutorials)/.*\\.lsx$')
  extract('Shared.pak', meta2Dir, 'Tags_Shared', '^Public/(Shared|SharedDev)/Tags/.*\\.lsf$')
  extract('Gustav.pak', meta2Dir, 'Tags_Gustav', '^Public/(Gustav|GustavDev)/Tags/.*\\.lsf$')
  extract('GustavX.pak', meta2Dir, 'Tags_GustavX', '^Public/GustavX/Tags/.*\\.lsf$')
  extract('Gustav.pak', meta2Dir, 'Stats_Honour', '^Public/Honour/Stats/Generated/Data/.*\\.txt$')
  extract('GustavX.pak', meta2Dir, 'Stats_GustavX', '^Public/(GustavX|HonourX)/Stats/Generated/Data/.*\\.txt$')
  extract('Game.pak', meta2Dir, 'UI_Game', '^(Public/Game/GUI|Mods/(MainUI|ModBrowser|CrossplayUI|PhotoMode)/GUI)/.*\\.xaml$')

  console.log('Converting .lsf -> .lsx...')
  spawnSync(divine, ['-g', 'bg3', '-a', 'convert-resources', '-s', meta1Dir, '-d', meta1Dir, '-i', 'lsf', '-o', 'lsx'], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
  for (const d of ['Tags_Shared', 'Tags_Gustav', 'Tags_GustavX']) {
    spawnSync(divine, ['-g', 'bg3', '-a', 'convert-resources', '-s', path.join(meta2Dir, d), '-d', path.join(meta2Dir, d), '-i', 'lsf', '-o', 'lsx'], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
  }
}

// Generic LSX node attribute parser for flat node lists (<node id="NodeName">...</node>)
function parseLsxNodes(filePath, nodeId) {
  if (!fs.existsSync(filePath)) return []
  const xml = fs.readFileSync(filePath, 'utf8')
  const results = []
  const openTagRe = new RegExp(`<node\\s+id="${nodeId}"[^>]*>`, 'g')
  let m
  while ((m = openTagRe.exec(xml)) !== null) {
    const start = m.index
    let depth = 1
    let pos = openTagRe.lastIndex
    while (depth > 0 && pos < xml.length) {
      const nextOpen = xml.indexOf('<node', pos)
      const nextClose = xml.indexOf('</node>', pos)
      if (nextClose < 0) break
      if (nextOpen >= 0 && nextOpen < nextClose) {
        // Check if self-closing
        const endOfTag = xml.indexOf('>', nextOpen)
        if (endOfTag > 0 && xml[endOfTag - 1] !== '/') depth++
        pos = endOfTag + 1
      } else {
        depth--
        pos = nextClose + 7
      }
    }
    const block = xml.slice(start, pos)
    // Only extract direct attributes before first <children>
    const childIdx = block.indexOf('<children>')
    const header = childIdx >= 0 ? block.slice(0, childIdx) : block
    const attrs = {}
    const attrRe = /<attribute\s+([^>]+?)\s*\/?>/g
    let am
    while ((am = attrRe.exec(header)) !== null) {
      const aStr = am[1]
      const id = aStr.match(/\bid="([^"]+)"/)?.[1]
      const handle = aStr.match(/\bhandle="([^"]+)"/)?.[1]
      const value = aStr.match(/\bvalue="([^"]*)"/)?.[1]
      if (id) attrs[id] = { handle, value: value !== undefined ? unescapeXml(value) : undefined }
    }
    results.push({ attrs, block })
  }
  return results
}

function parseTranslatedStringKeys(filePath) {
  return parseLsxNodes(filePath, 'TranslatedStringKey').map(({ attrs }) => ({
    uuid: attrs.UUID?.value ?? '',
    handle: attrs.Content?.handle ?? '',
    text: textFor(attrs.Content?.handle)
  })).filter((item) => item.text)
}

// =========================================================================
// A. QUEST JOURNAL ENRICHMENT (quest_prototypes + objective_prototypes + categories + Markers + Timers)
// =========================================================================
const journalDir = path.join(meta1Dir, 'Gustav/Mods/GustavDev/Story/Journal')
const questCatMap = new Map()
for (const { attrs } of parseLsxNodes(path.join(journalDir, 'questcategory_prototypes.lsx'), 'QuestCategory')) {
  const catId = attrs.CategoryID?.value
  const label = textFor(attrs.Description?.handle)
  if (catId && label) questCatMap.set(catId, label)
}

const objectiveById = new Map()
for (const { attrs } of parseLsxNodes(path.join(journalDir, 'objective_prototypes.lsx'), 'Objective')) {
  const objId = attrs.ObjectiveID?.value
  const text = textFor(attrs.Description?.handle)
  const questId = attrs.QuestID?.value ?? ''
  if (objId && text) objectiveById.set(objId, { text, handle: attrs.Description?.handle, questId })
}

const gameQuests = []
for (const { attrs, block } of parseLsxNodes(path.join(journalDir, 'quest_prototypes.lsx'), 'Quest')) {
  const questId = attrs.QuestID?.value ?? ''
  const titleHandle = attrs.QuestTitle?.handle ?? ''
  const title = textFor(titleHandle)
  if (!title) continue
  const categoryId = attrs.CategoryID?.value ?? ''
  const section = questCatMap.get(categoryId) || humanizeId(categoryId) || 'Game Journal'
  const parentQuestId = attrs.ParentQuestID?.value ?? ''

  // Extract QuestSteps inside this quest block
  const stepsByObjective = new Map()
  const stepRe = /<node\s+id="QuestStep">([\s\S]*?)<\/node>/g
  let sm
  while ((sm = stepRe.exec(block)) !== null) {
    const sBlock = sm[1]
    const descHandle = sBlock.match(/<attribute\s+id="Description"[^>]*handle="([^"]+)"/)?.[1]
    const objId = sBlock.match(/<attribute\s+id="Objective"[^>]*value="([^"]*)"/)?.[1] ?? ''
    const descText = textFor(descHandle)
    if (!descText) continue
    const objInfo = objId ? objectiveById.get(objId) : undefined
    const objTitle = objInfo?.text || (objId ? humanizeId(objId) : 'Journal Updates')
    const arr = stepsByObjective.get(objTitle) ?? []
    if (!arr.includes(descText)) arr.push(descText)
    stepsByObjective.set(objTitle, arr)
  }

  const objectives = [...stepsByObjective.entries()].map(([objTitle, journalEntries]) => ({
    title: objTitle,
    journalEntries,
    children: []
  }))

  gameQuests.push({
    questId,
    parentQuestId,
    name: title,
    sourceName: title,
    sourceUid: titleHandle,
    description: '',
    section,
    objectives,
    category: 'Quest'
  })
}

// Quest Timers (Act2 + Act3)
const questTimers = []
for (const [actLabel, rel] of [
  ['Quest Timers / Act Two', 'Gustav/Mods/GustavDev/Localization/Act2_QuestTimers.lsx'],
  ['Quest Timers / Act Three', 'Gustav/Mods/GustavDev/Localization/Act3_QuestTimers.lsx']
]) {
  for (const item of parseTranslatedStringKeys(path.join(meta1Dir, rel))) {
    questTimers.push({
      name: makeShortLabel(item.text, 72),
      sourceName: item.text,
      sourceUid: item.handle,
      description: '',
      section: actLabel,
      category: 'Quest',
      id: `timer:${item.uuid || item.handle}`
    })
  }
}

// Quest Map Markers
const existingQuestsJson = JSON.parse(fs.readFileSync(path.join(refDir, 'BG3 Quests.json'), 'utf8'))
const existingQuestTexts = new Set()
const collectQuestTexts = (q) => {
  existingQuestTexts.add(normalize(q.name))
  if (q.description) existingQuestTexts.add(normalize(q.description))
  const walkO = (o) => {
    if (!o) return
    existingQuestTexts.add(normalize(o.title))
    ;(o.journalEntries || []).forEach((t) => existingQuestTexts.add(normalize(t)))
    ;(o.children || []).forEach(walkO)
  }
  ;(q.objectives || []).forEach(walkO)
}
existingQuestsJson.entries.forEach(collectQuestTexts)

const questMarkersSeen = new Set()
const questMarkers = []
for (const fp of walkFiles(path.join(journalDir, 'Markers'), /\.lsx$/i)) {
  for (const { attrs } of parseLsxNodes(fp, 'Marker')) {
    const handle = attrs.DisplayText?.handle
    const text = textFor(handle)
    if (!text) continue
    const k = normalize(text)
    if (existingQuestTexts.has(k) || questMarkersSeen.has(k)) continue
    questMarkersSeen.add(k)
    questMarkers.push({
      name: makeShortLabel(text, 72),
      sourceName: text,
      sourceUid: handle,
      description: '',
      section: 'Map Markers (Game Journal)',
      category: 'Quest',
      id: `marker:${attrs.MarkerID?.value || handle}`
    })
  }
}

// =========================================================================
// B. LOCATIONS ENRICHMENT (Subregions, Levels, Waypoints)
// =========================================================================
const existingLocationsJson = JSON.parse(fs.readFileSync(path.join(refDir, 'BG3 Locations.json'), 'utf8'))
const existingLocNames = new Set()
for (const l of existingLocationsJson.entries) {
  existingLocNames.add(normalize(l.name))
  ;(l.subLocations || []).forEach((s) => existingLocNames.add(normalize(s)))
}

const locationEntries = []
const locSeen = new Set()
const locSources = [
  ['Waypoints (Fast Travel)', 'Gustav/Mods/Gustav/Localization/Waypointshrines.lsx'],
  ['Waypoints (Fast Travel)', 'Gustav/Mods/GustavDev/Localization/Waypointshrines2.lsx'],
  ['Act One / Subregions (Game Files)', 'Gustav/Mods/Gustav/Localization/Act1_Subregions.lsx'],
  ['Act One / Subregions (Game Files)', 'Gustav/Mods/GustavDev/Localization/Act1b_Subregions.lsx'],
  ['Act Two / Subregions (Game Files)', 'Gustav/Mods/GustavDev/Localization/Act2_Subregions.lsx'],
  ['Act Three / Subregions (Game Files)', 'Gustav/Mods/GustavDev/Localization/Act3_Subregions.lsx'],
  ['Levels & Regions (Game Files)', 'Gustav/Mods/Gustav/Localization/Levels.lsx'],
  ['Levels & Regions (Game Files)', 'Gustav/Mods/GustavDev/Localization/Levels.lsx'],
]
for (const [section, rel] of locSources) {
  for (const item of parseTranslatedStringKeys(path.join(meta1Dir, rel))) {
    const k = normalize(item.text)
    if (existingLocNames.has(k) || locSeen.has(k)) continue
    locSeen.add(k)
    locationEntries.push({
      name: item.text,
      sourceName: item.text,
      sourceUid: item.handle,
      description: '',
      section,
      category: 'Location',
      id: `loc:${item.uuid || item.handle}`
    })
  }
}

// =========================================================================
// C. BOOKS, LETTERS, GAZETTE & EPILOGUE ENRICHMENT
// =========================================================================
const existingBooksJson = JSON.parse(fs.readFileSync(path.join(refDir, 'BG3 Books.json'), 'utf8'))
const existingItemsJson = JSON.parse(fs.readFileSync(path.join(refDir, 'BG3 Items.json'), 'utf8'))
const existingBookTexts = new Set()
for (const b of existingBooksJson.entries) {
  existingBookTexts.add(normalize(b.name))
  ;(b.content || []).forEach((c) => existingBookTexts.add(normalize(c)))
}
for (const it of existingItemsJson.entries) {
  ;(it.content || []).forEach((c) => existingBookTexts.add(normalize(c)))
}

const bookEntries = []
const bookSeen = new Set()
const bookSources = [
  ['Epilogue Letters (Patch 5)', 'Gustav/Mods/GustavDev/Localization/Act3c_Letters_EPI_Epilogue.lsx'],
  ['Epilogue Gazette (Patch 5)', 'Gustav/Mods/GustavDev/Localization/Act3c_Gazette_EPI_Epilogue.lsx'],
  ["Baldur's Mouth Gazette (Act 3)", 'Gustav/Mods/GustavDev/Localization/Act3_Gazette.lsx'],
  ['Game Books / Prologue & Act 1', 'Gustav/Mods/Gustav/Localization/Act0_Books.lsx'],
  ['Game Books / Prologue & Act 1', 'Gustav/Mods/Gustav/Localization/Act1_Books.lsx'],
  ['Game Books / Prologue & Act 1', 'Gustav/Mods/Gustav/Localization/Act1_PLA_Books.lsx'],
  ['Game Books / Prologue & Act 1', 'Gustav/Mods/GustavDev/Localization/Act1_Books_PostEA.lsx'],
  ['Game Books / Prologue & Act 1', 'Gustav/Mods/GustavDev/Localization/Act1b_Books.lsx'],
  ['Game Books / Act 2', 'Gustav/Mods/GustavDev/Localization/Act2_Books.lsx'],
  ['Game Books / Act 2', 'Gustav/Mods/GustavDev/Localization/Act2b_Books.lsx'],
  ['Game Books / Act 3', 'Gustav/Mods/GustavDev/Localization/Act3_Books.lsx'],
  ["Game Books / Cazador's Palace", 'Gustav/Mods/GustavDev/Localization/Act3_Books_LOW_CazadorsPalace.lsx'],
  ['Game Books / Class & Generic', 'Gustav/Mods/Gustav/Localization/Generic_Books.lsx'],
  ['Game Books / Class & Generic', 'Shared/Mods/SharedDev/Localization/Class_Books.lsx'],
]
for (const [section, rel] of bookSources) {
  for (const item of parseTranslatedStringKeys(path.join(meta1Dir, rel))) {
    const k = normalize(item.text)
    if (existingBookTexts.has(k) || bookSeen.has(k)) continue
    bookSeen.add(k)
    // If short (< 90 chars and no <br>), treat as a title/headline; otherwise pair humanized ID as display title and text as content!
    const isLongBody = item.text.length > 90 || /<br\s*\/?>/i.test(item.text)
    if (isLongBody) {
      const label = humanizeId(item.uuid) || makeShortLabel(item.text, 64)
      bookEntries.push({
        name: label,
        description: '',
        content: [item.text],
        contentSourceNames: [item.text],
        section,
        category: 'Book',
        id: `book:${item.uuid || item.handle}`
      })
    } else {
      bookEntries.push({
        name: item.text,
        sourceName: item.text,
        sourceUid: item.handle,
        description: '',
        section,
        category: 'Book',
        id: `book:${item.uuid || item.handle}`
      })
    }
  }
}

// =========================================================================
// D. CHARACTER CREATION ENRICHMENT (Classes, Subclasses incl. Patch 8, Progressions, Races/Subraces, Gods, Origins)
// =========================================================================
const ccEntries = []
const ccSeen = new Set()
function addCC(section, name, nameHandle, desc, descHandle, id) {
  if (!name && !desc) return
  const entryName = name || makeShortLabel(desc, 64)
  const key = `${section}\0${normalize(entryName)}\0${normalize(desc)}`
  if (ccSeen.has(key)) return
  ccSeen.add(key)
  ccEntries.push({
    name: entryName,
    ...(name ? { sourceName: name } : {}),
    ...(nameHandle ? { sourceUid: nameHandle } : {}),
    description: desc || '',
    ...(desc ? { descriptionSourceName: desc } : {}),
    section,
    category: 'Character Creation',
    id
  })
}

// Classes & Subclasses (Shared + SharedDev + GustavX Patch 8)
for (const [label, rel] of [
  ['Classes & Subclasses', 'Shared/Public/Shared/ClassDescriptions/ClassDescriptions.lsx'],
  ['Classes & Subclasses', 'Shared/Public/SharedDev/ClassDescriptions/ClassDescriptions.lsx'],
  ['Classes & Subclasses / Patch 8', 'GustavX/Public/GustavX/ClassDescriptions/ClassDescriptions.lsx']
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'ClassDescription')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    const isSub = Boolean(attrs.ParentGuid?.value && attrs.ParentGuid.value !== '00000000-0000-0000-0000-000000000000')
    const sec = label.includes('Patch 8') ? label : (isSub ? 'Subclasses' : 'Classes')
    addCC(sec, name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `class:${attrs.UUID?.value || attrs.Name?.value}`)
  }
}

// Class Progression Descriptions
for (const rel of [
  'Shared/Public/Shared/Progressions/ProgressionDescriptions.lsx',
  'Shared/Public/SharedDev/Progressions/ProgressionDescriptions.lsx',
  'Gustav/Public/Gustav/Progressions/ProgressionDescriptions.lsx',
  'Gustav/Public/GustavDev/Progressions/ProgressionDescriptions.lsx',
  'GustavX/Public/GustavX/Progressions/ProgressionDescriptions.lsx',
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'ProgressionDescription')) {
    if (attrs.Hidden?.value === 'true') continue
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addCC('Class Progression Features', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `prog:${attrs.UUID?.value}`)
  }
}

// Races & Subraces
for (const rel of [
  'Shared/Public/Shared/Races/Races.lsx',
  'Shared/Public/SharedDev/Races/Races.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'Race')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addCC('Races & Subraces', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `race:${attrs.UUID?.value}`)
  }
}

// Gods / Deities
for (const rel of [
  'Shared/Public/Shared/Gods/Gods.lsx',
  'Shared/Public/SharedDev/Gods/Gods.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'God')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addCC('Deities', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `god:${attrs.UUID?.value}`)
  }
}

// Origins
for (const rel of [
  'Shared/Public/Shared/Origins/Origins.lsx',
  'Shared/Public/SharedDev/Origins/Origins.lsx',
  'Gustav/Public/Gustav/Origins/Origins.lsx',
  'Gustav/Public/GustavDev/Origins/Origins.lsx',
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'Origin')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addCC('Origins (Game Files)', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `origin:${attrs.UUID?.value}`)
  }
}

// =========================================================================
// E. TUTORIALS & LOADING SCREEN HINTS ENRICHMENT
// =========================================================================
const existingTutJson = JSON.parse(fs.readFileSync(path.join(refDir, 'BG3 Tutorials.json'), 'utf8'))
const existingTutTexts = new Set()
for (const t of existingTutJson.entries) {
  existingTutTexts.add(normalize(t.name))
  if (t.sourceName) existingTutTexts.add(normalize(t.sourceName))
  if (t.description) existingTutTexts.add(normalize(t.description))
}

const tutorialEntries = []
const tutSeen = new Set()
function addTut(section, name, nameHandle, desc, descHandle, id) {
  if (!name && !desc) return
  if (name && desc && existingTutTexts.has(normalize(name)) && existingTutTexts.has(normalize(desc))) return
  if (!desc && existingTutTexts.has(normalize(name))) return
  if (!name && existingTutTexts.has(normalize(desc))) return
  const label = name || makeShortLabel(desc, 68)
  const key = `${normalize(label)}\0${normalize(desc)}`
  if (tutSeen.has(key)) return
  tutSeen.add(key)
  tutorialEntries.push({
    name: label,
    ...(name ? { sourceName: name } : {}),
    ...(nameHandle ? { sourceUid: nameHandle } : {}),
    description: desc || '',
    ...(desc ? { descriptionSourceName: desc } : {}),
    section,
    category: 'Tutorial',
    id
  })
}

for (const [section, nodeTag, rel] of [
  ['Modal Tutorials', 'ModalTutorial', 'Shared/Public/Shared/Tutorials/ModalTutorials.lsx'],
  ['Modal Tutorials', 'ModalTutorial', 'Shared/Public/SharedDev/Tutorials/ModalTutorials.lsx'],
  ['Gameplay Tutorials', 'UnifiedTutorial', 'Shared/Public/SharedDev/Tutorials/UnifiedTutorials.lsx'],
  ['Gameplay Tutorials', 'UnifiedTutorial', 'Gustav/Public/GustavDev/Tutorials/UnifiedTutorials.lsx'],
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), nodeTag)) {
    const titleH = attrs.DisplayTitle?.handle ?? attrs.Title?.handle ?? attrs.DisplayName?.handle
    const kbH = attrs.KeyboardDescription?.handle ?? attrs.Description?.handle ?? attrs.Content?.handle
    const kbJournalH = attrs.KeyboardJournalDescription?.handle ?? attrs.JournalDescription?.handle
    const ctrlH = attrs.ControllerDescription?.handle
    const ctrlJournalH = attrs.ControllerJournalDescription?.handle
    const name = textFor(titleH)
    const kbDesc = textFor(kbH)
    const kbJournal = textFor(kbJournalH)
    const ctrlDesc = textFor(ctrlH)
    const ctrlJournal = textFor(ctrlJournalH)
    const baseId = attrs.UUID?.value || titleH || kbH || ctrlH
    addTut(section, name, titleH, kbDesc, kbH, `tut:${baseId}`)
    if (kbJournal && normalize(kbJournal) !== normalize(kbDesc)) {
      addTut(`${section} (Journal)`, name ? `${name} (Journal)` : makeShortLabel(kbJournal, 64), titleH, kbJournal, kbJournalH, `tut-j:${baseId}`)
    }
    if (ctrlDesc && normalize(ctrlDesc) !== normalize(kbDesc)) {
      addTut(`${section} (Controller)`, name ? `${name} (Controller)` : makeShortLabel(ctrlDesc, 64), titleH, ctrlDesc, ctrlH, `tut-ctrl:${baseId}`)
    }
    if (ctrlJournal && normalize(ctrlJournal) !== normalize(ctrlDesc) && normalize(ctrlJournal) !== normalize(kbJournal)) {
      addTut(`${section} (Controller Journal)`, name ? `${name} (Controller Journal)` : makeShortLabel(ctrlJournal, 64), titleH, ctrlJournal, ctrlJournalH, `tut-cj:${baseId}`)
    }
  }
}

// Loading Screen Hints
for (const { attrs } of parseLsxNodes(path.join(meta1Dir, 'Game/Public/Game/Hints/Hints.lsx'), 'Hint')) {
  if (attrs.Internal?.value === 'true') continue
  const descH = attrs.Description?.handle
  const desc = textFor(descH)
  if (!desc) continue
  const label = humanizeId(attrs.HintKey?.value) || makeShortLabel(desc, 64)
  addTut('Loading Screen Hints', '', undefined, desc, descH, `hint:${attrs.HintKey?.value || descH}`)
  // Give a clean readable title in the list while linking description to XML
  const last = tutorialEntries[tutorialEntries.length - 1]
  if (last && last.id === `hint:${attrs.HintKey?.value || descH}`) {
    last.name = makeShortLabel(desc, 68)
    last.sourceName = desc
    last.sourceUid = descH
    last.description = ''
    delete last.descriptionSourceName
  }
}

// =========================================================================
// F. NEW CATEGORY: MECHANICS (Feats, Action Resources, Tooltip Glossary, Rulesets, Errors, Tags)
// =========================================================================
const mechanicsEntries = []
const mechSeen = new Set()
function addMech(section, name, nameHandle, desc, descHandle, id) {
  if (!name && !desc) return
  const label = name || makeShortLabel(desc, 72)
  const key = `${section}\0${normalize(label)}\0${normalize(desc)}`
  if (mechSeen.has(key)) return
  mechSeen.add(key)
  mechanicsEntries.push({
    name: label,
    ...(name ? { sourceName: name } : { sourceName: desc }),
    ...(nameHandle ? { sourceUid: nameHandle } : descHandle ? { sourceUid: descHandle } : {}),
    description: name ? (desc || '') : '',
    ...(name && desc ? { descriptionSourceName: desc } : {}),
    section,
    category: 'Mechanics',
    id
  })
}

// 1. Feats
for (const rel of ['Shared/Public/Shared/Feats/FeatDescriptions.lsx', 'Shared/Public/SharedDev/Feats/FeatDescriptions.lsx']) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'FeatDescription')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addMech('Feats', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `feat:${attrs.UUID?.value || attrs.ExactMatch?.value}`)
  }
}

// 2. Action Resources
for (const rel of [
  'Shared/Public/Shared/ActionResourceDefinitions/ActionResourceDefinitions.lsx',
  'Shared/Public/SharedDev/ActionResourceDefinitions/ActionResourceDefinitions.lsx',
  'Gustav/Public/GustavDev/ActionResourceDefinitions/ActionResourceDefinitions.lsx',
  'GustavX/Public/GustavX/ActionResourceDefinitions/ActionResourceDefinitions.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'ActionResourceDefinition')) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addMech('Action Resources', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `res:${attrs.UUID?.value || attrs.Name?.value}`)
    const err = textFor(attrs.Error?.handle)
    if (err) addMech('Combat & Gameplay Errors', err, attrs.Error?.handle, '', undefined, `res-err:${attrs.UUID?.value || attrs.Error?.handle}`)
  }
}

// 3. Tooltip Glossary & Upcast
for (const rel of [
  'Shared/Public/Shared/TooltipExtras/TooltipExtraTexts.lsx',
  'GustavX/Public/GustavX/TooltipExtras/TooltipExtraTexts.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'TooltipExtraTexts')) {
    const txt = textFor(attrs.Text?.handle)
    if (txt) addMech('Tooltip Glossary', makeShortLabel(txt, 72), attrs.Text?.handle, '', undefined, `ttx:${attrs.UUID?.value}`)
    // Ensure full text is stored in sourceName
    const last = mechanicsEntries[mechanicsEntries.length - 1]
    if (last && last.id === `ttx:${attrs.UUID?.value}`) last.sourceName = txt
  }
}
for (const rel of [
  'Shared/Public/Shared/TooltipExtras/TooltipUpcastDescriptions.lsx',
  'GustavX/Public/GustavX/TooltipExtras/TooltipUpcastDescriptions.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'TooltipUpcastDescriptions')) {
    const txt = textFor(attrs.Text?.handle)
    if (txt) {
      addMech('Upcast Descriptions', makeShortLabel(txt, 72), attrs.Text?.handle, '', undefined, `upcast:${attrs.UUID?.value}`)
      const last = mechanicsEntries[mechanicsEntries.length - 1]
      if (last && last.id === `upcast:${attrs.UUID?.value}`) last.sourceName = txt
    }
  }
}

// 4. Difficulty & Custom Mode Rulesets
for (const [nodeTag, rel] of [
  ['Ruleset', 'Shared/Public/Shared/Ruleset/Rulesets.lsx'],
  ['RulesetModifier', 'Shared/Public/Shared/Ruleset/RulesetModifiers.lsx'],
  ['RulesetModifier', 'GustavX/Public/GustavX/Ruleset/RulesetModifiers.lsx'],
  ['RulesetModifierOption', 'Shared/Public/Shared/Ruleset/RulesetModifierOptions.lsx'],
  ['RulesetSelectionPreset', 'Shared/Public/Shared/Ruleset/RulesetSelectionPresets.lsx'],
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), nodeTag)) {
    const name = textFor(attrs.DisplayName?.handle)
    const desc = textFor(attrs.Description?.handle)
    addMech('Difficulty & Custom Mode', name, attrs.DisplayName?.handle, desc, attrs.Description?.handle, `rule:${attrs.UUID?.value || attrs.Name?.value}`)
  }
}

// 5. Combat & Gameplay Error Messages
for (const rel of [
  'Shared/Public/Shared/ErrorDescriptions/ConditionErrors.lsx',
  'Shared/Public/SharedDev/ErrorDescriptions/ConditionErrors.lsx',
  'Gustav/Public/GustavDev/ErrorDescriptions/ConditionErrors.lsx',
  'GustavX/Public/GustavX/ErrorDescriptions/ConditionErrors.lsx'
]) {
  for (const { attrs } of parseLsxNodes(path.join(meta1Dir, rel), 'ConditionErrors')) {
    const txt = textFor(attrs.DisplayName?.handle)
    if (!txt) continue
    addMech('Combat & Gameplay Errors', makeShortLabel(txt, 72), attrs.DisplayName?.handle, '', undefined, `err:${attrs.Identifier?.value || attrs.UUID?.value}`)
    const last = mechanicsEntries[mechanicsEntries.length - 1]
    if (last && last.id === `err:${attrs.Identifier?.value || attrs.UUID?.value}`) last.sourceName = txt
  }
}

// 6. Character & Dialogue Tags
for (const dir of ['Tags_Shared', 'Tags_Gustav', 'Tags_GustavX']) {
  for (const fp of walkFiles(path.join(meta2Dir, dir), /\.lsx$/i)) {
    for (const { attrs } of parseLsxNodes(fp, 'Tags')) {
      const name = textFor(attrs.DisplayName?.handle)
      const desc = textFor(attrs.DisplayDescription?.handle)
      if (!name && !desc) continue
      addMech('Character & Dialogue Tags', name, attrs.DisplayName?.handle, desc, attrs.DisplayDescription?.handle, `tag:${attrs.UUID?.value || attrs.Name?.value}`)
    }
  }
}

// =========================================================================
// G. NEW CATEGORY: PHOTO MODE (Patch 8)
// =========================================================================
const photoEntries = []
const photoSeen = new Set()
function addPhoto(section, name, nameHandle, desc, descHandle, id) {
  if (!name && !desc) return
  const label = name || makeShortLabel(desc, 72)
  const key = `${section}\0${normalize(label)}\0${normalize(desc)}`
  if (photoSeen.has(key)) return
  photoSeen.add(key)
  photoEntries.push({
    name: label,
    sourceName: name || desc,
    ...(nameHandle ? { sourceUid: nameHandle } : descHandle ? { sourceUid: descHandle } : {}),
    description: name ? (desc || '') : '',
    ...(name && desc ? { descriptionSourceName: desc } : {}),
    section,
    category: 'Photo Mode',
    id
  })
}

const pmDir = path.join(meta1Dir, 'GustavX/Public/PhotoMode/PhotoMode')
const pmConfigs = [
  ['Emotes & Poses', 'EmoteAnimations.lsx', 'EmoteAnimation'],
  ['Emotes & Poses', 'EmotePoses.lsx', 'EmotePose'],
  ['Emotes & Poses', 'EmoteCollections.lsx', 'EmoteCollection'],
  ['Facial Expressions', 'FaceExpressions.lsx', 'FaceExpression'],
  ['Facial Expressions', 'FaceExpressionCollections.lsx', 'FaceExpressionCollection'],
  ['Colour Gradings & Vignettes', 'ColourGradings.lsx', 'ColourGrading'],
  ['Colour Gradings & Vignettes', 'Vignettes.lsx', 'Vignette'],
  ['Frames & Stickers', 'DecorFrames.lsx', 'DecorFrame'],
  ['Frames & Stickers', 'Stickers.lsx', 'Sticker'],
]
for (const [section, fname, nodeTag] of pmConfigs) {
  for (const { attrs } of parseLsxNodes(path.join(pmDir, fname), nodeTag)) {
    const h = attrs.DisplayName?.handle ?? attrs.Title?.handle
    const dH = attrs.Description?.handle
    const name = textFor(h)
    const desc = textFor(dH)
    addPhoto(section, name, h, desc, dH, `pm:${attrs.UUID?.value || h}`)
  }
}
// PhotoMode Tutorials
for (const { attrs } of parseLsxNodes(path.join(meta1Dir, 'GustavX/Public/PhotoMode/Tutorials/UnifiedTutorials.lsx'), 'UnifiedTutorial')) {
  const titleH = attrs.DisplayTitle?.handle ?? attrs.Title?.handle ?? attrs.DisplayName?.handle
  const kbH = attrs.KeyboardDescription?.handle ?? attrs.Description?.handle
  const ctrlH = attrs.ControllerDescription?.handle
  const title = textFor(titleH)
  const kbDesc = textFor(kbH)
  const ctrlDesc = textFor(ctrlH)
  addPhoto('Photo Mode Tutorials', title, titleH, kbDesc, kbH, `pm-tut:${attrs.UUID?.value}`)
  if (ctrlDesc && normalize(ctrlDesc) !== normalize(kbDesc)) {
    addPhoto('Photo Mode Tutorials', title ? `${title} (Controller)` : makeShortLabel(ctrlDesc, 64), titleH, ctrlDesc, ctrlH, `pm-tut-ctrl:${attrs.UUID?.value}`)
  }
}
// PhotoMode GUI XAML
const reHandle = /\b(h[0-9a-f]{8}g[0-9a-f]{4}g[0-9a-f]{4}g[0-9a-f]{4}g[0-9a-f]{12})\b/gi
for (const fp of walkFiles(path.join(meta2Dir, 'UI_Game/Mods/PhotoMode'), /\.xaml$/i)) {
  const txt = fs.readFileSync(fp, 'utf8')
  let hm
  while ((hm = reHandle.exec(txt)) !== null) {
    const s = textFor(hm[1])
    if (s) addPhoto('Photo Mode UI', makeShortLabel(s, 72), hm[1], '', undefined, `pm-ui:${hm[1]}`)
    const last = photoEntries[photoEntries.length - 1]
    if (last && last.id === `pm-ui:${hm[1]}`) last.sourceName = s
  }
}

// =========================================================================
// H. NEW CATEGORY: INTERFACE (Main UI, Mod Manager, Cross-Play, Ready Checks)
// =========================================================================
const uiEntries = []
const uiSeen = new Set()
function addUi(section, handle, text, id) {
  if (!text) return
  const k = `${section}\0${normalize(text)}`
  if (uiSeen.has(k)) return
  uiSeen.add(k)
  uiEntries.push({
    name: makeShortLabel(text, 72),
    sourceName: text,
    sourceUid: handle,
    description: '',
    section,
    category: 'Interface',
    id: id || `ui:${handle}`
  })
}

function interfaceSectionForXaml(baseSection, filePath) {
  if (baseSection === 'Cross-Play (Patch 8)' || baseSection === 'Mod Manager') return baseSection
  const name = path.basename(filePath, '.xaml')
  if (/Option|Setting|Keybind|Control|Audio|Video|Graphic|Accessib/i.test(name)) return 'Settings & Options'
  if (/MainMenu|Save|Load|Pause|Title|Splash|Credit|Eula|Privacy|Telemetry|Account|Profile/i.test(name)) return 'Menus & Save/Load'
  if (/Lobby|Multi|Coop|Session|Friend|Invite|Kick|Ready|SplitScreen|Connection/i.test(name)) return 'Multiplayer & Lobby'
  if (/CharacterCreation|CC_|Origin|LevelUp|Respec|Hireling|Mirror/i.test(name)) return 'Character Creation & Level Up'
  if (/Inventory|Equip|Trade|Barter|Container|Loot|Shop|Merchant|CampSupply|Combine|Dye|Alchemy/i.test(name)) return 'Inventory, Trade & Crafting'
  if (/CharacterSheet|Examine|Inspect|Spellbook|Book|Reaction|Passives|Stats|Party|Companion/i.test(name)) return 'Character Sheet & Spellbook'
  if (/Hotbar|Combat|Turn|Action|Dice|Roll|Attack|Radial|Cast|Target|Initiative|Concentration|DeathSave/i.test(name)) return 'Combat, Dice & Hotbar'
  if (/Journal|Quest|Map|Waypoint|MiniMap|WorldMap|Dialog|Dialogue|Subtitle|Conversation|Notification|Banner/i.test(name)) return 'Journal, Map & Dialogue UI'
  if (/Tooltip|Popup|Modal|MessageBox|Prompt|ContextMenu|Tutorial/i.test(name)) return 'Tooltips & Dialog Boxes'
  return 'General HUD & System UI'
}

const uiDirs = [
  ['Cross-Play (Patch 8)', path.join(meta2Dir, 'UI_Game/Mods/CrossplayUI')],
  ['Mod Manager', path.join(meta2Dir, 'UI_Game/Mods/ModBrowser')],
  ['Main UI & Menus', path.join(meta2Dir, 'UI_Game/Mods/MainUI')],
  ['HUD, Tooltips & System UI', path.join(meta2Dir, 'UI_Game/Public/Game/GUI')],
]
for (const [baseSection, dir] of uiDirs) {
  for (const fp of walkFiles(dir, /\.xaml$/i)) {
    const section = interfaceSectionForXaml(baseSection, fp)
    const txt = fs.readFileSync(fp, 'utf8')
    let hm
    while ((hm = reHandle.exec(txt)) !== null) {
      const s = textFor(hm[1])
      if (s) addUi(section, hm[1], s)
    }
  }
}
// Ready Checks (Multiplayer)
for (const rel of [
  'Shared/Public/Shared/Localization/ReadyChecks_Descriptions.lsx',
  'Gustav/Mods/GustavDev/Localization/ReadyChecks_Descriptions.lsx'
]) {
  for (const item of parseTranslatedStringKeys(path.join(meta1Dir, rel))) {
    addUi('Ready Checks & Multiplayer', item.handle, item.text, `rc:${item.uuid || item.handle}`)
  }
}

// =========================================================================
// I. PATCH 8 & HONOUR MODE STATS (Spell, Passive, Status, Interrupt)
// =========================================================================
const statEntries = []
const statSeen = new Set()
const statFiles = [
  ...walkFiles(path.join(meta2Dir, 'Stats_Honour'), /\.txt$/i),
  ...walkFiles(path.join(meta2Dir, 'Stats_GustavX'), /\.txt$/i),
]
for (const fp of statFiles) {
  const txt = fs.readFileSync(fp, 'utf8')
  const blocks = txt.split(/^new entry\s+/m).slice(1)
  for (const block of blocks) {
    const id = block.match(/^"([^"]+)"/)?.[1] ?? ''
    const type = block.match(/^type\s+"([^"]+)"/m)?.[1] ?? ''
    const cat = type === 'SpellData' ? 'Spell' : type === 'StatusData' ? 'Status' : type === 'PassiveData' ? 'Passive' : type === 'InterruptData' ? 'Interrupt' : null
    if (!cat) continue
    const dispHandle = block.match(/data\s+"DisplayName"\s+"([^;"]+)/)?.[1]
    const descHandle = block.match(/data\s+"Description"\s+"([^;"]+)/)?.[1]
    const name = textFor(dispHandle)
    const desc = textFor(descHandle)
    if (!name && !desc) continue
    const key = `${cat}\0${normalize(name || id)}\0${normalize(desc)}`
    if (statSeen.has(key)) continue
    statSeen.add(key)
    const icon = block.match(/data\s+"Icon"\s+"([^"]+)"/)?.[1] ?? ''
    const level = block.match(/data\s+"Level"\s+"([^"]+)"/)?.[1] ?? ''
    const useCosts = block.match(/data\s+"UseCosts"\s+"([^"]+)"/)?.[1] ?? ''
    const flags = block.match(/data\s+"SpellFlags"\s+"([^"]+)"/)?.[1] ?? ''
    statEntries.push({
      name: name || id,
      ...(name ? { sourceName: name } : {}),
      ...(dispHandle && name ? { sourceUid: dispHandle } : {}),
      description: desc || '',
      ...(desc ? { descriptionSourceName: desc } : {}),
      category: cat,
      id,
      ...(icon ? { icon } : {}),
      ...(level ? { level } : {}),
      ...(useCosts ? { useCosts } : {}),
      ...(flags ? { flags } : {}),
    })
  }
}

// =========================================================================
// WRITE OUTPUT JSON FILES TO resources/reference/
// =========================================================================
const writeJson = (filename, payload) => {
  const outPath = path.join(refDir, filename)
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${filename}`)
}

writeJson('BG3 GameFiles Enrichments.json', {
  source: 'Baldur’s Gate 3 PAK files (Shared.pak, Gustav.pak, GustavX.pak, Game.pak)',
  quests: gameQuests,
  questTimers,
  questMarkers,
  locations: locationEntries,
  books: bookEntries,
  characterCreation: ccEntries,
  tutorials: tutorialEntries,
  statsPatch8AndHonour: statEntries,
})

writeJson('BG3 Mechanics.json', {
  source: 'Baldur’s Gate 3 PAK files (Feats, Action Resources, Tooltip Extras, Rulesets, Condition Errors, Tags)',
  entries: mechanicsEntries,
})

writeJson('BG3 Interface.json', {
  source: 'Baldur’s Gate 3 PAK files (MainUI, ModBrowser, CrossplayUI, Game GUI, ReadyChecks)',
  entries: uiEntries,
})

writeJson('BG3 Photo Mode.json', {
  source: 'Baldur’s Gate 3 GustavX.pak (Patch 8 Photo Mode)',
  entries: photoEntries,
})

console.log('\n=== SUMMARY ===')
console.log(`  Game Journal Quests: ${gameQuests.length} (+ ${questTimers.length} timers, + ${questMarkers.length} map markers)`)
console.log(`  Locations backfill : ${locationEntries.length}`)
console.log(`  Books/Gazette/Epi  : ${bookEntries.length}`)
console.log(`  Char. Creation     : ${ccEntries.length}`)
console.log(`  Tutorials & Hints  : ${tutorialEntries.length}`)
console.log(`  Honour/P8 Stats    : ${statEntries.length}`)
console.log(`  Mechanics (NEW)    : ${mechanicsEntries.length}`)
console.log(`  Interface (NEW)    : ${uiEntries.length}`)
console.log(`  Photo Mode (NEW)   : ${photoEntries.length}`)
