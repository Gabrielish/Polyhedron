import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'

export const TOOLTIP_SURFACE_CLASS =
  'rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] shadow-[0_4px_12px_rgba(0,0,0,0.28)]'

export const TOOLTIP_MULTILINE_SURFACE_CLASS =
  'rounded-xl border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-3 py-1.5 text-[11px] font-medium leading-snug text-[var(--poly-fg,#f1f1f1)] shadow-[0_4px_12px_rgba(0,0,0,0.28)]'

export function AppTooltip({
  label,
  children,
  placement = 'top',
  focusable = true,
  multiline = false,
  disabled = false,
  content,
  className
}: {
  label: string
  children: ReactNode
  placement?: 'top' | 'bottom'
  focusable?: boolean
  multiline?: boolean
  disabled?: boolean
  content?: ReactNode
  className?: string
}): React.JSX.Element {
  const id = useId()
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null)
  const [clampedLeft, setClampedLeft] = useState<number | null>(null)
  const tooltipRef = useRef<HTMLSpanElement>(null)
  const suppressedUntilLeaveRef = useRef(false)

  const hide = (): void => {
    setAnchor(null)
    setClampedLeft(null)
  }

  const show = (event: SyntheticEvent<HTMLSpanElement>): void => {
    if (disabled || suppressedUntilLeaveRef.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    setAnchor({
      top: placement === 'bottom' ? rect.bottom + 8 : rect.top - 8,
      left: center
    })
    setClampedLeft(center)
  }

  useEffect(() => {
    if (disabled) hide()
  }, [disabled])

  useLayoutEffect(() => {
    if (!anchor || !tooltipRef.current) return
    const width = tooltipRef.current.offsetWidth
    const half = width / 2
    const margin = 10
    const nextLeft = Math.max(margin + half, Math.min(anchor.left, window.innerWidth - margin - half))
    if (nextLeft !== clampedLeft) setClampedLeft(nextLeft)
  }, [anchor, clampedLeft, label, content])

  return (
    <span
      className={className ?? 'inline-flex shrink-0 items-center'}
      tabIndex={focusable ? 0 : undefined}
      aria-label={label}
      aria-describedby={anchor && !disabled ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={() => {
        suppressedUntilLeaveRef.current = false
        hide()
      }}
      onPointerDown={() => {
        suppressedUntilLeaveRef.current = true
        hide()
      }}
      onFocus={show}
      onBlur={() => {
        suppressedUntilLeaveRef.current = false
        hide()
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') hide()
      }}
    >
      {children}
      {anchor && !disabled && createPortal(
        <span
          ref={tooltipRef}
          className={`pointer-events-none fixed z-[10000] -translate-x-1/2 ${placement === 'top' ? '-translate-y-full' : ''}`}
          style={{ top: anchor.top, left: clampedLeft ?? anchor.left }}
        >
          <span
            id={id}
            role="tooltip"
            className={`inline-block ${placement === 'top' ? 'poly-tooltip-in-top' : 'poly-tooltip-in-bottom'} ${multiline ? `max-w-80 whitespace-pre-line break-words text-left ${TOOLTIP_MULTILINE_SURFACE_CLASS}` : `whitespace-nowrap ${TOOLTIP_SURFACE_CLASS}`}`}
          >
            {content ?? label}
          </span>
        </span>,
        document.body
      )}
    </span>
  )
}
