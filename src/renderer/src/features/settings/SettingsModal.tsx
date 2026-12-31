import {
  ArrowDownUp,
  ArrowDownWideNarrow,
  ArrowLeftRight,
  ArrowRightToLine,
  ArrowUpRight,
  BarChart2,
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Cloud,
  Code2,
  Copy,
  Download,
  Equal,
  ExternalLink,
  Flag,
  Folder,
  FolderOpen,
  Gamepad2,
  Gift,
  GitBranch,
  Hash,
  Highlighter,
  History,
  Languages,
  ListChecks,
  LoaderCircle,
  MessageSquare,
  Monitor,
  Moon,
  NotebookPen,
  Palette,
  PanelTop,
  Pencil,
  Plus,
  RefreshCw,
  Replace,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  SquareDashed,
  Sun,
  Swords,
  Tag,
  Trash2,
  Upload,
  User,
  WandSparkles,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import logoSvg from '@/assets/polyhedron-logo.svg?raw'
import { DeleteModConfirm } from '@/components/mods/DeleteModConfirm'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { AppIconBadge } from '@/components/shared/PolyhedronMark'
import { MAX_ACCENT_FAVORITES } from '@/utils/accentFavorites'
import { ThemedColorPickerPopover } from '@/components/shared/ThemedColorPicker'
import { RELEASE_NOTES, type ReleaseChangeTag } from '@/data/releases'
import {
  type AppIconStyle,
  type ColorMode,
  type ContrastMode,
  DARK_THEME_PRESETS,
  type EditorWidthMode,
  LIGHT_THEME_PRESETS,
  SOURCE_FONT_OPTIONS,
  type SourceFontId,
  UI_FONT_OPTIONS,
  UI_FONT_SIZES,
  type UiFontId,
  useTheme
} from '@/context/ThemeContext'
import { isDeveloperNote, useTranslationSession } from '@/context/TranslationSession'
import { AiProvidersCard, MachineProvidersCard } from '@/features/settings/AiProvidersCard'
import {
  CLOUD_PROVIDER_META,
  CloudProviderIcon,
  CloudProviderSettingsCard,
  resolveCloudProvider
} from '@/features/settings/CloudProviderPanel'
import { FeedbackPanel } from '@/features/settings/FeedbackPanel'
import { PromptSlotsCard } from '@/features/settings/PromptSlotsCard'
import { SimilaritySettingsCard } from '@/features/settings/SimilaritySettingsCard'
import { RenameModModal } from '@/features/translate/components/RenameModModal'
import {
  DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION,
  NAV_BAR_ITEMS,
  ROW_TOOLBAR_ITEMS,
  SEARCH_TOOLBAR_ITEMS,
  readTranslateToolbarCustomization,
  saveTranslateToolbarCustomization,
  subscribeToTranslateToolbarCustomization,
  type NavBarItemId,
  type RowToolbarItemId,
  type SearchToolbarItemId,
  type ToolbarListPreference
} from '@/features/translate/utils/toolbarCustomization'
import { useConfig } from '@/hooks/useConfig'
import { i18n } from '@/i18n'
import { getLocalizedErrorMessage } from '@/i18n/errors'
import { defaultLanguage, isSupportedLanguage, languageLabels, supportedLanguages } from '@/i18n/languages'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { InjectLocalizationPage } from '@/pages/InjectLocalizationPage'
import { MetricsPage } from '@/pages/MetricsPage'
import { ModsPage } from '@/pages/ModsPage'
import { WorkspacePage } from '@/pages/WorkspacePage'
import type { ConfigKey, DeleteModResult, Language, ModInfo } from '@/types'
import { formatSyncDate } from '@/utils/formatSyncDate'
import { normalizeSearchText } from '@/utils/search'
import type { CloudAccountInfo, CloudProviderId, UpdateState } from '../../../../preload/api-types'

const CLOUD_ACCOUNT_CACHE_KEY = 'polyhedron.cloud-account-cache'
const LAST_SETTINGS_SECTION_KEY = 'polyhedron.settings-last-section'

function readLastSettingsSection(): ActiveSection {
  try {
    const raw = localStorage.getItem(LAST_SETTINGS_SECTION_KEY)
    if (raw && SECTIONS.some((section) => section.id === raw)) {
      return raw as ActiveSection
    }
  } catch {
    // ignore storage errors
  }
  return 'general'
}

function readCachedCloudAccount(): CloudAccount | null {
  try {
    const raw = localStorage.getItem(CLOUD_ACCOUNT_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CloudAccount>
    if (typeof parsed.connected !== 'boolean') return null
    return parsed as CloudAccount
  } catch {
    return null
  }
}

function writeCachedCloudAccount(account: CloudAccount | null): void {
  try {
    if (!account || !account.connected) {
      localStorage.removeItem(CLOUD_ACCOUNT_CACHE_KEY)
      return
    }
    localStorage.setItem(
      CLOUD_ACCOUNT_CACHE_KEY,
      JSON.stringify({
        connected: account.connected,
        provider: account.provider,
        providerLabel: account.providerLabel,
        displayName: account.displayName,
        emailAddress: account.emailAddress,
        photoLink: account.photoLink
      })
    )
  } catch {
    // ignore storage errors
  }
}

const LOGO_PATH = logoSvg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1] ?? ''

type BuiltInSectionId =
  | 'general'
  | 'appearance'
  | 'toolbar'
  | 'providers'
  | 'prompts'
  | 'metrics'
  | 'projects'
  | 'workspace'
  | 'injection'
  | 'mod-tools'
  | 'cloud'
  | 'updates'
  | 'feedback'
  | 'account'

type ActiveSection = BuiltInSectionId

type CloudAccount = CloudAccountInfo

interface SectionMeta {
  id: BuiltInSectionId
  group: 'PREFERENCES' | 'AI & TRANSLATION' | 'WORKSPACE' | 'SYSTEM'
  label: string
  title: string
  subtitle?: string
  icon: React.ElementType
  keywords: string
}

const SECTIONS: SectionMeta[] = [
  {
    id: 'general',
    group: 'PREFERENCES',
    label: 'General',
    title: 'General',
    subtitle: 'Configure language, editor behavior, and default translation metadata.',
    icon: Settings,
    keywords:
      'general language page size strings counters developer notes auto open startup last project default game compact rows ai variants author source target'
  },
  {
    id: 'appearance',
    group: 'PREFERENCES',
    label: 'Appearance',
    title: 'Appearance',
    subtitle: "Configure Polyhedron's visual theme and display preferences.",
    icon: Palette,
    keywords: 'appearance theme dark light contrast strong seasonal font google sans inter source cascadia size preset background foreground accent tokyo night dracula catppuccin nord gruvbox monokai vesper solarized app icon advanced layout width compact reduced motion'
  },
  {
    id: 'toolbar',
    group: 'PREFERENCES',
    label: 'Toolbar',
    title: 'Toolbar',
    subtitle: 'Customize the navigation bar, search tools, and translation row actions.',
    icon: PanelTop,
    keywords: 'toolbar navigation dock pagination outer border ring customization search row controls drag reorder hide show'
  },
  {
    id: 'providers',
    group: 'AI & TRANSLATION',
    label: 'Models & Providers',
    title: 'Models & Providers',
    subtitle: 'Configure AI models, API keys, and machine translation services.',
    icon: Sparkles,
    keywords: 'ai models providers openai anthropic gemini grok deepseek openrouter deepl google api key'
  },
  {
    id: 'prompts',
    group: 'AI & TRANSLATION',
    label: 'Prompts & Similarity',
    title: 'Prompts & Similarity',
    subtitle: 'Manage translation prompt templates and reference similarity matching.',
    icon: ScrollText,
    keywords: 'prompts slots templates similarity examples matching threshold'
  },
  {
    id: 'metrics',
    group: 'AI & TRANSLATION',
    label: 'Metrics & Usage',
    title: 'Metrics & Usage',
    subtitle: 'Inspect provider token usage, runs, and recent translation activity.',
    icon: BarChart2,
    keywords: 'metrics usage tokens stats runs activity history'
  },
  {
    id: 'projects',
    group: 'WORKSPACE',
    label: 'Projects',
    title: 'Projects',
    subtitle: 'Manage localization projects, inspect translation progress, and clean up workspace files.',
    icon: Folder,
    keywords: 'projects mods workspace rename delete progress bg3 divinity dos1 dos2'
  },
  {
    id: 'workspace',
    group: 'WORKSPACE',
    label: 'Import & Export',
    title: 'Import & Export',
    subtitle: 'Import or export portable .pws backups and translation packages.',
    icon: ArrowLeftRight,
    keywords: 'workspace import export pws backup pak zip xml translation'
  },
  {
    id: 'injection',
    group: 'WORKSPACE',
    label: 'Game Injection',
    title: 'Game Injection',
    subtitle: "Install translations directly into your game's localization or Mods folder.",
    icon: Gamepad2,
    keywords: 'inject localization game english pak mod mods modsettings divinity dos1 dos2 windows macos bg3 install'
  },
  {
    id: 'mod-tools',
    group: 'WORKSPACE',
    label: 'Mod Tools',
    title: 'Mod Tools',
    subtitle: 'Merge translations, extract mods, build packages, and review suggestions.',
    icon: Boxes,
    keywords: 'mods tools merge extract package suggestions'
  },
  {
    id: 'cloud',
    group: 'SYSTEM',
    label: 'Cloud Sync',
    title: 'Cloud Sync',
    subtitle: 'Sync your workspace with Google Drive, Sync Folder, WebDAV, or GitHub.',
    icon: Cloud,
    keywords: 'cloud sync google drive folder icloud onedrive dropbox webdav nextcloud koofr github backup upload download account automatic interval'
  },
  {
    id: 'updates',
    group: 'SYSTEM',
    label: 'Updates',
    title: 'Updates',
    subtitle: 'View installed version details, release notes, and check for new builds.',
    icon: RefreshCw,
    keywords: 'updates version release whats new github download install force'
  }
]

function ColorHexPill({
  value,
  onChange,
  ariaLabel
}: {
  value: string
  onChange: (hex: string) => void
  ariaLabel: string
}): React.JSX.Element {
  const [draft, setDraft] = useState(value.replace(/^#/, ''))
  const [pickerOpen, setPickerOpen] = useState(false)
  const pillRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setDraft(value.replace(/^#/, ''))
  }, [value])

  const handleInput = (raw: string) => {
    const clean = raw.replace(/^#/, '').toUpperCase().slice(0, 6)
    setDraft(clean)
    if (/^[0-9A-F]{6}$/.test(clean)) onChange(`#${clean}`)
  }

  return (
    <div
      ref={pillRef}
      className={`inline-flex h-8.5 items-center gap-2 rounded-full border bg-[var(--poly-surface,#121216)] pl-2 pr-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)] ${
        pickerOpen ? 'border-[var(--poly-border-strong,#3c3c48)]' : 'border-[var(--poly-border,#23232a)]'
      }`}
    >
      <button
        type="button"
        aria-label={`Pick ${ariaLabel}`}
        aria-expanded={pickerOpen}
        aria-haspopup="dialog"
        onClick={() => setPickerOpen((open) => !open)}
        className="relative flex h-4.5 w-4.5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[5px] border border-black/15"
      >
        <span className="h-full w-full" style={{ backgroundColor: value }} />
      </button>
      <span className="font-mono text-[13px] text-[#6d6e78] select-none">#</span>
      <input
        type="text"
        aria-label={`${ariaLabel} hex value`}
        value={draft}
        maxLength={6}
        onChange={(event) => handleInput(event.target.value)}
        className="w-[60px] bg-transparent font-mono text-[13px] uppercase text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
      />
      <ThemedColorPickerPopover
        open={pickerOpen}
        value={value}
        anchorRef={pillRef}
        ariaLabel={ariaLabel}
        onChange={handleInput}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  )
}

function ModalSettingRow({
  label,
  description,
  control
}: {
  label: string
  description?: string
  control: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium text-neutral-100">{label}</div>
        {description && <p className="mt-0.5 text-[12px] text-[#83858f]">{description}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

function PillSelect({
  value,
  options,
  onChange,
  ariaLabel
}: {
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (value: string) => void
  ariaLabel: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number; minWidth: number; openUp: boolean }>({
    top: 0,
    right: 0,
    minWidth: 140,
    openUp: false
  })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const openUpRef = useRef(false)

  const selectedLabel = options.find((opt) => opt.value === value)?.label ?? value

  const computePos = useCallback((preserveDirection = false) => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const scrollParent = trigger.closest('.polyhedron-scroll')
    if (scrollParent) {
      const parentRect = scrollParent.getBoundingClientRect()
      if (rect.bottom < parentRect.top || rect.top > parentRect.bottom) {
        setOpen(false)
        return
      }
    }
    const estimatedHeight = Math.min(options.length * 36 + 16, Math.round(window.innerHeight * 0.6))
    const openUp = preserveDirection
      ? openUpRef.current
      : rect.bottom + 6 + estimatedHeight > window.innerHeight - 12 && rect.top > estimatedHeight
    openUpRef.current = openUp
    const right = Math.max(8, window.innerWidth - rect.right)
    const menu = menuRef.current
    if (preserveDirection && menu) {
      if (openUp) {
        menu.style.top = ''
        menu.style.bottom = `${window.innerHeight - rect.top + 6}px`
      } else {
        menu.style.bottom = ''
        menu.style.top = `${rect.bottom + 6}px`
      }
      menu.style.right = `${right}px`
      return
    }
    setPos({
      ...(openUp ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      right,
      minWidth: Math.max(rect.width, 152),
      openUp
    })
  }, [options.length])

  useEffect(() => {
    if (!open) return
    computePos(false)
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    const handleScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && menuRef.current?.contains(target)) return
      computePos(true)
    }
    const handleResize = () => computePos(false)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('scroll', handleScroll, true)
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('resize', handleResize)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', handleResize)
    }
  }, [open, computePos])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!open) computePos(false)
          setOpen((v) => !v)
        }}
        className={`inline-flex h-8.5 cursor-pointer items-center justify-between gap-2.5 rounded-full border px-3.5 text-[13px] font-normal transition-[background-color,border-color,color] ${
          open
            ? 'border-[var(--poly-border-strong,#34343f)] bg-[var(--poly-surface-elevated,#1e1e24)] text-white'
            : 'border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#17171c)] text-[var(--poly-fg,#d8d9e0)] hover:border-[var(--poly-border-strong,#34343f)] hover:bg-[var(--poly-surface-elevated,#1e1e24)] hover:text-white'
        }`}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown size={13} strokeWidth={1.8} className="shrink-0 text-[#8b8d98]" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              ...(pos.openUp ? { bottom: pos.bottom } : { top: pos.top }),
              right: pos.right,
              minWidth: pos.minWidth,
              transformOrigin: pos.openUp ? 'bottom right' : 'top right'
            }}
            className={`${pos.openUp ? 'poly-dropdown-in-up' : 'poly-dropdown-in'} polyhedron-scroll fixed z-[10000] max-h-[min(420px,60vh)] overflow-y-auto rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.22)] select-none`}
          >
            {options.map((opt) => {
              const selected = opt.value === value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                  className={`flex h-9 w-full cursor-pointer items-center justify-between gap-4 rounded-[9px] px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--poly-surface-elevated,#25252b)] hover:text-white ${
                    selected
                      ? 'bg-[var(--poly-surface-elevated,#25252b)]/75 font-normal text-white'
                      : 'text-[#bcbdc5]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {selected && <Check size={14} strokeWidth={1.9} className="shrink-0 text-white" />}
                </button>
              )
            })}
          </div>,
          document.body
        )}
    </>
  )
}

function OverlayScrollArea({
  as = 'div',
  className,
  scrollRef,
  children
}: {
  as?: 'div' | 'nav'
  className?: string
  scrollRef?: React.RefObject<HTMLDivElement | null>
  children: React.ReactNode
}): React.JSX.Element {
  const internalRef = useRef<HTMLElement | null>(null)
  const [thumb, setThumb] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 0,
    visible: false
  })
  const [thumbHovered, setThumbHovered] = useState(false)
  const [scrolling, setScrolling] = useState(false)
  const [dragging, setDragging] = useState(false)
  const hideTimerRef = useRef<number | null>(null)
  const dragStateRef = useRef<{ startY: number; startScrollTop: number; maxScroll: number; maxThumbTop: number } | null>(null)

  const syncThumb = useCallback(() => {
    const el = internalRef.current
    if (!el) return
    const { scrollTop, scrollHeight, clientHeight } = el
    if (scrollHeight <= clientHeight + 1) {
      setThumb((prev) => (prev.visible ? { top: 0, height: 0, visible: false } : prev))
      return
    }
    const trackInset = 6
    const trackHeight = Math.max(0, clientHeight - trackInset * 2)
    const height = Math.max(28, Math.round((clientHeight / scrollHeight) * trackHeight))
    const maxThumbTop = Math.max(1, trackHeight - height)
    const maxScroll = Math.max(1, scrollHeight - clientHeight)
    const top = trackInset + Math.round((scrollTop / maxScroll) * maxThumbTop)
    setThumb((prev) =>
      prev.visible && prev.top === top && prev.height === height
        ? prev
        : { top, height, visible: true }
    )
  }, [])

  useEffect(() => {
    const el = internalRef.current
    if (!el) return
    syncThumb()
    const observer = new ResizeObserver(syncThumb)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    const mutation = new MutationObserver(syncThumb)
    mutation.observe(el, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      mutation.disconnect()
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current)
    }
  }, [syncThumb])

  const handleScroll = useCallback(() => {
    syncThumb()
    setScrolling(true)
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => setScrolling(false), 700)
  }, [syncThumb])

  const handleThumbMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const el = internalRef.current
    if (!el) return
    const trackInset = 6
    const trackHeight = Math.max(0, el.clientHeight - trackInset * 2)
    const maxThumbTop = Math.max(1, trackHeight - thumb.height)
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight)
    dragStateRef.current = {
      startY: event.clientY,
      startScrollTop: el.scrollTop,
      maxScroll,
      maxThumbTop
    }
    setDragging(true)
    const onMove = (moveEvent: MouseEvent) => {
      const state = dragStateRef.current
      if (!state || !internalRef.current) return
      const deltaY = moveEvent.clientY - state.startY
      internalRef.current.scrollTop =
        state.startScrollTop + (deltaY / state.maxThumbTop) * state.maxScroll
    }
    const onUp = () => {
      dragStateRef.current = null
      setDragging(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const setNode = (node: HTMLElement | null) => {
    internalRef.current = node
    if (scrollRef) scrollRef.current = node as HTMLDivElement | null
  }

  const Tag = as
  const showThumb = thumb.visible && (scrolling || dragging || thumbHovered)

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <Tag
        ref={setNode as never}
        onScroll={handleScroll}
        className={`poly-overlay-scroll min-h-0 flex-1 overflow-y-auto ${className ?? ''}`}
      >
        {children}
      </Tag>
      {thumb.visible && (
        <div
          aria-hidden="true"
          onMouseDown={handleThumbMouseDown}
          onMouseEnter={() => {
            if (showThumb) setThumbHovered(true)
          }}
          onMouseLeave={() => setThumbHovered(false)}
          style={{
            top: thumb.top,
            height: thumb.height
          }}
          className={`poly-overlay-scroll-thumb absolute right-[3px] z-20 w-[5px] rounded-full transition-opacity duration-200 ${
            dragging
              ? 'is-dragging cursor-grabbing bg-white/40 opacity-100'
              : showThumb
                ? 'cursor-grab bg-white/22 opacity-100 hover:bg-white/35'
                : 'pointer-events-none bg-white/20 opacity-0'
          }`}
        />
      )}
    </div>
  )
}

function ToggleSwitch({
  checked,
  onToggle,
  ariaLabel
}: {
  checked: boolean
  onToggle: () => void
  ariaLabel: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      onClick={onToggle}
      style={checked ? { backgroundColor: 'var(--poly-accent)', borderColor: 'var(--poly-accent)' } : undefined}
      className={`relative h-[22px] w-10 shrink-0 cursor-pointer rounded-full border transition-colors ${
        checked ? '' : 'border-[#30303a] bg-[#212128]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : ''
        }`}
      />
    </button>
  )
}

function InlineTextSetting({
  label,
  description,
  configKey,
  value,
  onSave,
  placeholder
}: {
  label: string
  description?: string
  configKey: ConfigKey
  value: string
  onSave: (key: ConfigKey, value: string) => Promise<void>
  placeholder?: string
}): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const [saved, setSaved] = useState(false)
  const lastCommittedRef = useRef(value)
  const debounceRef = useRef<number | null>(null)
  const savedTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setDraft(value)
    lastCommittedRef.current = value
  }, [value])

  useEffect(
    () => () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current)
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current)
    },
    []
  )

  const commit = useCallback(
    (nextValue: string) => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      if (nextValue === lastCommittedRef.current) return
      lastCommittedRef.current = nextValue
      void onSave(configKey, nextValue).then(() => {
        setSaved(true)
        if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current)
        savedTimerRef.current = window.setTimeout(() => setSaved(false), 1400)
      })
    },
    [configKey, onSave]
  )

  return (
    <ModalSettingRow
      label={label}
      description={description}
      control={
        <div className="relative w-48 max-w-full">
          <input
            id={`modal-setting-${configKey}`}
            type="text"
            value={draft}
            onChange={(event) => {
              const next = event.target.value
              setDraft(next)
              setSaved(false)
              if (debounceRef.current !== null) window.clearTimeout(debounceRef.current)
              debounceRef.current = window.setTimeout(() => commit(next), 450)
            }}
            onBlur={() => commit(draft)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commit(draft)
                event.currentTarget.blur()
              }
            }}
            placeholder={placeholder}
            className="h-8.5 w-full rounded-full border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] pl-3.5 pr-8 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#62636d] transition-colors focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
          />
          {saved && (
            <Check
              size={13}
              strokeWidth={2.3}
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-400"
            />
          )}
        </div>
      }
    />
  )
}

function ToolbarPreferenceList<Id extends string>({
  items,
  preference,
  onChange,
  kind,
  floatingOuterBorder = true,
  floatingLiquidGlass = true
}: {
  items: readonly { id: Id; label: string }[]
  preference: ToolbarListPreference<Id>
  onChange: (preference: ToolbarListPreference<Id>) => void
  kind: 'nav' | 'search' | 'row'
  floatingOuterBorder?: boolean
  floatingLiquidGlass?: boolean
}): React.JSX.Element {
  const itemById = new Map(items.map((item) => [item.id, item]))
  const [dragging, setDragging] = useState<Id | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: Id; side: 'before' | 'after' } | null>(null)
  const icons: Record<string, React.ReactNode> = {
    translate: <Languages size={16} />,
    consistency: <ListChecks size={16} />,
    dialogues: <GitBranch size={16} />,
    'game-data': <Swords size={16} />,
    spells: <WandSparkles size={16} />,
    match: <Equal size={14} />,
    'starts-ends': <ArrowRightToLine size={13.5} />,
    repeat: <ArrowDownUp size={13.5} />,
    length: <ArrowDownWideNarrow size={13.5} />,
    'edge-spaces': <SquareDashed size={13.5} />,
    'content-id': <Hash size={13.5} />,
    'context-tags': <Tag size={13.5} />,
    highlight: <Highlighter size={14} />,
    suggestions: <Sparkles size={14} />,
    replace: <Replace size={14} />,
    ai: <Sparkles size={13.5} strokeWidth={1.75} />,
    similarity: <BookOpen size={13.5} strokeWidth={1.75} />,
    history: <History size={13.5} strokeWidth={1.75} />,
    'apply-tag': <Code2 size={13.5} strokeWidth={1.75} />,
    'review-note': <Flag size={13} strokeWidth={1.75} />,
    'reveal-in-translate': <ArrowUpRight size={13.5} strokeWidth={1.75} />,
    notes: <NotebookPen size={13.5} strokeWidth={1.75} />,
    'status-untranslated': <CircleDashed size={13} strokeWidth={1.75} />,
    'status-not-verified': <CircleX size={13} strokeWidth={1.75} />,
    'status-needs-review': <CircleAlert size={13} strokeWidth={2.0} />,
    'status-verified': <CircleCheck size={13} strokeWidth={1.75} />
  }
  const visibleCount = preference.order.filter((id) => !preference.hidden.includes(id)).length
  const toggle = (id: Id) => {
    const isHidden = preference.hidden.includes(id)
    if (!isHidden && kind === 'nav' && visibleCount <= 1) return
    onChange({
      ...preference,
      hidden: isHidden ? preference.hidden.filter((item) => item !== id) : [...preference.hidden, id]
    })
  }
  const move = (from: Id, to: Id, side: 'before' | 'after') => {
    if (from === to) return
    const order = preference.order.filter((id) => id !== from)
    const targetIndex = order.indexOf(to)
    if (targetIndex < 0) return
    order.splice(targetIndex + (side === 'after' ? 1 : 0), 0, from)
    onChange({ ...preference, order })
  }
  const sectionOf = (id: Id): 'actions' | 'gender' | 'statuses' =>
    typeof id === 'string' && id.startsWith('gender-')
      ? 'gender'
      : typeof id === 'string' && id.startsWith('status-')
        ? 'statuses'
        : 'actions'

  const firstVisibleNavId =
    kind === 'nav' ? preference.order.find((id) => !preference.hidden.includes(id)) : undefined

  const controlClass = (id: Id, visible: boolean): string => {
    const key = String(id)
    if (kind === 'nav') {
      if (visible && id === firstVisibleNavId) {
        return 'h-9 w-10 rounded-full border-0 bg-transparent text-[var(--poly-accent,#89cff0)] [&_svg]:drop-shadow-[0_0_6px_color-mix(in_srgb,var(--poly-accent,#89cff0)_70%,transparent)]'
      }
      return 'h-9 w-10 rounded-full border-0 bg-transparent text-[#9298a4] hover:text-white'
    }
    if (kind === 'search') {
      return 'h-7 w-7 rounded-full border-0 bg-transparent text-[#8b8d98] hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-white'
    }
    if (key.startsWith('gender-')) {
      return key === 'gender-default'
        ? 'h-[22px] rounded-full border-0 bg-[var(--poly-surface-elevated,#24242b)] px-2.5 text-[10.5px] font-medium text-[var(--poly-fg,#f1f1f1)]'
        : 'h-[22px] rounded-full border-0 bg-transparent px-2.5 text-[10.5px] font-medium text-[#7b7d89] hover:text-[var(--poly-fg-soft,#d4d4d8)]'
    }
    if (key === 'status-untranslated') return 'h-[22px] w-[22px] rounded-full border-0 bg-transparent text-[#6f717d] hover:bg-white/[0.07] hover:text-neutral-200'
    if (key === 'status-not-verified') return 'h-[22px] w-[22px] rounded-full border-0 bg-transparent text-[#6f717d] hover:bg-red-500/12 hover:text-red-400'
    if (key === 'status-needs-review') return 'h-[22px] w-[22px] rounded-full border-0 bg-yellow-500/18 text-yellow-300'
    if (key === 'status-verified') return 'h-[22px] w-[22px] rounded-full border-0 bg-transparent text-[#6f717d] hover:bg-emerald-500/12 hover:text-emerald-400'
    return 'h-[26px] w-[26px] rounded-lg border-0 bg-transparent text-[#8b8d98] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
  }

  const renderControlButton = (id: Id) => {
    const item = itemById.get(id)
    if (!item) return null
    const visible = !preference.hidden.includes(id)
    const isLastVisibleNav = kind === 'nav' && visible && visibleCount <= 1
    const markerSide = dropTarget?.id === id && dragging !== id ? dropTarget.side : null
    const genderLabel =
      id === 'gender-default' ? 'Default' : id === 'gender-female' ? 'Female' : 'Neutral'
    return (
      <div key={id} className="relative inline-flex items-center">
        {markerSide === 'before' && (
          <span
            className="pointer-events-none absolute -left-0.5 top-1 bottom-1 z-10 w-0.5 rounded-full bg-[var(--poly-accent,#89cff0)] shadow-[0_0_8px_var(--poly-accent,#89cff0)]"
            aria-hidden="true"
          />
        )}
        <AppTooltip
          label={
            isLastVisibleNav
              ? `${item.label} (at least one tab required)`
              : `${item.label} · ${visible ? 'Click to hide' : 'Hidden — click to show'}`
          }
          focusable={false}
        >
          <button
            type="button"
            aria-label={`${item.label}: ${visible ? 'shown' : 'hidden'}`}
            aria-pressed={visible}
            draggable
            onDragStart={(event) => {
              setDragging(id)
              event.dataTransfer.effectAllowed = 'move'
            }}
            onDragEnd={() => {
              setDragging(null)
              setDropTarget(null)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              if (!dragging || dragging === id) return
              const rect = event.currentTarget.getBoundingClientRect()
              setDropTarget({
                id,
                side: event.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
              })
            }}
            onDrop={(event) => {
              event.preventDefault()
              if (dragging && dropTarget?.id === id) move(dragging, id, dropTarget.side)
              setDragging(null)
              setDropTarget(null)
            }}
            onClick={() => toggle(id)}
            className={`relative inline-flex shrink-0 cursor-grab items-center justify-center gap-1.5 transition-all active:cursor-grabbing ${controlClass(id, visible)} ${visible ? '' : 'opacity-25 grayscale'} ${dragging === id ? 'scale-95 opacity-20' : ''}`}
          >
            {kind === 'row' && String(id).startsWith('gender-') ? (
              <>
                {id === 'gender-default' && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                )}
                <span>{genderLabel}</span>
              </>
            ) : (
              icons[id]
            )}
          </button>
        </AppTooltip>
        {markerSide === 'after' && (
          <span
            className="pointer-events-none absolute -right-0.5 top-1 bottom-1 z-10 w-0.5 rounded-full bg-[var(--poly-accent,#89cff0)] shadow-[0_0_8px_var(--poly-accent,#89cff0)]"
            aria-hidden="true"
          />
        )}
      </div>
    )
  }

  if (kind === 'nav') {
    return (
      <div className="flex justify-center py-1">
        <div
          data-outer-border={floatingOuterBorder ? 'on' : 'off'}
          data-liquid-glass={floatingLiquidGlass ? 'on' : 'off'}
          className="poly-nav-preview-dock inline-flex flex-wrap items-center gap-1 rounded-full border border-white/15 bg-[#121318]/85 px-2.5 py-1.5 transition-shadow"
        >
          {preference.order.map((id) => renderControlButton(id))}
        </div>
      </div>
    )
  }

  if (kind === 'search') {
    return (
      <div className="flex items-center">
        <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1.5 py-1">
          {preference.order.map((id) => renderControlButton(id))}
        </div>
      </div>
    )
  }

  // Row controls: group contiguous gender variants and contiguous review statuses into
  // matching Antigravity dark capsules, while row actions sit cleanly as ghost icons.
  const segments: Array<{ type: 'actions' | 'gender' | 'statuses'; ids: Id[] }> = []
  for (const id of preference.order) {
    if (!itemById.has(id)) continue
    const type = sectionOf(id)
    const last = segments[segments.length - 1]
    if (last && last.type === type) last.ids.push(id)
    else segments.push({ type, ids: [id] })
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--poly-border,#18181f)] bg-[var(--poly-bg,#070709)] px-3 py-2">
      {segments.map((segment, segIdx) => {
        if (segment.type === 'actions') {
          return (
            <div key={`seg-${segIdx}`} className="inline-flex flex-wrap items-center gap-0.5">
              {segment.ids.map((id) => renderControlButton(id))}
            </div>
          )
        }
        return (
          <div
            key={`seg-${segIdx}`}
            className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#111115)] p-0.5"
          >
            {segment.ids.map((id) => renderControlButton(id))}
          </div>
        )
      })}
    </div>
  )
}

const DEFAULT_SETTINGS_LANGUAGES: Language[] = [
  { id: 1, code: 'en', name: 'English', createdAt: '', updatedAt: '' },
  { id: 2, code: 'ro', name: 'Romanian', createdAt: '', updatedAt: '' }
]
let cachedSettingsLanguages: Language[] | null = null

export function SettingsModal({
  open,
  onClose,
  onOpenWhatsNew,
  initialSection
}: {
  open: boolean
  onClose: () => void
  onOpenWhatsNew: () => void
  initialSection?: ActiveSection
}): React.JSX.Element | null {
  const { config, loading, set } = useConfig()
  const {
    colorMode,
    setColorMode,
    resolvedColorMode,
    accent,
    setAccent,
    accentFavorites,
    setAccentFavorites,
    accentForeground,
    setAccentForeground,
    appIconStyle,
    setAppIconStyle,
    themeBackground,
    setThemeBackground,
    themeForeground,
    setThemeForeground,
    lightThemeBackground,
    setLightThemeBackground,
    lightThemeForeground,
    setLightThemeForeground,
    larianTagColor,
    setLarianTagColor,
    applyDarkPreset,
    applyLightPreset,
    contrast,
    setContrast,
    seasonalTouches,
    setSeasonalTouches,
    editorWidth,
    setEditorWidth,
    compactRows,
    setCompactRows,
    reducedMotion,
    setReducedMotion,
    uiFont,
    setUiFont,
    sourceFont,
    setSourceFont,
    uiFontSize,
    setUiFontSize,
    translateLayout,
    setTranslateLayout,
    titleBarLogoAccent,
    setTitleBarLogoAccent
  } = useTheme()
  const session = useTranslationSession()
  const { t } = useAppTranslation(['settings', 'common', 'toasts'])

  const [activeSection, setActiveSection] = useState<ActiveSection>(
    () => initialSection ?? readLastSettingsSection()
  )
  const contentScrollRef = useRef<HTMLDivElement>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [projects, setProjects] = useState<ModInfo[]>([])
  const [availableLanguages, setAvailableLanguages] = useState<Language[]>(
    () => cachedSettingsLanguages ?? DEFAULT_SETTINGS_LANGUAGES
  )
  const [aiDefaultVariants, setAiDefaultVariants] = useState<1 | 2 | 3>(() => {
    try {
      const raw = Number(localStorage.getItem('polyhedron.ai-variant-count'))
      return raw === 1 || raw === 2 || raw === 3 ? raw : 1
    } catch {
      return 1
    }
  })
  const [projectsLoading, setProjectsLoading] = useState(false)
  const [projectSearch, setProjectSearch] = useState('')
  const [projectGameFilter, setProjectGameFilter] = useState<'all' | 'bg3' | 'dos2' | 'dos1'>('all')
  const [renameTarget, setRenameTarget] = useState<ModInfo | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [advancedExpanded, setAdvancedExpanded] = useState(false)
  const [relaunchingIcon, setRelaunchingIcon] = useState(false)
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)

  const [logPath, setLogPath] = useState('')
  const [appVersion, setAppVersion] = useState('')
  const [updateState, setUpdateState] = useState<UpdateState | null>(null)
  const [checkingForUpdates, setCheckingForUpdates] = useState(false)
  const [forceUpdateBusy, setForceUpdateBusy] = useState(false)
  const [forceUpdateConfirmOpen, setForceUpdateConfirmOpen] = useState(false)
  const [expandedRelease, setExpandedRelease] = useState<string | null>(RELEASE_NOTES[0].version)
  const manualUpdateCheck = useRef(false)
  const [cloudAccount, setCloudAccount] = useState<CloudAccount | null>(readCachedCloudAccount)
  const [cloudAccountBusy, setCloudAccountBusy] = useState(false)
  const [accountRefreshing, setAccountRefreshing] = useState(false)
  const [hideIdentity, setHideIdentity] = useState(() => {
    try {
      return localStorage.getItem('polyhedron.hide-account-identity') === 'true'
    } catch {
      return false
    }
  })
  const [profileDisplayName, setProfileDisplayName] = useState(() => {
    try {
      return localStorage.getItem('polyhedron.account-display-name') ?? ''
    } catch {
      return ''
    }
  })
  const [profileNameDraft, setProfileNameDraft] = useState(() => {
    try {
      return localStorage.getItem('polyhedron.account-display-name') ?? ''
    } catch {
      return ''
    }
  })
  const [profileAvatar, setProfileAvatar] = useState<string>(() => {
    try {
      return localStorage.getItem('polyhedron.account-avatar') ?? ''
    } catch {
      return ''
    }
  })
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [lastCloudUpload, setLastCloudUpload] = useState<string | null>(null)
  const [lastCloudDownload, setLastCloudDownload] = useState<string | null>(null)
  const [toolbarCustomization, setToolbarCustomization] = useState(readTranslateToolbarCustomization)

  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const isWindows = navigator.platform.toLowerCase().startsWith('win')
  const isAdministrator =
    cloudAccount?.connected === true &&
    cloudAccount.emailAddress?.trim().toLowerCase() === 'gabrielbundea1@gmail.com'

  useEffect(() => {
    writeCachedCloudAccount(cloudAccount)
  }, [cloudAccount])

  useEffect(() => {
    void window.api.cloud.account().then(setCloudAccount).catch(() => undefined)
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setPrefersDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true)
    try {
      const lang1 = session.sourceLang || config['last_source_lang'] || 'English'
      const lang2 = session.targetLang || config['last_target_lang'] || 'Romanian'
      const list = await window.api.mod.getAll({ lang1, lang2 })
      setProjects(
        [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      )
    } catch {
      // Ignore if mod list fails to load
    } finally {
      setProjectsLoading(false)
    }
  }, [session.sourceLang, session.targetLang, config])

  useEffect(() => {
    try {
      localStorage.setItem(LAST_SETTINGS_SECTION_KEY, activeSection)
    } catch {
      // ignore storage errors
    }
  }, [activeSection])

  useEffect(() => {
    if (!open) return
    if (initialSection) setActiveSection(initialSection)
    setSearchQuery('')
    setProjectSearch('')
    setProjectGameFilter('all')
  }, [open, initialSection])

  useEffect(() => {
    if (!open) return
    void loadProjects()
    void window.api.language
      .getAll()
      .then((list) => {
        if (list.length > 0) {
          cachedSettingsLanguages = list
          setAvailableLanguages(list)
        }
      })
      .catch(() => undefined)
    void window.api.log.getPath().then(setLogPath).catch(() => undefined)
    void window.api.app.getVersion().then(setAppVersion).catch(() => undefined)
    setLastCloudUpload(localStorage.getItem('polyhedron.cloud-sync.last-uploaded'))
    setLastCloudDownload(localStorage.getItem('polyhedron.cloud-sync.last-downloaded'))
    void window.api.cloud.account().then(setCloudAccount).catch(() => undefined)
    try {
      const raw = Number(localStorage.getItem('polyhedron.ai-variant-count'))
      setAiDefaultVariants(raw === 1 || raw === 2 || raw === 3 ? raw : 1)
    } catch {
      // ignore storage errors
    }
  }, [open, loadProjects])

  useEffect(() => {
    return subscribeToTranslateToolbarCustomization(() => {
      setToolbarCustomization(readTranslateToolbarCustomization())
    })
  }, [])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (forceUpdateConfirmOpen) {
        setForceUpdateConfirmOpen(false)
        return
      }
      if (renameTarget || deleteTarget) return
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose, forceUpdateConfirmOpen, renameTarget, deleteTarget])

  useEffect(() => {
    if (!open || !window.api?.update?.onState) return
    return window.api.update.onState((state) => {
      if (!manualUpdateCheck.current) return
      setUpdateState(state)
      if (state.status === 'available' && !isMacOS) {
        void window.api.update.download().catch((error) => {
          manualUpdateCheck.current = false
          setUpdateState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Unable to download the update.'
          })
        })
        return
      }
      if (state.status !== 'checking' && state.status !== 'downloading') {
        manualUpdateCheck.current = false
      }
    })
  }, [open, isMacOS])

  useEffect(() => {
    if (!open) return
    let active = true
    const refresh = () => {
      void window.api.cloud.account().then((account) => { if (active) setCloudAccount(account) }).catch(() => {})
    }
    window.addEventListener('polyhedron:cloud-account-changed', refresh)
    return () => {
      active = false
      window.removeEventListener('polyhedron:cloud-account-changed', refresh)
    }
  }, [open])

  const query = normalizeSearchText(searchQuery.trim())

  const visibleSections = useMemo(() => {
    return SECTIONS.filter((section) => {
      if (!query) return true
      if (
        section.id === 'projects' &&
        projects.some((mod) => normalizeSearchText(mod.name).includes(query))
      ) {
        return true
      }
      return normalizeSearchText(`${section.label} ${section.title} ${section.subtitle ?? ''} ${section.keywords}`).includes(query)
    })
  }, [projects, query])

  const filteredProjects = useMemo(() => {
    const projectQuery = normalizeSearchText(projectSearch.trim())
    const activeModLower = session.phase === 'loaded' ? session.modName.trim().toLowerCase() : ''
    return projects
      .filter((mod) => {
        if (projectGameFilter !== 'all' && (mod.gameProfile ?? 'bg3') !== projectGameFilter) {
          return false
        }
        if (!projectQuery) return true
        return normalizeSearchText(`${mod.name} ${mod.lastFilePath ?? ''}`).includes(projectQuery)
      })
      .sort((a, b) => {
        const aActive = activeModLower && a.name.trim().toLowerCase() === activeModLower ? 1 : 0
        const bActive = activeModLower && b.name.trim().toLowerCase() === activeModLower ? 1 : 0
        if (aActive !== bActive) return bActive - aActive
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      })
  }, [projects, projectSearch, projectGameFilter, session.phase, session.modName])

  useEffect(() => {
    if (!query) return
    const activeBuiltIn = visibleSections.some((s) => s.id === activeSection)
    if (!activeBuiltIn && visibleSections[0]) {
      setActiveSection(visibleSections[0].id)
    }
  }, [query, visibleSections, activeSection])

  useEffect(() => {
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0
  }, [activeSection])

  if (!open) return null

  const savedAccents = accentFavorites.filter((c): c is string => typeof c === 'string')
  const accentAlreadySaved = savedAccents.some((c) => c.toUpperCase() === accent.toUpperCase())
  const canSaveAccent = savedAccents.length < MAX_ACCENT_FAVORITES && !accentAlreadySaved

  const matchedPreset = DARK_THEME_PRESETS.find(
    (preset) =>
      preset.background.toUpperCase() === themeBackground.toUpperCase() &&
      preset.foreground.toUpperCase() === themeForeground.toUpperCase() &&
      preset.accent.toUpperCase() === accent.toUpperCase()
  )
  const presetValue = matchedPreset?.id ?? 'custom'
  const logoForeground = accentForeground === 'black' ? '#101010' : '#FFFFFF'

  const handleRelaunchForIcon = async () => {
    if (relaunchingIcon) return
    setRelaunchingIcon(true)
    try {
      await window.api.window.relaunch()
    } catch {
      toast.error('Could not restart Polyhedron. Please close and reopen the app.')
    } finally {
      setRelaunchingIcon(false)
    }
  }

  const handleCloudAccount = async () => {
    setCloudAccountBusy(true)
    try {
      const next = cloudAccount?.connected
        ? await window.api.cloud.disconnect()
        : await window.api.cloud.connect()
      setCloudAccount(next)
      window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
      toast.success(next.connected ? 'Google Drive connected.' : 'Google Drive disconnected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Google Drive authentication failed.')
    } finally {
      setCloudAccountBusy(false)
    }
  }

  const handleCheckForUpdates = async () => {
    manualUpdateCheck.current = true
    setCheckingForUpdates(true)
    setUpdateState({ status: 'checking' })
    try {
      await window.api.update.check()
    } catch (error) {
      manualUpdateCheck.current = false
      setUpdateState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Unable to check for updates.'
      })
    } finally {
      setCheckingForUpdates(false)
    }
  }

  const handleOpenLatestRelease = async () => {
    try {
      await window.api.update.download()
    } catch (error) {
      setUpdateState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Unable to open the GitHub release.'
      })
    }
  }

  const handleInstallUpdate = async () => {
    try {
      await window.api.update.install()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to restart and install the update.')
    }
  }

  const handleForceUpdate = async () => {
    if (typeof window.api.update.forceDownload !== 'function') {
      toast.error('Restart pnpm dev to load the Force update action.')
      return
    }
    setForceUpdateBusy(true)
    manualUpdateCheck.current = true
    setUpdateState({ status: 'checking' })
    try {
      const result = await window.api.update.forceDownload()
      if (result === 'opened-release') {
        manualUpdateCheck.current = false
        setUpdateState(null)
        toast.info('Opened the latest release page.')
      }
    } catch (error) {
      manualUpdateCheck.current = false
      setUpdateState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Unable to download the latest installer.'
      })
    } finally {
      setForceUpdateBusy(false)
    }
  }

  const handleInstallForceUpdate = async () => {
    if (isMacOS) {
      await handleOpenLatestRelease()
      return
    }
    try {
      await window.api.update.installForceUpdate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to start the installer.')
    }
  }

  const handleLanguageChange = async (language: string) => {
    if (!isSupportedLanguage(language)) return
    await set('app_language', language)
    await i18n.changeLanguage(language)
  }

  const handleRenameProject = async (mod: ModInfo, nextName: string) => {
    await window.api.mod.rename({ modName: mod.name, nextName })
    await loadProjects()
    toast.success(`Renamed project to ${nextName}`)
  }

  const handleDeleteProjectConfirmed = (_result: DeleteModResult) => {
    setDeleteTarget(null)
    void loadProjects()
  }

  const updateSearchToolbar = (search: ToolbarListPreference<SearchToolbarItemId>) => {
    const next = { ...toolbarCustomization, search }
    setToolbarCustomization(next)
    saveTranslateToolbarCustomization(next)
  }

  const updateRowToolbar = (row: ToolbarListPreference<RowToolbarItemId>) => {
    const next = { ...toolbarCustomization, row }
    setToolbarCustomization(next)
    saveTranslateToolbarCustomization(next)
  }

  const updateNavBar = (nav: ToolbarListPreference<NavBarItemId>) => {
    const next = { ...toolbarCustomization, nav }
    setToolbarCustomization(next)
    saveTranslateToolbarCustomization(next)
  }

  const toggleFloatingOuterBorder = () => {
    const next = {
      ...toolbarCustomization,
      floatingOuterBorder: !toolbarCustomization.floatingOuterBorder
    }
    setToolbarCustomization(next)
    saveTranslateToolbarCustomization(next)
  }

  const toggleFloatingLiquidGlass = () => {
    const next = {
      ...toolbarCustomization,
      floatingLiquidGlass: !toolbarCustomization.floatingLiquidGlass
    }
    setToolbarCustomization(next)
    saveTranslateToolbarCustomization(next)
  }

  const resetToolbar = () => {
    setToolbarCustomization(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION)
    saveTranslateToolbarCustomization(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION)
  }

  const handleAvatarSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : ''
      if (!src) return
      const img = new Image()
      img.onload = () => {
        const size = 128
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        const scale = Math.max(size / img.width, size / img.height)
        const sw = size / scale
        const sh = size / scale
        const sx = (img.width - sw) / 2
        const sy = (img.height - sh) / 2
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size)
        const dataUrl = canvas.toDataURL('image/webp', 0.88)
        setProfileAvatar(dataUrl)
        try {
          localStorage.setItem('polyhedron.account-avatar', dataUrl)
        } catch {
          toast.error('Could not save avatar locally.')
          return
        }
        toast.success('Profile photo updated.')
      }
      img.onerror = () => toast.error('Could not read the selected image.')
      img.src = src
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveAvatar = () => {
    setProfileAvatar('')
    try {
      localStorage.removeItem('polyhedron.account-avatar')
    } catch {
      // Ignore storage errors
    }
    toast.success('Profile photo removed.')
  }

  const saveProfileDisplayName = () => {
    const cleaned = profileNameDraft.trim()
    setProfileDisplayName(cleaned)
    setProfileNameDraft(cleaned)
    try {
      if (cleaned) localStorage.setItem('polyhedron.account-display-name', cleaned)
      else localStorage.removeItem('polyhedron.account-display-name')
    } catch {
      // Ignore storage errors
    }
    toast.success(cleaned ? 'Display name saved.' : 'Display name cleared.')
  }

  const toggleHideIdentity = () => {
    setHideIdentity((prev) => {
      const next = !prev
      try {
        localStorage.setItem('polyhedron.hide-account-identity', String(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  const handleRefreshAccount = async () => {
    setAccountRefreshing(true)
    try {
      const account = await window.api.cloud.account()
      setCloudAccount(account)
      toast.success('Account status refreshed.')
    } catch {
      toast.error('Unable to refresh account status.')
    } finally {
      setAccountRefreshing(false)
    }
  }

  const activeMeta =
    activeSection === 'feedback'
      ? {
          id: 'feedback' as const,
          title: 'Give Feedback',
          subtitle: 'Report a bug, request a feature, or share suggestions to improve Polyhedron.'
        }
      : activeSection === 'account'
        ? {
            id: 'account' as const,
            title: 'Account',
            subtitle: 'Manage your profile privacy, connected services, and local credentials.'
          }
        : SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0]!

  const headerTitle = activeMeta.title
  const headerSubtitle = activeMeta.subtitle

  const groups: Array<'PREFERENCES' | 'AI & TRANSLATION' | 'WORKSPACE' | 'SYSTEM'> = [
    'PREFERENCES',
    'AI & TRANSLATION',
    'WORKSPACE',
    'SYSTEM'
  ]

  return createPortal(
    <div
      className="fixed inset-0 z-[4400] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="poly-settings-modal flex h-[min(740px,86vh)] w-[min(1060px,92vw)] overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#242429)] bg-[var(--poly-bg,#070708)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_28px_80px_rgba(0,0,0,0.8)]"
      >
        {/* Left Navigation Sidebar */}
        <aside className="flex w-[240px] shrink-0 flex-col border-r border-[var(--poly-border,#1e1e23)] bg-[var(--poly-surface-sidebar,#111114)] select-none">
          <div className="px-2.5 pb-1.5 pt-2.5">
            <div className="flex h-[34px] items-center gap-2 rounded-full border border-[var(--poly-border,#24242a)] bg-[var(--poly-surface,#1a1a1f)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c46)]">
              <Search size={13.5} className="shrink-0 text-[#7c7d85]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search settings"
                aria-label="Search settings"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-neutral-100 placeholder:text-[#7c7d85] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="shrink-0 cursor-pointer text-[#7c7d85] transition-colors hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <OverlayScrollArea as="nav" className="space-y-3.5 px-2 py-2">
            {groups.map((group) => {
              const items = visibleSections.filter((section) => section.group === group)
              if (!items.length) return null
              return (
                <div key={group}>
                  <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#7c7d85]">
                    {group}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon
                      const active = activeSection === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveSection(item.id)}
                          className={`flex h-[33px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
                            active
                              ? 'bg-[var(--poly-surface-elevated,#25252b)] font-medium text-white'
                              : 'text-[#bcbdc5] hover:bg-[var(--poly-surface,#1b1b20)] hover:text-white'
                          }`}
                        >
                          <Icon size={15} strokeWidth={1.7} className={`shrink-0 ${active ? 'text-white' : 'text-[#9a9ba6]'}`} />
                          <span className="truncate">{item.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </OverlayScrollArea>

          {/* Pinned Give Feedback button */}
          <div className="px-2 pb-1.5 pt-1">
            <button
              type="button"
              onClick={() => setActiveSection('feedback')}
              className={`flex h-[34px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
                activeSection === 'feedback'
                  ? 'bg-[var(--poly-surface-elevated,#25252b)] font-medium text-white'
                  : 'text-[#bcbdc5] hover:bg-[var(--poly-surface,#1b1b20)] hover:text-white'
              }`}
            >
              <MessageSquare
                size={15}
                strokeWidth={1.7}
                className={`shrink-0 ${activeSection === 'feedback' ? 'text-white' : 'text-[#9a9ba6]'}`}
              />
              <span className="truncate">Give Feedback</span>
            </button>
          </div>

          {/* Bottom-left Account Footer */}
          <div className="border-t border-[var(--poly-border,#1e1e23)] p-2">
            {(() => {
              const isGoogleConnected =
                cloudAccount?.provider === 'google-drive' && Boolean(cloudAccount?.connected)
              const customName = isGoogleConnected ? '' : profileDisplayName.trim()
              const avatarSrc = isGoogleConnected ? cloudAccount?.photoDataUrl : profileAvatar
              const footerTitle = hideIdentity
                ? 'Account'
                : isGoogleConnected
                  ? cloudAccount?.displayName || 'Google Account'
                  : customName || 'Local Profile'
              const footerSubtitle = hideIdentity
                ? 'Details hidden'
                : isGoogleConnected
                  ? cloudAccount?.emailAddress || 'Connected'
                  : cloudAccount?.connected
                    ? cloudAccount.providerLabel || 'Connected'
                    : customName
                      ? 'Local profile'
                      : 'Set your display name'
              const initialLetter = footerTitle.charAt(0).toUpperCase() || 'P'

              return (
                <button
                  type="button"
                  onClick={() => setActiveSection('account')}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors ${
                    activeSection === 'account'
                      ? 'bg-[var(--poly-surface-elevated,#25252b)]'
                      : 'hover:bg-[var(--poly-surface,#1b1b20)]'
                  }`}
                >
                  {!hideIdentity && avatarSrc ? (
                    <img
                      src={avatarSrc}
                      alt=""
                      className="h-7.5 w-7.5 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--poly-accent) 18%, transparent)',
                        color: 'var(--poly-accent)'
                      }}
                    >
                      {hideIdentity ? (
                        <User size={14} />
                      ) : customName ? (
                        initialLetter
                      ) : (
                        <CloudProviderIcon
                          provider={cloudAccount?.provider ?? resolveCloudProvider(config['cloud_sync_provider'])}
                          connected={Boolean(cloudAccount?.connected)}
                          size={14}
                        />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium text-neutral-100">
                      {footerTitle}
                    </div>
                    <div className="truncate text-[10.5px] text-[#7c7d85]">
                      {footerSubtitle}
                    </div>
                  </div>
                </button>
              )
            })()}
          </div>
        </aside>

        {/* Right Content Pane */}
        <section className="relative flex min-w-0 flex-1 flex-col bg-[var(--poly-bg,#070708)]">
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="absolute right-6 top-6 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
          >
            <X size={18} strokeWidth={1.7} />
          </button>

          <OverlayScrollArea
            scrollRef={contentScrollRef}
            className="px-10 py-7"
          >
            <div className="mx-auto w-full max-w-[680px]">
              <header className="mb-5 pr-10">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[20px] font-semibold tracking-[-0.015em] text-white">
                    {headerTitle}
                  </h2>
                  {activeSection === 'account' && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshAccount()}
                      disabled={accountRefreshing}
                      title="Refresh account status"
                      aria-label="Refresh account status"
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface,#1a1a20)] hover:text-white disabled:opacity-50"
                    >
                      <RefreshCw size={14} className={accountRefreshing ? 'animate-spin' : ''} />
                    </button>
                  )}
                </div>
                {headerSubtitle && (
                  <p className="mt-1 text-[13px] text-[#83858f]">{headerSubtitle}</p>
                )}
              </header>

              {loading ? (
                <div className="flex h-40 items-center justify-center text-sm text-[#7c7d85]">
                  <LoaderCircle size={16} className="mr-2 animate-spin" />
                  Loading settings…
                </div>
              ) : (
                <>
                  {activeSection === 'general' && (
                    <div className="space-y-7">
                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Interface</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <ModalSettingRow
                            label={t('fields.appLanguage')}
                            description="Choose the interface language."
                            control={
                              <PillSelect
                                ariaLabel={t('fields.appLanguage')}
                                value={isSupportedLanguage(config['app_language']) ? config['app_language'] : defaultLanguage}
                                onChange={(value) => { void handleLanguageChange(value) }}
                                options={supportedLanguages.map((language) => ({
                                  value: language,
                                  label: languageLabels[language]
                                }))}
                              />
                            }
                          />
                          <ModalSettingRow
                            label="String count on each page"
                            description="Set how many strings are shown per page in Translate."
                            control={
                              <PillSelect
                                ariaLabel="String count on each page"
                                value={config['translation_page_size'] || '250'}
                                onChange={(value) => { void set('translation_page_size', value) }}
                                options={[100, 250, 500, 1000].map((value) => ({
                                  value: String(value),
                                  label: `${value} strings`
                                }))}
                              />
                            }
                          />
                          <ModalSettingRow
                            label="Translation layout"
                            description="Display source and translation side by side or stacked vertically."
                            control={
                              <div
                                role="group"
                                aria-label="Translation layout"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                {(
                                  [
                                    { id: 'side', label: 'Side by side' },
                                    { id: 'stacked', label: 'Stacked' }
                                  ] as const
                                ).map((opt) => {
                                  const active = translateLayout === opt.id
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => setTranslateLayout(opt.id)}
                                      className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12.5px] transition-colors ${
                                        active
                                          ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                          : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  )
                                })}
                              </div>
                            }
                          />
                          <ModalSettingRow
                            label="Compact translation rows"
                            description="Tighten vertical spacing to display more strings on screen at once."
                            control={
                              <ToggleSwitch
                                ariaLabel="Compact translation rows"
                                checked={compactRows}
                                onToggle={() => setCompactRows(!compactRows)}
                              />
                            }
                          />
                          <ModalSettingRow
                            label={t('fields.showCounters')}
                            description={t('descriptions.showCounters')}
                            control={
                              <ToggleSwitch
                                ariaLabel={t('fields.showCounters')}
                                checked={config['show_translation_counters'] === 'true'}
                                onToggle={() =>
                                  void set(
                                    'show_translation_counters',
                                    String(config['show_translation_counters'] !== 'true')
                                  )
                                }
                              />
                            }
                          />
                          <ModalSettingRow
                            label="Hide developer notes"
                            description="Hide developer notes from the editor and counts."
                            control={
                              <ToggleSwitch
                                ariaLabel="Hide developer notes"
                                checked={config['hide_developer_notes'] !== 'false'}
                                onToggle={() =>
                                  void set(
                                    'hide_developer_notes',
                                    String(config['hide_developer_notes'] === 'false')
                                  )
                                }
                              />
                            }
                          />
                          <ModalSettingRow
                            label="Auto-open last project"
                            description="Automatically open your last active project on startup."
                            control={
                              <ToggleSwitch
                                ariaLabel="Auto-open last project"
                                checked={config['auto_open_last_project'] !== 'false'}
                                onToggle={() =>
                                  void set(
                                    'auto_open_last_project',
                                    String(config['auto_open_last_project'] === 'false')
                                  )
                                }
                              />
                            }
                          />
                          <ModalSettingRow
                            label="Ask AI default variants"
                            description="Number of suggestions generated by default in Ask AI."
                            control={
                              <div
                                role="group"
                                aria-label="Ask AI default variants"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                {([1, 2, 3] as const).map((count) => {
                                  const active = aiDefaultVariants === count
                                  return (
                                    <button
                                      key={count}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => {
                                        setAiDefaultVariants(count)
                                        try {
                                          localStorage.setItem('polyhedron.ai-variant-count', String(count))
                                        } catch {
                                          // ignore storage errors
                                        }
                                      }}
                                      className={`inline-flex h-7 min-w-8 cursor-pointer items-center justify-center rounded-full px-2.5 text-[12.5px] tabular-nums transition-colors ${
                                        active
                                          ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                          : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                      }`}
                                    >
                                      {count}
                                    </button>
                                  )
                                })}
                              </div>
                            }
                          />
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Translation Defaults</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <ModalSettingRow
                            label="Default game"
                            description="Default game profile pre-selected for new projects."
                            control={
                              <PillSelect
                                ariaLabel="Default game"
                                value={
                                  config['last_game_profile'] === 'dos1' ||
                                  config['last_game_profile'] === 'dos2'
                                    ? config['last_game_profile']
                                    : 'bg3'
                                }
                                onChange={(value) => {
                                  void set('last_game_profile', value)
                                }}
                                options={[
                                  { value: 'bg3', label: "Baldur's Gate 3" },
                                  { value: 'dos2', label: 'Divinity: Original Sin 2' },
                                  { value: 'dos1', label: 'Divinity: Original Sin' }
                                ]}
                              />
                            }
                          />
                          <InlineTextSetting
                            label={t('fields.defaultAuthor')}
                            description="Author written into exported .pak mod metadata."
                            configKey="author"
                            value={config['author'] ?? ''}
                            onSave={set}
                            placeholder={t('placeholders.author')}
                          />
                          {(() => {
                            const sourceCode = (config['last_source_lang'] || 'en').trim()
                            const targetCode = (config['last_target_lang'] || 'ro').trim()
                            const buildLangOptions = (currentCode: string) => {
                              const opts = availableLanguages.map((lang) => ({
                                value: lang.code,
                                label: `${lang.name} (${lang.code})`
                              }))
                              if (currentCode && !opts.some((o) => o.value === currentCode)) {
                                opts.unshift({ value: currentCode, label: currentCode })
                              }
                              return opts.length > 0
                                ? opts
                                : [
                                    { value: 'en', label: 'English (en)' },
                                    { value: 'ro', label: 'Romanian (ro)' }
                                  ]
                            }
                            return (
                              <>
                                <ModalSettingRow
                                  label={t('fields.defaultSourceLanguage')}
                                  description="Default language to translate from."
                                  control={
                                    <PillSelect
                                      ariaLabel={t('fields.defaultSourceLanguage')}
                                      value={sourceCode}
                                      onChange={(value) => {
                                        void set('last_source_lang', value)
                                      }}
                                      options={buildLangOptions(sourceCode)}
                                    />
                                  }
                                />
                                <ModalSettingRow
                                  label={t('fields.defaultTargetLanguage')}
                                  description="Default language to translate into."
                                  control={
                                    <PillSelect
                                      ariaLabel={t('fields.defaultTargetLanguage')}
                                      value={targetCode}
                                      onChange={(value) => {
                                        void set('last_target_lang', value)
                                      }}
                                      options={buildLangOptions(targetCode)}
                                    />
                                  }
                                />
                              </>
                            )
                          })()}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeSection === 'appearance' && (
                    <div className="space-y-7">
                      {/* Appearance Core Box — 1:1 Antigravity */}
                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Appearance</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <ModalSettingRow
                            label="Theme"
                            description={
                              colorMode === 'system'
                                ? `Following system (${resolvedColorMode === 'light' ? 'Light' : 'Dark'}).`
                                : undefined
                            }
                            control={
                              <div
                                role="group"
                                aria-label="Theme mode"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                {(
                                  [
                                    { id: 'system', label: 'System theme', icon: Monitor },
                                    { id: 'light', label: 'Light theme', icon: Sun },
                                    { id: 'dark', label: 'Dark theme', icon: Moon }
                                  ] as Array<{ id: ColorMode; label: string; icon: typeof Monitor }>
                                ).map((opt) => {
                                  const Icon = opt.icon
                                  const active = colorMode === opt.id
                                  return (
                                    <AppTooltip key={opt.id} label={opt.label} focusable={false}>
                                      <button
                                        type="button"
                                        aria-label={opt.label}
                                        aria-pressed={active}
                                        onClick={() => setColorMode(opt.id)}
                                        className={`flex h-7 w-9 cursor-pointer items-center justify-center rounded-full transition-colors ${
                                          active
                                            ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] text-[var(--poly-fg,#ffffff)] shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                            : 'border border-transparent text-[#7b7d88] hover:text-[var(--poly-fg,#ffffff)]'
                                        }`}
                                      >
                                        <Icon size={14} strokeWidth={1.8} />
                                      </button>
                                    </AppTooltip>
                                  )
                                })}
                              </div>
                            }
                          />

                          <ModalSettingRow
                            label="Contrast"
                            control={
                              <div
                                role="group"
                                aria-label="Contrast mode"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                {([
                                  { id: 'default', label: 'Default' },
                                  { id: 'strong', label: 'Strong' }
                                ] as Array<{ id: ContrastMode; label: string }>).map((opt) => {
                                  const active = contrast === opt.id
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => setContrast(opt.id)}
                                      className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12.5px] transition-colors ${
                                        active
                                          ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                          : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  )
                                })}
                              </div>
                            }
                          />

                          <ModalSettingRow
                            label="Font"
                            control={
                              <PillSelect
                                ariaLabel="Font family"
                                value={uiFont}
                                onChange={(value) => setUiFont(value as UiFontId)}
                                options={UI_FONT_OPTIONS.map((item) => ({ value: item.id, label: item.label }))}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Source font"
                            description="Font used for Source EN strings."
                            control={
                              <PillSelect
                                ariaLabel="Source font family"
                                value={sourceFont}
                                onChange={(value) => setSourceFont(value as SourceFontId)}
                                options={SOURCE_FONT_OPTIONS.map((item) => ({ value: item.id, label: item.label }))}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Font size"
                            control={
                              <PillSelect
                                ariaLabel="Font size"
                                value={String(uiFontSize)}
                                onChange={(value) => setUiFontSize(Number(value))}
                                options={UI_FONT_SIZES.map((size) => ({ value: String(size), label: `${size}px` }))}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Seasonal touches"
                            description="Winter frost details through Mar 31"
                            control={
                              <ToggleSwitch
                                ariaLabel="Seasonal touches"
                                checked={seasonalTouches}
                                onToggle={() => setSeasonalTouches(!seasonalTouches)}
                              />
                            }
                          />
                        </div>
                      </div>

                      {/* Theme Palette Box — adapts cleanly between Dark Theme and Light Theme */}
                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                          {resolvedColorMode === 'light' ? 'Light Theme' : 'Dark Theme'}
                        </h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <ModalSettingRow
                            label="Preset"
                            control={
                              resolvedColorMode === 'light' ? (
                                <PillSelect
                                  ariaLabel="Light theme preset"
                                  value={
                                    LIGHT_THEME_PRESETS.find(
                                      (item) =>
                                        item.background.toUpperCase() === lightThemeBackground.toUpperCase() &&
                                        item.foreground.toUpperCase() === lightThemeForeground.toUpperCase() &&
                                        item.accent.toUpperCase() === accent.toUpperCase()
                                    )?.id ?? 'custom'
                                  }
                                  onChange={(value) => {
                                    const chosen = LIGHT_THEME_PRESETS.find((item) => item.id === value)
                                    if (!chosen) return
                                    applyLightPreset(chosen)
                                  }}
                                  options={[
                                    ...LIGHT_THEME_PRESETS.map((item) => ({ value: item.id, label: item.label })),
                                    ...(LIGHT_THEME_PRESETS.some(
                                      (item) =>
                                        item.background.toUpperCase() === lightThemeBackground.toUpperCase() &&
                                        item.foreground.toUpperCase() === lightThemeForeground.toUpperCase() &&
                                        item.accent.toUpperCase() === accent.toUpperCase()
                                    )
                                      ? []
                                      : [{ value: 'custom', label: 'Custom' }])
                                  ]}
                                />
                              ) : (
                                <PillSelect
                                  ariaLabel="Dark theme preset"
                                  value={presetValue}
                                  onChange={(value) => {
                                    const chosen = DARK_THEME_PRESETS.find((item) => item.id === value)
                                    if (!chosen) return
                                    applyDarkPreset(chosen)
                                  }}
                                  options={[
                                    ...DARK_THEME_PRESETS.map((item) => ({ value: item.id, label: item.label })),
                                    ...(presetValue === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])
                                  ]}
                                />
                              )
                            }
                          />

                          <ModalSettingRow
                            label="Background"
                            control={
                              <ColorHexPill
                                ariaLabel="background color"
                                value={resolvedColorMode === 'light' ? lightThemeBackground : themeBackground}
                                onChange={
                                  resolvedColorMode === 'light' ? setLightThemeBackground : setThemeBackground
                                }
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Foreground"
                            control={
                              <ColorHexPill
                                ariaLabel="foreground color"
                                value={resolvedColorMode === 'light' ? lightThemeForeground : themeForeground}
                                onChange={
                                  resolvedColorMode === 'light' ? setLightThemeForeground : setThemeForeground
                                }
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Accent"
                            control={
                              <ColorHexPill
                                ariaLabel="accent color"
                                value={accent}
                                onChange={setAccent}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Larian tags"
                            description="Color for <LSTag>, <br>, and <i> markup chips."
                            control={
                              <ColorHexPill
                                ariaLabel="Larian tag color"
                                value={larianTagColor}
                                onChange={setLarianTagColor}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Saved accents"
                            description={
                              savedAccents.length > 0
                                ? 'Click to apply, or right-click a swatch to remove.'
                                : 'Save the current accent for quick one-click switching.'
                            }
                            control={
                              <div className="flex items-center gap-2" role="group" aria-label="Saved accent colors">
                                {savedAccents.map((color) => {
                                  const isHighlighted = color.toUpperCase() === accent.toUpperCase()
                                  return (
                                    <button
                                      key={color}
                                      type="button"
                                      title={`${color} · Click to apply, right-click to remove`}
                                      aria-label={`Saved accent ${color}`}
                                      aria-pressed={isHighlighted}
                                      onContextMenu={(event) => {
                                        event.preventDefault()
                                        setAccentFavorites(
                                          savedAccents.filter((item) => item.toUpperCase() !== color.toUpperCase())
                                        )
                                      }}
                                      onClick={() => setAccent(color)}
                                      style={{ backgroundColor: color }}
                                      className={`flex h-6.5 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110 ${
                                        isHighlighted
                                          ? 'border-[var(--poly-fg,#ffffff)] ring-2 ring-[var(--poly-fg,#ffffff)]/35 ring-offset-2 ring-offset-[var(--poly-surface-deep,#09090b)]'
                                          : 'border-[var(--poly-border-strong,rgba(255,255,255,0.2))]'
                                      }`}
                                    />
                                  )
                                })}
                                {savedAccents.length < MAX_ACCENT_FAVORITES && (
                                  <button
                                    type="button"
                                    disabled={!canSaveAccent}
                                    title={
                                      accentAlreadySaved
                                        ? 'Current accent is already saved'
                                        : 'Save current accent'
                                    }
                                    aria-label="Save current accent"
                                    onClick={() => {
                                      if (!canSaveAccent) return
                                      setAccentFavorites([...savedAccents, accent.toUpperCase()])
                                    }}
                                    className="flex h-6.5 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-dashed border-[var(--poly-border-strong,#444550)] text-[#7c7d85] transition-colors hover:border-[var(--poly-fg-soft,#d4d5dc)] hover:text-[var(--poly-fg,#ffffff)] disabled:cursor-not-allowed disabled:opacity-35"
                                  >
                                    <Plus size={12} />
                                  </button>
                                )}
                              </div>
                            }
                          />

                          <div>
                            <button
                              type="button"
                              onClick={() => setPreviewExpanded((v) => !v)}
                              className="flex w-full cursor-pointer items-center gap-1.5 px-4 py-3 text-left text-[13px] text-[#7c7d85] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
                            >
                              <span>Code Preview</span>
                              <ChevronRight
                                size={13}
                                className={`transition-transform ${previewExpanded ? 'rotate-90' : ''}`}
                              />
                            </button>
                            {previewExpanded && (
                              <div className="space-y-3 border-t border-[var(--poly-border,#15151a)] px-4 py-4">
                                <div
                                  className="rounded-xl border border-[var(--poly-border,#222229)] p-3.5"
                                  style={{
                                    backgroundColor:
                                      resolvedColorMode === 'light' ? lightThemeBackground : themeBackground,
                                    color:
                                      resolvedColorMode === 'light' ? lightThemeForeground : themeForeground
                                  }}
                                >
                                  <div className="text-[11px] uppercase tracking-wider opacity-55">SOURCE · EN</div>
                                  <div className="translation-source-text mt-1 text-[13px]">
                                    <span className="poly-larian-tag mr-0.5 rounded-sm px-1 py-px text-[0.92em]">
                                      &lt;LSTag Tooltip=&quot;MovementSpeed&quot;&gt;
                                    </span>
                                    Movement Speed
                                    <span className="poly-larian-tag ml-0.5 rounded-sm px-1 py-px text-[0.92em]">
                                      &lt;/LSTag&gt;
                                    </span>
                                    : [1]/[2]
                                  </div>
                                  <div className="mt-2.5 border-t border-[var(--poly-border,#222229)] pt-2.5 text-[13px]">
                                    <span>Viteză de Mișcare: [1]/[2]</span>
                                  </div>
                                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--poly-surface-elevated,#23232a)]">
                                    <div
                                      className="h-full w-3/4 rounded-full"
                                      style={{ backgroundColor: accent }}
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Dedicated App Icon Customization Section */}
                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">App Icon</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <div className="flex items-center gap-4 px-4 py-4">
                            <div
                              className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] border border-white/12 shadow-lg"
                              style={{
                                background:
                                  appIconStyle === 'monochrome' || appIconStyle === 'accent-dragon'
                                    ? isMacOS && !prefersDark
                                      ? 'linear-gradient(180deg, #FAFAFC 0%, #ECEEF3 100%)'
                                      : 'linear-gradient(180deg, #1E1E22 0%, #121215 100%)'
                                    : accent
                              }}
                            >
                              <svg aria-hidden="true" viewBox="0 0 1551 1814" className="h-7 w-7">
                                <path
                                  d={LOGO_PATH}
                                  fill={
                                    appIconStyle === 'monochrome'
                                      ? isMacOS && !prefersDark
                                        ? '#374151'
                                        : '#C4C7D0'
                                      : appIconStyle === 'accent-dragon'
                                        ? accent
                                        : logoForeground
                                  }
                                />
                              </svg>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                Desktop &amp; Dock icon
                              </div>
                              <p className="mt-0.5 text-[12px] text-[#83858f]">
                                Live preview of the Polyhedron icon synced to your {isMacOS ? 'macOS Dock' : 'Windows taskbar and shortcuts'}.
                              </p>
                            </div>
                          </div>

                          <ModalSettingRow
                            label="Icon style"
                            control={
                              <div
                                role="group"
                                aria-label="App icon style"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                {([
                                  { id: 'monochrome', label: 'Default' },
                                  { id: 'accent-dragon', label: 'Logo' },
                                  { id: 'accent-background', label: 'Filled' }
                                ] as Array<{ id: AppIconStyle; label: string }>).map((opt) => {
                                  const active = appIconStyle === opt.id
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={active}
                                      onClick={() => setAppIconStyle(opt.id)}
                                      className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12.5px] transition-colors ${
                                        active
                                          ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                          : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  )
                                })}
                              </div>
                            }
                          />

                          {appIconStyle === 'accent-background' && (
                            <ModalSettingRow
                              label="Symbol color"
                              description="Color of the P symbol on the Filled app icon."
                              control={
                                <div
                                  role="group"
                                  aria-label="Filled app icon symbol color"
                                  className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                                >
                                  {(['white', 'black'] as const).map((color) => {
                                    const active = accentForeground === color
                                    return (
                                      <button
                                        key={color}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => setAccentForeground(color)}
                                        className={`inline-flex h-7 cursor-pointer items-center gap-2 rounded-full px-3 text-[12.5px] transition-colors ${
                                          active
                                            ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                            : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                        }`}
                                      >
                                        <span
                                          className="h-3.5 w-3.5 rounded-[4px] border border-white/25"
                                          style={{ backgroundColor: color === 'white' ? '#FFFFFF' : '#000000' }}
                                        />
                                        <span>{color === 'white' ? 'White' : 'Black'}</span>
                                      </button>
                                    )
                                  })}
                                </div>
                              }
                            />
                          )}

                          <ModalSettingRow
                            label="Tint title bar logo"
                            description="Color the P logo in the top bar with your active theme accent."
                            control={
                              <ToggleSwitch
                                ariaLabel="Tint title bar logo"
                                checked={titleBarLogoAccent}
                                onToggle={() => setTitleBarLogoAccent(!titleBarLogoAccent)}
                              />
                            }
                          />

                          {isWindows && (
                            <ModalSettingRow
                              label="Refresh Windows taskbar icon"
                              description="Restart Polyhedron if Windows caches the previous icon."
                              control={
                                <button
                                  type="button"
                                  disabled={relaunchingIcon}
                                  onClick={() => void handleRelaunchForIcon()}
                                  className="inline-flex h-8.5 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:opacity-50"
                                >
                                  <RefreshCw size={13} className={relaunchingIcon ? 'animate-spin' : ''} />
                                  <span>Restart to apply</span>
                                </button>
                              }
                            />
                          )}
                        </div>
                      </div>

                      {/* Collapsible Advanced Settings — 1:1 Antigravity */}
                      <div>
                        <button
                          type="button"
                          aria-expanded={advancedExpanded}
                          onClick={() => setAdvancedExpanded((v) => !v)}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#8b8d98] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
                        >
                          <span>Advanced Settings</span>
                          {advancedExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>

                        {advancedExpanded && (
                          <div className="mt-4 space-y-6">
                            <div>
                              <h4 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                Editor Layout
                              </h4>
                              <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                                <ModalSettingRow
                                  label="Workspace width"
                                  description="Configure the maximum width of the translation workspace."
                                  control={
                                    <div
                                      role="group"
                                      aria-label="Workspace width"
                                      className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                                    >
                                      {([
                                        { id: 'narrow', label: 'Narrow', title: '1080px max width' },
                                        { id: 'medium', label: 'Medium', title: '1360px max width' },
                                        { id: 'wide', label: 'Wide', title: '1680px max width' },
                                        { id: 'fill', label: 'Fill', title: 'Full window width' }
                                      ] as Array<{ id: EditorWidthMode; label: string; title: string }>).map((opt) => {
                                        const active = editorWidth === opt.id
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            title={opt.title}
                                            aria-pressed={active}
                                            onClick={() => setEditorWidth(opt.id)}
                                            className={`inline-flex h-7 cursor-pointer items-center rounded-full px-3 text-[12.5px] transition-colors ${
                                              active
                                                ? 'border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]'
                                                : 'border border-transparent text-[#9fa3b2] hover:text-white'
                                            }`}
                                          >
                                            {opt.label}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  }
                                />
                              </div>
                            </div>

                            <div>
                              <h4 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                Accessibility
                              </h4>
                              <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                                <ModalSettingRow
                                  label="Reduced motion"
                                  description="Minimize UI animations and dock transitions."
                                  control={
                                    <ToggleSwitch
                                      ariaLabel="Reduced motion"
                                      checked={reducedMotion}
                                      onToggle={() => setReducedMotion(!reducedMotion)}
                                    />
                                  }
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeSection === 'toolbar' && (
                    <div className="space-y-4">
                      {/* Section 1: Navigation Bar & Floating Capsule Style */}
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                            Navigation Bar
                          </h3>
                          <button
                            type="button"
                            onClick={resetToolbar}
                            className="shrink-0 cursor-pointer rounded-full border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#17171c)] px-3 py-1 text-[11.5px] font-medium text-[#b4b5be] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
                          >
                            Reset all
                          </button>
                        </div>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <div className="px-4 py-2.5">
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                  Workspace dock
                                </div>
                                <p className="mt-0.5 text-[12px] text-[#83858f]">
                                  Drag to reorder tabs or click any icon to show or hide it.
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] px-2.5 py-0.5 font-mono text-[11px] text-[#8f919c]">
                                {NAV_BAR_ITEMS.length - toolbarCustomization.nav.hidden.length}/
                                {NAV_BAR_ITEMS.length}
                              </span>
                            </div>
                            <ToolbarPreferenceList
                              items={NAV_BAR_ITEMS}
                              preference={toolbarCustomization.nav}
                              onChange={updateNavBar}
                              kind="nav"
                              floatingOuterBorder={toolbarCustomization.floatingOuterBorder}
                              floatingLiquidGlass={toolbarCustomization.floatingLiquidGlass}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
                            <div className="min-w-0 flex-1 text-[14px] font-medium text-neutral-100">
                              Outer border on floating bars
                            </div>
                            <div className="shrink-0">
                              <ToggleSwitch
                                ariaLabel="Outer border on floating bars"
                                checked={toolbarCustomization.floatingOuterBorder}
                                onToggle={toggleFloatingOuterBorder}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
                            <div className="min-w-0 flex-1 text-[14px] font-medium text-neutral-100">
                              Liquid Glass on floating bars
                            </div>
                            <div className="shrink-0">
                              <ToggleSwitch
                                ariaLabel="Liquid Glass on floating bars"
                                checked={toolbarCustomization.floatingLiquidGlass}
                                onToggle={toggleFloatingLiquidGlass}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Editor Toolbars */}
                      <div>
                        <h3 className="mb-2 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                          Editor Controls
                        </h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <div className="px-4 py-2.5">
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                  Search toolbar
                                </div>
                                <p className="mt-0.5 text-[12px] text-[#83858f]">
                                  Drag to reorder or click to toggle search filters and utilities.
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] px-2.5 py-0.5 font-mono text-[11px] text-[#8f919c]">
                                {SEARCH_TOOLBAR_ITEMS.length - toolbarCustomization.search.hidden.length}/
                                {SEARCH_TOOLBAR_ITEMS.length}
                              </span>
                            </div>
                            <ToolbarPreferenceList
                              items={SEARCH_TOOLBAR_ITEMS}
                              preference={toolbarCustomization.search}
                              onChange={updateSearchToolbar}
                              kind="search"
                            />
                          </div>

                          <div className="px-4 py-2.5">
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                  Translation row controls
                                </div>
                                <p className="mt-0.5 text-[12px] text-[#83858f]">
                                  Applies across Translate, Dialogue Nodes, and Game Data.
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131317)] px-2.5 py-0.5 font-mono text-[11px] text-[#8f919c]">
                                {ROW_TOOLBAR_ITEMS.length - toolbarCustomization.row.hidden.length}/
                                {ROW_TOOLBAR_ITEMS.length}
                              </span>
                            </div>
                            <ToolbarPreferenceList
                              items={ROW_TOOLBAR_ITEMS}
                              preference={toolbarCustomization.row}
                              onChange={updateRowToolbar}
                              kind="row"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeSection === 'providers' && (
                    <div className="space-y-7">
                      <AiProvidersCard embedded />
                      <MachineProvidersCard embedded />
                    </div>
                  )}

                  {activeSection === 'prompts' && (
                    <div className="space-y-7">
                      <PromptSlotsCard embedded />
                      <SimilaritySettingsCard embedded />
                    </div>
                  )}

                  {activeSection === 'metrics' && (
                    <MetricsPage embedded />
                  )}

                  {activeSection === 'projects' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-[var(--poly-border,#24242a)] bg-[var(--poly-surface,#17171c)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c46)]">
                          <Search size={14} className="shrink-0 text-[#7c7d85]" />
                          <input
                            type="text"
                            value={projectSearch}
                            onChange={(event) => setProjectSearch(event.target.value)}
                            placeholder="Search projects..."
                            aria-label="Search projects"
                            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#7c7d85] focus:outline-none"
                          />
                          {projectSearch && (
                            <button
                              type="button"
                              aria-label="Clear project search"
                              onClick={() => setProjectSearch('')}
                              className="shrink-0 cursor-pointer text-[#7c7d85] transition-colors hover:text-[var(--poly-fg,#ffffff)]"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                        <PillSelect
                          ariaLabel="Filter projects by game"
                          value={projectGameFilter}
                          onChange={(next) => setProjectGameFilter(next as 'all' | 'bg3' | 'dos2' | 'dos1')}
                          options={[
                            { value: 'all', label: 'All games' },
                            { value: 'bg3', label: "Baldur's Gate 3" },
                            { value: 'dos2', label: 'Divinity: Original Sin 2' },
                            { value: 'dos1', label: 'Divinity: Original Sin' }
                          ]}
                        />
                      </div>

                      {projectsLoading && projects.length === 0 ? (
                        <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-8 text-center text-xs text-[#83858f]">
                          Loading projects…
                        </div>
                      ) : filteredProjects.length === 0 ? (
                        <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-8 text-center text-xs text-[#83858f]">
                          {projects.length === 0
                            ? 'No translation projects yet.'
                            : 'No projects match the current filter.'}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredProjects.map((project) => {
                            const isCurrentSession =
                              session.phase === 'loaded' &&
                              session.modName.trim().toLowerCase() === project.name.trim().toLowerCase()
                            const hideDevNotes = config['hide_developer_notes'] !== 'false'
                            let total = project.totalStrings || 0
                            let translated = project.translatedStrings || 0
                            if (isCurrentSession && session.entries.length > 0) {
                              const visibleEntries = hideDevNotes
                                ? session.entries.filter((entry) => !isDeveloperNote(entry.source))
                                : session.entries
                              total = visibleEntries.length
                              translated = visibleEntries.reduce(
                                (count, entry) => count + (entry.target.trim() ? 1 : 0),
                                0
                              )
                            }
                            const pctRaw = total > 0 ? Math.min(100, (translated / total) * 100) : 0
                            const pctLabel =
                              pctRaw === 0 || pctRaw === 100 ? `${Math.round(pctRaw)}%` : `${pctRaw.toFixed(2)}%`
                            const gameLabel =
                              project.gameProfile === 'dos2'
                                ? 'Divinity: Original Sin 2'
                                : project.gameProfile === 'dos1'
                                  ? 'Divinity: Original Sin'
                                  : "Baldur's Gate 3"

                            return (
                              <div
                                key={project.name}
                                className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]"
                              >
                                <div className="p-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <Folder size={15} className="shrink-0 text-[#8b8d98]" />
                                      <span className="truncate text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                        {project.name}
                                      </span>
                                      {isCurrentSession && (
                                        <span
                                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                                          style={{
                                            backgroundColor: 'color-mix(in srgb, var(--poly-accent) 16%, transparent)',
                                            color: 'var(--poly-accent)'
                                          }}
                                        >
                                          Active
                                        </span>
                                      )}
                                      <span className="shrink-0 rounded-full border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface,#15151a)] px-2 py-0.5 text-[10px] font-medium text-[#8b8d98]">
                                        {gameLabel}
                                      </span>
                                    </div>
                                    <span className="font-mono text-xs text-neutral-300 tabular-nums">
                                      {translated.toLocaleString()} / {total.toLocaleString()} ({pctLabel})
                                    </span>
                                  </div>
                                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                                    <div
                                      className="h-full rounded-full transition-[width] duration-300"
                                      style={{ width: `${pctRaw}%`, backgroundColor: 'var(--poly-accent, #2F71E3)' }}
                                    />
                                  </div>
                                </div>

                                {project.lastFilePath && (
                                  <div className="px-4 py-3">
                                    <div className="text-[11px] font-medium text-[#83858f]">Source file</div>
                                    <div className="mt-0.5 break-all font-mono text-[11.5px] text-neutral-300">
                                      {project.lastFilePath}
                                    </div>
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                                  <div className="text-xs text-[#83858f]">
                                    {project.updatedAt ? `Updated ${formatSyncDate(project.updatedAt)}` : 'Workspace project'}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setRenameTarget(project)}
                                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                    >
                                      <Pencil size={12.5} />
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(project.name)}
                                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
                                    >
                                      <Trash2 size={12.5} />
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {activeSection === 'workspace' && (
                    <WorkspacePage
                      embedded
                      renderGameSelect={(value, onChange, options) => (
                        <PillSelect
                          ariaLabel="Target game for base localization export"
                          value={value}
                          onChange={(next) => onChange(next as 'bg3' | 'dos1' | 'dos2')}
                          options={options}
                        />
                      )}
                    />
                  )}

                  {activeSection === 'injection' && (
                    <InjectLocalizationPage
                      embedded
                      renderGameSelect={(value, onChange, options) => (
                        <PillSelect
                          ariaLabel="Target game for injection"
                          value={value}
                          onChange={(next) => onChange(next as 'bg3' | 'dos1' | 'dos2')}
                          options={options}
                        />
                      )}
                    />
                  )}

                  {activeSection === 'mod-tools' && (
                    <ModsPage embedded />
                  )}

                  {activeSection === 'cloud' && (
                    <CloudProviderSettingsCard
                      config={config}
                      setConfig={set}
                      cloudAccount={cloudAccount}
                      setCloudAccount={setCloudAccount}
                      cloudAccountBusy={cloudAccountBusy}
                      hideIdentity={hideIdentity}
                      onToggleGoogleAccount={handleCloudAccount}
                      lastCloudUpload={lastCloudUpload}
                      lastCloudDownload={lastCloudDownload}
                      renderProviderSelect={(value, onChange) => (
                        <PillSelect
                          ariaLabel="Cloud sync provider"
                          value={value}
                          onChange={(next) => onChange(next as CloudProviderId)}
                          options={(Object.keys(CLOUD_PROVIDER_META) as CloudProviderId[]).map((id) => ({
                            value: id,
                            label: CLOUD_PROVIDER_META[id].label
                          }))}
                        />
                      )}
                      renderIntervalSelect={() => (
                        <PillSelect
                          ariaLabel="Automatic workspace upload interval"
                          value={config['cloud_auto_sync_interval'] ?? '0'}
                          onChange={(value) => void set('cloud_auto_sync_interval', value)}
                          options={[
                            { value: '0', label: 'Off' },
                            { value: '10', label: 'Every 10 min' },
                            { value: '30', label: 'Every 30 min' },
                            { value: '60', label: 'Every hour' },
                            { value: '120', label: 'Every 2 hours' }
                          ]}
                        />
                      )}
                    />
                  )}

                  {activeSection === 'updates' && (
                    <>
                    <div className="divide-y divide-[var(--poly-border,#15151a)] overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          {isAdministrator ? (
                            <button
                              type="button"
                              aria-label="Force update"
                              disabled={forceUpdateBusy || updateState?.status === 'downloading'}
                              onClick={() => setForceUpdateConfirmOpen(true)}
                              className="inline-flex shrink-0 cursor-pointer rounded-[12px] transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              <AppIconBadge className="h-10 w-10 rounded-[12px]" markClassName="h-[22px] w-[22px]" />
                            </button>
                          ) : (
                            <AppIconBadge className="h-10 w-10 rounded-[12px]" markClassName="h-[22px] w-[22px]" />
                          )}
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Polyhedron</p>
                            <p className="mt-0.5 text-xs text-[#83858f]">
                              Installed version:{' '}
                              <span className="font-medium text-[var(--poly-fg,#e5e5e8)]">
                                v{appVersion || '—'}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={onOpenWhatsNew}
                            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                          >
                            <Gift size={13} />
                            What&apos;s New
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (updateState?.status === 'downloaded') void handleInstallUpdate()
                              else if (updateState?.status === 'force-downloaded') void handleInstallForceUpdate()
                              else if (isMacOS && updateState?.status === 'available') void handleOpenLatestRelease()
                              else if (!checkingForUpdates && updateState?.status !== 'downloading') void handleCheckForUpdates()
                            }}
                            disabled={checkingForUpdates || updateState?.status === 'checking' || updateState?.status === 'downloading' || (updateState?.status === 'available' && !isMacOS)}
                            className="relative isolate inline-flex h-8.5 min-w-40 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-wait"
                            style={
                              updateState?.status === 'downloading' || (updateState?.status === 'available' && !isMacOS)
                                ? {
                                    background: `linear-gradient(to right, var(--poly-accent) ${updateState.status === 'downloading' ? updateState.percent : 0}%, var(--poly-surface, #17171c) ${updateState.status === 'downloading' ? updateState.percent : 0}%)`
                                  }
                                : undefined
                            }
                          >
                            {updateState?.status === 'checking' && <><LoaderCircle size={13} className="animate-spin" /> Checking…</>}
                            {(updateState?.status === 'downloading' || (updateState?.status === 'available' && !isMacOS)) && (() => {
                              const percent = updateState.status === 'downloading' ? Math.round(updateState.percent) : 0
                              return (
                                <>
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5" style={{ clipPath: `inset(0 0 0 ${percent}%)` }}>
                                    <span className="flex items-center gap-2"><LoaderCircle size={13} className="animate-spin" /> Downloading…</span>
                                    <span className="tabular-nums">{percent}%</span>
                                  </span>
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5" style={{ clipPath: `inset(0 ${100 - percent}% 0 0)`, color: 'var(--poly-accent-contrast, #ffffff)' }}>
                                    <span className="flex items-center gap-2"><LoaderCircle size={13} className="animate-spin" /> Downloading…</span>
                                    <span className="tabular-nums">{percent}%</span>
                                  </span>
                                </>
                              )
                            })()}
                            {updateState?.status === 'downloaded' && <><RefreshCw size={13} /> Restart to update</>}
                            {updateState?.status === 'force-downloaded' && <><Download size={13} /> Install latest build</>}
                            {isMacOS && updateState?.status === 'available' && <><ExternalLink size={13} /> Open latest release</>}
                            {(!updateState || updateState.status === 'not-available' || updateState.status === 'error') && <><RefreshCw size={13} /> Check for updates</>}
                          </button>
                        </div>
                      </div>

                      {updateState && (
                        <div role="status" className="flex items-center gap-2 px-4 py-3 text-[12.5px]">
                          {updateState.status === 'checking' && (
                            <>
                              <LoaderCircle size={14} className="shrink-0 animate-spin text-[#83858f]" />
                              <span className="text-[#83858f]">Checking for updates…</span>
                            </>
                          )}
                          {updateState.status === 'not-available' && (
                            <>
                              <CircleCheck size={14} className="shrink-0 text-emerald-500" />
                              <span className="text-[var(--poly-fg,#e5e5e8)]">You are up to date.</span>
                            </>
                          )}
                          {updateState.status === 'available' && (
                            <>
                              {isMacOS ? (
                                <ExternalLink size={14} className="shrink-0" style={{ color: 'var(--poly-accent, #2F71E3)' }} />
                              ) : (
                                <Download size={14} className="shrink-0" style={{ color: 'var(--poly-accent, #2F71E3)' }} />
                              )}
                              <span className="text-[var(--poly-fg,#e5e5e8)]">
                                {isMacOS
                                  ? `Version v${updateState.version} is available on GitHub.`
                                  : `Version v${updateState.version} is available.`}
                              </span>
                            </>
                          )}
                          {updateState.status === 'downloading' && (
                            <>
                              <LoaderCircle size={14} className="shrink-0 animate-spin" style={{ color: 'var(--poly-accent, #2F71E3)' }} />
                              <span className="text-[var(--poly-fg,#e5e5e8)] tabular-nums">Downloading update… {Math.round(updateState.percent)}%</span>
                            </>
                          )}
                          {updateState.status === 'downloaded' && (
                            <>
                              <CircleCheck size={14} className="shrink-0 text-emerald-500" />
                              <span className="text-[var(--poly-fg,#e5e5e8)]">Version v{updateState.version} is ready to install.</span>
                            </>
                          )}
                          {updateState.status === 'force-downloaded' && isAdministrator && (
                            <>
                              <CircleCheck size={14} className="shrink-0 text-emerald-500" />
                              <span className="text-[var(--poly-fg,#e5e5e8)]">The latest installer is ready. Run it to replace the current build.</span>
                            </>
                          )}
                          {updateState.status === 'error' && (
                            <>
                              <CircleAlert size={14} className="shrink-0 text-red-500" />
                              <span className="text-red-500">{updateState.message}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-6">
                      <div className="mb-3 px-0.5">
                        <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                          Release history
                        </h3>
                        <p className="mt-0.5 text-[12px] text-[#83858f]">
                          Highlights from the current and previous Polyhedron versions.
                        </p>
                      </div>

                      <div className="divide-y divide-[var(--poly-border,#16161d)] overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                        {RELEASE_NOTES.map((release) => {
                          const isExpanded = expandedRelease === release.version
                          const isCurrent = release.version === (appVersion || RELEASE_NOTES[0].version)
                          const tagStyle = (tag: ReleaseChangeTag): string => {
                            if (tag === 'New') {
                              return resolvedColorMode === 'light'
                                ? 'border-emerald-600/25 bg-emerald-500/12 text-emerald-700'
                                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                            }
                            if (tag === 'Improved') {
                              return resolvedColorMode === 'light'
                                ? 'border-sky-600/25 bg-sky-500/12 text-sky-700'
                                : 'border-sky-500/25 bg-sky-500/10 text-sky-300'
                            }
                            return 'border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface,#17171c)] text-[#7c7e8a]'
                          }
                          return (
                            <div key={release.version}>
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() =>
                                  setExpandedRelease((prev) =>
                                    prev === release.version ? null : release.version
                                  )
                                }
                                className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-[var(--poly-surface,#141418)]"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                      v{release.version}
                                    </span>
                                    {isCurrent && (
                                      <span
                                        className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                                        style={{
                                          backgroundColor: 'color-mix(in srgb, var(--poly-accent) 15%, transparent)',
                                          color: 'var(--poly-accent)'
                                        }}
                                      >
                                        Installed
                                      </span>
                                    )}
                                    <span className="text-[11.5px] text-[#737684]">{release.date}</span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[12px] text-[#8d909c]">
                                    {release.headline}
                                  </p>
                                </div>
                                <ChevronDown
                                  size={15}
                                  className={`shrink-0 text-[#7c7e8a] transition-transform duration-150 ${
                                    isExpanded ? 'rotate-180 text-[var(--poly-fg)]' : ''
                                  }`}
                                />
                              </button>

                              {isExpanded && (
                                <div className="border-t border-[var(--poly-border,#15151b)] bg-[var(--poly-bg,#070709)]/60 px-4 py-3.5">
                                  <ul className="space-y-3">
                                    {release.highlights.map((item) => (
                                      <li key={item.title} className="flex items-start gap-3">
                                        <span
                                          className={`mt-0.5 inline-flex w-[64px] shrink-0 justify-center rounded-full border py-0.5 text-[10px] font-medium ${tagStyle(item.tag)}`}
                                        >
                                          {item.tag}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-[12.5px] font-medium text-[var(--poly-fg,#eceef4)]">
                                            {item.title}
                                          </p>
                                          <p className="mt-0.5 text-[12px] leading-relaxed text-[#858896]">
                                            {item.description}
                                          </p>
                                        </div>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </>
                  )}

                  {activeSection === 'account' && (() => {
                    const activeProvider = resolveCloudProvider(config['cloud_sync_provider'])
                    const providerLabel = CLOUD_PROVIDER_META[activeProvider].label
                    const isGoogleConnected =
                      cloudAccount?.provider === 'google-drive' && Boolean(cloudAccount?.connected)
                    const apiKeyNames = [
                      'openai_key',
                      'anthropic_key',
                      'gemini_key',
                      'grok_key',
                      'deepseek_key',
                      'openrouter_key',
                      'deepl_key',
                      'google_key'
                    ]
                    const configuredApiKeys = apiKeyNames.filter((key) => Boolean(config[key]?.trim())).length

                    return (
                      <div className="space-y-6">
                        <div>
                          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                            Profile
                          </h3>
                          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                            {!isGoogleConnected && (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                                  <div className="flex min-w-0 flex-1 items-center gap-3">
                                    {!hideIdentity && profileAvatar ? (
                                      <img
                                        src={profileAvatar}
                                        alt=""
                                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                                      />
                                    ) : (
                                      <div
                                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                                        style={{
                                          backgroundColor: 'color-mix(in srgb, var(--poly-accent) 18%, transparent)',
                                          color: 'var(--poly-accent)'
                                        }}
                                      >
                                        {hideIdentity ? (
                                          <User size={16} />
                                        ) : profileDisplayName.trim() ? (
                                          profileDisplayName.trim().charAt(0).toUpperCase()
                                        ) : (
                                          <User size={16} />
                                        )}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-[14px] font-medium text-neutral-100">Profile photo</div>
                                      <p className="mt-0.5 text-[12px] text-[#83858f]">
                                        Optional local avatar stored on this device.
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <input
                                      ref={avatarInputRef}
                                      type="file"
                                      accept="image/*"
                                      onChange={handleAvatarSelected}
                                      className="hidden"
                                    />
                                    {profileAvatar && (
                                      <button
                                        type="button"
                                        onClick={handleRemoveAvatar}
                                        className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
                                      >
                                        Remove
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => avatarInputRef.current?.click()}
                                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                    >
                                      <Upload size={12.5} />
                                      Choose photo
                                    </button>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[14px] font-medium text-neutral-100">Display name</div>
                                    <p className="mt-0.5 text-[12px] text-[#83858f]">
                                      Name shown in the sidebar profile.
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <input
                                      type="text"
                                      value={profileNameDraft}
                                      onChange={(event) => {
                                        const next = event.target.value
                                        setProfileNameDraft(next)
                                      }}
                                      onBlur={() => {
                                        if (profileNameDraft.trim() !== profileDisplayName) {
                                          saveProfileDisplayName()
                                        }
                                      }}
                                      onKeyDown={(event) => {
                                        if (event.key === 'Enter') {
                                          if (profileNameDraft.trim() !== profileDisplayName) {
                                            saveProfileDisplayName()
                                          }
                                          event.currentTarget.blur()
                                        }
                                      }}
                                      placeholder="Your name or handle"
                                      maxLength={60}
                                      aria-label="Display name"
                                      className="h-8.5 w-48 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#6d6e78] focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
                                    />
                                  </div>
                                </div>
                              </>
                            )}
                            <ModalSettingRow
                              label="Hide name and email"
                              description="Hide your profile details in Settings."
                              control={
                                <ToggleSwitch
                                  ariaLabel="Hide name and email"
                                  checked={hideIdentity}
                                  onToggle={toggleHideIdentity}
                                />
                              }
                            />
                          </div>
                        </div>

                        <div>
                          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                            Account
                          </h3>
                          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                            <ModalSettingRow
                              label={`Cloud Sync: ${providerLabel}`}
                              description={
                                cloudAccount?.connected
                                  ? hideIdentity
                                    ? 'Connected · Account details hidden'
                                    : `Connected (${cloudAccount.emailAddress || cloudAccount.displayName || providerLabel})`
                                  : 'Not connected. Configure backup sync in Cloud Sync.'
                              }
                              control={
                                <button
                                  type="button"
                                  onClick={() => setActiveSection('cloud')}
                                  className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                >
                                  Manage
                                </button>
                              }
                            />

                            <ModalSettingRow
                              label="API credentials"
                              description={
                                configuredApiKeys > 0
                                  ? `${configuredApiKeys} provider ${configuredApiKeys === 1 ? 'key' : 'keys'} stored locally with OS encryption.`
                                  : 'No AI or machine translation API keys configured yet.'
                              }
                              control={
                                <button
                                  type="button"
                                  onClick={() => setActiveSection('providers')}
                                  className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                >
                                  Manage Keys
                                </button>
                              }
                            />
                          </div>
                        </div>

                        <div>
                          <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                            Local Data
                          </h3>
                          <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                            <div className="p-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                                    Diagnostic logs
                                  </div>
                                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                                    Inspect, copy, or clear local troubleshooting logs stored on this device.
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void window.api.log
                                        .open()
                                        .catch((err) => toast.error(getLocalizedErrorMessage(err, t)))
                                    }
                                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                  >
                                    <FolderOpen size={13} />
                                    {t('actions.open', { ns: 'common' })}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void navigator.clipboard
                                        .writeText(logPath)
                                        .then(() => toast.success(t('settings.logPathCopied', { ns: 'toasts' })))
                                        .catch((err) => toast.error(getLocalizedErrorMessage(err, t)))
                                    }
                                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                                  >
                                    <Copy size={13} />
                                    {t('actions.copyPath', { ns: 'common' })}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void window.api.log
                                        .clear()
                                        .then(() => toast.success(t('settings.logCleared', { ns: 'toasts' })))
                                        .catch((err) => toast.error(getLocalizedErrorMessage(err, t)))
                                    }
                                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[#9b9da7] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
                                  >
                                    <Trash2 size={13} />
                                    {t('actions.clear', { ns: 'common' })}
                                  </button>
                                </div>
                              </div>
                              {logPath && (
                                <div className="mt-3 rounded-xl border border-[var(--poly-border,#1f1f27)] bg-[var(--poly-bg,#070708)] px-3 py-2 font-mono text-[11.5px] text-[#83858f] break-all">
                                  {logPath}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  {activeSection === 'feedback' && (
                    <FeedbackPanel
                      appVersion={appVersion}
                      gameProfile={session.gameProfile ?? 'bg3'}
                    />
                  )}
                </>
              )}
            </div>
          </OverlayScrollArea>
        </section>
      </div>

      <RenameModModal
        mod={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRename={handleRenameProject}
      />

      <DeleteModConfirm
        open={deleteTarget != null}
        modName={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirmed={handleDeleteProjectConfirmed}
      />

      {forceUpdateConfirmOpen && (
        <div
          className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/68 px-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setForceUpdateConfirmOpen(false)
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="modal-force-update-title"
            className="app-modal-panel w-[400px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[20px] border border-[var(--poly-border-strong,#262830)] bg-[var(--poly-bg,#0b0c10)] text-[var(--poly-fg,#f1f1f1)] shadow-[0_24px_72px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--poly-border,#1e2028)] bg-[var(--poly-surface-sidebar,#111217)] px-5 py-3.5">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {isMacOS ? (
                  <ExternalLink size={15.5} strokeWidth={1.85} className="shrink-0 text-[#8b8d98]" />
                ) : (
                  <Download size={15.5} strokeWidth={1.85} className="shrink-0 text-[#8b8d98]" />
                )}
                <span id="modal-force-update-title">{isMacOS ? 'Latest release' : 'Force update'}</span>
              </div>
              <button
                type="button"
                onClick={() => setForceUpdateConfirmOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5">
              <p className="m-0 text-[13px] leading-relaxed text-[#8b8d98]">
                {isMacOS
                  ? "Automatic updates aren't available on macOS. Download the latest release from GitHub."
                  : 'Download and run the latest Windows installer from GitHub.'}
              </p>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForceUpdateConfirmOpen(false)
                    void handleForceUpdate()
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  {isMacOS ? <ExternalLink size={13} /> : <Download size={13} />}
                  {isMacOS ? 'Open GitHub' : 'Download & install'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
