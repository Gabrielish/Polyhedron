import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { cn } from '@/lib/utils'
import { normalizeSearchText } from '@/utils/search'

export interface ThemedSelectOption {
  value: string
  label: string
  badge?: string
  searchText?: string
}

interface MenuPosition {
  top: number
  left: number
  width: number
  optionsMaxHeight: number
  openUp: boolean
}

interface ThemedSelectProps {
  value: string
  onChange: (value: string) => void
  options: ThemedSelectOption[]
  placeholder?: string
  emptyLabel?: string
  searchable?: boolean
  searchPlaceholder?: string
  label?: string
  className?: string
  accent?: boolean
  triggerClassName?: string
  menuClassName?: string
  menuMinWidth?: number
  triggerAdornment?: React.ReactNode
  maxOptionsWithoutQuery?: number
  maxVisibleOptions?: number
  virtualized?: boolean
}

const MENU_GAP = 4
const MENU_MAX_HEIGHT = 240

export function ThemedSelect({
  value,
  onChange,
  options,
  placeholder,
  emptyLabel,
  searchable = false,
  searchPlaceholder,
  label,
  className,
  accent = false,
  triggerClassName,
  menuClassName,
  menuMinWidth,
  triggerAdornment,
  maxOptionsWithoutQuery,
  maxVisibleOptions,
  virtualized = false
}: ThemedSelectProps): React.JSX.Element {
  const menuMaxHeight = maxVisibleOptions ? Math.max(1, Math.floor(maxVisibleOptions)) * 32 + 8 : MENU_MAX_HEIGHT
  const { t } = useAppTranslation('common')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [optionScrollTop, setOptionScrollTop] = useState(0)
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const resolvedPlaceholder = placeholder ?? t('placeholders.select')
  const resolvedEmptyLabel = emptyLabel ?? t('placeholders.noOptionFound')
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('placeholders.search')

  useEffect(() => {
    setOptionScrollTop(0)
  }, [query])

  const selected = options.find((option) => option.value === value)
  const filteredOptions = useMemo(() => {
    if (!searchable || !query.trim()) return options
    const normalized = normalizeSearchText(query)
    return options.filter((option) => {
      const haystack = `${option.label} ${option.badge ?? ''} ${option.searchText ?? ''}`
      return normalizeSearchText(haystack).includes(normalized)
    })
  }, [options, query, searchable])
  const visibleOptions = useMemo(() => {
    if (virtualized || !maxOptionsWithoutQuery || query.trim() || filteredOptions.length <= maxOptionsWithoutQuery) {
      return filteredOptions
    }
    return filteredOptions.slice(0, maxOptionsWithoutQuery)
  }, [filteredOptions, maxOptionsWithoutQuery, query, virtualized])
  const virtualStart = virtualized ? Math.max(0, Math.floor(optionScrollTop / 32) - 5) : 0
  const virtualEnd = virtualized
    ? Math.min(visibleOptions.length, Math.ceil((optionScrollTop + menuMaxHeight) / 32) + 5)
    : visibleOptions.length
  const renderedOptions = visibleOptions.slice(virtualStart, virtualEnd)

  useLayoutEffect(() => {
    if (!open) return

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return

      const options = optionsRef.current
      const menu = menuRef.current
      // Measure the real content: a two-option menu is much shorter than
      // the scroll limit, and searchable menus also include a header.
      const chromeHeight = menu && options ? menu.offsetHeight - options.offsetHeight : 2
      const contentHeight = options ? Math.min(menuMaxHeight, options.scrollHeight) : menuMaxHeight
      const desiredHeight = contentHeight + chromeHeight
      const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - MENU_GAP * 2)
      const spaceAbove = Math.max(0, rect.top - MENU_GAP * 2)
      const shouldOpenAbove = desiredHeight > spaceBelow && spaceAbove > spaceBelow
      const availableHeight = shouldOpenAbove ? spaceAbove : spaceBelow
      const height = Math.min(desiredHeight, availableHeight)
      const width = Math.min(Math.max(rect.width, menuMinWidth ?? rect.width), window.innerWidth - MENU_GAP * 2)
      const next: MenuPosition = {
        top: shouldOpenAbove
          ? Math.max(MENU_GAP, rect.top - MENU_GAP - height)
          : rect.bottom + MENU_GAP,
        left: Math.max(MENU_GAP, Math.min(rect.left, window.innerWidth - width - MENU_GAP)),
        width,
        optionsMaxHeight: Math.max(0, Math.min(menuMaxHeight, availableHeight - chromeHeight)),
        openUp: shouldOpenAbove
      }
      setMenuPosition(previous => previous && previous.top === next.top && previous.left === next.left &&
        previous.width === next.width && previous.optionsMaxHeight === next.optionsMaxHeight && previous.openUp === next.openUp ? previous : next)
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    const observer = new ResizeObserver(updatePosition)
    if (menuRef.current) observer.observe(menuRef.current)
    if (triggerRef.current) observer.observe(triggerRef.current)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      observer.disconnect()
    }
  }, [menuMinWidth, menuMaxHeight, open, Boolean(menuPosition), visibleOptions.length, query, searchable, virtualized])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
      setQuery('')
      setOptionScrollTop(0)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setQuery('')
        setOptionScrollTop(0)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open || !searchable) return
    const handle = window.setTimeout(() => searchRef.current?.focus(), 0)
    return () => window.clearTimeout(handle)
  }, [open, searchable])

  const closeMenu = () => {
    setOpen(false)
    setQuery('')
    setOptionScrollTop(0)
  }

  const menu =
    open && menuPosition
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            id={listboxId}
            className={cn(
              menuPosition.openUp ? 'poly-dropdown-in-up origin-bottom' : 'poly-dropdown-in origin-top',
              'fixed z-[10000] overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] shadow-[0_4px_12px_rgba(0,0,0,0.22)]',
              menuClassName
            )}
            style={{
              top: menuPosition.top,
              left: menuPosition.left,
              width: menuPosition.width
            }}
          >
            {searchable && (
              <div className="flex items-center gap-2 border-b border-[#1f2329] px-3 py-2.5 text-neutral-500">
                <Search size={14} />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={resolvedSearchPlaceholder}
                  className="min-w-0 flex-1 bg-transparent text-xs text-neutral-200 placeholder:text-neutral-600 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="shrink-0 cursor-pointer text-neutral-500 transition-colors hover:text-neutral-200"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}

            <div
              ref={optionsRef}
              className="themed-select-options max-h-60 overflow-x-hidden overflow-y-auto py-1 pl-1 pr-1"
              onScroll={(event) => setOptionScrollTop(event.currentTarget.scrollTop)}
              style={{
                maxHeight: menuPosition.optionsMaxHeight,
                ...(virtualized ? { height: Math.min(menuMaxHeight, visibleOptions.length * 32 + 8) } : {})
              }}
            >
              {visibleOptions.length > 0 ? (
                <div
                  style={
                    virtualized
                      ? { height: visibleOptions.length * 32, position: 'relative' }
                      : undefined
                  }
                >
                {renderedOptions.map((option, offset) => {
                  const optionIndex = virtualStart + offset
                  const active = option.value === value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        onChange(option.value)
                        closeMenu()
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors',
                        active
                          ? 'bg-[var(--poly-surface-elevated,#23232a)] font-medium text-white'
                          : 'text-[var(--poly-fg,#d4d5dc)] hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white'
                      )}
                      style={
                        virtualized
                          ? { position: 'absolute', top: optionIndex * 32, left: 0, right: 0, height: 32 }
                          : undefined
                      }
                    >
                      <span className="flex-1 truncate">{option.label}</span>
                      {option.badge && (
                        <span className="font-mono text-[10px] text-neutral-500">
                          {option.badge}
                        </span>
                      )}
                      {active && <Check size={12} />}
                    </button>
                  )
                })}
                </div>
              ) : (
                <div className="px-2.5 py-3 text-xs text-neutral-500">{resolvedEmptyLabel}</div>
              )}
              {maxOptionsWithoutQuery && !query.trim() && filteredOptions.length > visibleOptions.length && (
                <div className="px-2.5 py-2 text-[10px] text-neutral-500">
                  Type to search {filteredOptions.length - visibleOptions.length} more options
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <div ref={rootRef} className={cn('flex flex-col gap-1', className)}>
      {label && <label className="text-xs text-neutral-400">{label}</label>}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          setOptionScrollTop(0)
          if (!open) {
            const rect = triggerRef.current?.getBoundingClientRect()
            if (rect) {
              const width = Math.min(Math.max(rect.width, menuMinWidth ?? rect.width), window.innerWidth - MENU_GAP * 2)
              const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - MENU_GAP * 2)
              setMenuPosition({
                top: rect.bottom + MENU_GAP,
                left: Math.max(MENU_GAP, Math.min(rect.left, window.innerWidth - width - MENU_GAP)),
                width,
                optionsMaxHeight: Math.min(menuMaxHeight, Math.max(120, spaceBelow - 10)),
                openUp: false
              })
            }
          }
          setOpen((current) => !current)
        }}
        className={cn(
          'flex h-9.5 w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-left text-sm outline-none transition-[border-color,background-color] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          open
            ? 'border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-surface-elevated,#1b1b22)]'
            : 'border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] hover:border-[var(--poly-border-strong,#343440)]',
          accent ? 'text-amber-400' : 'text-[var(--poly-fg,#e8e9ef)]',
          triggerClassName
        )}
      >
        <span className="flex-1 truncate font-medium">
          {selected?.label ?? resolvedPlaceholder}
        </span>
        {selected?.badge && (
          <span
            className={cn(
              'shrink-0 rounded border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface-deep,#0c0c10)] px-1.5 py-0.5 font-mono text-[10px]',
              accent ? 'text-amber-400' : 'text-[#83858f]'
            )}
          >
            {selected.badge}
          </span>
        )}
        {triggerAdornment}
        <span
          className={cn(
            'shrink-0 transition-transform duration-150',
            open && 'rotate-180',
            accent ? 'text-amber-500' : 'text-[#83858f]'
          )}
        >
          <ChevronDown size={15} />
        </span>
      </button>
      {menu}
    </div>
  )
}
