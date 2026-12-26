import { useTheme } from '@/context/ThemeContext'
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
  const { accent, appIconStyle, accentForeground } = useTheme()
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const inverted = appIconStyle === 'accent-dragon'
  const bg = inverted ? (isMacOS && !prefersDark ? '#F4F1ED' : '#101010') : accent
  const fg = inverted ? accent : accentForeground === 'white' ? '#FFFFFF' : '#101010'

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[13px] border border-white/15',
        className
      )}
      style={{
        backgroundColor: bg,
        backgroundImage:
          'linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.02) 45%, rgba(0,0,0,0.22) 100%)'
      }}
    >
      <svg aria-hidden="true" viewBox="0 0 1551 1814" className={cn('h-6 w-6', markClassName)}>
        <path d={LOGO_PATH} fill={fg} />
      </svg>
    </span>
  )
}
