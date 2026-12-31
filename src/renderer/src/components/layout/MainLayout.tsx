import { Outlet, useLocation } from 'react-router-dom'
import { memo, useEffect, useRef, useState } from 'react'
import { ScanSearch } from 'lucide-react'
import { useTranslationSession } from '@/context/TranslationSession'
import { QuickSearchModal } from '@/components/shared/QuickSearchModal'
import { useDockClearance } from '@/hooks/useDockClearance'
import { useWorkspacePrewarm } from '@/hooks/useWorkspacePrewarm'
import { CloudSyncMenu } from './CloudSyncMenu'
import { TitleBar } from './TitleBar'
import { TitleBarGlossaryButton } from './TitleBarGlossaryButton'
import { TitleBarUpdatePill } from './TitleBarUpdatePill'
import { Sidebar } from './Sidebar'
import { RouteLoadingSkeleton } from './RouteLoadingSkeleton'
import { WhatsNewModal } from '@/components/shared/WhatsNewModal'
import { SettingsModal } from '@/features/settings/SettingsModal'
import { ProjectModal, type ProjectModalMode } from '@/features/translate/components/ProjectModal'
import { TranslatePage } from '@/pages/TranslatePage'
import { ConsistencyPage } from '@/pages/ConsistencyPage'
import { DialogueNodesPage } from '@/pages/DialogueNodesPage'
import { ReferencePage } from '@/pages/ReferencePage'
import { SpellsPage } from '@/pages/SpellsPage'

const KEEP_ALIVE_TABS = [
  { path: '/translate', Component: TranslatePage },
  { path: '/consistency', Component: ConsistencyPage },
  { path: '/dialogues', Component: DialogueNodesPage },
  { path: '/game-data', Component: ReferencePage },
  { path: '/spells', Component: SpellsPage }
] as const

const KEEP_ALIVE_PATH_SET = new Set<string>(KEEP_ALIVE_TABS.map((tab) => tab.path))

const KeepAliveTabPane = memo(function KeepAliveTabPane({
  Component,
  isActive
}: {
  Component: React.ComponentType
  isActive: boolean
}): React.JSX.Element {
  return (
    <div
      className={isActive ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
      aria-hidden={!isActive}
    >
      <Component />
    </div>
  )
})

const QuickSearchController = memo(function QuickSearchController(): React.JSX.Element {
  const session = useTranslationSession()
  const [quickSearchQuery, setQuickSearchQuery] = useState('')
  const [quickSearchOpen, setQuickSearchOpen] = useState(false)
  const [quickSearchMenu, setQuickSearchMenu] = useState<{ x: number; y: number; query: string } | null>(null)

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('[role="dialog"], input, textarea, [contenteditable="true"]')) return
      const selectedText = window.getSelection()?.toString().trim()
      if (!selectedText) return
      event.preventDefault()
      setQuickSearchMenu({ x: event.clientX, y: event.clientY, query: selectedText })
    }
    document.addEventListener('contextmenu', handleContextMenu)
    return () => document.removeEventListener('contextmenu', handleContextMenu)
  }, [])

  return (
    <>
      <QuickSearchModal
        open={quickSearchOpen}
        initialQuery={quickSearchQuery}
        entries={session.entries}
        onClose={() => setQuickSearchOpen(false)}
      />
      {quickSearchMenu && (
        <div className="fixed inset-0 z-[4500]" onMouseDown={() => setQuickSearchMenu(null)}>
          <div
            role="menu"
            className="poly-dropdown-in fixed z-[4501] overflow-hidden rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#141418)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.22)] select-none"
            style={{
              left: Math.max(8, Math.min(quickSearchMenu.x, window.innerWidth - 156)),
              top: Math.max(8, Math.min(quickSearchMenu.y, window.innerHeight - 48))
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuickSearchQuery(quickSearchMenu.query)
                setQuickSearchMenu(null)
                setQuickSearchOpen(true)
              }}
              className="group flex h-7.5 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3 text-left text-[12.5px] font-medium text-[var(--poly-fg-soft,#d8dae3)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white"
            >
              <ScanSearch size={13.5} className="shrink-0 text-[#8b8d98] transition-colors group-hover:text-white" />
              Quick Search
            </button>
          </div>
        </div>
      )}
    </>
  )
})

