import spellsData from '@/data/spells.json'
import type { ReferenceCatalogEntry } from '@/data/gameReference'
import { normalizeSearchText } from '@/utils/search'

export type SpellCostKind =
  | 'action'
  | 'bonus'
  | 'reaction'
  | 'spell-slot'
  | 'concentration'
  | 'ritual'
  | 'resource'

export interface SpellCostBadge {
  kind: SpellCostKind
  label: string
}

export interface SpellMetaSummary {
  school: string | null
  subtitle: string
  costs: SpellCostBadge[]
  spellType: string | null
  isConcentration: boolean
  isRitual: boolean
}

const SCHOOLS = [
  'Abjuration',
  'Conjuration',
  'Divination',
  'Enchantment',
  'Evocation',
  'Illusion',
  'Necromancy',
  'Transmutation'
] as const

const normalizeKey = (value: string): string =>
  normalizeSearchText(
    value
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )

const schoolBySpellName = new Map<string, string>()
for (const spell of spellsData) {
  const desc = spell.description ?? ''
  for (const school of SCHOOLS) {
    if (new RegExp(`\\b${school}\\b`, 'i').test(desc)) {
      schoolBySpellName.set(normalizeKey(spell.name), school)
      break
    }
  }
}

export function extractSpellSchool(entry: ReferenceCatalogEntry): string | null {
  const fromCatalog = schoolBySpellName.get(normalizeKey(entry.name))
  if (fromCatalog) return fromCatalog
  const icon = entry.icon ?? ''
  for (const school of SCHOOLS) {
    if (new RegExp(`_${school}_`, 'i').test(icon)) return school
  }
  return null
}

export function parseSpellCosts(entry: ReferenceCatalogEntry): {
  costs: SpellCostBadge[]
  isConcentration: boolean
  isRitual: boolean
} {
  const costs: SpellCostBadge[] = []
  const seen = new Set<string>()
  const push = (kind: SpellCostKind, label: string) => {
    const key = `${kind}:${label}`
    if (seen.has(key)) return
    seen.add(key)
    costs.push({ kind, label })
  }

  const useCosts = entry.useCosts ?? ''
  const flags = entry.flags ?? ''

  if (/ActionPoint:\d+/i.test(useCosts)) {
    push('action', 'Action')
  }
  if (/BonusActionPoint:\d+/i.test(useCosts)) {
    push('bonus', 'Bonus Action')
  }
  if (/ReactionActionPoint:\d+/i.test(useCosts)) {
    push('reaction', 'Reaction')
  }

  const slotMatch = /(?:SpellSlotsGroup|WarlockSpellSlots):[^:;]*:[^:;]*:(\d+)/i.exec(useCosts)
  if (slotMatch) {
    const level = slotMatch[1]
    push('spell-slot', `Level ${level} Spell Slot`)
  }

  const namedResources: Array<[RegExp, string]> = [
    [/ChannelOath/i, 'Channel Oath Charge'],
    [/ChannelDivinity/i, 'Channel Divinity'],
    [/KiPoint/i, 'Ki Point'],
    [/SorceryPoint/i, 'Sorcery Point'],
    [/SuperiorityDie/i, 'Superiority Die'],
    [/BardicInspiration/i, 'Bardic Inspiration'],
    [/Rage/i, 'Rage Charge'],
    [/WildShape/i, 'Wild Shape Charge'],
    [/LayOnHandsCharge/i, 'Lay on Hands Charge'],
    [/Movement/i, 'Movement']
  ]
  for (const [pattern, label] of namedResources) {
    if (pattern.test(useCosts)) {
      push('resource', label)
    }
  }

  const isConcentration = /IsConcentration/i.test(flags)
  const isRitual = /IsRitual|Ritual/i.test(`${flags} ${entry.name}`)

  if (isConcentration) push('concentration', 'Concentration')
  if (isRitual) push('ritual', 'Ritual')

  return { costs, isConcentration, isRitual }
}

export function buildSpellMetaSummary(
  entry: ReferenceCatalogEntry,
  kind: 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'
): SpellMetaSummary {
  const school = extractSpellSchool(entry)
  const { costs, isConcentration, isRitual } = parseSpellCosts(entry)

  let subtitle: string
  if (kind === 'condition') {
    subtitle = 'Condition'
  } else if (kind === 'action') {
    subtitle = 'Class / Weapon Action'
  } else if (kind === 'bonus') {
    subtitle = 'Bonus Action'
  } else if (kind === 'monster') {
    subtitle = 'Monster Ability'
  } else if (kind === 'ritual') {
    subtitle = school ? `${school} Ritual` : 'Ritual Spell'
  } else if (entry.level === '0') {
    subtitle = school ? `${school} Cantrip` : 'Cantrip'
  } else if (entry.level) {
    subtitle = school ? `Level ${entry.level} ${school} Spell` : `Level ${entry.level} Spell`
  } else {
    subtitle = school ? `${school} Spell` : 'Spell'
  }

  const spellType = entry.spellType?.trim() || null
  return { school, subtitle, costs, spellType, isConcentration, isRitual }
}
