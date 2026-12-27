import catalog from './gameReference.generated.json'

export type ReferenceCategory = 'Weapon' | 'Armour' | 'Object' | 'Passive' | 'Spell' | 'Status' | 'Interrupt' | 'Quest' | 'Book' | 'Item' | 'Alchemy' | 'NPC' | 'Location' | 'Character Creation' | 'Tutorial' | 'Inspiration' | 'Mechanics' | 'Interface' | 'Photo Mode'
export type ReferenceQuestObjective = {
  title: string
  journalEntries: string[]
  children: ReferenceQuestObjective[]
}
export type ReferenceCatalogEntry = {
  name: string
  description: string
  effect?: string[]
  content?: string[]
  category: ReferenceCategory
  id?: string
  icon?: string
  flags?: string
  useCosts?: string
  spellType?: string
  actionType?: string
  level?: string
  conditions?: string[]
  hasUnresolvedFields?: boolean
  wikiTitle?: string
  wikiUrl?: string
  /** User-selected localization source association; Wiki identity remains `name`/`wikiTitle`. */
  sourceName?: string
  sourceUid?: string
  /** User-selected localization source for a manually corrected description association. */
  descriptionSourceName?: string
  /** User-selected localization source strings for quest objective titles and journal entries. */
  questObjectiveSourceNames?: Record<string, string>
  /** User-selected localization source strings for manually associated book text. */
  contentSourceNames?: string[]
  section?: string
  subquests?: string[]
  objectives?: ReferenceQuestObjective[]
  subLocations?: string[]
  npcGroups?: string[]
  itemGroups?: Array<{ section: string; type: string; subtype?: string }>
  rarity?: string
  alchemyGroup?: string
  alchemyRecipe?: string
  alchemyRecipes?: string[]
  alchemyIngredient?: string
  alchemyExtract?: string
  alchemyWhereToFind?: string
  alchemyCategoryLabel?: boolean
}
export type ReferenceTag = 'Name' | 'Description' | 'Weapon' | 'Armour' | 'Object' | 'Spell' | 'Passive' | 'Status' | 'Interrupt' | 'Quest' | 'Book' | 'Item' | 'Alchemy' | 'NPC' | 'Location' | 'Character Creation' | 'Tutorial' | 'Inspiration' | 'Mechanics' | 'Interface' | 'Photo Mode'
export type ReferenceLink = { kind: 'Name' | 'Description'; text: string }

const entries = catalog as ReferenceCatalogEntry[]
const normalized = (value: string) => value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase()
const byText = new Map<string, ReferenceCatalogEntry[]>()
for (const entry of entries) {
  for (const value of [entry.name, entry.description, ...(entry.content ?? [])]) {
    const key = normalized(value)
    if (!key) continue
    const list = byText.get(key) ?? []
    if (!list.includes(entry)) list.push(entry)
    byText.set(key, list)
  }
}

export function getReferenceCatalog(category?: ReferenceCategory): ReferenceCatalogEntry[] {
  return category ? entries.filter((entry) => entry.category === category) : entries
}
export function getReferenceLinks(source: string): ReferenceLink[] {
  const key = normalized(source)
  const matches = byText.get(key) ?? []
  return matches.flatMap((entry) => {
    const links: ReferenceLink[] = []
    if (normalized(entry.name) === key) links.push({ kind: 'Name', text: entry.description })
    if (normalized(entry.description) === key) links.push({ kind: 'Description', text: entry.name })
    return links
  })
}
export function getReferenceDisplayText(text: string): string { return text.replace(/<[^>]*>/g, '').trim() }
export function getReferenceTags(source: string): ReferenceTag[] {
  const tags = new Set<ReferenceTag>()
  for (const entry of byText.get(normalized(source)) ?? []) { tags.add(entry.category); if (normalized(entry.name) === normalized(source)) tags.add('Name'); if (normalized(entry.description) === normalized(source)) tags.add('Description') }
  return [...tags]
}
