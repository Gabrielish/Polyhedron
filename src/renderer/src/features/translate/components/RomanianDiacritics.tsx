import { useState } from 'react'
import { cn } from '@/lib/utils'

const DIACRITIC_GROUPS: ReadonlyArray<ReadonlyArray<{ character: string; label: string }>> = [
  ['ă', 'â', 'î', 'ș', 'ț'].map((character) => ({ character, label: `Insert or copy ${character}` })),
  ['Ă', 'Â', 'Î', 'Ș', 'Ț'].map((character) => ({ character, label: `Insert or copy ${character}` })),
  [
    { character: '–', label: 'En Dash' },
    { character: '—', label: 'Em Dash' }
  ]
]

interface RomanianDiacriticsProps {
  className?: string
  onInsert?: (character: string) => boolean
}

export function RomanianDiacritics({
  className,
  onInsert
}: RomanianDiacriticsProps): React.JSX.Element {
  const [activeCharacter, setActiveCharacter] = useState<string | null>(null)

  const handleSelect = (character: string) => {
    const inserted = onInsert?.(character) ?? false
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
        'inline-flex h-7 items-center gap-0.5 rounded-full border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] px-1',
        className
      )}
      aria-label="Romanian diacritics"
    >
      {DIACRITIC_GROUPS.map((group, groupIndex) => (
        <div key={groupIndex} className="inline-flex items-center gap-0.5">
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
                  ? 'bg-emerald-500/18 text-emerald-300'
                  : 'text-[var(--poly-fg-soft,#c8cad4)] hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-white'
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
