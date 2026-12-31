import {
  Swords,
  WandSparkles,
  FolderKanban,
  GitBranch,
  Languages,
  LibraryBig,
  ListChecks
} from 'lucide-react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { SeasonalSearchFrost } from '@/components/shared/SeasonalSearchFrost'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/utils'
import { useTranslationSession } from '@/context/TranslationSession'
import {
  NAV_BAR_ITEMS,
  useTranslateToolbarCustomization,
  type NavBarItemId
} from '@/features/translate/utils/toolbarCustomization'

type NavItemConfig = { id: NavBarItemId; to: string; icon: React.ElementType; labelKey: string }
type NavGroupConfig = { label: string; icon: React.ElementType; items: NavItemConfig[] }

const NAV_ICON_BY_ID: Record<NavBarItemId, React.ElementType> = {
  translate: Languages,
  consistency: ListChecks,
  dialogues: GitBranch,
  'game-data': Swords,
  spells: WandSparkles
}

const NAV_ITEM_BY_ID: Record<NavBarItemId, NavItemConfig> = Object.fromEntries(
  NAV_BAR_ITEMS.map((item) => [
    item.id,
    { id: item.id, to: item.to, icon: NAV_ICON_BY_ID[item.id], labelKey: item.labelKey }
  ])
) as Record<NavBarItemId, NavItemConfig>

const BG3_REFERENCE_PATHS = new Set(['/dialogues', '/game-data', '/spells'])

function NavItem({
  to,
  icon: Icon,
  label,
  onActivate,
  forceActive
}: NavItemConfig & { label: string; onActivate?: () => void; forceActive?: boolean }): React.JSX.Element {
  const navigate = useNavigate()
  const location = useLocation()
  const [tooltipVisible, setTooltipVisible] = useState(false)
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 })

  useEffect(() => {
    setTooltipVisible(false)
  }, [location.key])

  useEffect(() => {
    const hideTooltip = () => setTooltipVisible(false)
    window.addEventListener('polyhedron:navigation-start', hideTooltip)
    window.addEventListener('blur', hideTooltip)
    return () => {
      window.removeEventListener('polyhedron:navigation-start', hideTooltip)
      window.removeEventListener('blur', hideTooltip)
    }
  }, [])

  const showTooltip = (
    event: React.MouseEvent<HTMLAnchorElement> | React.FocusEvent<HTMLAnchorElement>
  ) => {
    const rect = event.currentTarget.getBoundingClientRect()
    setTooltipPosition({ top: rect.top - 8, left: rect.left + rect.width / 2 })
    setTooltipVisible(true)
  }

  const navigateToItem = (event: React.MouseEvent<HTMLAnchorElement>) => {
    setTooltipVisible(false)
    if (onActivate) {
      event.preventDefault()
      onActivate()
      return
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }

    event.preventDefault()
    window.dispatchEvent(
      new CustomEvent('polyhedron:navigation-start', { detail: { pathname: to } })
    )
    startTransition(() => {
      navigate(to)
    })
  }

  return (
    <NavLink
      to={to}
      onClick={navigateToItem}
      aria-current={forceActive ? 'page' : undefined}
      onMouseEnter={showTooltip}
      onMouseLeave={() => setTooltipVisible(false)}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) showTooltip(event)
      }}
      onBlur={() => setTooltipVisible(false)}
      className={({ isActive }) =>
        cn(
          'flex h-9 w-full cursor-pointer select-none items-center gap-3 rounded-md px-2 transition-colors',
          (forceActive ?? isActive)
            ? 'bg-amber-500/14 text-amber-500'
            : 'text-neutral-400 hover:bg-[#1c1f24] hover:text-neutral-200'
        )
      }
    >
      <span className="flex w-8 shrink-0 items-center justify-center">
        <Icon size={17} />
      </span>
      <span className="flex-1 whitespace-nowrap text-xs font-medium opacity-0 transition-opacity duration-150 group-hover/sidebar:opacity-100">
        {label}
      </span>
      {tooltipVisible &&
        createPortal(
          <span
            className="pointer-events-none fixed z-[10000] -translate-x-1/2 -translate-y-full"
            style={{ top: tooltipPosition.top, left: tooltipPosition.left }}
          >
            <span
              role="tooltip"
              className="poly-tooltip-in-top inline-block whitespace-nowrap rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-elevated,#1a1a22)] px-2.5 py-1 text-[11px] font-medium leading-tight text-[var(--poly-fg,#f1f1f1)] shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
            >
              {label}
            </span>
          </span>,
          document.body
        )}
    </NavLink>
  )
}

function NavCapsule({
  group,
  translate
}: {
  group: NavGroupConfig
  translate: (key: string) => string
}): React.JSX.Element {
  const GroupIcon = group.icon
  return (
    <section className="mb-2 rounded-xl border border-[#1f2329] bg-[#131518]/70 px-2 py-2">
      <div className="flex h-8 items-center gap-3 px-2 text-neutral-600">
        <span className="flex w-8 shrink-0 items-center justify-center">
          <GroupIcon size={17} />
        </span>
        <span className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.12em] opacity-0 transition-opacity duration-150 group-hover/sidebar:opacity-100">
          {group.label}
        </span>
      </div>
      {group.items.map((item) => (
        <NavItem key={item.to} {...item} label={translate(item.labelKey)} />
      ))}
    </section>
  )
}

