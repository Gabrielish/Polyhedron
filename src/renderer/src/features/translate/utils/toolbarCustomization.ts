import { useEffect, useState } from 'react'

export const TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT = 'polyhedron:translate-toolbar-customization-changed'
const STORAGE_KEY = 'polyhedron:translate-toolbar-customization:v1'

export const SEARCH_TOOLBAR_ITEMS = [
  { id: 'match', label: 'Exact / unordered match' },
  { id: 'starts-ends', label: 'Starts / ends with' },
  { id: 'repeat', label: 'Repeated strings' },
  { id: 'length', label: 'String length' },
  { id: 'edge-spaces', label: 'Edge spaces' },
  { id: 'content-id', label: 'Content ID' },
  { id: 'context-tags', label: 'Context tags' },
  { id: 'highlight', label: 'Match highlighting' },
  { id: 'suggestions', label: 'Translation suggestions' },
  { id: 'replace', label: 'Find and replace' }
] as const

export const ROW_TOOLBAR_ITEMS = [
  { id: 'reveal-in-translate', label: 'Open in Translate' },
  { id: 'gender-default', label: 'Default variant' },
  { id: 'gender-female', label: 'Female variant' },
  { id: 'gender-neutral', label: 'Neutral variant' },
  { id: 'ai', label: 'Translate with AI' },
  { id: 'similarity', label: 'Similarity examples' },
  { id: 'history', label: 'Translation history' },
  { id: 'apply-tag', label: 'Apply source tag' },
  { id: 'review-note', label: 'Review note' },
  { id: 'notes', label: 'Notes' },
  { id: 'status-untranslated', label: 'Untranslated status' },
  { id: 'status-not-verified', label: 'Not verified status' },
  { id: 'status-needs-review', label: 'Needs review status' },
  { id: 'status-verified', label: 'Verified status' }
] as const

export const NAV_BAR_ITEMS = [
  { id: 'translate', label: 'Translate', to: '/translate', labelKey: 'translate' },
  { id: 'consistency', label: 'Consistency', to: '/consistency', labelKey: 'consistency' },
  { id: 'dialogues', label: 'Dialogue Nodes', to: '/dialogues', labelKey: 'dialogues' },
  { id: 'game-data', label: 'Game Data', to: '/game-data', labelKey: 'gameData' },
  { id: 'spells', label: 'Spells', to: '/spells', labelKey: 'spells' }
] as const

export type SearchToolbarItemId = (typeof SEARCH_TOOLBAR_ITEMS)[number]['id']
export type RowToolbarItemId = (typeof ROW_TOOLBAR_ITEMS)[number]['id']
export type NavBarItemId = (typeof NAV_BAR_ITEMS)[number]['id']

export interface ToolbarListPreference<Id extends string> {
  order: Id[]
  hidden: Id[]
}

export interface TranslateToolbarCustomization {
  search: ToolbarListPreference<SearchToolbarItemId>
  row: ToolbarListPreference<RowToolbarItemId>
  nav: ToolbarListPreference<NavBarItemId>
  floatingOuterBorder: boolean
  floatingLiquidGlass: boolean
}

export const DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION: TranslateToolbarCustomization = {
  search: { order: SEARCH_TOOLBAR_ITEMS.map((item) => item.id), hidden: [] },
  row: {
    order: [
      'reveal-in-translate',
      'ai',
      'similarity',
      'history',
      'apply-tag',
      'review-note',
      'notes',
      'gender-default',
      'gender-female',
      'gender-neutral',
      'status-untranslated',
      'status-not-verified',
      'status-needs-review',
      'status-verified'
    ],
    hidden: []
  },
  nav: {
    order: NAV_BAR_ITEMS.map((item) => item.id),
    hidden: []
  },
  floatingOuterBorder: true,
  floatingLiquidGlass: true
}

export function applyFloatingOuterBorder(enabled: boolean): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.floatingOuterBorder = enabled ? 'on' : 'off'
}

export function applyFloatingLiquidGlass(enabled: boolean): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.floatingLiquidGlass = enabled ? 'on' : 'off'
}

