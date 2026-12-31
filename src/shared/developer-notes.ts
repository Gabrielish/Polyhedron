// Shared detector for internal Larian / BG3 developer notes, voice-recording sheets,
// engine IDs, Debug Book commands, and placeholder entries that should be excluded
// when "Hide developer notes" is enabled in Settings → General.

const VOICE_VARIATION_SUFFIX_RE = /<br>\s*v(?:ar)?\s*\d+\s*$/i
const VOICE_SFX_PREFIX_RE = /^(?:VO_SFX\s*:|(?:Combat\s+)?Vocals?\s+(?:Misc\s+)?-)/i
const INTERNAL_ID_RE =
  /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+(?:\s*(?:<br>\s*var\s*\d+|tooltip))?$/i
const BRACKET_PIPE_NOTE_RE = /^\[[^\]]+\]\s+\|[^|]+\|/
const DEBUG_COMMAND_RE =
  /^(?:Add|Remove|Set|Clear|Check|Toggle)\s+(?:all\s+)?(?:tag|flag|origin|really_)/i
const DEBUG_BOOK_RE = /\b(?:debug\s+(?:book|setup|options?|parties?|view|tag|mode)|DEBUG:)/i
const WIP_MARKER_RE = /^\[WIP\]|\(WIP\)|\(Debug only/i
const EXACT_PLACEHOLDER_RE =
  /^(?:NOT\s*USED|EMPTY|UNUSED|TBD|N\/A|TODO|TEMP|DEPRECATED|DO_NOT_TRANSLATE|PLACEHOLDER|DUMMY)$/i

export function isDeveloperNote(source: string): boolean {
  const value = source.trim()
  if (!value) return false

  const first = value.charCodeAt(0)

  // 1. Classic Larian internal notes (`%%%...`, `|...|`, or unclosed leading `|`)
  if (first === 37 /* % */ && value.startsWith('%%%')) return true
  if (first === 124 /* | */) return true

  // 2. Bracketed prefix + `|...|` note (e.g. `[DID CRECHE] |...|`) or `[WIP]`
  if (first === 91 /* [ */ && (BRACKET_PIPE_NOTE_RE.test(value) || WIP_MARKER_RE.test(value))) {
    return true
  }

  // 3. Voice recording sheets / SFX / combat vocals (`<br>v2`, `<br>var 3`, `VO_SFX:`, `Combat Vocals -`)
  if (value.includes('<') && VOICE_VARIATION_SUFFIX_RE.test(value)) return true
  if (
    (first === 86 || first === 118 || first === 67 || first === 99) &&
    VOICE_SFX_PREFIX_RE.test(value)
  ) {
    return true
  }

  // 4. Internal engine IDs & tooltips with underscores (`IGNORE_HEIGHT_DIFFERENCE`, `AiHint_Mage`, `*_tooltip`)
  if (value.includes('_') && INTERNAL_ID_RE.test(value)) return true

  // 5. Debug Book commands & messages (`Add tag ...`, `Set flag ...`, `DEBUG:`, `(WIP)`, `(Debug only ...)`)
  if (DEBUG_COMMAND_RE.test(value)) return true
  if (
    (value.includes('debug') || value.includes('Debug') || value.includes('DEBUG')) &&
    DEBUG_BOOK_RE.test(value)
  ) {
    return true
  }
  if (value.includes('(') && WIP_MARKER_RE.test(value)) return true

  // 6. Exact placeholder tokens (`Dummy`, `Empty`, `deprecated`, `DO_NOT_TRANSLATE`)
  if (value.length <= 16 && EXACT_PLACEHOLDER_RE.test(value)) return true

  return false
}
