import { useCallback, useState } from 'react'
import { ExtractPage } from './ExtractPage'
import { MergeToolPage } from './MergeToolPage'
import { PackagePage } from './PackagePage'
import { TranslationSuggestionsPage } from './TranslationSuggestionsPage'

type ModTool = 'merge' | 'extract' | 'package' | 'suggestions'

const TOOLS: Array<{ id: ModTool; label: string; shortLabel: string }> = [
  { id: 'merge', label: 'Merge translations', shortLabel: 'Merge' },
  { id: 'extract', label: 'Extract mod', shortLabel: 'Extract' },
  { id: 'package', label: 'Create package', shortLabel: 'Package' },
  { id: 'suggestions', label: 'Translation suggestions', shortLabel: 'Suggestions' }
]

export function ModsPage(_props: { embedded?: boolean } = {}): React.JSX.Element {
  const [activeTool, setActiveTool] = useState<ModTool>('merge')
  const onSuggestionsReady = useCallback(() => {}, [])

  return (
    <div className="mods-embedded flex min-h-0 flex-col gap-4 text-[var(--poly-fg,#f1f1f1)]">
      <div
        role="tablist"
        aria-label="Mod tools"
        className="inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface-deep,#0e0e11)] p-[3px]"
      >
        {TOOLS.map(({ id, label, shortLabel }) => {
          const active = activeTool === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              title={label}
              onClick={() => setActiveTool(id)}
              className={`inline-flex h-7.5 cursor-pointer items-center rounded-full px-3.5 text-[12.5px] transition-colors ${
                active
                  ? 'border border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] font-medium text-white'
                  : 'border border-transparent text-[#8b8d98] hover:text-white'
              }`}
            >
              {shortLabel}
            </button>
          )
        })}
      </div>
      <main className="mods-page-main space-y-6">
        {activeTool === 'merge' && <MergeToolPage embedded />}
        {activeTool === 'extract' && <ExtractPage embedded />}
        {activeTool === 'package' && <PackagePage embedded />}
        {activeTool === 'suggestions' && <TranslationSuggestionsPage embedded onReady={onSuggestionsReady} />}
      </main>
    </div>
  )
}
