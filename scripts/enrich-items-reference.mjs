import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const api = 'https://bg3.wiki/w/api.php'
const headers = { 'user-agent': 'Polyhedron reference index (BG3 Wiki item enrichment)' }

function decodeHtml(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#0*39;|&#x0*27;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
}

function normalizeLocaKey(value) {
  return decodeHtml(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u202F|\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase()
}

function normalizeAlnum(value) {
  return normalizeLocaKey(value).replace(/[^a-z0-9]+/g, ' ').trim()
}

function readEnglishLocalization() {
  const locaPath = path.join(
    root,
    'resources/localization-template/Localization/English/english.loca'
  )
  const buffer = fs.readFileSync(locaPath)
  const count = buffer.readUInt32LE(4)
  const textOffset = buffer.readUInt32LE(8)
  const entrySize = 70
  if (buffer.readUInt32LE(0) !== 0x41434f4c || textOffset !== 12 + count * entrySize) {
    throw new Error(`Invalid English localization file: ${locaPath}`)
  }
  const byKey = new Map()
  const byAlnum = new Map()
  const byPrefix20 = new Map()
  const bySuffix20 = new Map()
  let cursor = textOffset
  for (let index = 0; index < count; index += 1) {
    const rowOffset = 12 + index * entrySize
    const length = buffer.readUInt32LE(rowOffset + 66)
    if (length === 0 || cursor + length > buffer.length) break
    const rawText = buffer.subarray(cursor, cursor + length)
    cursor += length
    const nul = rawText.indexOf(0)
    const text = rawText.subarray(0, nul >= 0 ? nul : rawText.length).toString('utf8')
    const key = normalizeLocaKey(text)
    if (!key) continue
    if (!byKey.has(key)) byKey.set(key, text)
    const alnum = normalizeAlnum(text)
    if (alnum && !byAlnum.has(alnum)) byAlnum.set(alnum, text)
    if (alnum.length >= 24) {
      const p20 = alnum.slice(0, 20)
      const listP = byPrefix20.get(p20)
      if (listP) listP.push([alnum, text])
      else byPrefix20.set(p20, [[alnum, text]])
      const s20 = alnum.slice(-20)
      const listS = bySuffix20.get(s20)
      if (listS) listS.push([alnum, text])
      else bySuffix20.set(s20, [[alnum, text]])
    }
  }
  return { byKey, byAlnum, byPrefix20, bySuffix20 }
}

function editDistanceWithin(left, right, limit) {
  if (Math.abs(left.length - right.length) > limit) return limit + 1
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i)
  for (let row = 1; row <= left.length; row += 1) {
    const current = new Array(right.length + 1)
    current[0] = row
    let rowMin = current[0]
    for (let col = 1; col <= right.length; col += 1) {
      current[col] = Math.min(
        previous[col] + 1,
        current[col - 1] + 1,
        previous[col - 1] + (left[row - 1] === right[col - 1] ? 0 : 1)
      )
      if (current[col] < rowMin) rowMin = current[col]
    }
    if (rowMin > limit) return limit + 1
    previous = current
  }
  return previous[right.length]
}

function findLocalized(value, loca, allowFuzzy = true) {
  if (!value || !value.trim()) return undefined
  const key = normalizeLocaKey(value)
  if (!key) return undefined
  const exact = loca.byKey.get(key)
  if (exact) return exact
  const alnum = normalizeAlnum(value)
  if (!alnum) return undefined
  const exactAlnum = loca.byAlnum.get(alnum)
  if (exactAlnum) return exactAlnum
  if (!allowFuzzy || alnum.length < 28) return undefined

  const maxRatio = alnum.length >= 120 ? 0.05 : 0.03
  const limit = Math.min(40, Math.max(2, Math.floor(alnum.length * maxRatio)))
  const pool = new Map()
  for (const [cand, text] of loca.byPrefix20.get(alnum.slice(0, 20)) ?? []) {
    if (Math.abs(cand.length - alnum.length) <= limit) pool.set(cand, text)
  }
  for (const [cand, text] of loca.bySuffix20.get(alnum.slice(-20)) ?? []) {
    if (Math.abs(cand.length - alnum.length) <= limit) pool.set(cand, text)
  }
  if (!pool.size) return undefined

  let bestText = undefined
  let bestDist = limit + 1
  let tie = false
  for (const [cand, text] of pool) {
    const dist = editDistanceWithin(alnum, cand, Math.min(limit, bestDist))
    if (dist < bestDist) {
      bestDist = dist
      bestText = text
      tie = false
    } else if (dist === bestDist && text !== bestText) {
      tie = true
    }
  }
  return !tie && bestDist <= limit ? bestText : undefined
}

