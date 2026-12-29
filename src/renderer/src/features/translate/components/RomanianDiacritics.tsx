import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface DiacriticsProfile {
  language: string
  badge: string
  lower: readonly string[]
  upper: readonly string[]
  punctuation: ReadonlyArray<{ character: string; label: string }>
}

const DEFAULT_DASHES: ReadonlyArray<{ character: string; label: string }> = [
  { character: '–', label: 'En Dash' },
  { character: '—', label: 'Em Dash' }
]

const DIACRITICS_PROFILES: ReadonlyArray<{
  pattern: RegExp
  profile: DiacriticsProfile
}> = [
  {
    pattern: /^(?:ro|romanian|română|romana)(?:[-_\s]|$)/i,
    profile: {
      language: 'Romanian',
      badge: 'ăâî',
      lower: ['ă', 'â', 'î', 'ș', 'ț'],
      upper: ['Ă', 'Â', 'Î', 'Ș', 'Ț'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:fr|french|français|francais)(?:[-_\s]|$)/i,
    profile: {
      language: 'French',
      badge: 'éèê',
      lower: ['à', 'â', 'æ', 'ç', 'é', 'è', 'ê', 'ë', 'î', 'ï', 'ô', 'œ', 'ù', 'û', 'ü', 'ÿ'],
      upper: ['À', 'Â', 'Æ', 'Ç', 'É', 'È', 'Ê', 'Ë', 'Î', 'Ï', 'Ô', 'Œ', 'Ù', 'Û', 'Ü', 'Ÿ'],
      punctuation: [
        { character: '«', label: 'Left Guillemet' },
        { character: '»', label: 'Right Guillemet' },
        ...DEFAULT_DASHES
      ]
    }
  },
  {
    pattern: /^(?:de|german|deutsch)(?:[-_\s]|$)/i,
    profile: {
      language: 'German',
      badge: 'äöü',
      lower: ['ä', 'ö', 'ü', 'ß'],
      upper: ['Ä', 'Ö', 'Ü', 'ẞ'],
      punctuation: [
        { character: '„', label: 'Opening German Quote' },
        { character: '“', label: 'Closing German Quote' },
        ...DEFAULT_DASHES
      ]
    }
  },
  {
    pattern: /^(?:es|spanish|español|espanol)(?:[-_\s]|$)/i,
    profile: {
      language: 'Spanish',
      badge: 'áéñ',
      lower: ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ'],
      upper: ['Á', 'É', 'Í', 'Ó', 'Ú', 'Ü', 'Ñ'],
      punctuation: [
        { character: '¡', label: 'Inverted Exclamation' },
        { character: '¿', label: 'Inverted Question' },
        ...DEFAULT_DASHES
      ]
    }
  },
  {
    pattern: /^(?:it|italian|italiano)(?:[-_\s]|$)/i,
    profile: {
      language: 'Italian',
      badge: 'àèé',
      lower: ['à', 'è', 'é', 'ì', 'ò', 'ó', 'ù'],
      upper: ['À', 'È', 'É', 'Ì', 'Ò', 'Ó', 'Ù'],
      punctuation: [
        { character: '«', label: 'Left Guillemet' },
        { character: '»', label: 'Right Guillemet' },
        ...DEFAULT_DASHES
      ]
    }
  },
  {
    pattern: /^(?:pt|portuguese|português|portugues)(?:[-_\s]|$)/i,
    profile: {
      language: 'Portuguese',
      badge: 'ãçé',
      lower: ['á', 'à', 'â', 'ã', 'ç', 'é', 'ê', 'í', 'ó', 'ô', 'õ', 'ú'],
      upper: ['Á', 'À', 'Â', 'Ã', 'Ç', 'É', 'Ê', 'Í', 'Ó', 'Ô', 'Õ', 'Ú'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:pl|polish|polski)(?:[-_\s]|$)/i,
    profile: {
      language: 'Polish',
      badge: 'ąćę',
      lower: ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'],
      upper: ['Ą', 'Ć', 'Ę', 'Ł', 'Ń', 'Ó', 'Ś', 'Ź', 'Ż'],
      punctuation: [
        { character: '„', label: 'Opening Polish Quote' },
        { character: '”', label: 'Closing Polish Quote' },
        ...DEFAULT_DASHES
      ]
    }
  },
  {
    pattern: /^(?:tr|turkish|türkçe|turkce)(?:[-_\s]|$)/i,
    profile: {
      language: 'Turkish',
      badge: 'çğş',
      lower: ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'],
      upper: ['Ç', 'Ğ', 'İ', 'Ö', 'Ş', 'Ü'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:cs|cz|czech|čeština|cestina)(?:[-_\s]|$)/i,
    profile: {
      language: 'Czech',
      badge: 'áčď',
      lower: ['á', 'č', 'ď', 'é', 'ě', 'í', 'ň', 'ó', 'ř', 'š', 'ť', 'ú', 'ů', 'ý', 'ž'],
      upper: ['Á', 'Č', 'Ď', 'É', 'Ě', 'Í', 'Ň', 'Ó', 'Ř', 'Š', 'Ť', 'Ú', 'Ů', 'Ý', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:sk|slovak|slovenčina|slovencina)(?:[-_\s]|$)/i,
    profile: {
      language: 'Slovak',
      badge: 'áäč',
      lower: ['á', 'ä', 'č', 'ď', 'é', 'í', 'ĺ', 'ľ', 'ň', 'ó', 'ô', 'ŕ', 'š', 'ť', 'ú', 'ý', 'ž'],
      upper: ['Á', 'Ä', 'Č', 'Ď', 'É', 'Í', 'Ĺ', 'Ľ', 'Ň', 'Ó', 'Ô', 'Ŕ', 'Š', 'Ť', 'Ú', 'Ý', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:hu|hungarian|magyar)(?:[-_\s]|$)/i,
    profile: {
      language: 'Hungarian',
      badge: 'áéő',
      lower: ['á', 'é', 'í', 'ó', 'ö', 'ő', 'ú', 'ü', 'ű'],
      upper: ['Á', 'É', 'Í', 'Ó', 'Ö', 'Ő', 'Ú', 'Ü', 'Ű'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:hr|croatian|hrvatski|bs|bosnian|sr|serbian|sl|slovenian)(?:[-_\s]|$)/i,
    profile: {
      language: 'South Slavic',
      badge: 'čćž',
      lower: ['č', 'ć', 'đ', 'š', 'ž'],
      upper: ['Č', 'Ć', 'Đ', 'Š', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:sv|swedish|svenska|fi|finnish|suomi)(?:[-_\s]|$)/i,
    profile: {
      language: 'Nordic',
      badge: 'åäö',
      lower: ['å', 'ä', 'ö'],
      upper: ['Å', 'Ä', 'Ö'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:da|danish|dansk|no|nb|nn|norwegian|norsk)(?:[-_\s]|$)/i,
    profile: {
      language: 'Nordic',
      badge: 'æøå',
      lower: ['æ', 'ø', 'å'],
      upper: ['Æ', 'Ø', 'Å'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:nl|dutch|nederlands)(?:[-_\s]|$)/i,
    profile: {
      language: 'Dutch',
      badge: 'ëïé',
      lower: ['á', 'é', 'ë', 'í', 'ï', 'ó', 'ö', 'ú', 'ü'],
      upper: ['Á', 'É', 'Ë', 'Í', 'Ï', 'Ó', 'Ö', 'Ú', 'Ü'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:is|icelandic|íslenska)(?:[-_\s]|$)/i,
    profile: {
      language: 'Icelandic',
      badge: 'áðþ',
      lower: ['á', 'ð', 'é', 'í', 'ó', 'ú', 'ý', 'þ', 'æ', 'ö'],
      upper: ['Á', 'Ð', 'É', 'Í', 'Ó', 'Ú', 'Ý', 'Þ', 'Æ', 'Ö'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:lt|lithuanian|lietuvių)(?:[-_\s]|$)/i,
    profile: {
      language: 'Lithuanian',
      badge: 'ąčę',
      lower: ['ą', 'č', 'ę', 'ė', 'į', 'š', 'ų', 'ū', 'ž'],
      upper: ['Ą', 'Č', 'Ę', 'Ė', 'Į', 'Š', 'Ų', 'Ū', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:lv|latvian|latviešu)(?:[-_\s]|$)/i,
    profile: {
      language: 'Latvian',
      badge: 'āčē',
      lower: ['ā', 'č', 'ē', 'ģ', 'ī', 'ķ', 'ļ', 'ņ', 'š', 'ū', 'ž'],
      upper: ['Ā', 'Č', 'Ē', 'Ģ', 'Ī', 'Ķ', 'Ļ', 'Ņ', 'Š', 'Ū', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:et|estonian|eesti)(?:[-_\s]|$)/i,
    profile: {
      language: 'Estonian',
      badge: 'õäö',
      lower: ['õ', 'ä', 'ö', 'ü', 'š', 'ž'],
      upper: ['Õ', 'Ä', 'Ö', 'Ü', 'Š', 'Ž'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:ca|catalan|català)(?:[-_\s]|$)/i,
    profile: {
      language: 'Catalan',
      badge: 'àçé',
      lower: ['à', 'ç', 'é', 'è', 'í', 'ï', 'ó', 'ò', 'ú', 'ü', '·'],
      upper: ['À', 'Ç', 'É', 'È', 'Í', 'Ï', 'Ó', 'Ò', 'Ú', 'Ü'],
      punctuation: DEFAULT_DASHES
    }
  },
  {
    pattern: /^(?:vi|vietnamese|tiếng việt)(?:[-_\s]|$)/i,
    profile: {
      language: 'Vietnamese',
      badge: 'ăâđ',
      lower: ['ă', 'â', 'đ', 'ê', 'ô', 'ơ', 'ư'],
      upper: ['Ă', 'Â', 'Đ', 'Ê', 'Ô', 'Ơ', 'Ư'],
      punctuation: DEFAULT_DASHES
    }
  }
]

export function getDiacriticsProfile(targetLang: string | undefined | null): DiacriticsProfile | null {
  const normalized = (targetLang ?? '').trim()
  if (!normalized) return null
  for (const entry of DIACRITICS_PROFILES) {
    if (entry.pattern.test(normalized)) return entry.profile
  }
  return null
}

function insertIntoActiveInput(character: string): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) return false
  if (active.disabled || active.readOnly) return false
  if (
    active instanceof HTMLInputElement &&
    !['text', 'search', 'url', 'tel', 'email', ''].includes(active.type)
  ) {
    return false
  }
  const start = active.selectionStart ?? active.value.length
  const end = active.selectionEnd ?? start
  const nextValue = active.value.slice(0, start) + character + active.value.slice(end)
  const proto =
    active instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const valueSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (!valueSetter) return false
  valueSetter.call(active, nextValue)
  active.dispatchEvent(new Event('input', { bubbles: true }))
  const caret = start + character.length
  active.setSelectionRange(caret, caret)
  return true
}

interface LanguageDiacriticsProps {
  targetLang?: string
  className?: string
  onInsert?: (character: string) => boolean
}

export function LanguageDiacritics({
  targetLang = 'ro',
  className,
  onInsert
}: LanguageDiacriticsProps): React.JSX.Element | null {
  const profile = getDiacriticsProfile(targetLang)
  const [activeCharacter, setActiveCharacter] = useState<string | null>(null)
  const [uppercaseOnly, setUppercaseOnly] = useState(false)

  if (!profile) return null

  const useCaseToggle = profile.lower.length > 6
  const groups: ReadonlyArray<ReadonlyArray<{ character: string; label: string }>> = useCaseToggle
    ? [
        (uppercaseOnly ? profile.upper : profile.lower).map((character) => ({
          character,
          label: `Insert or copy ${character}`
        })),
        profile.punctuation
      ]
    : [
        profile.lower.map((character) => ({
          character,
          label: `Insert or copy ${character}`
        })),
        profile.upper.map((character) => ({
          character,
          label: `Insert or copy ${character}`
        })),
        profile.punctuation
      ]

  const handleSelect = (character: string) => {
    const inserted = onInsert ? onInsert(character) : insertIntoActiveInput(character)
    if (!inserted) {
      void navigator.clipboard?.writeText(character)
    }
    setActiveCharacter(character)
    window.setTimeout(
      () => setActiveCharacter((current) => (current === character ? null : current)),
      750
    )
  }

  return (
    <div
      className={cn(
        'inline-flex h-7 max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] px-1',
        className
      )}
      aria-label={`${profile.language} diacritics`}
    >
      {useCaseToggle && (
        <>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setUppercaseOnly((prev) => !prev)}
            aria-pressed={uppercaseOnly}
            aria-label={uppercaseOnly ? 'Switch to lowercase' : 'Switch to uppercase'}
            title={uppercaseOnly ? 'Switch to lowercase' : 'Switch to uppercase'}
            className={cn(
              'inline-flex h-5.5 cursor-pointer items-center justify-center rounded-full border-0 px-1.5 font-mono text-[10.5px] font-semibold leading-none transition-colors',
              uppercaseOnly
                ? 'bg-[var(--poly-surface-elevated,#23232c)] text-[var(--poly-fg,#ffffff)]'
                : 'text-[#8b8d98] hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#ffffff)]'
            )}
          >
            {uppercaseOnly ? 'AA' : 'aa'}
          </button>
          <span
            aria-hidden="true"
            className="mx-0.5 h-3 w-px shrink-0 bg-[var(--poly-border,#262630)]"
          />
        </>
      )}

      {groups.map((group, groupIndex) => (
        <div key={groupIndex} className="inline-flex shrink-0 items-center gap-0.5">
          {groupIndex > 0 && (
            <span
              aria-hidden="true"
              className="mx-0.5 h-3 w-px bg-[var(--poly-border,#262630)]"
            />
          )}
          {group.map(({ character, label }) => (
            <button
              key={character}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => handleSelect(character)}
              aria-label={label}
              title={label}
              className={cn(
                'inline-flex h-5.5 min-w-5.5 cursor-pointer items-center justify-center rounded-full border-0 px-1 font-mono text-[12px] leading-none transition-colors',
                activeCharacter === character
                  ? 'bg-emerald-500/18 text-emerald-500'
                  : 'text-[var(--poly-fg,#c8cad4)] hover:bg-[var(--poly-surface-hover,#23232c)] hover:text-[var(--poly-fg,#ffffff)]'
              )}
            >
              <span className={character === '—' ? 'inline-block scale-x-[1.3]' : undefined}>
                {character}
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

export const RomanianDiacritics = LanguageDiacritics
