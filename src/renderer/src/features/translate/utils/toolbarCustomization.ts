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
  { id: 'highlight', label: 'Match highlighting' },
  { id: 'suggestions', label: 'Translation suggestions' },
  { id: 'replace', label: 'Find and replace' }
] as const

export const ROW_TOOLBAR_ITEMS = [
  { id: 'reveal-in-translate', label: 'Reveal in Translate (Game Data only)' },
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

export type SearchToolbarItemId = typeof SEARCH_TOOLBAR_ITEMS[number]['id']
export type RowToolbarItemId = typeof ROW_TOOLBAR_ITEMS[number]['id']

export interface ToolbarListPreference<Id extends string> {
  order: Id[]
  hidden: Id[]
}

export interface TranslateToolbarCustomization {
  search: ToolbarListPreference<SearchToolbarItemId>
  row: ToolbarListPreference<RowToolbarItemId>
}

export const DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION: TranslateToolbarCustomization = {
  search: { order: SEARCH_TOOLBAR_ITEMS.map(item => item.id), hidden: [] },
  row: {
    order: [
      'reveal-in-translate', 'ai', 'similarity', 'history', 'apply-tag', 'review-note', 'notes',
      'gender-default', 'gender-female', 'gender-neutral',
      'status-untranslated', 'status-not-verified', 'status-needs-review', 'status-verified'
    ],
    hidden: []
  }
}

export function useTranslateToolbarCustomization(): TranslateToolbarCustomization {
  const [customization, setCustomization] = useState(readTranslateToolbarCustomization)
  useEffect(() => subscribeToTranslateToolbarCustomization(() => {
    setCustomization(readTranslateToolbarCustomization())
  }), [])
  return customization
}

function normalizeList<Id extends string>(
  value: unknown,
  allowed: readonly Id[],
  fallback: ToolbarListPreference<Id>
): ToolbarListPreference<Id> {
  const record = value && typeof value === 'object' ? value as Partial<ToolbarListPreference<Id>> : {}
  const legacyExpansions: Record<string, string[]> = {
    gender: ['gender-default', 'gender-female', 'gender-neutral'],
    'review-statuses': ['status-untranslated', 'status-not-verified', 'status-needs-review', 'status-verified']
  }
  const rawOrder = Array.isArray(record.order)
    ? record.order.flatMap(id => legacyExpansions[String(id)] ?? [String(id)])
    : []
  const order = rawOrder
      .filter((id, index, list): id is Id =>
      allowed.includes(id as Id) && list.indexOf(id) === index
    )
  if (allowed.includes('reveal-in-translate' as Id) && !rawOrder.includes('reveal-in-translate')) {
    order.unshift('reveal-in-translate' as Id)
  }
  if (!rawOrder.includes('notes')) {
    const noteIndex = order.indexOf('notes' as Id)
    const reviewIndex = order.indexOf('review-note' as Id)
    if (noteIndex >= 0 && reviewIndex >= 0) {
      order.splice(noteIndex, 1)
      order.splice(reviewIndex + 1, 0, 'notes' as Id)
    }
  }
  const hidden = Array.isArray(record.hidden)
    ? [...new Set(record.hidden.filter((id): id is Id => allowed.includes(id as Id)))]
    : []
  return {
    order: [...order, ...fallback.order.filter(id => !order.includes(id))],
    hidden
  }
}

export function readTranslateToolbarCustomization(): TranslateToolbarCustomization {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : null
    const value = parsed && typeof parsed === 'object'
      ? parsed as Partial<TranslateToolbarCustomization>
      : {}
    return {
      search: normalizeList(
        value.search,
        SEARCH_TOOLBAR_ITEMS.map(item => item.id),
        DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.search
      ),
      row: normalizeList(
        value.row,
        ROW_TOOLBAR_ITEMS.map(item => item.id),
        DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION.row
      )
    }
  } catch {
    return DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION
  }
}

export function saveTranslateToolbarCustomization(value: TranslateToolbarCustomization): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    window.dispatchEvent(new Event(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT))
  } catch {
    // Keep the UI usable if local storage is unavailable.
  }
}

export function subscribeToTranslateToolbarCustomization(
  listener: () => void
): () => void {
  window.addEventListener(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(TRANSLATE_TOOLBAR_CUSTOMIZATION_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
