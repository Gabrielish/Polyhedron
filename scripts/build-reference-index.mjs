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

// Include unused BG3 reference HTMLs (World Objects, Containers, and additional Armour/Weapons)
const extraHtmlSources = [
  ['Containers.html', 'Object', { section: 'Miscellaneous', type: 'Containers' }],
  ['Object.html', 'Object', { section: 'World', type: 'World Objects' }],
  ['Armor_nofilter.html', 'Armour', { section: 'Equipment types', type: 'Armour', subtype: 'Additional (Game Files)' }],
  ['Weapon_nofilter.html', 'Weapon', { section: 'Equipment types', type: 'Melee weapons', subtype: 'Additional (Game Files)' }],
]
const existingItemOrObjKeys = new Set(
  entries
    .filter((entry) => ['Object', 'Weapon', 'Armour', 'Item', 'Book'].includes(entry.category))
    .map((entry) => `${normalizeItemName(entry.name)}\0${normalizeItemName(entry.description)}`)
)
const existingNamedItems = new Map(
  entries
    .filter((entry) => ['Object', 'Weapon', 'Armour', 'Item'].includes(entry.category))
    .map((entry) => [normalizeItemName(entry.name), entry])
)
for (const [file, category, itemGroup] of extraHtmlSources) {
  const fullPath = path.join(referenceDir, file)
  if (!fs.existsSync(fullPath)) continue
  const html = fs.readFileSync(fullPath, 'utf8')
  for (const block of html.split(/<hr\s*\/?>(?=<b>)/i).slice(1)) {
    const rawId = decode(block.match(/^\s*<b>([^<]+)<\/b>/i)?.[1] ?? '')
    const display = cleanField(
      block.match(/(?:<b>)?DisplayName:\s*([\s\S]*?)(?=<br\s*\/?>(?:\s*)|<b>|$)/i)?.[1] ?? ''
    )
    const description = cleanField(
      block.match(/(?:<b>)?Description:\s*([\s\S]*?)(?=<br\s*\/?>(?:\s*)|<b>|$)/i)?.[1] ?? ''
    )
    if (!display || /^%%%/.test(display) || /\|[^|\n]{1,120}\|/.test(display)) continue
    if (/^%%%/.test(description) || /\|[^|\n]{1,120}\|/.test(description)) continue
    if (category === 'Object' && (display === 'Grand Duke Elthan' || display === 'Protruding Book')) continue
    if (category === 'Armour' && display === 'Road-Dust Gray Clothes') continue
    const pairKey = `${normalizeItemName(display)}\0${normalizeItemName(description)}`
    if (existingItemOrObjKeys.has(pairKey)) {
      const existing = existingNamedItems.get(normalizeItemName(display))
      if (existing && (!existing.itemGroups || existing.itemGroups.length === 0)) {
        existing.itemGroups = [itemGroup]
      }
      continue
    }
    existingItemOrObjKeys.add(pairKey)
    const created = {
      name: display,
      ...(display === '[Padded Sofa]' ? { sourceName: 'Padded Sofa' } : {}),
      description,
      category,
      id: rawId || display,
      itemGroups: [itemGroup]
    }
    entries.push(created)
    if (!existingNamedItems.has(normalizeItemName(display))) {
      existingNamedItems.set(normalizeItemName(display), created)
    }
  }
}

