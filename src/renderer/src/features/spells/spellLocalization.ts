import type { TranslationSessionEntry } from '@/context/TranslationSession'
import type { SpellMetaSummary } from './spellMetadata'

/** Exact BG3 English.xml content UIDs for tooltip UI strings & templates. */
const UI_UIDS: Record<string, string> = {
  Action: 'h420f4742g1f0dg4d44gb326g4a8f7547b7a3',
  'Bonus Action': 'h1920d538g5572g4cf1g9473g213c48de26a6',
  Reaction: 'h43f4dbfeg0d62g49eegbecagad62630e032d',
  Concentration: 'h7e8c24aeg8d1ag401ag9feag4fbb7cbde48d',
  Ritual: 'h5615f8c3gb113g45dagada6gaf1794083c92',
  'Spell Slot': 'h4e0bbc17g498dg4eebgbd9fg439e25625039',
  'Level [1] [2]': 'hd678d4eeg181fg499dg9e81g2146ab24e03a',
  'Class Actions': 'h66448586g6071g4b12g8e48g27cd0d5715ab',
  'Weapon Actions': 'h37cf9a7bge200g4d99g8cf8gaf035b189c60',
  'Channel Oath Charge': 'hf8f63addg6eeeg48e3g9b7fg902ebcca694d',
  'Channel Divinity': 'h2830ddb0g6112g4557gb701gaaa65998837b',
  'Superiority Die': 'h70051973ge89eg4a49g9c8ag324fce806913',
  'Bardic Inspiration': 'h28ba1c30g8b93g49f3g9281g0604329721b4',
  'Rage Charge': 'h9ab8a586ge792g408bg9402g233b81003b14',
  'Wild Shape Charge': 'h45705dcag8d68g4422gbc7bg84c727aaf1b7',
  'STR Save': 'h67f440bfgca03g4c43g990egec5b9bfc3c13',
  'DEX Save': 'h7865432age2d5g4481gb9d5gd99f9468cdbb',
  'CON Save': 'h64a1c287g0939g46a9gbd9cg29d4a369f893',
  'INT Save': 'h353282a7g2947g43c3g95f4g0e786b4a23ec',
  'WIS Save': 'hd144ef6fg3449g4963gb9afg3fbb0ff2c63f',
  'CHA Save': 'ha69b733ag00b9g4ddcga1a0gb1c058b8e3a9',
  'Ranged Spell Attack': 'h8b85b657g17fbg41fdg9b25g44d2d80d1700',
  'Melee Spell Attack': 'h90fc0185g8ca4g44b6g9b40gc296ca61777c',
  Melee: 'hde2dafecgf6f5g489ag9baeg23d0610570f5',
  '[1] turn': 'h10fa4ad9ga019g4a5dg96edg94a25156b950',
  '[1] turns': 'h6e1e86b5g98f8g42c8ga383gf770838ca349',
  'Abjuration Cantrip': 'h84d192f5g6473g4932gb6a8g1387eae58320',
  'Conjuration Cantrip': 'he52cfcbag8a50g453agb4c8g2fac2ff17c10',
  'Divination Cantrip': 'h39ad0edbg77d3g4021g9e2eg191042e6d467',
  'Enchantment Cantrip': 'h79636df9g296cg4bfdga59cgb7db7d3419ab',
  'Evocation Cantrip': 'h42bcd6b2g9deag452cgb9adg4ce569758b0f',
  'Illusion Cantrip': 'h6b2a69f0g57e8g45c0gb271gbd317790bc8f',
  'Necromancy Cantrip': 'h1431ea5eg3cd6g464dga8c6gfd9653e48f7e',
  'Transmutation Cantrip': 'h2e7f0955g4be5g4a21g8f1cg221d590807d4',
  'Level [1] Abjuration Spell': 'h3d4828d5gd55ag409dgae7dg3bd8a511ab88',
  'Level [1] Conjuration Spell': 'ha6d3a561g6626g44fegbbd4g77ad67a79367',
  'Level [1] Divination Spell': 'h4059b271gffb3g401dga73ag759f7727aa35',
  'Level [1] Enchantment Spell': 'h53d95750g137ag47f1ga9f4g80a302360a96',
  'Level [1] Evocation Spell': 'h3fe64b3dgfa67g41acg8626g616f6431c50e',
  'Level [1] Illusion Spell': 'h777f9097ge5e2g4741g8b78gde7559263ce5',
  'Level [1] Necromancy Spell': 'h3818a08fg8f0fg47d1gaadegffd9ad47278e',
  'Level [1] Transmutation Spell': 'had85051cg9819g432ag8014gcd586df07944',
  Acid: 'h56c56f38g0456g4531gb95dg67fb3e88f107',
  Bludgeoning: 'h07a51f3dgc8ecg4d95g807fg27d92fbaf15c',
  Cold: 'h04def29eg5741g4282ga637ge31d55bc542f',
  Fire: 'h4dc16cf9g5ab0g44a5g95b4gb41bda9105be',
  Force: 'h1e927ef5g95e7g4c38g8534g39dcb3d42691',
  Healing: 'h2f4ba7deg0605g4cedg8e50ge4c0851c69f0_16',
  Lightning: 'h647de1eege687g4fe6g83dbg732e1c6e117b',
  Necrotic: 'h09c7f407gd08fg4e4fgb21ag0863096d70eb',
  Piercing: 'h2173a7c3g3e9ag45e4g9059g63ee74145fcb',
  Poison: 'h3023a555g9355g4982gb857g036adcc93e96',
  Psychic: 'hc3cd9b4eg4ea4g4438gbfbbg493c0abb6dd7_10',
  Radiant: 'h97e5a269gf0ecg4481g9ccbge4a60aadfcaa',
  Slashing: 'h16a3bf2egf261g4952g8df2ga6c302681bdd',
  Thunder: 'h24650d5cgd8afg46e7ga817g87a20ae8da3d'
}