export function MainLayout(): React.JSX.Element {
  const session = useTranslationSession()
  const [navigationDockHidden, setNavigationDockHidden] = useState(
    () => localStorage.getItem('polyhedron-navigation-dock-hidden') === 'true'
  )
  const [routeLoading, setRouteLoading] = useState(false)
  const [loadingPathname, setLoadingPathname] = useState<string | null>(null)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialSection, setSettingsInitialSection] = useState<'general' | 'cloud' | undefined>(undefined)
  const [projectModalState, setProjectModalState] = useState<{ open: boolean; mode: ProjectModalMode }>({
    open: false,
    mode: 'new'
  })
  const [appVersion, setAppVersion] = useState('')
  useEffect(() => {
    let active = true
    void window.api.app.getVersion().then((version) => {
      if (!active) return
      setAppVersion(version)
      const previousVersion = localStorage.getItem('polyhedron-whats-new-last-version')
      localStorage.setItem('polyhedron-whats-new-last-version', version)
      if (previousVersion !== version) setWhatsNewOpen(true)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  useEffect(() => {
    localStorage.setItem('polyhedron-navigation-dock-hidden', String(navigationDockHidden))
  }, [navigationDockHidden])
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('polyhedron-scrollbars-auto-hide')
    const timers = new WeakMap<Element, number>()

    const showScrollbar = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      target.classList.add('polyhedron-scrollbars-visible')
      const previousTimer = timers.get(target)
      if (previousTimer !== undefined) window.clearTimeout(previousTimer)
      timers.set(
        target,
        window.setTimeout(() => target.classList.remove('polyhedron-scrollbars-visible'), 1500)
      )
    }

    document.addEventListener('scroll', showScrollbar, true)
    return () => {
      document.removeEventListener('scroll', showScrollbar, true)
      root.classList.remove('polyhedron-scrollbars-auto-hide')
    }
  }, [])
  const location = useLocation()
  const isLoaded = session.phase === 'loaded'
  const effectiveDockHidden = navigationDockHidden || !isLoaded
  useDockClearance(location.pathname, effectiveDockHidden)
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const sessionScopeKey = isLoaded
    ? `${session.storedPath ?? session.inputPath ?? session.modName}|${session.sourceLang}|${session.targetLang}`
    : ''
  useWorkspacePrewarm(isLoaded, sessionScopeKey)
  const [visitedTabs, setVisitedTabs] = useState<string[]>([])
  const visitedTabsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!isLoaded) {
      visitedTabsRef.current = new Set()
      setVisitedTabs([])
      return
    }
    if (KEEP_ALIVE_PATH_SET.has(location.pathname)) {
      const next = new Set([location.pathname])
      visitedTabsRef.current = next
      setVisitedTabs([location.pathname])
    } else {
      visitedTabsRef.current = new Set()
      setVisitedTabs([])
    }
    // Reset kept-alive tabs only when switching to a different project/session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, sessionScopeKey])

  useEffect(() => {
    if (!isLoaded || !KEEP_ALIVE_PATH_SET.has(location.pathname)) return
    if (visitedTabsRef.current.has(location.pathname)) return
    visitedTabsRef.current.add(location.pathname)
    setVisitedTabs((prev) => (prev.includes(location.pathname) ? prev : [...prev, location.pathname]))
  }, [isLoaded, location.pathname])

  const isKeepAliveRoute = isLoaded && KEEP_ALIVE_PATH_SET.has(location.pathname)

  const toggleNavigationDock = () => setNavigationDockHidden((hidden) => !hidden)

  useEffect(() => {
    const handleNavigationStart = (event: Event) => {
      const pathname = (event as CustomEvent<{ pathname?: string }>).detail?.pathname
      if (pathname && pathname === location.pathname) return
      // Instant switch for already-mounted keep-alive tabs — no skeleton flash!
      if (isLoaded && pathname && visitedTabsRef.current.has(pathname)) return
      setLoadingPathname(pathname ?? null)
      setRouteLoading(true)
    }
    window.addEventListener('polyhedron:navigation-start', handleNavigationStart)
    return () => window.removeEventListener('polyhedron:navigation-start', handleNavigationStart)
  }, [isLoaded, location.pathname])

  useEffect(() => {
    setRouteLoading(false)
    setLoadingPathname(null)
  }, [location.pathname])

  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === ',') {
        event.preventDefault()
        setSettingsOpen((open) => !open)
      } else if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'n'
      ) {
        event.preventDefault()
        setProjectModalState({ open: true, mode: 'new' })
      }
    }
    const handleOpenProjectModal = (event: Event) => {
      const mode = (event as CustomEvent<{ mode?: ProjectModalMode }>).detail?.mode ?? 'new'
      setProjectModalState({ open: true, mode })
    }
    const handleOpenSettings = (event: Event) => {
      const section = (event as CustomEvent<{ section?: 'general' | 'cloud' }>).detail?.section
      setSettingsInitialSection(section)
      setSettingsOpen(true)
    }
    window.addEventListener('keydown', handleShortcuts)
    window.addEventListener('polyhedron:open-project-modal', handleOpenProjectModal)
    window.addEventListener('polyhedron:open-settings', handleOpenSettings)
    return () => {
      window.removeEventListener('keydown', handleShortcuts)
      window.removeEventListener('polyhedron:open-project-modal', handleOpenProjectModal)
      window.removeEventListener('polyhedron:open-settings', handleOpenSettings)
    }
  }, [])

  return (
    <div className="flex h-screen w-screen bg-neutral-950">
      <Sidebar hidden={effectiveDockHidden} />
      <div className={`app-content-shell relative flex min-w-0 flex-1 flex-col ${effectiveDockHidden ? 'ml-0' : 'ml-14'}`}>
        <TitleBar
          navigationDockHidden={navigationDockHidden}
          onToggleNavigationDock={toggleNavigationDock}
          onOpenWhatsNew={() => setWhatsNewOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenProjectModal={(mode) => setProjectModalState({ open: true, mode })}
        />
        <div
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          className={`pointer-events-none absolute top-0 z-[2000] flex h-11 items-center gap-2 ${isMacOS ? 'right-3' : 'right-[114px]'}`}
        >
          <div className="pointer-events-auto flex items-center">
            <TitleBarUpdatePill />
          </div>
          <div className="pointer-events-auto flex items-center">
            <TitleBarGlossaryButton />
          </div>
          <div className="pointer-events-auto flex items-center">
            <CloudSyncMenu />
          </div>
        </div>
        <main className="app-route-viewport relative polyhedron-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
          {isLoaded &&
            KEEP_ALIVE_TABS.map(({ path, Component }) => {
              const isMounted = visitedTabs.includes(path) || location.pathname === path
              if (!isMounted) return null
              const isActive = location.pathname === path && !routeLoading
              return (
                <KeepAliveTabPane
                  key={`${sessionScopeKey}:${path}`}
                  Component={Component}
                  isActive={isActive}
                />
              )
            })}
          {!isKeepAliveRoute && !routeLoading && (
            <Outlet context={{ onOpenWhatsNew: () => setWhatsNewOpen(true) }} />
          )}
          {routeLoading && (
            <div className="absolute inset-0 z-40 flex min-h-0 flex-col">
              <RouteLoadingSkeleton pathname={loadingPathname ?? location.pathname} />
            </div>
          )}
        </main>
      </div>
      <QuickSearchController />
      <SettingsModal
        open={settingsOpen}
        initialSection={settingsInitialSection}
        onClose={() => {
          setSettingsOpen(false)
          setSettingsInitialSection(undefined)
        }}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
      />
      <ProjectModal
        open={projectModalState.open}
        initialMode={projectModalState.mode}
        onClose={() => setProjectModalState((current) => ({ ...current, open: false }))}
      />
      <WhatsNewModal open={whatsNewOpen} version={appVersion} onClose={() => setWhatsNewOpen(false)} />
    </div>
  )
}