// Merge direct BG3 game-file enrichments (Quests, Locations, Books/Gazette/Epilogue, Char. Creation, Tutorials/Hints, Honour/Patch 8 Stats)
const enrichmentsPath = path.join(referenceDir, 'BG3 GameFiles Enrichments.json')
if (fs.existsSync(enrichmentsPath)) {
  const enrichments = JSON.parse(fs.readFileSync(enrichmentsPath, 'utf8'))

  // 1. Quests: merge missing objectives/journal steps into existing Wiki quests, and add missing Game Journal quests + timers + markers
  const questsByName = new Map(
    entries.filter((entry) => entry.category === 'Quest').map((entry) => [normalizeItemName(entry.name), entry])
  )
  const collectObjectiveTexts = (objectives, out = new Set()) => {
    for (const obj of objectives ?? []) {
      if (obj.title) out.add(normalizeItemName(obj.title))
      for (const je of obj.journalEntries ?? []) out.add(normalizeItemName(je))
      collectObjectiveTexts(obj.children, out)
    }
    return out
  }
  for (const gq of enrichments.quests ?? []) {
    const existing = questsByName.get(normalizeItemName(gq.name))
    if (existing) {
      const knownTexts = collectObjectiveTexts(existing.objectives)
      const extraObjectives = []
      const existingObjectivesByTitle = new Map()
      const indexObjectives = (objectives) => {
        for (const obj of objectives ?? []) {
          if (obj.title) {
            const key = normalizeItemName(obj.title)
            if (!existingObjectivesByTitle.has(key)) existingObjectivesByTitle.set(key, obj)
          }
          indexObjectives(obj.children)
        }
      }
      indexObjectives(existing.objectives)

      for (const obj of gq.objectives ?? []) {
        const missingJournal = (obj.journalEntries ?? []).filter((t) => !knownTexts.has(normalizeItemName(t)))
        if (missingJournal.length > 0) {
          let cleanTitle = obj.title || 'Quest Complete'
          if (/\bCOMPLETION\b/i.test(cleanTitle)) {
            if (/^Avatar\b/i.test(cleanTitle)) cleanTitle = 'Quest Complete (Avatar)'
            else if (/^COM\b/i.test(cleanTitle)) cleanTitle = 'Quest Complete (Companion)'
            else cleanTitle = 'Quest Complete'
          }
          const matchingExisting = existingObjectivesByTitle.get(normalizeItemName(cleanTitle))
          if (matchingExisting) {
            matchingExisting.journalEntries = [...(matchingExisting.journalEntries ?? []), ...missingJournal]
          } else {
            const created = {
              title: cleanTitle,
              journalEntries: missingJournal,
              children: []
            }
            extraObjectives.push(created)
            existingObjectivesByTitle.set(normalizeItemName(cleanTitle), created)
          }
          knownTexts.add(normalizeItemName(cleanTitle))
          missingJournal.forEach((t) => knownTexts.add(normalizeItemName(t)))
        }
      }
      if (extraObjectives.length > 0) {
        existing.objectives = [...(existing.objectives ?? []), ...extraObjectives]
      }
      if (!existing.sourceUid && gq.sourceUid) existing.sourceUid = gq.sourceUid
    } else {
      entries.push(gq)
      questsByName.set(normalizeItemName(gq.name), gq)
    }
  }
  entries.push(...(enrichments.questTimers ?? []))
  entries.push(...(enrichments.questMarkers ?? []))

  // 2. Locations, Books, Tutorials
  entries.push(...(enrichments.locations ?? []))
  entries.push(...(enrichments.books ?? []))
  entries.push(...(enrichments.tutorials ?? []))

  // 3. Character Creation: enrich existing Wiki entries with real in-game descriptions, plus add missing Subclasses, Progressions, Races, Deities, Origins
  const ccByName = new Map(
    entries.filter((entry) => entry.category === 'Character Creation').map((entry) => [normalizeItemName(entry.name), entry])
  )
  for (const cc of enrichments.characterCreation ?? []) {
    const existing = ccByName.get(normalizeItemName(cc.name))
    if (existing && cc.descriptionSourceName && !existing.descriptionSourceName) {
      existing.description = cc.description
      existing.descriptionSourceName = cc.descriptionSourceName
      if (!existing.sourceUid && cc.sourceUid) existing.sourceUid = cc.sourceUid
      if (!existing.sourceName && cc.sourceName) existing.sourceName = cc.sourceName
    } else if (!existing) {
      entries.push(cc)
      ccByName.set(normalizeItemName(cc.name), cc)
    }
  }

  // 4. Patch 8 & Honour Mode Stats (Spell, Passive, Status, Interrupt)
  const existingStatKeys = new Set(
    entries
      .filter((entry) => ['Spell', 'Passive', 'Status', 'Interrupt'].includes(entry.category))
      .map((entry) => `${entry.category}\0${normalizeItemName(entry.name)}\0${normalizeItemName(entry.description)}`)
  )
  for (const st of enrichments.statsPatch8AndHonour ?? []) {
    const k = `${st.category}\0${normalizeItemName(st.name)}\0${normalizeItemName(st.description)}`
    if (!existingStatKeys.has(k)) {
      existingStatKeys.add(k)
      entries.push(st)
    }
  }
}

// Merge NEW Game Data categories directly from BG3 game files (Mechanics, Interface, Photo Mode)
for (const filename of ['BG3 Mechanics.json', 'BG3 Interface.json', 'BG3 Photo Mode.json']) {
  const fullPath = path.join(referenceDir, filename)
  if (!fs.existsSync(fullPath)) continue
  const payload = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
  entries.push(...(payload.entries ?? []))
}

// Ensure real in-game Weapons, Armours, and Objects from BG3 game-file dumps that
// weren't already covered by BG3 Items.json are also visible inside the Items tab.
const groupedItemNames = new Set(
  entries
    .filter((entry) => (entry.itemGroups?.length ?? 0) > 0)
    .flatMap((entry) => [normalizeItemName(entry.name), entry.sourceName ? normalizeItemName(entry.sourceName) : ''])
    .filter(Boolean)
)
for (const entry of entries) {
  if (!['Weapon', 'Armour', 'Object'].includes(entry.category)) continue
  if ((entry.itemGroups?.length ?? 0) > 0) continue
  const normName = normalizeItemName(entry.name)
  const ukNormName = normName.replace(/\bgray\b/g, 'grey').replace(/\barmor\b/g, 'armour')
  if (
    !normName ||
    groupedItemNames.has(normName) ||
    groupedItemNames.has(ukNormName) ||
    groupedItemNames.has(`the ${normName}`)
  ) continue
  if (entry.category === 'Weapon') {
    entry.itemGroups = [{ section: 'Equipment types', type: 'Melee weapons', subtype: 'Additional (Game Files)' }]
  } else if (entry.category === 'Armour') {
    entry.itemGroups = [{ section: 'Equipment types', type: 'Armour', subtype: 'Additional (Game Files)' }]
  } else {
    entry.itemGroups = [{ section: 'Miscellaneous', type: 'Other', subtype: 'Additional (Game Files)' }]
  }
  groupedItemNames.add(normName)
}

// Strip runtime-hidden developer note junk (%%% or |...|) and empty-name entries at build time.
const cleanedEntries = entries.filter((entry) => {
  const name = (entry.name ?? '').trim()
  const desc = (entry.description ?? '').trim()
  if (!name) return false
  if (name.startsWith('%%%') || desc.startsWith('%%%')) return false
  if (/\|[^|\n]{1,120}\|/.test(name) || /\|[^|\n]{1,120}\|/.test(desc)) return false
  return true
})

const unique = [
  ...new Map(
    cleanedEntries.map((entry) => [
      `${entry.category}\u0000${entry.name}\u0000${entry.description}`,
      entry
    ])
  ).values()
]
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, `${JSON.stringify(unique)}\n`, 'utf8')
console.log(`Reference index: ${unique.length} entries -> ${path.relative(root, output)}`)