function cleanWikitext(raw) {
  if (!raw) return ''
  let text = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
  // Unwrap nested wiki templates iteratively (3 passes)
  for (let pass = 0; pass < 3; pass += 1) {
    text = text
      .replace(
        /\{\{(?:FRWiki|FRWikiLink|BGWiki|BGWikiLink|WikiLink|SmRarityItem|RarityItem|SAI|CharLink|Quest|Location|Spell|Condition|Pass|Icon|Lg|ItemLink|Common|Uncommon|Rare|VeryRare|Legendary|Story|story|common|uncommon|rare|very rare|legendary)\|([^|{}]+)(?:\|([^|{}]+))?(?:\|[^{}]*)?\}\}/gi,
        (_m, first, second) => {
          // For templates like {{CharLink|Ketheric Thorm|Ketheric}} or {{BGWiki|Baldur's Gate|Outer City}}
          if (second && !/=/.test(second) && !/^(w|icon|size|alt|nolink|\d+)$/i.test(second.trim())) {
            return second
          }
          return first
        }
      )
      .replace(/\{\{(?:Quote|Blockquote)\|([^|{}]+)(?:\|[^{}]*)?\}\}/gi, '$1')
      .replace(/\{\{nowrap\|([^{}]+)\}\}/gi, '$1')
      .replace(/\{\{sic(?:\|[^{}]*)?\}\}/gi, '')
      .replace(/\{\{coords?[^{}]*\}\}/gi, '')
      .replace(/\{\{[^{}]*\}\}/g, '')
  }
  return decodeHtml(
    text
      .replace(/\[\[(?:File|Image):[^\]]+\]\]/gi, '')
      .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/'''([^']+)'''/g, '$1')
      .replace(/''([^']+)''/g, '$1')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(?:p|div|span|small|big|center|blockquote|i|b|em|strong|u|s|sub|sup)\b[^>]*>/gi, ' ')
      .replace(/<[^>]*>/g, '')
  ).trim()
}

function extractTemplateParam(wikitext, paramName) {
  // Parse top-level template parameter respecting nested {{...}} and [[...]]
  const startRegex = new RegExp(`\\|\\s*${paramName}\\s*=`, 'i')
  const match = startRegex.exec(wikitext)
  if (!match) return ''
  let i = match.index + match[0].length
  let braceDepth = 0
  let bracketDepth = 0
  const start = i
  while (i < wikitext.length) {
    const two = wikitext.slice(i, i + 2)
    if (two === '{{') {
      braceDepth += 1
      i += 2
      continue
    }
    if (two === '}}') {
      if (braceDepth === 0) break
      braceDepth -= 1
      i += 2
      continue
    }
    if (two === '[[') {
      bracketDepth += 1
      i += 2
      continue
    }
    if (two === ']]') {
      if (bracketDepth > 0) bracketDepth -= 1
      i += 2
      continue
    }
    if (braceDepth === 0 && bracketDepth === 0 && wikitext[i] === '|') {
      // Check if this pipe starts the next template parameter (preceded by newline + optional spaces)
      const before = wikitext.slice(Math.max(start, i - 30), i)
      if (/\n[ \t]*$/.test(before)) break
    }
    i += 1
  }
  return wikitext.slice(start, i).trim()
}

function isItemWikitext(wikitext) {
  return /\{\{\s*(?:MiscItemPage|ItemPage|WeaponPage|ArmourPage|ArmorPage|EquipmentPage|ConsumablePage|BookPage|ClothingPage|ScrollPage|ContainerPage|ArrowPage|AlchemyPage|GrenadePage|PotionPage|CoatingPage|ElixirPage|DyePage|FoodPage|InstrumentPage|ShieldPage|RingPage|AmuletPage|CloakPage|FootwearPage|HandwearPage|HeadwearPage|UnderwearPage|Infobox\s*item)\b/i.test(
    wikitext
  )
}

function extractTitleCandidates(item, wikitext) {
  const candidates = []
  const push = (v) => {
    const clean = (v || '').trim()
    if (clean && !candidates.includes(clean)) candidates.push(clean)
  }
  push(item.name)
  // Strip trailing parenthetical disambiguation e.g. "Cage Key (Gribbo)" -> "Cage Key"
  const stripped = item.name.replace(/\s*\([^)]+\)\s*$/, '').trim()
  if (stripped && stripped !== item.name) push(stripped)
  // Wikitext explicit name parameter
  const paramName = cleanWikitext(extractTemplateParam(wikitext, 'name'))
  if (paramName) push(paramName)
  // First bolded item name in description e.g. '''Gold Bar''' or {{story|Letter to Kagha}}
  const descRaw = extractTemplateParam(wikitext, 'description')
  const boldMatch = descRaw.match(/'''([^']{2,100})'''/)?.[1]
  if (boldMatch) push(cleanWikitext(boldMatch))
  const rarityMatch = descRaw.match(
    /\{\{(?:common|uncommon|rare|very\s*rare|legendary|story)\|([^|{}]{2,100})/i
  )?.[1]
  if (rarityMatch) push(cleanWikitext(rarityMatch))
  return candidates
}

function extractQuoteCandidates(wikitext) {
  const out = []
  for (const param of ['quote', 'quote2', 'ingame description', 'tooltip']) {
    const raw = extractTemplateParam(wikitext, param)
    if (raw) {
      const cleaned = cleanWikitext(raw)
      if (cleaned) out.push(cleaned)
    }
  }
  return out
}

function extractBookContentTexts(wikitext, loca) {
  let rawBookText = extractTemplateParam(wikitext, 'book text')
  if (!rawBookText) {
    // Some note/letter pages place the text under a == Text == section with a blockquote or {{Quote}}
    const textSec = wikitext.match(/==\s*(?:Text|Book text|Contents?)\s*==([\s\S]*?)(?=\n==[^=]|$)/i)?.[1]
    if (textSec) {
      const quoteBlock =
        textSec.match(/\{\{(?:Quote|Blockquote)\|([\s\S]*?)\}\}/i)?.[1] ??
        textSec.match(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/i)?.[1]
      if (quoteBlock) rawBookText = quoteBlock
    }
  }
  if (!rawBookText) return []

  const cleanedWhole = cleanWikitext(rawBookText)
  if (!cleanedWhole) return []

  // Strategy 1: Try matching the whole readable text as a single BG3 localization entry
  const wholeMatch = findLocalized(cleanedWhole, loca, true)
  if (wholeMatch) return [wholeMatch]

  // Strategy 2: Split on page separators (----), headings, or multi-variant Epilogue notes (:''If ...'':)
  const pages = rawBookText
    .split(/\n\s*(?:----+|={3,}.*?={3,}|:?''If\b[^\n]*:|:\*\*[^\n]*:)\s*\n?/i)
    .map((chunk) => cleanWikitext(chunk))
    .filter((chunk) => chunk.length >= 12)
  if (pages.length > 1) {
    const matchedPages = pages
      .map((chunk) => findLocalized(chunk, loca, true))
      .filter((text) => typeof text === 'string')
    if (matchedPages.length > 0) return [...new Set(matchedPages)]
  }

  // Strategy 3: Split on blank lines into paragraphs and match each paragraph
  const paragraphs = cleanedWhole
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 6)
  const matchedParagraphs = paragraphs
    .map((p) => findLocalized(p, loca, true))
    .filter((text) => typeof text === 'string')
  if (matchedParagraphs.length > 0) return [...new Set(matchedParagraphs)]

  // Strategy 4: Try combining consecutive paragraphs (e.g., if wiki added an extra header line before the real note text)
  if (paragraphs.length >= 2) {
    for (let start = 1; start < Math.min(3, paragraphs.length); start += 1) {
      const tail = paragraphs.slice(start).join(' ')
      const match = findLocalized(tail, loca, true)
      if (match) return [match]
    }
    for (let end = paragraphs.length - 1; end >= Math.max(1, paragraphs.length - 2); end -= 1) {
      const head = paragraphs.slice(0, end).join(' ')
      const match = findLocalized(head, loca, true)
      if (match) return [match]
    }
  }

  return []
}

async function fetchRevisionsBatch(titles) {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    redirects: '1',
    titles: titles.join('|'),
    format: 'json'
  })
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`${api}?${params}`, { headers })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    } catch (err) {
      if (attempt === 2) throw err
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
    }
  }
  return {}
}