export function Sidebar({
  hidden = false
}: {
  hidden?: boolean
}): React.JSX.Element | null {
  const { t } = useAppTranslation('sidebar')
  const { theme } = useTheme()
  const { gameProfile, phase, modName } = useTranslationSession()
  const toolbarCustomization = useTranslateToolbarCustomization()
  const location = useLocation()
  const navigate = useNavigate()
  const [shouldRenderDock, setShouldRenderDock] = useState(!hidden)
  const dockRef = useRef<HTMLElement | null>(null)
  const prevHiddenRef = useRef(hidden)
  const pendingShowAnimRef = useRef(false)
  const hasActiveProject = phase === 'loaded' && modName.trim().length > 0
  // Reference tools are meaningful only while a translation project is open.
  // Keep them out of the navigation on the setup screen, where no project has
  // been entered yet.
  const showBg3Reference = gameProfile === 'bg3' && hasActiveProject

  const orderedNavItems = toolbarCustomization.nav.order
    .filter((id) => !toolbarCustomization.nav.hidden.includes(id))
    .map((id) => NAV_ITEM_BY_ID[id])
    .filter(
      (item): item is NavItemConfig =>
        Boolean(item) &&
        (item.to !== '/consistency' || hasActiveProject) &&
        (showBg3Reference || !BG3_REFERENCE_PATHS.has(item.to))
    )

  // If the user hides the currently open tab in Toolbar settings, move cleanly to the first visible tab.
  useEffect(() => {
    if (!hasActiveProject || orderedNavItems.length === 0) return
    const isManagedTab = NAV_BAR_ITEMS.some((item) => item.to === location.pathname)
    if (!isManagedTab) return
    if (!orderedNavItems.some((item) => item.to === location.pathname)) {
      navigate(orderedNavItems[0].to, { replace: true })
    }
  }, [hasActiveProject, location.pathname, navigate, orderedNavItems])
  useLayoutEffect(() => {
    const isFloatingDock = document.documentElement.dataset.theme === 'liquid-glass'
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!isFloatingDock || reduceMotion) {
      pendingShowAnimRef.current = false
      prevHiddenRef.current = hidden
      setShouldRenderDock(!hidden)
      return
    }

    if (hidden) {
      prevHiddenRef.current = true
      pendingShowAnimRef.current = false
      const dock = dockRef.current
      if (!dock) {
        setShouldRenderDock(false)
        return
      }
      const dockHeight = Math.ceil(dock.getBoundingClientRect().height) || 56
      const animation = dock.animate(
        [
          { transform: 'translate3d(-50%, 0, 0)', opacity: 1 },
          { transform: `translate3d(-50%, ${dockHeight + 36}px, 0)`, opacity: 0 }
        ],
        { duration: 180, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
      )
      animation.onfinish = () => setShouldRenderDock(false)
      return () => animation.cancel()
    }

    if (prevHiddenRef.current) {
      prevHiddenRef.current = false
      pendingShowAnimRef.current = true
      setShouldRenderDock(true)
    }
    return undefined
  }, [hidden])

  useLayoutEffect(() => {
    if (!shouldRenderDock || hidden || !pendingShowAnimRef.current) return
    const dock = dockRef.current
    if (!dock) return
    const dockHeight = Math.ceil(dock.getBoundingClientRect().height) || 56
    const animation = dock.animate(
      [
        { transform: `translate3d(-50%, ${dockHeight + 36}px, 0)`, opacity: 0 },
        { transform: 'translate3d(-50%, 0, 0)', opacity: 1 }
      ],
      { duration: 210, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'none' }
    )
    animation.onfinish = () => {
      pendingShowAnimRef.current = false
      window.dispatchEvent(new Event('polyhedron:dock-settled'))
    }
    return () => animation.cancel()
  }, [shouldRenderDock, hidden])

  if (!shouldRenderDock) return null
  return (
    <aside ref={dockRef} className="sidebar-shell group/sidebar fixed top-0 left-0 z-40 flex h-screen w-16 flex-col overflow-hidden border-r border-[#1f2329] bg-[#0f1114] transition-[width] duration-200 hover:w-72">
      {theme === 'liquid-glass' && <SeasonalSearchFrost frostOnly pillInset />}
      <nav className="sidebar-nav relative z-20 flex-1 overflow-y-auto px-2 py-3">
        {theme === 'liquid-glass' ? (
          orderedNavItems.length > 0 ? (
            <NavCapsule
              group={{ label: 'Navigation', icon: FolderKanban, items: orderedNavItems }}
              translate={t}
            />
          ) : null
        ) : (
          [
            {
              label: 'Localization',
              icon: FolderKanban,
              items: orderedNavItems.filter((item) => !BG3_REFERENCE_PATHS.has(item.to))
            },
            {
              label: 'Game Reference',
              icon: LibraryBig,
              items: orderedNavItems.filter((item) => BG3_REFERENCE_PATHS.has(item.to))
            }
          ].map((group) =>
            group.items.length > 0 ? (
              <NavCapsule key={group.label} group={group} translate={t} />
            ) : null
          )
        )}
      </nav>
    </aside>
  )
}
