export interface UserNote {
  id: string
  text: string
  done?: boolean
}

const NOTES_STORAGE_PREFIX = 'polyhedron.notes:v1:'
export const NOTES_CHANGED_EVENT = 'polyhedron:notes-changed'
export type NotesChangedDetail = { key: string; source: 'local' | 'cloud' }
export interface NotesCloudScopeAlias {
  legacyScope: string
  stableScope: string
  entryKeys: string[]
}

export function getNotesStorageKey(scope: string, entryKey: string): string {
  return `${NOTES_STORAGE_PREFIX}${encodeURIComponent(scope)}:${encodeURIComponent(entryKey)}`
}

export function getNotedEntryKeys(scopes: string[]): Set<string> {
  const result = new Set<string>()
  const scopeSet = new Set(scopes.filter(Boolean))
  if (scopeSet.size === 0) return result
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(NOTES_STORAGE_PREFIX)) continue
      const remainder = key.slice(NOTES_STORAGE_PREFIX.length)
      const separator = remainder.lastIndexOf(':')
      if (separator < 0) continue
      const scope = decodeURIComponent(remainder.slice(0, separator))
      if (!scopeSet.has(scope)) continue
      if (readNotes(key).length === 0) continue
      result.add(decodeURIComponent(remainder.slice(separator + 1)))
    }
  } catch {
    // Ignore storage access errors
  }
  return result
}

export function readNotes(key: string): UserNote[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((note): note is UserNote =>
        Boolean(note && typeof note.id === 'string' && typeof note.text === 'string' && note.text.trim())
      )
      .map((note) => (note.done ? { id: note.id, text: note.text, done: true } : { id: note.id, text: note.text }))
  } catch {
    return []
  }
}

export function writeNotes(key: string, notes: UserNote[], source: NotesChangedDetail['source'] = 'local'): void {
  try {
    // Keep an empty array as a deletion marker so Drive uploads can propagate
    // note removals instead of restoring them from another computer.
    window.localStorage.setItem(key, JSON.stringify(notes))
    window.dispatchEvent(new CustomEvent<NotesChangedDetail>(NOTES_CHANGED_EVENT, { detail: { key, source } }))
  } catch {
    // Notes remain available in the current component state if storage is unavailable.
  }
}

export function exportNotesForCloud(aliases: NotesCloudScopeAlias[] = []): Record<string, UserNote[]> {
  const notes: Record<string, UserNote[]> = {}
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(NOTES_STORAGE_PREFIX)) continue
      notes[key] = readNotes(key)
    }
    for (const [key, entries] of Object.entries(notes)) {
      const remainder = key.slice(NOTES_STORAGE_PREFIX.length)
      const separator = remainder.lastIndexOf(':')
      if (separator < 0) continue
      const scope = decodeURIComponent(remainder.slice(0, separator))
      const entryKey = decodeURIComponent(remainder.slice(separator + 1))
      const alias = aliases.find(item => item.legacyScope === scope && item.entryKeys.includes(entryKey))
      if (!alias) continue
      const stableKey = getNotesStorageKey(alias.stableScope, entryKey)
      if (!(stableKey in notes)) notes[stableKey] = entries
    }
  } catch {
    // Return the notes that could be read before storage became unavailable.
  }
  return notes
}

export function getNotesFingerprint(notes: Record<string, UserNote[]> = exportNotesForCloud()): string {
  const canonical = JSON.stringify(Object.fromEntries(
    Object.keys(notes).sort().map(key => [key, [...notes[key]].sort((a, b) => a.id.localeCompare(b.id))])
  ))
  let hash = 2166136261
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function importNotesFromCloud(value: Record<string, unknown>): void {
  for (const [key, notes] of Object.entries(value)) {
    if (!key.startsWith(NOTES_STORAGE_PREFIX) || !Array.isArray(notes)) continue
    const validNotes = notes.filter((note): note is UserNote => Boolean(
      note && typeof note.id === 'string' && typeof note.text === 'string' && note.text.trim()
    ))
    writeNotes(key, validNotes, 'cloud')
  }
}
