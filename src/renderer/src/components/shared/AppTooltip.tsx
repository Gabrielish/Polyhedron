import { useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'

export function AppTooltip({
  label,
  children,
  placement = 'top',
  focusable = true,
  multiline = false,
  content,
  className
}: {
  label: string
  children: ReactNode
  placement?: 'top' | 'bottom'
  focusable?: boolean
  multiline?: boolean
  content?: ReactNode
  className?: string
}): React.JSX.Element {
  const id = useId()
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const show = (event: SyntheticEvent<HTMLSpanElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    setPosition({
      top: placement === 'bottom' ? rect.bottom + 8 : rect.top - 8,
      left: rect.left + rect.width / 2
    })
  }
  return (
    <span
      className={className ?? 'inline-flex shrink-0 items-center'}
      tabIndex={focusable ? 0 : undefined}
      aria-label={label}
      aria-describedby={position ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={() => setPosition(null)}
      onFocus={show}
      onBlur={() => setPosition(null)}
      onKeyDown={event => { if (event.key === 'Escape') setPosition(null) }}
    >
      {children}
      {position && createPortal(
        <span id={id} role="tooltip" className={`pointer-events-none fixed z-[5000] -translate-x-1/2 ${placement === 'top' ? '-translate-y-full' : ''} ${multiline ? 'max-w-80 whitespace-pre-line break-words text-left' : 'whitespace-nowrap'} rounded-md border border-neutral-700 bg-[#131518] px-2 py-1.5 text-[10px] font-medium leading-tight text-neutral-200 shadow-2xl`} style={position}>
          {content ?? label}
        </span>, document.body
      )}
    </span>
  )
}
