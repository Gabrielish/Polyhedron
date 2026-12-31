import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  FolderX,
  PanelBottom,
  RefreshCw,
  SquarePaddingBottom
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import logoSvg from '@/assets/polyhedron-logo.svg?raw'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { ChangeHistoryButton } from '@/components/shared/ChangeHistoryButton'
import { NotesButton } from '@/components/shared/NotesButton'
import { useTranslationSession } from '@/context/TranslationSession'
import type { ModInfo } from '@/types'
import type { ProjectModalMode } from '@/features/translate/components/ProjectModal'

type AppRegionStyle = React.CSSProperties & { WebkitAppRegion?: string }

const DRAG: AppRegionStyle = { WebkitAppRegion: 'drag' }
const NO_DRAG: AppRegionStyle = { WebkitAppRegion: 'no-drag' }
const LOGO_PATH = logoSvg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1] ?? ''
const ICON_BUTTON_CLASS =
  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#bcbdc5] transition-colors hover:bg-[var(--poly-surface-elevated,#232326)] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#bcbdc5]'

const MENU_PANEL_BASE_CLASS =
  'fixed z-[5000] overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] shadow-[0_4px_12px_rgba(0,0,0,0.22)] select-none'

const MENU_PANEL_CLASS = `poly-dropdown-in ${MENU_PANEL_BASE_CLASS}`

const MENU_ITEM_CLASS =
  'flex h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 text-left text-[13px] font-normal text-[var(--poly-fg,#d4d5dc)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white disabled:cursor-not-allowed disabled:opacity-50'