export function useTranslateToolbarCustomization(): TranslateToolbarCustomization {
  const [customization, setCustomization] = useState(readTranslateToolbarCustomization)
  useEffect(() => {
    applyFloatingOuterBorder(customization.floatingOuterBorder)
    applyFloatingLiquidGlass(customization.floatingLiquidGlass)
  }, [customization.floatingOuterBorder, customization.floatingLiquidGlass])
  useEffect(
    () =>
      subscribeToTranslateToolbarCustomization(() => {
        const next = readTranslateToolbarCustomization()
        applyFloatingOuterBorder(next.floatingOuterBorder)
        applyFloatingLiquidGlass(next.floatingLiquidGlass)
        setCustomization(next)
      }),
    []
  )
  return customization
}

function normalizeList<Id extends string>(
  value: unknown,
  allowed: readonly Id[],
  fallback: ToolbarListPreference<Id>,
  requireAtLeastOneVisible = false
): ToolbarListPreference<Id> {
  const record =
    value && typeof value === 'object' ? (value as Partial<ToolbarListPreference<Id>>) : {}
  const legacyExpansions: Record<string, string[]> = {
    gender: ['gender-default', 'gender-female', 'gender-neutral'],
    'review-statuses': [
      'status-untranslated',
      'status-not-verified',
      'status-needs-review',
      'status-verified'
    ]
  }
  const rawOrder = Array.isArray(record.order)
    ? record.order.flatMap((id) => legacyExpansions[String(id)] ?? [String(id)])
    : []
  const order = rawOrder.filter(
    (id, index, list): id is Id =>
      allowed.includes(id as Id) && list.indexOf(id) === index
  )
  if (allowed.includes('reveal-in-translate' as Id) && !rawOrder.includes('reveal-in-translate')) {
    order.unshift('reveal-in-translate' as Id)
  }
  if (allowed.includes('notes' as Id) && !rawOrder.includes('notes')) {
    const noteIndex = order.indexOf('notes' as Id)
    const reviewIndex = order.indexOf('review-note' as Id)
    if (noteIndex >= 0 && reviewIndex >= 0) {
      order.splice(noteIndex, 1)
      order.splice(reviewIndex + 1, 0, 'notes' as Id)
    }
  }
  const fullOrder = [...order, ...fallback.order.filter((id) => !order.includes(id))]
  const hidden = Array.isArray(record.hidden)
    ? [...new Set(record.hidden.filter((id): id is Id => allowed.includes(id as Id)))]
    : []
  if (requireAtLeastOneVisible && hidden.length >= fullOrder.length && fullOrder.length > 0) {
    const first = fullOrder[0]
    const idx = hidden.indexOf(first)
    if (idx >= 0) hidden.splice(idx, 1)
  }
  return {
    order: fullOrder,
    hidden
  }
}

export function readTranslateToolbarCustomization(): TranslateToolbarCustomization {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : null
    const value =
      parsed && typeof parsed === 'object'
        ? (parsed as Partial<TranslateToolbarCustomization>)
        : {}
    const floatingOuterBorder =
      typeof value.floatingOuterBorder === 'boolean'
        ? value.floatingOuterBorder
        : DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.floatingOuterBorder
    const floatingLiquidGlass =
      typeof value.floatingLiquidGlass === 'boolean'
        ? value.floatingLiquidGlass
        : DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.floatingLiquidGlass
    applyFloatingOuterBorder(floatingOuterBorder)
    applyFloatingLiquidGlass(floatingLiquidGlass)
    return {
      search: normalizeList(
        value.search,
        SEARCH_TOOLBAR_ITEMS.map((item) => item.id),
        DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.search
      ),
      row: normalizeList(
        value.row,
        ROW_TOOLBAR_ITEMS.map((item) => item.id),
        DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.row
      ),
      nav: normalizeList(
        value.nav,
        NAV_BAR_ITEMS.map((item) => item.id),
        DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.nav,
        true
      ),
      floatingOuterBorder,
      floatingLiquidGlass
    }
  } catch {
    applyFloatingOuterBorder(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.floatingOuterBorder)
    applyFloatingLiquidGlass(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.floatingLiquidGlass)
    return DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION
  }
}

export function saveTranslateToolbarCustomization(value: TranslateToolbarCustomization): void {
  try {
    applyFloatingOuterBorder(value.floatingOuterBorder)
    applyFloatingLiquidGlass(value.floatingLiquidGlass)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    window.dispatchEvent(new Event(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT))
  } catch {
    // Keep the UI usable if local storage is unavailable.
  }
}

export function subscribeToTranslateToolbarCustomization(listener: () => void): () => void {
  window.addEventListener(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
