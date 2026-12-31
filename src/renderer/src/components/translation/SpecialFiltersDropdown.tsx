import { Check, ChevronDown, Code2, Flag, NotebookPen, Quote, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

export type SpecialFilterMode =
  | 'all'
  | 'untranslated'
  | 'translated'
  | 'dictionary'
  | 'tags'
  | 'brackets'
  | 'needs-review'
  | 'has-notes'
  | 'warnings'
  | 'quote-mismatch'

export type SpecialSubFilter = 'all' | 'untranslated' | 'translated'
type WarningSubfilter = 'all' | 'english-residue' | 'tag-mismatch' | 'capitalization'

interface SpecialFiltersDropdownProps {
  filter: SpecialFilterMode
  isSpecialFilterActive: boolean
  tagsCount: number
  bracketsCount: number
  needsReviewCount: number
  notesCount: number
  warningCount: number
  quoteMismatchCount: number
  xmlTagFilter: SpecialSubFilter
  bracketFilter: SpecialSubFilter
  warningSubfilter: WarningSubfilter
  onSelectFilter: (mode: SpecialFilterMode) => void
  onSelectXmlTagFilter: (sub: SpecialSubFilter) => void
  onSelectBracketFilter: (sub: SpecialSubFilter) => void
  onSelectWarningSubfilter: (sub: WarningSubfilter) => void
}

export const SpecialFiltersDropdown = memo(function SpecialFiltersDropdown({
  filter,
  isSpecialFilterActive,
  tagsCount,
  bracketsCount,
  needsReviewCount,
  notesCount,
  warningCount,
  quoteMismatchCount,
  xmlTagFilter,
  bracketFilter,
  warningSubfilter,
  onSelectFilter,
  onSelectXmlTagFilter,
  onSelectBracketFilter,
  onSelectWarningSubfilter
}: SpecialFiltersDropdownProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 90, left: 20 })
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      setPos({
        top: rect.bottom + 6,
        left: Math.min(rect.left, Math.max(12, window.innerWidth - 296))
      })
    }
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (rect) {
        setPos({
          top: rect.bottom + 6,
          left: Math.min(rect.left, Math.max(12, window.innerWidth - 296))
        })
      }
    }
    setOpen((prev) => !prev)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          'inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11.5px] font-medium transition-colors',
          open || isSpecialFilterActive
            ? 'border-[var(--poly-border-strong,#32323b)] bg-[var(--poly-surface-elevated,#24242a)] text-white'
            : 'border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#141418)] text-[#a5a6b0] hover:bg-[var(--poly-surface-elevated,#1d1d24)] hover:text-white'
        )}
      >
        <SlidersHorizontal size={12} strokeWidth={1.8} />
        <span>Filters</span>
        {isSpecialFilterActive && (
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: 'var(--poly-accent, #2F71E3)' }}
          />
        )}
        <ChevronDown
          size={11}
          strokeWidth={2}
          className={cn('text-[#7c7d85] transition-transform duration-100', open && 'rotate-180 text-white')}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Special filters"
            style={{ top: pos.top, left: pos.left, transformOrigin: 'top left' }}
            className="poly-dropdown-in fixed z-[5000] w-[280px] overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] shadow-[0_4px_12px_rgba(0,0,0,0.22)] select-none"
          >
            <div className="flex items-center justify-between border-b border-[var(--poly-border,#1f1f26)] px-3.5 py-2">
              <span className="text-[11.5px] font-medium text-[#8b8d98]">Special filters</span>
              {isSpecialFilterActive && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    onSelectFilter('all')
                  }}
                  className="cursor-pointer text-[11px] font-medium text-[#9a9ba6] transition-colors hover:text-white"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="space-y-0.5 p-1.5">
              {/* XML Tags */}
              <div className="rounded-lg p-1.5 transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onSelectFilter('tags')
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)]"
                >
                  <span className="flex items-center gap-2">
                    <Code2 size={13.5} className="text-[#9a9ba6]" />
                    <span>XML tags</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                    {tagsCount.toLocaleString()}
                    {filter === 'tags' && <Check size={12} className="text-white" />}
                  </span>
                </button>
                <div className="mt-1.5 flex items-center gap-1 pl-5">
                  {(['all', 'untranslated', 'translated'] as const).map((sub) => {
                    const active = filter === 'tags' && xmlTagFilter === sub
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setOpen(false)
                          onSelectXmlTagFilter(sub)
                        }}
                        className={cn(
                          'cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] capitalize transition-colors',
                          active
                            ? 'bg-white/15 font-medium text-white'
                            : 'bg-white/[0.04] text-[#83858f] hover:bg-white/[0.08] hover:text-white'
                        )}
                      >
                        {sub}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Placeholders [...] */}
              <div className="rounded-lg p-1.5 transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onSelectFilter('brackets')
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)]"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-3.5 text-center font-mono text-[10px] text-[#9a9ba6]">[]</span>
                    <span>Placeholders</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                    {bracketsCount.toLocaleString()}
                    {filter === 'brackets' && <Check size={12} className="text-white" />}
                  </span>
                </button>
                <div className="mt-1.5 flex items-center gap-1 pl-5">
                  {(['all', 'untranslated', 'translated'] as const).map((sub) => {
                    const active = filter === 'brackets' && bracketFilter === sub
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setOpen(false)
                          onSelectBracketFilter(sub)
                        }}
                        className={cn(
                          'cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] capitalize transition-colors',
                          active
                            ? 'bg-white/15 font-medium text-white'
                            : 'bg-white/[0.04] text-[#83858f] hover:bg-white/[0.08] hover:text-white'
                        )}
                      >
                        {sub}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Flagged */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onSelectFilter('needs-review')
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]"
              >
                <span className="flex items-center gap-2">
                  <Flag size={13} className="text-rose-400/85" />
                  <span>Flagged strings</span>
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                  {needsReviewCount.toLocaleString()}
                  {filter === 'needs-review' && <Check size={12} className="text-white" />}
                </span>
              </button>

              {/* Strings with notes */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onSelectFilter('has-notes')
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]"
              >
                <span className="flex items-center gap-2">
                  <NotebookPen size={13} className="text-sky-400/85" />
                  <span>Strings with notes</span>
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                  {notesCount.toLocaleString()}
                  {filter === 'has-notes' && <Check size={12} className="text-white" />}
                </span>
              </button>

              {/* Warnings */}
              {warningCount > 0 && (
                <div className="rounded-lg p-1.5 transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false)
                      onSelectFilter('warnings')
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)]"
                  >
                    <span className="flex items-center gap-2">
                      <TriangleAlert size={13} className="text-yellow-400/85" />
                      <span>Warnings</span>
                    </span>
                    <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                      {warningCount.toLocaleString()}
                      {filter === 'warnings' && <Check size={12} className="text-white" />}
                    </span>
                  </button>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-5">
                    {(
                      [
                        { value: 'all', label: 'All' },
                        { value: 'english-residue', label: 'EN overlap' },
                        { value: 'tag-mismatch', label: 'Tags' },
                        { value: 'capitalization', label: 'Caps' }
                      ] as Array<{ value: WarningSubfilter; label: string }>
                    ).map((opt) => {
                      const active = filter === 'warnings' && warningSubfilter === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setOpen(false)
                            onSelectWarningSubfilter(opt.value)
                          }}
                          className={cn(
                            'cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] transition-colors',
                            active
                              ? 'bg-white/15 font-medium text-white'
                              : 'bg-white/[0.04] text-[#83858f] hover:bg-white/[0.08] hover:text-white'
                          )}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Quote mismatches */}
              {quoteMismatchCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onSelectFilter('quote-mismatch')
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#202027)]"
                >
                  <span className="flex items-center gap-2">
                    <Quote size={13} className="text-[#9a9ba6]" />
                    <span>Quote mismatch</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#7c7d85] tabular-nums">
                    {quoteMismatchCount.toLocaleString()}
                    {filter === 'quote-mismatch' && <Check size={12} className="text-white" />}
                  </span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
})
