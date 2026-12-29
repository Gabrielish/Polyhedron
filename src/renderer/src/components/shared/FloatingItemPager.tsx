import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'

interface FloatingItemPagerProps {
  /** Route pathname where this pager belongs so keep-alive tabs don't overlap. */
  activePath: string
  /** 1-based current index (0 if nothing selected). */
  current: number
  /** Total navigable items in the active category/tree. */
  total: number
  onFirst: () => void
  onPrev: () => void
  onNext: () => void
  onLast: () => void
}

const BTN_BASE =
  'inline-flex h-7 cursor-pointer items-center rounded border border-[#1f2329] bg-[#131518] px-2 text-xs font-medium text-neutral-400 transition-colors hover:border-[#2a2f37] hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40'

export function FloatingItemPager({
  activePath,
  current,
  total,
  onFirst,
  onPrev,
  onNext,
  onLast
}: FloatingItemPagerProps): React.JSX.Element | null {
  const { pathname } = useLocation()
  if (pathname !== activePath || total <= 0) return null

  const safeCurrent = Math.max(1, Math.min(total, current || 1))

  return createPortal(
    <div className="translation-pagination-footer flex shrink-0 items-center justify-end gap-4">
      <div className="translation-pagination-controls relative flex items-center gap-2">
        <SeasonalSearchFrost frostOnly pillInset />
        <span className="translation-page-indicator relative z-20 font-mono text-[11px] tabular-nums text-neutral-400">
          {safeCurrent.toLocaleString()} of {total.toLocaleString()}
        </span>
        <div className="relative z-20 flex items-center gap-1">
          <button
            type="button"
            className={BTN_BASE}
            disabled={safeCurrent <= 1}
            onClick={onFirst}
            aria-label="First item"
          >
            <ChevronsLeft size={15} strokeWidth={1.65} aria-hidden="true" />
            First
          </button>
          <button
            type="button"
            className={BTN_BASE}
            disabled={safeCurrent <= 1}
            onClick={onPrev}
            aria-label="Previous item"
          >
            <ChevronLeft size={15} strokeWidth={1.65} aria-hidden="true" />
            Prev
          </button>
          <button
            type="button"
            className={BTN_BASE}
            disabled={safeCurrent >= total}
            onClick={onNext}
            aria-label="Next item"
          >
            <ChevronRight size={15} strokeWidth={1.65} aria-hidden="true" />
            Next
          </button>
          <button
            type="button"
            className={BTN_BASE}
            disabled={safeCurrent >= total}
            onClick={onLast}
            aria-label="Last item"
          >
            <ChevronsRight size={15} strokeWidth={1.65} aria-hidden="true" />
            Last
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
