import logoSvg from '@/assets/polyhedron-logo.svg?raw'
import { cn } from '@/lib/utils'

const LOGO_PATH = logoSvg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1] ?? ''

export function PolyhedronMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 1551 1814" xmlns="http://www.w3.org/2000/svg">
      <path fill="currentColor" d={LOGO_PATH} />
    </svg>
  )
}

export function AppIconBadge({
  className,
  markClassName
}: {
  className?: string
  markClassName?: string
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[13px] border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] text-[#bcbdc5]',
        className
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 1551 1814" className={cn('h-6 w-6', markClassName)}>
        <path d={LOGO_PATH} fill="currentColor" />
      </svg>
    </span>
  )
}
