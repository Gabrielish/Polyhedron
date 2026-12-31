import bg3SpellsCatalogRaw from './bg3SpellsCatalog.json'
import characterCreationSourceIndex from './characterCreationSources.json'
import {
  getReferenceCatalog,
  type ReferenceCatalogEntry,
  type ReferenceCategory,
  type ReferenceQuestObjective
} from './gameReference'
import { normalizeSearchText } from '@/utils/search'

export type SpellEntryKind = 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'
export type SpellDetailTab = 'translation' | 'variations' | 'conditions'

export interface SpellCrossLink {
  kind: SpellEntryKind
  label: string
  spellId: string
  spellName: string
  detailTab: SpellDetailTab
}

export interface GameDataCrossLink {
  category: ReferenceCategory
  label: string
  entryName: string
}

interface CatalogSubEntry {
  id: string
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
}

interface Bg3CatalogSpellEntry {
  id: string
  kind: SpellEntryKind
  name: string
  nameUid: string
  description: string
  descUid: string
  extraDescription?: string
  extraDescUid?: string
  variants?: CatalogSubEntry[]
  conditions?: CatalogSubEntry[]
}

const SPELL_KIND_LABEL: Record<SpellEntryKind, string> = {
  spell: 'Spells',
  action: 'Actions',
  bonus: 'Bonus Actions',
  ritual: 'Rituals',
  monster: 'Monster abilities',
  condition: 'Conditions'
}

const SPELL_KIND_PRIORITY: Record<SpellEntryKind, number> = {
  spell: 0,
  ritual: 1,
  action: 2,
  bonus: 3,
  monster: 4,
  condition: 5
}

const GAME_DATA_CATEGORY_LABEL: Partial<Record<ReferenceCategory, string>> = {
  Quest: 'Quests',
  Location: 'Locations',
  Book: 'Books',
  Item: 'Items',
  Alchemy: 'Alchemy',
  NPC: 'NPCs',
  'Character Creation': 'Char. Creation',
  Tutorial: 'Tutorials',
  Inspiration: 'Inspiration',
  Mechanics: 'Mechanics',
  Interface: 'Interface',
  'Photo Mode': 'Photo Mode'
}

const GAME_DATA_CATEGORY_PRIORITY: Record<string, number> = {
  Quest: 0,
  Location: 1,
  NPC: 2,
  Book: 3,
  Item: 4,
  Alchemy: 5,
  'Character Creation': 6,
  Tutorial: 7,
  Inspiration: 8,
  Mechanics: 9,
  Interface: 10,
  'Photo Mode': 11
}

function normalizeKey(value: string | undefined): string {
  if (!value) return ''
  return normalizeSearchText(
    value.replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  )
}

let spellIndexCache: {
  byUid: Map<string, SpellCrossLink>
  bySource: Map<string, SpellCrossLink>
} | null = null

function getSpellIndex() {
  if (spellIndexCache) return spellIndexCache
  const byUid = new Map<string, SpellCrossLink>()
  const bySource = new Map<string, SpellCrossLink>()
  const catalog = bg3SpellsCatalogRaw as Bg3CatalogSpellEntry[]

  const sorted = [...catalog].sort(
    (a, b) => SPELL_KIND_PRIORITY[a.kind] - SPELL_KIND_PRIORITY[b.kind]
  )

  const register = (uid: string | undefined, text: string | undefined, link: SpellCrossLink) => {
    const uidKey = uid?.trim().toLowerCase()
    if (uidKey && !byUid.has(uidKey)) byUid.set(uidKey, link)
    const srcKey = normalizeKey(text)
    if (srcKey && !bySource.has(srcKey)) bySource.set(srcKey, link)
  }

  for (const spell of sorted) {
    const baseLink: SpellCrossLink = {
      kind: spell.kind,
      label: SPELL_KIND_LABEL[spell.kind],
      spellId: spell.id,
      spellName: spell.name,
      detailTab: 'translation'
    }
    register(spell.nameUid, spell.name, baseLink)
    register(spell.descUid, spell.description, baseLink)
    if (spell.extraDescUid || spell.extraDescription) {
      register(spell.extraDescUid, spell.extraDescription, baseLink)
    }
  }

  for (const spell of sorted) {
    for (const variant of spell.variants ?? []) {
      const varLink: SpellCrossLink = {
        kind: spell.kind,
        label: SPELL_KIND_LABEL[spell.kind],
        spellId: spell.id,
        spellName: spell.name,
        detailTab: 'variations'
      }
      register(variant.nameUid, variant.name, varLink)
      register(variant.descUid, variant.description, varLink)
      if (variant.extraDescUid || variant.extraDescription) {
        register(variant.extraDescUid, variant.extraDescription, varLink)
      }
    }
    for (const condition of spell.conditions ?? []) {
      const condLink: SpellCrossLink = {
        kind: spell.kind,
        label: SPELL_KIND_LABEL[spell.kind],
        spellId: spell.id,
        spellName: spell.name,
        detailTab: 'conditions'
      }
      register(condition.nameUid, condition.name, condLink)
      register(condition.descUid, condition.description, condLink)
    }
  }

  spellIndexCache = { byUid, bySource }
  return spellIndexCache
}

