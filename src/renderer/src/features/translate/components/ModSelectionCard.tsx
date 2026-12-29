import { FolderPlus, Search, X } from 'lucide-react'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'
import type { ModInfo } from '@/types'
import { formatRelativeDate } from '../utils/relativeDate'

interface ModSelectionCardProps {
  showHeader?: boolean
  showModeToggle?: boolean
  showInlineModeToggle?: boolean
  isNewMod: boolean
  selectedMod: string | null
  newModName: string
  mods: ModInfo[]
  filteredMods: ModInfo[]
  modSearch: string
  onExistingMode: () => void
  onNewMode: () => void
  onNewModNameChange: (value: string) => void
  onModSearchChange: (value: string) => void
  onModSelect: (mod: ModInfo) => void
}

export function ModSelectionCard({
  showHeader = true,
  showModeToggle = true,
  showInlineModeToggle = true,
  isNewMod,
  selectedMod,
  newModName,
  mods,
  filteredMods,
  modSearch,
  onExistingMode,
  onNewMode,
  onNewModNameChange,
  onModSearchChange,
  onModSelect
}: ModSelectionCardProps): React.JSX.Element {
  const { t, currentLanguage } = useAppTranslation(['translate', 'common'])
  const shouldHighlightNewMode = mods.length === 0 && isNewMod

  return (
    <>
      <div className={cn('flex items-start gap-3', !showHeader && 'relative h-0 justify-end')}>
        {showHeader && (
          <div className="flex-1">
            <h3 className="text-[15px] font-semibold text-neutral-200 tracking-tight m-0">
              {t('setup.modSelection.title')}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 m-0">
              {t('setup.modSelection.description')}
            </p>
          </div>
        )}
        {showModeToggle && (
          <div
            className={cn(
              'relative z-10 flex shrink-0 items-center gap-0.5 rounded-lg border border-[#2a2f37] bg-[#0f1114] p-0.5 text-xs shadow-sm',
              !showHeader && 'absolute right-0 -top-1'
            )}
          >
            <button
              type="button"
              onClick={onExistingMode}
              aria-pressed={!isNewMod}
              className="project-mode-option h-6 rounded-md px-3 text-xs cursor-pointer"
            >
              {t('setup.modSelection.existing')}
            </button>
            <button
              type="button"
              onClick={onNewMode}
              aria-pressed={isNewMod}
              className={cn(
                'project-mode-option h-6 rounded-md px-3 text-xs cursor-pointer',
                shouldHighlightNewMode && 'ring-2 ring-amber-500/40'
              )}
            >
              {t('setup.modSelection.new')}
            </button>
          </div>
        )}
      </div>

      {!isNewMod ? (
        <div className="flex flex-col gap-2">
          <div className={cn('relative', showInlineModeToggle && 'mt-[21px]')}>
            <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-neutral-400">
              <Search size={14} strokeWidth={2} />
            </span>
            <input
              className={cn(
                'project-search-input h-9.5 w-full rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] pl-9 text-sm text-neutral-200 transition-[background-color,border-color] placeholder:text-neutral-600 focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none',
                showInlineModeToggle ? 'pr-40' : 'pr-9'
              )}
              placeholder={t('setup.modSelection.searchPlaceholder')}
              value={modSearch}
              onChange={(event) => onModSearchChange(event.target.value)}
            />
            {modSearch && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onModSearchChange('')}
                aria-label="Clear search"
                className={cn(
                  'absolute top-1/2 -translate-y-1/2 cursor-pointer text-neutral-500 transition-colors hover:text-neutral-200',
                  showInlineModeToggle ? 'right-36' : 'right-3'
                )}
              >
                <X size={13} />
              </button>
            )}
            {showInlineModeToggle && (
              <ModeToggle
                isNewMod={isNewMod}
                shouldHighlightNewMode={shouldHighlightNewMode}
                onExistingMode={onExistingMode}
                onNewMode={onNewMode}
              />
            )}
          </div>

          <div className="polyhedron-scroll flex max-h-28 flex-col gap-1.5 overflow-y-auto pr-1">
            {filteredMods.length === 0 ? (
              <p className="text-xs text-neutral-600 py-4 text-center">
                {mods.length === 0
                  ? t('setup.modSelection.noMods')
                  : t('setup.modSelection.noSearchResults')}
              </p>
            ) : (
              filteredMods.map((mod) => (
                <ModOption
                  key={mod.name}
                  mod={mod}
                  selected={selectedMod === mod.name}
                  onSelect={() => onModSelect(mod)}
                  currentLanguage={currentLanguage}
                />
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="relative mt-[21px]">
            <FolderPlus
              size={13}
              strokeWidth={2}
              className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-neutral-400"
            />
            <input
              className="project-name-input h-9.5 w-full rounded-md border border-[#1f2329] bg-[#0f1114] pl-9 pr-40 text-sm text-neutral-200 transition-[background-color] placeholder:text-neutral-600 focus:outline-none"
              placeholder={t('setup.modSelection.newProjectPlaceholder')}
              value={newModName}
              onChange={(event) => onNewModNameChange(event.target.value)}
              autoFocus={mods.length === 0}
            />
            <ModeToggle
              isNewMod={isNewMod}
              shouldHighlightNewMode={shouldHighlightNewMode}
              onExistingMode={onExistingMode}
              onNewMode={onNewMode}
            />
          </div>
        </div>
      )}
    </>
  )
}

function ModeToggle({
  isNewMod,
  shouldHighlightNewMode,
  onExistingMode,
  onNewMode
}: {
  isNewMod: boolean
  shouldHighlightNewMode: boolean
  onExistingMode: () => void
  onNewMode: () => void
}): React.JSX.Element {
  const { t } = useAppTranslation('translate')
  return (
    <div className="absolute right-1 top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-md border border-[#2a2f37] bg-[#131518] p-0.5 text-xs">
      <button
        type="button"
        onClick={onExistingMode}
        aria-pressed={!isNewMod}
        className="project-mode-option h-6 rounded px-2.5 text-[11px]"
      >
        {t('setup.modSelection.existing')}
      </button>
      <button
        type="button"
        onClick={onNewMode}
        aria-pressed={isNewMod}
        className={cn(
          'project-mode-option h-6 rounded px-2.5 text-[11px]',
          shouldHighlightNewMode && 'ring-2 ring-amber-500/40'
        )}
      >
        {t('setup.modSelection.new')}
      </button>
    </div>
  )
}

function ModOption({
  mod,
  selected,
  onSelect,
  currentLanguage
}: {
  mod: ModInfo
  selected: boolean
  onSelect: () => void
  currentLanguage: string
}): React.JSX.Element {
  const pct =
    mod.totalStrings > 0 ? Math.min((mod.translatedStrings / mod.totalStrings) * 100, 100) : 0
  const { t } = useAppTranslation('translate')
  const rel = formatRelativeDate(mod.updatedAt, currentLanguage)

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          'grid w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-all',
          'grid-cols-[20px_1fr_140px]',
          selected
            ? 'border-amber-500 bg-amber-400/10'
            : 'border-[#1f2329] bg-[#0f1114] hover:border-neutral-600 hover:bg-neutral-800/40'
        )}
      >
        <div
          className={cn(
            'w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0',
            selected ? 'border-amber-400' : 'border-neutral-600'
          )}
        >
          {selected && <div className="w-2 h-2 rounded-full bg-amber-400" />}
        </div>

        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-neutral-200 truncate">{mod.name}</div>
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 mt-0.5">
            {mod.totalStrings > 0 && <span>{t('grid.entries', { count: mod.totalStrings })}</span>}
            {mod.totalStrings > 0 && rel && <span>-</span>}
            {rel && <span>{rel}</span>}
          </div>
        </div>

        <div className="flex min-w-28 flex-col gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor: 'var(--poly-accent, #2F71E3)'
              }}
            />
          </div>
          <div className="text-right font-mono text-[11px] font-semibold tabular-nums text-[var(--poly-fg,#f1f1f1)]">
            {pct.toFixed(2)}%
          </div>
        </div>
      </button>
    </div>
  )
}