export type SessionLookup = (
  uid: string | undefined,
  englishSource: string
) => TranslationSessionEntry | undefined

function tr(lookup: SessionLookup, english: string): string {
  const uid = UI_UIDS[english]
  const found = lookup(uid, english)
  const target = found?.target?.trim()
  return target || english
}

export function localizeSpellSubtitle(
  lookup: SessionLookup,
  school: string | undefined,
  level: string | undefined,
  kind: 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition',
  fallback: string
): string {
  if (kind === 'action') return tr(lookup, 'Class Actions')
  if (kind === 'bonus') return tr(lookup, 'Bonus Action')
  if (kind === 'condition') return tr(lookup, 'Condition')
  if ((kind === 'spell' || kind === 'ritual') && school) {
    if (level === '0') {
      return tr(lookup, `${school} Cantrip`)
    }
    if (level) {
      const tpl = tr(lookup, `Level [1] ${school} Spell`)
      return tpl.replace(/\[1\]/g, level)
    }
  }
  return fallback
}

export function localizeSpellCost(lookup: SessionLookup, label: string): string {
  const slotMatch = /^Level (\d+) Spell Slot$/i.exec(label)
  if (slotMatch) {
    const level = slotMatch[1]
    const slotWord = tr(lookup, 'Spell Slot')
    const tpl = tr(lookup, 'Level [1] [2]')
    if (tpl.includes('[1]') && tpl.includes('[2]')) {
      return tpl.replace(/\[1\]/g, level).replace(/\[2\]/g, slotWord)
    }
    return `${slotWord} ${level}`
  }
  return tr(lookup, label)
}

export function localizeSpellDamage(lookup: SessionLookup, damage: string | undefined): string | undefined {
  if (!damage) return undefined
  return damage.replace(
    /\b(Acid|Bludgeoning|Cold|Fire|Force|Healing|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\b/g,
    (word) => tr(lookup, word)
  )
}

export function localizeTurns(lookup: SessionLookup, turns: number): string {
  const key = turns === 1 ? '[1] turn' : '[1] turns'
  const tpl = tr(lookup, key)
  return tpl.includes('[1]') ? tpl.replace(/\[1\]/g, String(turns)) : `${turns} ${tpl}`
}

export function localizeRange(lookup: SessionLookup, range: string | undefined): string | undefined {
  if (!range) return undefined
  if (/^\d+(?:\.\d+)?m$/i.test(range.trim())) return range
  return tr(lookup, range)
}

export function localizeAttackSave(
  lookup: SessionLookup,
  attackSave: string | undefined
): string | undefined {
  if (!attackSave) return undefined
  return tr(lookup, attackSave)
}

export function localizeSpellMeta(
  lookup: SessionLookup,
  meta: SpellMetaSummary,
  level: string | undefined,
  kind: 'spell' | 'action' | 'bonus' | 'ritual' | 'monster' | 'condition'
): SpellMetaSummary {
  return {
    ...meta,
    subtitle: localizeSpellSubtitle(lookup, meta.school ?? undefined, level, kind, meta.subtitle),
    costs: meta.costs.map((cost) => ({
      ...cost,
      label: localizeSpellCost(lookup, cost.label)
    }))
  }
}