let gameDataIndexCache: {
  byUid: Map<string, GameDataCrossLink>
  bySource: Map<string, GameDataCrossLink>
} | null = null

function collectQuestTexts(objectives: ReferenceQuestObjective[] | undefined, out: string[]): void {
  if (!objectives?.length) return
  for (const obj of objectives) {
    if (obj.title?.trim()) out.push(obj.title)
    for (const je of obj.journalEntries ?? []) {
      if (je?.trim()) out.push(je)
    }
    collectQuestTexts(obj.children, out)
  }
}

function resolveUiCategory(entry: ReferenceCatalogEntry): ReferenceCategory | null {
  if (GAME_DATA_CATEGORY_LABEL[entry.category]) return entry.category
  if ((entry.itemGroups?.length ?? 0) > 0) return 'Item'
  return null
}

function getGameDataIndex() {
  if (gameDataIndexCache) return gameDataIndexCache
  const byUid = new Map<string, GameDataCrossLink>()
  const bySource = new Map<string, GameDataCrossLink>()

  const catalog = getReferenceCatalog()
  const ranked: Array<{ entry: ReferenceCatalogEntry; uiCategory: ReferenceCategory }> = []
  for (const entry of catalog) {
    const uiCategory = resolveUiCategory(entry)
    if (!uiCategory) continue
    ranked.push({ entry, uiCategory })
  }
  ranked.sort(
    (a, b) =>
      (GAME_DATA_CATEGORY_PRIORITY[a.uiCategory] ?? 99) -
      (GAME_DATA_CATEGORY_PRIORITY[b.uiCategory] ?? 99)
  )

  const registerUid = (uid: string | undefined, link: GameDataCrossLink) => {
    const k = uid?.trim().toLowerCase()
    if (k && /^h[0-9a-f]{36}$/.test(k) && !byUid.has(k)) {
      byUid.set(k, link)
    }
  }
  const registerText = (text: string | undefined, link: GameDataCrossLink) => {
    const k = normalizeKey(text)
    if (k && !bySource.has(k)) {
      bySource.set(k, link)
    }
  }

  for (const { entry, uiCategory } of ranked) {
    const label = GAME_DATA_CATEGORY_LABEL[uiCategory]
    if (!label) continue
    const link: GameDataCrossLink = {
      category: uiCategory,
      label,
      entryName: entry.name
    }
    registerUid(entry.sourceUid, link)
    registerUid(entry.id, link)
    registerText(entry.sourceName, link)
    registerText(entry.name, link)
    if (uiCategory !== 'Location' && uiCategory !== 'NPC') {
      registerText(entry.descriptionSourceName, link)
      if (uiCategory !== 'Character Creation') {
        registerText(entry.description, link)
      }
    }
    for (const text of entry.effect ?? []) registerText(text, link)
    for (const text of entry.contentSourceNames ?? entry.content ?? []) registerText(text, link)
    if (uiCategory === 'Quest') {
      const questTexts: string[] = []
      collectQuestTexts(entry.objectives, questTexts)
      for (const text of questTexts) registerText(text, link)
      for (const text of Object.values(entry.questObjectiveSourceNames ?? {})) {
        registerText(text, link)
      }
    }
  }

  // Dynamic Character Creation entries from characterCreationSources.json
  for (const opt of characterCreationSourceIndex.entries as Array<{ id: string; section: string }>) {
    const uidKey = opt.id?.trim().toLowerCase()
    if (uidKey && !byUid.has(uidKey)) {
      byUid.set(uidKey, {
        category: 'Character Creation',
        label: 'Char. Creation',
        entryName: opt.id
      })
    }
  }

  gameDataIndexCache = { byUid, bySource }
  return gameDataIndexCache
}

export function findSpellCrossLink(uid: string | undefined, source: string): SpellCrossLink | null {
  const index = getSpellIndex()
  const uidKey = uid?.trim().toLowerCase()
  if (uidKey) {
    const byUid = index.byUid.get(uidKey)
    if (byUid) return byUid
  }
  const srcKey = normalizeKey(source)
  if (!srcKey) return null
  return index.bySource.get(srcKey) ?? null
}

export function findGameDataCrossLink(
  uid: string | undefined,
  source: string
): GameDataCrossLink | null {
  const index = getGameDataIndex()
  const uidKey = uid?.trim().toLowerCase()
  if (uidKey) {
    const byUid = index.byUid.get(uidKey)
    if (byUid) return byUid
  }
  const srcKey = normalizeKey(source)
  if (!srcKey) return null
  return index.bySource.get(srcKey) ?? null
}