export function TitleBar({
  navigationDockHidden,
  onToggleNavigationDock,
  onOpenSettings,
  onOpenProjectModal
}: {
  navigationDockHidden: boolean
  onToggleNavigationDock: () => void
  onOpenWhatsNew?: () => void
  onOpenSettings?: () => void
  onOpenProjectModal?: (mode: ProjectModalMode) => void
}): React.JSX.Element {
  const [isMaximized, setIsMaximized] = useState(false)
  const [isCloseHovered, setIsCloseHovered] = useState(false)
  const [appVersion, setAppVersion] = useState('')
  const [brandMenuOpen, setBrandMenuOpen] = useState(false)
  const [brandMenuPos, setBrandMenuPos] = useState<{ top: number; left: number }>({ top: 42, left: 10 })
  const [fileSubmenuOpen, setFileSubmenuOpen] = useState(false)
  const [fileSubmenuPos, setFileSubmenuPos] = useState<{ top: number; left: number; side: 'right' | 'left' }>({
    top: 42,
    left: 224,
    side: 'right'
  })
  const [openSubmenuOpen, setOpenSubmenuOpen] = useState(false)
  const [openSubmenuPos, setOpenSubmenuPos] = useState<{ top: number; left: number; side: 'right' | 'left' }>({
    top: 74,
    left: 454,
    side: 'right'
  })
  const [localProjects, setLocalProjects] = useState<ModInfo[]>([])
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const brandTriggerRef = useRef<HTMLButtonElement>(null)
  const brandMenuRef = useRef<HTMLDivElement>(null)
  const fileTriggerRef = useRef<HTMLButtonElement>(null)
  const fileSubmenuRef = useRef<HTMLDivElement>(null)
  const openTriggerRef = useRef<HTMLButtonElement>(null)
  const openSubmenuRef = useRef<HTMLDivElement>(null)
  const fileCloseTimerRef = useRef<number | null>(null)
  const openCloseTimerRef = useRef<number | null>(null)
  const projectsLoadingRef = useRef(false)
  const manualUpdateCheckRef = useRef(false)
  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const { t } = useAppTranslation('common')
  const { t: tTranslate } = useAppTranslation('translate')
  const session = useTranslationSession()
  const navigate = useNavigate()

  const clearSubmenuTimers = useCallback(() => {
    if (fileCloseTimerRef.current !== null) {
      window.clearTimeout(fileCloseTimerRef.current)
      fileCloseTimerRef.current = null
    }
    if (openCloseTimerRef.current !== null) {
      window.clearTimeout(openCloseTimerRef.current)
      openCloseTimerRef.current = null
    }
  }, [])

  const closeAllMenus = useCallback(() => {
    clearSubmenuTimers()
    setBrandMenuOpen(false)
    setFileSubmenuOpen(false)
    setOpenSubmenuOpen(false)
  }, [clearSubmenuTimers])

  const loadLocalProjects = useCallback(() => {
    if (projectsLoadingRef.current) return
    projectsLoadingRef.current = true
    void window.api.mod
      .getAll({ lang1: session.sourceLang, lang2: session.targetLang })
      .then(setLocalProjects)
      .catch(() => undefined)
      .finally(() => {
        projectsLoadingRef.current = false
      })
  }, [session.sourceLang, session.targetLang])

  useEffect(() => {
    loadLocalProjects()
  }, [loadLocalProjects])

  useEffect(() => {
    window.api.app.getVersion().then(setAppVersion).catch(() => undefined)
    window.api.window.isMaximized().then(setIsMaximized)
    return window.api.window.onMaximizeChange(setIsMaximized)
  }, [])

  useEffect(() => {
    const handleProjectsChanged = () => loadLocalProjects()
    window.addEventListener('polyhedron:projects-changed', handleProjectsChanged)
    return () => window.removeEventListener('polyhedron:projects-changed', handleProjectsChanged)
  }, [loadLocalProjects])

  useEffect(() => {
    if (!window.api?.update?.onState) return
    return window.api.update.onState((state) => {
      if (state.status === 'checking') {
        setCheckingUpdates(true)
        return
      }
      setCheckingUpdates(false)
      if (state.status === 'not-available' && manualUpdateCheckRef.current) {
        manualUpdateCheckRef.current = false
        toast.success(`Polyhedron v${state.version || appVersion || '1.0.5'} is up to date.`)
      } else if (state.status !== 'downloading') {
        manualUpdateCheckRef.current = false
      }
    })
  }, [appVersion])

  useEffect(() => {
    if (!brandMenuOpen) return
    const updatePosition = () => {
      const rect = brandTriggerRef.current?.getBoundingClientRect()
      if (!rect) return
      setBrandMenuPos({ top: rect.bottom + 6, left: rect.left })
    }
    updatePosition()
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        brandTriggerRef.current?.contains(target) ||
        brandMenuRef.current?.contains(target) ||
        fileSubmenuRef.current?.contains(target) ||
        openSubmenuRef.current?.contains(target)
      ) {
        return
      }
      closeAllMenus()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAllMenus()
    }
    const handleClose = () => closeAllMenus()
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('blur', handleClose)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('blur', handleClose)
    }
  }, [brandMenuOpen, closeAllMenus])

  useEffect(() => {
    if (!brandMenuOpen) return
    loadLocalProjects()
  }, [brandMenuOpen, loadLocalProjects])

  useEffect(() => clearSubmenuTimers, [clearSubmenuTimers])

  const openFileSubmenu = () => {
    if (fileCloseTimerRef.current !== null) {
      window.clearTimeout(fileCloseTimerRef.current)
      fileCloseTimerRef.current = null
    }
    if (fileSubmenuOpen) return
    const menuRect = brandMenuRef.current?.getBoundingClientRect()
    const triggerRect = fileTriggerRef.current?.getBoundingClientRect()
    if (menuRect && triggerRect) {
      const submenuWidth = 232
      const flipLeft = menuRect.right + 6 + submenuWidth > window.innerWidth - 8
      const left = flipLeft
        ? Math.max(8, menuRect.left - submenuWidth - 6)
        : menuRect.right + 6
      setFileSubmenuPos({ top: Math.max(8, triggerRect.top - 6), left, side: flipLeft ? 'left' : 'right' })
    }
    setFileSubmenuOpen(true)
  }

  const scheduleCloseFileSubmenu = () => {
    if (fileCloseTimerRef.current !== null) window.clearTimeout(fileCloseTimerRef.current)
    fileCloseTimerRef.current = window.setTimeout(() => {
      fileCloseTimerRef.current = null
      setFileSubmenuOpen(false)
      setOpenSubmenuOpen(false)
    }, 160)
  }

  const closeOpenSubmenuImmediately = () => {
    if (openCloseTimerRef.current !== null) {
      window.clearTimeout(openCloseTimerRef.current)
      openCloseTimerRef.current = null
    }
    setOpenSubmenuOpen(false)
  }

  const openProjectsSubmenu = () => {
    if (openCloseTimerRef.current !== null) {
      window.clearTimeout(openCloseTimerRef.current)
      openCloseTimerRef.current = null
    }
    if (fileCloseTimerRef.current !== null) {
      window.clearTimeout(fileCloseTimerRef.current)
      fileCloseTimerRef.current = null
    }
    if (openSubmenuOpen) return
    const fileRect = fileSubmenuRef.current?.getBoundingClientRect()
    const triggerRect = openTriggerRef.current?.getBoundingClientRect()
    if (fileRect && triggerRect) {
      const submenuWidth = 264
      const flipLeft = fileRect.right + 6 + submenuWidth > window.innerWidth - 8
      const left = flipLeft
        ? Math.max(8, fileRect.left - submenuWidth - 6)
        : fileRect.right + 6
      setOpenSubmenuPos({
        top: Math.max(8, Math.min(triggerRect.top - 6, window.innerHeight - 240)),
        left,
        side: flipLeft ? 'left' : 'right'
      })
    }
    setOpenSubmenuOpen(true)
  }

  const scheduleCloseOpenSubmenu = () => {
    if (openCloseTimerRef.current !== null) window.clearTimeout(openCloseTimerRef.current)
    openCloseTimerRef.current = window.setTimeout(() => {
      openCloseTimerRef.current = null
      setOpenSubmenuOpen(false)
    }, 160)
  }

  const toggleBrandMenu = () => {
    if (!brandMenuOpen) {
      const rect = brandTriggerRef.current?.getBoundingClientRect()
      if (rect) setBrandMenuPos({ top: rect.bottom + 6, left: rect.left })
      setBrandMenuOpen(true)
    } else {
      closeAllMenus()
    }
  }

  const triggerProjectModal = (mode: ProjectModalMode) => {
    closeAllMenus()
    if (onOpenProjectModal) {
      onOpenProjectModal(mode)
      return
    }
    window.dispatchEvent(new CustomEvent('polyhedron:open-project-modal', { detail: { mode } }))
  }

  const handleOpenProjectDirect = async (mod: ModInfo) => {
    closeAllMenus()
    if (session.phase === 'loaded' && session.modName === mod.name && session.storedPath === mod.lastFilePath) {
      navigate('/translate')
      return
    }
    if (!mod.lastFilePath) {
      triggerProjectModal('manage')
      return
    }
    try {
      if (session.phase === 'loaded') {
        await session.saveNow().catch(() => undefined)
      }
      navigate('/translate')
      await session.loadSession(
        mod.lastFilePath,
        session.sourceLang,
        session.targetLang,
        mod.name,
        { storedPath: mod.lastFilePath, gameProfile: mod.gameProfile ?? session.gameProfile }
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to open project.')
    }
  }

  const handleCloseProject = async () => {
    closeAllMenus()
    if (session.phase === 'loaded') {
      await session.saveNow().catch(() => undefined)
    }
    session.resetSession()
    navigate('/translate')
  }

  const handleOpenSettings = () => {
    closeAllMenus()
    onOpenSettings?.()
  }

  const handleCheckForUpdates = () => {
    closeAllMenus()
    if (!window.api?.update?.check || checkingUpdates) return
    manualUpdateCheckRef.current = true
    setCheckingUpdates(true)
    void window.api.update.check().catch((error) => {
      manualUpdateCheckRef.current = false
      setCheckingUpdates(false)
      toast.error(error instanceof Error ? error.message : 'Unable to check for updates.')
    })
  }

  const shortcutPrefix = isMacOS ? '⌘' : 'Ctrl+'

  return (
    <div
      style={NO_DRAG}
      onDoubleClick={(event) => {
        const target = event.target
        // Ignore synthetic double-clicks bubbled up through React portals (e.g. Project History, Glossary, To-Do List).
        if (!(target instanceof Node) || !event.currentTarget.contains(target)) return
        if (
          target instanceof Element &&
          target.closest('button, input, textarea, select, [role="button"], [role="menu"], [role="menuitem"], [role="dialog"]')
        ) {
          return
        }
        window.api.window.maximize()
      }}
      className="poly-titlebar relative z-[200] flex h-11 w-full shrink-0 items-center border-b border-[var(--poly-border,#1f2329)] bg-[var(--poly-surface-sidebar,#0f1114)] select-none"
    >
      <div style={DRAG} className="h-full flex-1" />

      <div
        style={NO_DRAG}
        className={`absolute top-0 z-[100] flex h-full items-center gap-1 ${isMacOS ? 'left-[82px]' : 'left-2.5'}`}
      >
        <div className="relative mr-1 flex items-center">
          <button
            ref={brandTriggerRef}
            type="button"
            aria-label="Polyhedron menu"
            aria-haspopup="menu"
            aria-expanded={brandMenuOpen}
            onClick={toggleBrandMenu}
            className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-[var(--poly-surface-elevated,#232326)] hover:text-white ${
              brandMenuOpen ? 'bg-[var(--poly-surface-elevated,#232326)] text-white' : 'text-[#bcbdc5]'
            }`}
          >
            <svg
              aria-hidden="true"
              className="titlebar-brand-logo h-[18px] w-[16px] shrink-0"
              viewBox="0 0 1551 1814"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path fill="currentColor" d={LOGO_PATH} />
            </svg>
            <ChevronDown
              size={12}
              strokeWidth={2}
              className={`shrink-0 transition-transform duration-150 ${brandMenuOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {brandMenuOpen &&
            createPortal(
              <>
                <div
                  ref={brandMenuRef}
                  role="menu"
                  aria-label="Polyhedron menu"
                  style={{ top: brandMenuPos.top, left: brandMenuPos.left, transformOrigin: 'top left' }}
                  className={`${MENU_PANEL_CLASS} min-w-[216px]`}
                >
                  <div className="p-1.5 space-y-0.5">
                    <button
                      ref={fileTriggerRef}
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={fileSubmenuOpen}
                      onMouseEnter={openFileSubmenu}
                      onMouseLeave={scheduleCloseFileSubmenu}
                      onClick={openFileSubmenu}
                      className={`${MENU_ITEM_CLASS} ${
                        fileSubmenuOpen ? 'bg-[var(--poly-surface-elevated,#23232a)] text-white' : ''
                      }`}
                    >
                      <span>File</span>
                      <ChevronRight size={13} className="shrink-0 text-[#7c7d85]" />
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseEnter={() => {
                        clearSubmenuTimers()
                        setFileSubmenuOpen(false)
                        setOpenSubmenuOpen(false)
                      }}
                      onClick={handleOpenSettings}
                      className={MENU_ITEM_CLASS}
                    >
                      <span>Settings</span>
                      <span className="font-mono text-[11px] text-[#6d6f79]">{shortcutPrefix},</span>
                    </button>
                  </div>
                  <div className="border-t border-[var(--poly-border,#1f1f26)]" />
                  <div
                    className="p-1.5"
                    onMouseEnter={() => {
                      clearSubmenuTimers()
                      setFileSubmenuOpen(false)
                      setOpenSubmenuOpen(false)
                    }}
                  >
                    <div className="px-2.5 py-1.5 text-[13px] text-[#7c7d85]">
                      Version {appVersion || '—'}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={checkingUpdates}
                      onClick={handleCheckForUpdates}
                      className={MENU_ITEM_CLASS}
                    >
                      <span className="flex items-center gap-2">
                        {checkingUpdates && <RefreshCw size={13} className="shrink-0 animate-spin text-[#bcbdc5]" />}
                        <span>{checkingUpdates ? 'Checking for Updates…' : 'Check for Updates'}</span>
                      </span>
                    </button>
                  </div>
                </div>

                {fileSubmenuOpen && (
                  <div
                    ref={fileSubmenuRef}
                    role="menu"
                    aria-label="File menu"
                    style={{
                      top: fileSubmenuPos.top,
                      left: fileSubmenuPos.left,
                      transformOrigin: fileSubmenuPos.side === 'right' ? 'top left' : 'top right'
                    }}
                    onMouseEnter={() => {
                      if (fileCloseTimerRef.current !== null) {
                        window.clearTimeout(fileCloseTimerRef.current)
                        fileCloseTimerRef.current = null
                      }
                    }}
                    onMouseLeave={scheduleCloseFileSubmenu}
                    className={`${fileSubmenuPos.side === 'right' ? 'poly-submenu-in-right' : 'poly-submenu-in-left'} ${MENU_PANEL_BASE_CLASS} !overflow-visible min-w-[232px]`}
                  >
                    {/* Invisible hover bridge spanning the 6px gap to the parent menu */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 bottom-0 w-2.5 ${
                        fileSubmenuPos.side === 'right' ? '-left-2.5' : '-right-2.5'
                      }`}
                    />
                    <div className="p-1.5 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onMouseEnter={closeOpenSubmenuImmediately}
                        onClick={() => triggerProjectModal('new')}
                        className={MENU_ITEM_CLASS}
                      >
                        <span className="flex items-center gap-2">
                          <FolderPlus size={14} className="shrink-0 text-[#8b8d98]" />
                          <span>New Project…</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#6d6f79]">{shortcutPrefix}N</span>
                      </button>

                      <button
                        ref={openTriggerRef}
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={openSubmenuOpen}
                        onMouseEnter={openProjectsSubmenu}
                        onMouseLeave={scheduleCloseOpenSubmenu}
                        onClick={openProjectsSubmenu}
                        className={`${MENU_ITEM_CLASS} ${
                          openSubmenuOpen ? 'bg-[var(--poly-surface-elevated,#23232a)] text-white' : ''
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <FolderOpen size={14} className="shrink-0 text-[#8b8d98]" />
                          <span>Open Project</span>
                        </span>
                        <ChevronRight size={13} className="shrink-0 text-[#7c7d85]" />
                      </button>
                    </div>

                    <div className="border-t border-[var(--poly-border,#1f1f26)]" />

                    <div
                      className="p-1.5 space-y-0.5"
                      onMouseEnter={closeOpenSubmenuImmediately}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => triggerProjectModal('manage')}
                        className={MENU_ITEM_CLASS}
                      >
                        <span className="flex items-center gap-2">
                          <FolderKanban size={14} className="shrink-0 text-[#8b8d98]" />
                          <span>Manage Projects…</span>
                        </span>
                      </button>
                      {session.phase === 'loaded' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleCloseProject()}
                          className={MENU_ITEM_CLASS}
                        >
                          <span className="flex items-center gap-2">
                            <FolderX size={14} className="shrink-0 text-[#8b8d98]" />
                            <span>Close Project</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {fileSubmenuOpen && openSubmenuOpen && (
                  <div
                    ref={openSubmenuRef}
                    role="menu"
                    aria-label="Open project"
                    style={{
                      top: openSubmenuPos.top,
                      left: openSubmenuPos.left,
                      transformOrigin: openSubmenuPos.side === 'right' ? 'top left' : 'top right'
                    }}
                    onMouseEnter={() => {
                      clearSubmenuTimers()
                    }}
                    onMouseLeave={scheduleCloseFileSubmenu}
                    className={`${openSubmenuPos.side === 'right' ? 'poly-submenu-in-right' : 'poly-submenu-in-left'} ${MENU_PANEL_BASE_CLASS} !overflow-visible w-[264px]`}
                  >
                    {/* Invisible hover bridge spanning the 6px gap to the File submenu */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 bottom-0 w-2.5 ${
                        openSubmenuPos.side === 'right' ? '-left-2.5' : '-right-2.5'
                      }`}
                    />
                    <div className="max-h-[340px] overflow-y-auto polyhedron-scroll p-1.5 space-y-0.5">
                      {localProjects.length === 0 ? (
                        <div className="px-2.5 py-2 text-[12.5px] text-[#7c7d85]">
                          No saved projects yet
                        </div>
                      ) : (
                        localProjects.map((mod) => {
                          const isCurrent = session.phase === 'loaded' && session.modName === mod.name
                          const percent =
                            mod.totalStrings > 0
                              ? `${((mod.translatedStrings / mod.totalStrings) * 100).toFixed(2)}%`
                              : null
                          return (
                            <button
                              key={mod.name}
                              type="button"
                              role="menuitem"
                              onClick={() => void handleOpenProjectDirect(mod)}
                              className={MENU_ITEM_CLASS}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    isCurrent ? 'bg-emerald-400' : 'bg-[#4d4f59]'
                                  }`}
                                />
                                <span className="truncate">{mod.name}</span>
                              </span>
                              {percent && (
                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#7c7d85]">
                                  {percent}
                                </span>
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}
              </>,
              document.body
            )}
        </div>

        <AppTooltip label={tTranslate('editor.undo')} placement="bottom">
          <button
            type="button"
            aria-label={tTranslate('editor.undo')}
            onClick={session.undo}
            disabled={!session.canUndo}
            className={ICON_BUTTON_CLASS}
          >
            <ArrowLeft size={16} strokeWidth={1.6} />
          </button>
        </AppTooltip>
        <AppTooltip label={tTranslate('editor.redo')} placement="bottom">
          <button
            type="button"
            aria-label={tTranslate('editor.redo')}
            onClick={session.redo}
            disabled={!session.canRedo}
            className={ICON_BUTTON_CLASS}
          >
            <ArrowRight size={16} strokeWidth={1.6} />
          </button>
        </AppTooltip>
        <AppTooltip label={t('actions.toggleNavigation')} placement="bottom">
          <button
            type="button"
            aria-label={t('actions.toggleNavigation')}
            aria-pressed={navigationDockHidden}
            onClick={onToggleNavigationDock}
            className={ICON_BUTTON_CLASS}
          >
            {navigationDockHidden
              ? <PanelBottom size={16} strokeWidth={1.7} />
              : <SquarePaddingBottom size={16} strokeWidth={1.7} />}
          </button>
        </AppTooltip>
        <ChangeHistoryButton />
        <NotesButton scope="global" entryKey="workspace" globalNotes />
      </div>

      <div style={NO_DRAG} className="relative z-[100] flex h-full items-center gap-0.5 pr-2 pointer-events-auto">
        {!isMacOS && <>
          <button
            type="button"
            title={t('window.minimize')}
            aria-label={t('window.minimize')}
            onClick={() => window.api.window.minimize()}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#bcbdc5] transition-colors hover:bg-[var(--poly-surface-elevated,#232326)] hover:text-white"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <line x1="2.5" y1="7" x2="11.5" y2="7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            title={t(isMaximized ? 'window.restore' : 'window.maximize')}
            aria-label={t(isMaximized ? 'window.restore' : 'window.maximize')}
            onClick={() => window.api.window.maximize()}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#bcbdc5] transition-colors hover:bg-[var(--poly-surface-elevated,#232326)] hover:text-white"
          >
            {isMaximized ? (
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <rect x="2" y="4.2" width="7.4" height="7.4" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.35" />
                <path
                  d="M4.6 4.2V3.5A1.5 1.5 0 0 1 6.1 2h4.4A1.5 1.5 0 0 1 12 3.5v4.4a1.5 1.5 0 0 1-1.5 1.5H9.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <rect x="2.5" y="2.5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.35" />
              </svg>
            )}
          </button>

          <button
            type="button"
            title={t('window.close')}
            aria-label={t('window.close')}
            onClick={() => window.api.window.close()}
            onMouseEnter={() => setIsCloseHovered(true)}
            onMouseLeave={() => setIsCloseHovered(false)}
            style={isCloseHovered ? { backgroundColor: '#ca3230', color: '#ffffff' } : undefined}
            className="titlebar-close-button flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#bcbdc5] transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3.2 3.2l7.6 7.6M10.8 3.2l-7.6 7.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
            </svg>
          </button>
        </>}
      </div>
    </div>
  )
}