async function run() {
  const loca = readEnglishLocalization()
  console.log(`Loaded english.loca: ${loca.byKey.size} unique texts`)

  const itemsPath = path.join(root, 'resources/reference/BG3 Items.json')
  const data = JSON.parse(fs.readFileSync(itemsPath, 'utf8'))
  const items = data.entries

  // Fetch wikitext for all items in batches of 50 with 6 parallel workers
  const wikitextByTitle = new Map()
  const resolvedTitleByQuery = new Map()
  const allTitles = [...new Set(items.map((item) => item.wikiTitle || item.name))]
  console.log(`Fetching wikitext revisions for ${allTitles.length} unique wiki titles...`)

  let cursor = 0
  let completed = 0
  async function worker() {
    while (cursor < allTitles.length) {
      const start = cursor
      cursor += 50
      const batch = allTitles.slice(start, start + 50)
      const result = await fetchRevisionsBatch(batch)
      const normalizedMap = new Map()
      for (const n of result.query?.normalized ?? []) normalizedMap.set(n.from, n.to)
      const redirectMap = new Map()
      for (const r of result.query?.redirects ?? []) redirectMap.set(r.from, r.to)
      for (const qTitle of batch) {
        let t = normalizedMap.get(qTitle) ?? qTitle
        t = redirectMap.get(t) ?? t
        resolvedTitleByQuery.set(qTitle, t)
      }
      for (const page of Object.values(result.query?.pages ?? {})) {
        const wt = page.revisions?.[0]?.slots?.main?.['*']
        if (typeof wt === 'string' && wt.length > 0) {
          wikitextByTitle.set(page.title, wt)
        }
      }
      completed += batch.length
      if (completed % 500 === 0 || completed >= allTitles.length) {
        console.log(`  fetched ${Math.min(completed, allTitles.length)} / ${allTitles.length}`)
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))

  let removedNonItems = 0
  let linkedTitles = 0
  let linkedDescriptions = 0
  let linkedContents = 0
  const keptItems = []

  // Also load Books.json so we never drop an item that's a real Book
  const booksData = JSON.parse(fs.readFileSync(path.join(root, 'resources/reference/BG3 Books.json'), 'utf8'))
  const bookNames = new Set(booksData.entries.map((b) => normalizeLocaKey(b.name)))

  for (const item of items) {
    const queryTitle = item.wikiTitle || item.name
    const resolvedTitle = resolvedTitleByQuery.get(queryTitle) ?? queryTitle
    const wt = wikitextByTitle.get(resolvedTitle) ?? wikitextByTitle.get(queryTitle) ?? ''

    // Remove scraped non-item wiki guide/navigation/deity/class pages (e.g. Gameplay mechanics, Rogue, Lathander, Difficult Terrain)
    const hasExistingLocaTitle = Boolean(findLocalized(item.name, loca, false))
    const isBook = bookNames.has(normalizeLocaKey(item.name))
    const hasItemFields = /\|\s*(?:uid|uuid|book text|rarity|weight kg|price|stats)\s*=/i.test(wt)
    if (wt && !isItemWikitext(wt) && !hasItemFields && !isBook) {
      removedNonItems += 1
      continue
    }

    // 1. Link missing Title via sourceName if item.name doesn't directly match english.loca
    if (!hasExistingLocaTitle) {
      const titleCandidates = extractTitleCandidates(item, wt)
      let matchedTitle = undefined
      for (const cand of titleCandidates) {
        matchedTitle = findLocalized(cand, loca, false)
        if (matchedTitle) break
      }
      if (matchedTitle) {
        item.sourceName = matchedTitle
        linkedTitles += 1
      }
    } else if (item.sourceName) {
      delete item.sourceName
    }

    // 2. Link missing or unmatched Description from wikitext | quote =
    const hasValidDesc = Boolean(item.description?.trim() && findLocalized(item.description, loca, false))
    if (!hasValidDesc && wt) {
      const quoteCandidates = extractQuoteCandidates(wt)
      for (const cand of quoteCandidates) {
        const matched = findLocalized(cand, loca, true)
        if (matched) {
          item.description = matched
          linkedDescriptions += 1
          break
        }
      }
    }

    // 3. Link readable body text (| book text =) for Notes, Story Items, Books, or any readable item!
    if (wt && (!Array.isArray(item.content) || item.content.length === 0)) {
      const contents = extractBookContentTexts(wt, loca)
      if (contents.length > 0) {
        item.content = contents
        linkedContents += 1
      }
    }

    keptItems.push(item)
  }

  data.entries = keptItems
  fs.writeFileSync(itemsPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  console.log('\n=== Enrichment Summary ===')
  console.log(`Removed non-item wiki pages: ${removedNonItems}`)
  console.log(`Newly linked Titles (sourceName): ${linkedTitles}`)
  console.log(`Newly linked Descriptions: ${linkedDescriptions}`)
  console.log(`Newly linked Readable Contents (Notes/Story/Books): ${linkedContents}`)
  console.log(`Total items saved: ${keptItems.length}`)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
