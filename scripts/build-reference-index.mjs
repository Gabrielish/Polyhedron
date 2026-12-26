import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const referenceDir = path.join(root, 'resources/reference')
const output = path.join(root, 'src', 'renderer', 'src', 'data', 'gameReference.generated.json')
const files = [
  ['BG3 Weapons.html', 'Weapon'],
  ['BG3 Armors.html', 'Armour'],
  ['BG3 Objects.html', 'Object'],
  ['BG3 Spells.html', 'Spell'],
  ['BG3 Passives.html', 'Passive'],
  ['BG3 Statuses.html', 'Status'],
  ['BG3 Interrupts.html', 'Interrupt']
]
const decode = (value) =>
  value
    .replace(/<br\s*\/?>(?:\s*)/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
const field = (block, key) =>
  block.match(
    new RegExp(
      `(?:^|<br\\s*\\/?>(?:\\s*))${key}:\\s*([\\s\\S]*?)(?=<br\\s*\\/?>(?:\\s*)|<b>|$)`,
      'i'
    )
  )?.[1] ?? ''
const cleanField = (value) => decode(value).replace(/\*+$/, '').trim()
const entries = []
for (const [file, category] of files) {
  const html = fs.readFileSync(path.join(referenceDir, file), 'utf8')
  for (const block of html.split(/<hr\s*\/?>(?=<b>)/i).slice(1)) {
    const name = decode(block.match(/^\s*<b>([^<]+)<\/b>/i)?.[1] ?? '')
    const display = decode(
      block.match(/(?:<b>)?DisplayName:\s*([\s\S]*?)(?=<br\s*\/?>(?:\s*)|<b>|$)/i)?.[1] ?? ''
    )
    const description = decode(
      block.match(/(?:<b>)?Description:\s*([\s\S]*?)(?=<br\s*\/?>(?:\s*)|<b>|$)/i)?.[1] ?? ''
    )
    const itemName = display || name
    if (itemName && (display || description)) {
      const rawFlags = field(block, 'SpellFlags')
      const rawCosts = field(block, 'UseCosts')
      const rawType = field(block, 'SpellType')
      const rawAction = field(block, 'SpellActionType')
      const rawIcon = field(block, 'Icon')
      const rawLevel = field(block, 'Level')
      const conditions = [...block.matchAll(/ApplyStatus\((?:SELF,)?([A-Z0-9_]+)/gi)].map(
        (match) => match[1]
      )
      entries.push({
        name: cleanField(itemName),
        description: cleanField(description),
        category,
        id: name,
        icon: cleanField(rawIcon),
        flags: cleanField(rawFlags),
        useCosts: cleanField(rawCosts),
        spellType: cleanField(rawType),
        actionType: cleanField(rawAction),
        level: cleanField(rawLevel),
        conditions: [...new Set(conditions)],
        hasUnresolvedFields: /\*+$/.test(display) || /\*+$/.test(description)
      })
    }
  }
}
const questReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Quests.json'), 'utf8')
)
entries.push(...questReference.entries)
const bookReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Books.json'), 'utf8')
)
entries.push(...bookReference.entries)
const itemReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Items.json'), 'utf8')
)
const normalizeItemName = (value) =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase()
const entriesByName = new Map(entries.map((entry) => [normalizeItemName(entry.name), entry]))
const itemEntriesByName = new Map(
  entries
    .filter((entry) => entry.category === 'Object')
    .map((entry) => [normalizeItemName(entry.name), entry])
)
for (const entry of entries) {
  if (entry.category === 'Book') {
    entry.itemGroups = [{ section: 'Miscellaneous', type: 'Books' }]
  }
}
for (const item of itemReference.entries) {
  const normalizedName = normalizeItemName(item.name)
  const existing = itemEntriesByName.get(normalizedName) ?? entriesByName.get(normalizedName)
  if (existing) {
    if (item.description?.trim()) existing.description = item.description
    existing.itemGroups = [...(existing.itemGroups ?? [])]
    const detailedWeaponGroups = new Set(
      (item.itemGroups ?? []).filter((group) => group.subtype).map((group) => group.type)
    )
    if (detailedWeaponGroups.size) {
      existing.itemGroups = existing.itemGroups.filter(
        (group) => !detailedWeaponGroups.has(group.type) || group.subtype
      )
    }
    for (const group of item.itemGroups ?? []) {
      if (
        !existing.itemGroups.some(
          (candidate) =>
            candidate.section === group.section &&
            candidate.type === group.type &&
            candidate.subtype === group.subtype
        )
      ) {
        existing.itemGroups.push(group)
      }
    }
    existing.rarity ??= item.rarity
    existing.wikiTitle ??= item.wikiTitle
    if (item.sourceName && !existing.sourceName) existing.sourceName = item.sourceName
    if (item.content?.length && !existing.content?.length) existing.content = item.content
    continue
  }
  entries.push(item)
  entriesByName.set(normalizeItemName(item.name), item)
}
// Many item effects are exposed by the game as attached tooltip spells. The
// object and spell stat IDs use the same suffix for these records (for example
// OBJ_ArrowOfSmokepowder -> Projectile_ArrowOfSmokepowder). Only attach an
// effect when that ID match is unique and the spell is explicitly shown in
// item tooltips, so unrelated abilities aren't guessed onto items.
const tooltipSpellsById = new Map()
const cleanStatId = (id) => id?.replace(/_DUPE_ENTRY_\d+$/i, '')
for (const spell of entries.filter(
  (entry) => entry.category === 'Spell' && /\bDisplayInItemTooltip\b/i.test(entry.flags ?? '')
)) {
  const suffix = cleanStatId(spell.id)?.replace(/^[^_]+_/, '').toLocaleLowerCase()
  if (!suffix || !spell.description) continue
  const matches = tooltipSpellsById.get(suffix) ?? []
  matches.push(spell)
  tooltipSpellsById.set(suffix, matches)
}
for (const item of entries.filter((entry) => entry.category === 'Object' && entry.itemGroups?.length)) {
  const suffix = cleanStatId(item.id)?.replace(/^[^_]+_/, '').toLocaleLowerCase()
  const matches = suffix ? tooltipSpellsById.get(suffix) : undefined
  if (matches?.length === 1) item.effect = [matches[0].description]
}
const alchemyReference = JSON.parse(
  fs.readFileSync(path.join(referenceDir, 'BG3 Alchemy.json'), 'utf8')
)
const alchemyRecipesByName = new Map(alchemyReference.recipes.map((recipe) => [normalizeItemName(recipe.name), recipe]))
const alchemyEntries = [...alchemyReference.entries]
for (const item of entries.filter((entry) => entry.category === 'Object' && entry.itemGroups?.some(
  (group) => group.section === 'Consumables' && ['Potions', 'Elixirs', 'Grenades', 'Coatings'].includes(group.type)
))) {
  const group = item.itemGroups.find((candidate) => candidate.section === 'Consumables' && ['Potions', 'Elixirs', 'Grenades', 'Coatings'].includes(candidate.type))
  const recipe = alchemyRecipesByName.get(normalizeItemName(item.name))
  if (!recipe) continue
  alchemyEntries.push({
    name: item.name,
    description: item.description,
    category: 'Alchemy',
    wikiTitle: item.wikiTitle ?? item.name,
    alchemyGroup: group.type,
    ...(recipe?.icon ? { icon: recipe.icon } : {}),
    ...(item.effect?.length ? { effect: item.effect } : {}),
    ...(recipe?.recipe ? { alchemyRecipe: recipe.recipe } : {})
  })
}
const alchemyUnique = new Map(alchemyEntries.map((entry) => [`${entry.alchemyGroup}\0${entry.name}`, entry]))
entries.push(...alchemyUnique.values())
const npcReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 NPCs.json'), 'utf8')
)
entries.push(...npcReference.entries)
const locationReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Locations.json'), 'utf8')
)
entries.push(...locationReference.entries)
const characterCreationReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Character Creation.json'), 'utf8')
)
entries.push(...characterCreationReference.entries)
const tutorialReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Tutorials.json'), 'utf8')
)
entries.push(...tutorialReference.entries)
const inspirationReference = JSON.parse(
  fs.readFileSync(path.join(root, 'resources/reference/BG3 Inspiration.json'), 'utf8')
)
entries.push(...inspirationReference.entries)
const unique = [
  ...new Map(
    entries.map((entry) => [
      `${entry.category}\u0000${entry.name}\u0000${entry.description}`,
      entry
    ])
  ).values()
]
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, `${JSON.stringify(unique)}\n`, 'utf8')
console.log(`Reference index: ${unique.length} entries -> ${path.relative(root, output)}`)
