import { CaseSensitive, Search, WholeWord, X } from 'lucide-react'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { ThemedSelect, type ThemedSelectOption } from '@/components/shared/ThemedSelect'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'

interface TextSearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  matchCase: boolean
  onMatchCaseChange: (value: boolean) => void
  matchWholeWord: boolean
  onMatchWholeWordChange: (value: boolean) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
  className?: string
  scopeValue?: string
  onScopeChange?: (value: string) => void
  scopeOptions?: ThemedSelectOption[]
  leadingToggle?: { label: string; active: boolean; onClick: () => void; icon: React.ReactNode }
  searchToggle?: { label: string; active: boolean; onClick: () => void }
}

function ToggleButton({
  active,
  label,
  onClick,
  children
}: {
  active: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'translation-toolbar-toggle group/search-toggle relative z-30 inline-flex h-5.5 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors hover:z-50 focus:z-50 focus:outline-none',
        active
          ? 'bg-amber-400/15 text-amber-400 hover:bg-amber-400/20'
          : 'text-[#b4b6c4] hover:bg-white/10 hover:text-white'
      )}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-[100] w-max max-w-52 -translate-x-1/2 translate-y-[-2px] whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] opacity-0 shadow-[0_4px_12px_rgba(0,0,0,0.28)] transition-all duration-150 group-hover/search-toggle:translate-y-0 group-hover/search-toggle:opacity-100 group-focus-visible/search-toggle:translate-y-0 group-focus-visible/search-toggle:opacity-100"
      >
        {label}
      </span>
    </button>
  )
}

export function SearchModeToggle({
  active,
  label,
  onClick
}: {
  active: boolean
  label: string
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'group/search-toggle relative z-30 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors hover:text-amber-400 focus:outline-none',
        active ? 'text-amber-400' : 'text-neutral-500'
      )}
    >
      <Search size={13} />
    </button>
  )
}

export function TextSearchInput({
  value,
  onChange,
  placeholder,
  matchCase,
  onMatchCaseChange,
  matchWholeWord,
  onMatchWholeWordChange,
  inputRef,
  className,
  scopeValue,
  onScopeChange,
  scopeOptions,
  leadingToggle,
  searchToggle
}: TextSearchInputProps): React.JSX.Element {
  const { t } = useAppTranslation('common')

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const key = event.key.toLowerCase()
    if (key === 'c') {
      event.preventDefault()
      onMatchCaseChange(!matchCase)
    } else if (key === 'w') {
      event.preventDefault()
      onMatchWholeWordChange(!matchWholeWord)
    }
  }

  return (
    <div
      className={cn(
        'text-search-input-shell relative z-20 flex h-8 items-center gap-2 overflow-visible rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]',
        className
      )}
    >
      <SeasonalSearchFrost />
      {searchToggle ? (
        <button
          type="button"
          aria-label={searchToggle.label}
          aria-pressed={searchToggle.active}
          onMouseDown={(event) => event.preventDefault()}
          onClick={searchToggle.onClick}
          className={cn(
            'group/search-toggle relative z-30 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors hover:text-amber-400 focus:outline-none',
            searchToggle.active ? 'text-amber-400' : 'text-neutral-500'
          )}
        >
          <Search size={13} />
        </button>
      ) : <Search size={13} className="shrink-0 text-neutral-500" />}
      {scopeValue !== undefined && onScopeChange && scopeOptions && (
        <ThemedSelect
          value={scopeValue}
          onChange={onScopeChange}
          options={scopeOptions}
          className="w-[7.5rem] shrink-0"
          triggerClassName="h-6 border-0 bg-transparent px-1.5 text-[11px] shadow-none hover:border-transparent hover:bg-[#1c1f24]"
          menuMinWidth={148}
        />
      )}
      {scopeValue !== undefined && onScopeChange && scopeOptions && (
        <span className="h-4 w-px shrink-0 bg-[#1f2329]" />
      )}
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="translation-search-input min-w-0 flex-1 border-0 bg-transparent text-xs font-medium text-neutral-300 placeholder:text-neutral-600 outline-none focus:border-0 focus:outline-none focus:ring-0"
      />
      {value && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange('')}
          aria-label={t('actions.clear')}
          className="shrink-0 cursor-pointer text-neutral-500 transition-colors hover:text-neutral-300"
        >
          <X size={13} />
        </button>
      )}
      <SearchMatchToggles
        matchCase={matchCase}
        onMatchCaseChange={onMatchCaseChange}
        matchWholeWord={matchWholeWord}
        onMatchWholeWordChange={onMatchWholeWordChange}
        leadingToggle={leadingToggle}
      />
    </div>
  )
}

export function SearchMatchToggles({
  matchCase,
  onMatchCaseChange,
  matchWholeWord,
  onMatchWholeWordChange,
  leadingToggle,
  className
}: {
  matchCase: boolean
  onMatchCaseChange: (value: boolean) => void
  matchWholeWord: boolean
  onMatchWholeWordChange: (value: boolean) => void
  leadingToggle?: TextSearchInputProps['leadingToggle']
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5 border-l border-[#1f2329] pl-1.5', className)}>
      {leadingToggle && (
        <ToggleButton active={leadingToggle.active} label={leadingToggle.label} onClick={leadingToggle.onClick}>
          {leadingToggle.icon}
        </ToggleButton>
      )}
      <ToggleButton active={matchCase} label="Match case" onClick={() => onMatchCaseChange(!matchCase)}>
        <CaseSensitive size={15} strokeWidth={2} />
      </ToggleButton>
      <ToggleButton active={matchWholeWord} label="Whole word" onClick={() => onMatchWholeWordChange(!matchWholeWord)}>
        <WholeWord size={14} strokeWidth={2} />
      </ToggleButton>
    </div>
  )
}
