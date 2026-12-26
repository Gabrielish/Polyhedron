import {
  ArrowDownUp,
  ArrowDownWideNarrow,
  ArrowRightToLine,
  BarChart2,
  BookOpen,
  Boxes,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleArrowDown,
  CircleArrowUp,
  CircleCheck,
  CircleDashed,
  CircleX,
  Cloud,
  Code2,
  Copy,
  Download,
  Equal,
  Eye,
  Flag,
  Folder,
  FolderOpen,
  FolderSync,
  HardDriveDownload,
  Hash,
  Highlighter,
  History,
  LoaderCircle,
  LogIn,
  LogOut,
  Mail,
  Monitor,
  Moon,
  NotebookPen,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Replace,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  Sun,
  Trash2,
  UserRound,
  X
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import logoSvg from '@/assets/polyhedron-logo.svg?raw'
import { DeleteModConfirm } from '@/components/mods/DeleteModConfirm'
import { AppMessage } from '@/components/shared/AppMessage'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { AppIconBadge } from '@/components/shared/PolyhedronMark'
import { RELEASE_NOTES, type ReleaseChangeTag } from '@/data/releases'
import {
  type AppIconStyle,
  type ContrastMode,
  DARK_THEME_PRESETS,
  type EditorWidthMode,
  SOURCE_FONT_OPTIONS,
  type SourceFontId,
  UI_FONT_OPTIONS,
  UI_FONT_SIZES,
  type UiFontId,
  useTheme
} from '@/context/ThemeContext'
import { useTranslationSession } from '@/context/TranslationSession'
import { AiProvidersCard, MachineProvidersCard } from '@/features/settings/AiProvidersCard'
import { PromptSlotsCard } from '@/features/settings/PromptSlotsCard'
import { SimilaritySettingsCard } from '@/features/settings/SimilaritySettingsCard'
import { RenameModModal } from '@/features/translate/components/RenameModModal'
import {
  DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION,
  ROW_TOOLBAR_ITEMS,
  SEARCH_TOOLBAR_ITEMS,
  readTranslateToolbarCustomization,
  saveTranslateToolbarCustomization,
  subscribeToTranslateToolbarCustomization,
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
import type { ConfigKey, DeleteModResult, ModInfo, ModWithPriority } from '@/types'
import { formatSyncDate } from '@/utils/formatSyncDate'
import { normalizeSearchText } from '@/utils/search'
import type { UpdateState } from '../../../../preload/api-types'

const LOGO_PATH = logoSvg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1] ?? ''

type BuiltInSectionId =
  | 'general'
  | 'appearance'
  | 'toolbar'
  | 'providers'
  | 'prompts'
  | 'metrics'
  | 'workspace'
  | 'injection'
  | 'mod-tools'
  | 'cloud'
  | 'updates'
  | 'debug'

type ActiveSection = BuiltInSectionId | `project:${string}`

type CloudAccount = {
  connected: boolean
  displayName?: string
  emailAddress?: string
  photoLink?: string
  photoDataUrl?: string
}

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
    keywords: 'general language page size strings counters developer notes author source target default'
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
    subtitle: 'Reorder or hide search controls and translation row actions.',
    icon: SlidersHorizontal,
    keywords: 'toolbar customization search row controls drag reorder hide show'
  },
  {
    id: 'providers',
    group: 'AI & TRANSLATION',
    label: 'Models & Providers',
    title: 'Models & Providers',
    subtitle: 'Configure AI models, API keys, and machine translation services.',
    icon: Sparkles,
    keywords: 'ai models providers openai anthropic gemini grok deepl google api key'
  },
  {
    id: 'prompts',
    group: 'AI & TRANSLATION',
    label: 'Prompts & Similarity',
    title: 'Prompts & Similarity',
    subtitle: 'Manage translation prompt templates and reference similarity matching.',
    icon: BookOpen,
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
    id: 'workspace',
    group: 'WORKSPACE',
    label: 'Import & Export',
    title: 'Import & Export',
    subtitle: 'Import or export portable .pws backups and translation packages.',
    icon: FolderSync,
    keywords: 'workspace import export pws backup pak zip xml translation'
  },
  {
    id: 'injection',
    group: 'WORKSPACE',
    label: 'Game Injection',
    title: 'Game Injection',
    subtitle: "Install the current translation directly into Baldur's Gate 3 English.pak.",
    icon: HardDriveDownload,
    keywords: 'inject localization game english pak windows macos bg3 install'
  },
  {
    id: 'mod-tools',
    group: 'WORKSPACE',
    label: 'Mod Tools',
    title: 'Mod Tools',
    subtitle: 'Manage projects, merge translations, extract mods, build packages, and review suggestions.',
    icon: Boxes,
    keywords: 'mods tools manage merge extract package suggestions projects'
  },
  {
    id: 'cloud',
    group: 'SYSTEM',
    label: 'Cloud Sync',
    title: 'Cloud Sync',
    subtitle: 'Connect Google Drive and manage automatic workspace backups.',
    icon: Cloud,
    keywords: 'cloud sync google drive backup upload download account automatic interval'
  },
  {
    id: 'updates',
    group: 'SYSTEM',
    label: 'Updates',
    title: 'Updates',
    subtitle: 'View installed version details, release notes, and check for new builds.',
    icon: RefreshCw,
    keywords: 'updates version release whats new github download install force'
  },
  {
    id: 'debug',
    group: 'SYSTEM',
    label: 'Debug Logs',
    title: 'Debug Logs',
    subtitle: 'Inspect, copy, or clear local diagnostic logs.',
    icon: Bug,
    keywords: 'debug logs diagnostics troubleshoot path'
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

  useEffect(() => {
    setDraft(value.replace(/^#/, ''))
  }, [value])

  const handleInput = (raw: string) => {
    const clean = raw.replace(/^#/, '').toUpperCase().slice(0, 6)
    setDraft(clean)
    if (/^[0-9A-F]{6}$/.test(clean)) onChange(`#${clean}`)
  }

  return (
    <div className="inline-flex h-8.5 items-center gap-2 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] pl-2 pr-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
      <label className="relative flex h-4.5 w-4.5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[5px] border border-white/15">
        <span className="h-full w-full" style={{ backgroundColor: value }} />
        <input
          type="color"
          aria-label={`Pick ${ariaLabel}`}
          value={value}
          onChange={(event) => handleInput(event.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <span className="font-mono text-[13px] text-[#6d6e78] select-none">#</span>
      <input
        type="text"
        aria-label={`${ariaLabel} hex value`}
        value={draft}
        maxLength={6}
        onChange={(event) => handleInput(event.target.value)}
        className="w-[60px] bg-transparent font-mono text-[13px] uppercase text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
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
                  className={`flex h-9 w-full cursor-pointer items-center justify-between gap-4 rounded-[9px] px-3 text-left text-[13.5px] transition-colors hover:bg-[#25252b] hover:text-white ${
                    selected ? 'font-normal text-white' : 'text-[#bcbdc5]'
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
  const [hovered, setHovered] = useState(false)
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
  const showThumb = thumb.visible && (hovered || scrolling || dragging)

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      onMouseEnter={() => {
        setHovered(true)
        syncThumb()
      }}
      onMouseLeave={() => setHovered(false)}
    >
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
          style={{
            top: thumb.top,
            height: thumb.height
          }}
          className={`absolute right-[3px] z-20 w-[5px] rounded-full transition-opacity duration-200 ${
            dragging
              ? 'cursor-grabbing bg-white/40 opacity-100'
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
  placeholder,
  saveLabel,
  savedLabel,
  successMessage
}: {
  label: string
  description?: string
  configKey: ConfigKey
  value: string
  onSave: (key: ConfigKey, value: string) => Promise<void>
  placeholder?: string
  saveLabel: string
  savedLabel: string
  successMessage: string
}): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const handleSave = async () => {
    await onSave(configKey, draft)
    setSaved(true)
    toast.success(successMessage)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <ModalSettingRow
      label={label}
      description={description}
      control={
        <div className="relative w-56 max-w-full">
          <input
            id={`modal-setting-${configKey}`}
            type="text"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              setSaved(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleSave()
            }}
            placeholder={placeholder}
            className="h-8.5 w-full rounded-full border border-[#24242b] bg-[#141418] pl-3.5 pr-20 text-[13px] text-neutral-100 placeholder:text-[#62636d] transition-colors focus:border-[var(--poly-accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSave()}
            className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-[#30303a] bg-[#212128] px-2.5 text-[11px] font-medium text-neutral-200 transition-colors hover:bg-[#2a2a33] hover:text-white"
          >
            {saved ? <Check size={11} /> : <Save size={11} />}
            <span>{saved ? savedLabel : saveLabel}</span>
          </button>
        </div>
      }
    />
  )
}

function ToolbarPreferenceList<Id extends string>({
  items,
  preference,
  onChange,
  kind
}: {
  items: readonly { id: Id; label: string }[]
  preference: ToolbarListPreference<Id>
  onChange: (preference: ToolbarListPreference<Id>) => void
  kind: 'search' | 'row'
}): React.JSX.Element {
  const itemById = new Map(items.map((item) => [item.id, item]))
  const [dragging, setDragging] = useState<Id | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: Id; side: 'before' | 'after' } | null>(null)
  const icons: Record<string, React.ReactNode> = {
    match: <Equal size={15} />, 'starts-ends': <ArrowRightToLine size={14} />, repeat: <ArrowDownUp size={14} />,
    length: <ArrowDownWideNarrow size={14} />, 'edge-spaces': <SquareDashed size={14} />, 'content-id': <Hash size={14} />,
    highlight: <Highlighter size={15} />, suggestions: <Sparkles size={15} />, replace: <Replace size={15} />,
    'gender-default': <Check size={12} />, 'gender-female': <Check size={12} />, 'gender-neutral': <Check size={12} />,
    ai: <Sparkles size={15} />, similarity: <BookOpen size={15} />, history: <History size={15} />,
    'apply-tag': <Code2 size={15} />, 'review-note': <Flag size={15} />,
    'reveal-in-translate': <Eye size={15} />,
    notes: <NotebookPen size={15} />,
    'status-untranslated': <CircleDashed size={15} />, 'status-not-verified': <CircleX size={15} />,
    'status-needs-review': <CircleAlert size={15} />, 'status-verified': <CircleCheck size={15} />
  }
  const toggle = (id: Id) => {
    const hidden = preference.hidden.includes(id)
    onChange({
      ...preference,
      hidden: hidden ? preference.hidden.filter((item) => item !== id) : [...preference.hidden, id]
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
  const section = (id: Id) =>
    typeof id === 'string' && id.startsWith('gender-')
      ? 'gender'
      : typeof id === 'string' && id.startsWith('status-')
        ? 'statuses'
        : 'actions'
  const controlClass = (id: Id) => {
    const key = String(id)
    if (kind === 'search') return 'h-8 w-8 rounded-md border-0 bg-transparent text-neutral-400 hover:bg-[#232326] hover:text-white'
    if (key.startsWith('gender-')) {
      return key === 'gender-default'
        ? 'h-[19px] rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 text-[9px] uppercase text-emerald-300'
        : 'h-[19px] rounded-full border border-[#30343a] bg-transparent px-1.5 text-[9px] uppercase text-neutral-500'
    }
    if (key === 'status-untranslated') return 'h-6 w-6 rounded-full border border-neutral-500/30 bg-transparent text-neutral-400/70'
    if (key === 'status-not-verified') return 'h-6 w-6 rounded-full border border-red-500/25 bg-transparent text-red-400/70'
    if (key === 'status-needs-review') return 'h-6 w-6 rounded-full border border-yellow-500/25 bg-transparent text-yellow-400/70'
    if (key === 'status-verified') return 'h-6 w-6 rounded-full border border-emerald-500/25 bg-transparent text-emerald-400/70'
    return 'h-6 w-6 rounded-full border border-[#23242c] bg-[#16171d] text-neutral-300'
  }
  return (
    <div className={`flex flex-wrap items-center gap-1 rounded-2xl border border-[#1a1a20] bg-[#09090b] ${kind === 'search' ? 'min-h-12 gap-0.5 p-2' : 'min-h-12 gap-1.5 px-3 py-2.5'}`}>
      {preference.order.map((id, index) => {
        const item = itemById.get(id)
        if (!item) return null
        const visible = !preference.hidden.includes(id)
        const previous = preference.order[index - 1]
        const markerSide = dropTarget?.id === id && dragging !== id ? dropTarget.side : null
        return (
          <div key={id} className="relative inline-flex items-center">
            {markerSide === 'before' && <span className="pointer-events-none absolute -left-1 top-0 z-10 h-full w-0.5 rounded-full bg-[var(--poly-accent)] shadow-[0_0_8px_var(--poly-accent)]" aria-hidden="true" />}
            {kind === 'row' && index > 0 && previous && section(previous) !== section(id) && <span className="mx-1 h-4 w-px bg-[#2a2f37]" aria-hidden="true" />}
            <AppTooltip label={item.label} focusable={false}>
              <button
                type="button"
                aria-label={`${item.label}: ${visible ? 'shown' : 'hidden'}`}
                aria-pressed={visible}
                draggable
                onDragStart={(event) => { setDragging(id); event.dataTransfer.effectAllowed = 'move' }}
                onDragEnd={() => { setDragging(null); setDropTarget(null) }}
                onDragOver={(event) => {
                  event.preventDefault()
                  if (!dragging || dragging === id) return
                  const rect = event.currentTarget.getBoundingClientRect()
                  setDropTarget({ id, side: event.clientX < rect.left + rect.width / 2 ? 'before' : 'after' })
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  if (dragging && dropTarget?.id === id) move(dragging, id, dropTarget.side)
                  setDragging(null)
                  setDropTarget(null)
                }}
                onClick={() => toggle(id)}
                className={`inline-flex shrink-0 cursor-grab items-center justify-center gap-1 transition-colors active:cursor-grabbing ${controlClass(id)} ${visible ? '' : 'opacity-30'} ${dragging === id ? 'opacity-20' : ''}`}
              >
                {icons[id]}
                {kind === 'row' && id.startsWith('gender-') && <span>{id === 'gender-default' ? 'default' : id.slice(7)}</span>}
              </button>
            </AppTooltip>
            {markerSide === 'after' && <span className="pointer-events-none absolute -right-1 top-0 z-10 h-full w-0.5 rounded-full bg-[var(--poly-accent)] shadow-[0_0_8px_var(--poly-accent)]" aria-hidden="true" />}
          </div>
        )
      })}
    </div>
  )
}

export function SettingsModal({
  open,
  onClose,
  onOpenWhatsNew,
  initialSection = 'general'
}: {
  open: boolean
  onClose: () => void
  onOpenWhatsNew: () => void
  initialSection?: ActiveSection
}): React.JSX.Element | null {
  const { config, loading, set } = useConfig()
  const {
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
    larianTagColor,
    setLarianTagColor,
    applyDarkPreset,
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
    setTranslateLayout
  } = useTheme()
  const session = useTranslationSession()
  const { t } = useAppTranslation(['settings', 'common', 'toasts'])

  const [activeSection, setActiveSection] = useState<ActiveSection>(initialSection)
  const contentScrollRef = useRef<HTMLDivElement>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [projects, setProjects] = useState<ModWithPriority[]>([])
  const [projectsLoading, setProjectsLoading] = useState(false)
  const [renameTarget, setRenameTarget] = useState<ModWithPriority | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  const [selectedFavoriteSlot, setSelectedFavoriteSlot] = useState<number | null>(null)
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [advancedExpanded, setAdvancedExpanded] = useState(false)
  const [relaunchingIcon, setRelaunchingIcon] = useState(false)
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)

  const [logPath, setLogPath] = useState('')
  const [previewClicks, setPreviewClicks] = useState(0)
  const [appVersion, setAppVersion] = useState('')
  const [updateState, setUpdateState] = useState<UpdateState | null>(null)
  const [checkingForUpdates, setCheckingForUpdates] = useState(false)
  const [forceUpdateBusy, setForceUpdateBusy] = useState(false)
  const [forceUpdateConfirmOpen, setForceUpdateConfirmOpen] = useState(false)
  const [expandedRelease, setExpandedRelease] = useState<string | null>(RELEASE_NOTES[0].version)
  const manualUpdateCheck = useRef(false)
  const [cloudAccount, setCloudAccount] = useState<CloudAccount | null>(null)
  const [cloudAccountBusy, setCloudAccountBusy] = useState(false)
  const [lastCloudUpload, setLastCloudUpload] = useState<string | null>(null)
  const [lastCloudDownload, setLastCloudDownload] = useState<string | null>(null)
  const [toolbarCustomization, setToolbarCustomization] = useState(readTranslateToolbarCustomization)

  const isMacOS = navigator.platform.toLowerCase().includes('mac')
  const isWindows = navigator.platform.toLowerCase().startsWith('win')
  const isAdministrator =
    cloudAccount?.connected === true &&
    cloudAccount.emailAddress?.trim().toLowerCase() === 'gabrielbundea1@gmail.com'

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setPrefersDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true)
    try {
      const list = await window.api.mod.listWithPriority()
      setProjects(
        [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      )
    } catch {
      // Ignore if mod list fails to load
    } finally {
      setProjectsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setSearchQuery('')
    void loadProjects()
    void window.api.log.getPath().then(setLogPath).catch(() => undefined)
    void window.api.app.getVersion().then(setAppVersion).catch(() => undefined)
    setLastCloudUpload(localStorage.getItem('polyhedron.cloud-sync.last-uploaded'))
    setLastCloudDownload(localStorage.getItem('polyhedron.cloud-sync.last-downloaded'))
    void window.api.cloud.account().then(setCloudAccount).catch(() => undefined)
  }, [open, loadProjects])

  useEffect(() => {
    return subscribeToTranslateToolbarCustomization(() => {
      setToolbarCustomization(readTranslateToolbarCustomization())
    })
  }, [])

  useEffect(() => {
    if (previewClicks === 10) toast.success('Debug logs enabled.')
  }, [previewClicks])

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
      if (section.id === 'debug' && previewClicks < 10) return false
      if (!query) return true
      return normalizeSearchText(`${section.label} ${section.title} ${section.subtitle ?? ''} ${section.keywords}`).includes(query)
    })
  }, [previewClicks, query])

  const visibleProjects = useMemo(() => {
    if (!query) return projects
    return projects.filter((mod) => normalizeSearchText(mod.name).includes(query))
  }, [projects, query])

  useEffect(() => {
    if (!query) return
    const activeBuiltIn = visibleSections.some((s) => s.id === activeSection)
    const activeProject =
      activeSection.startsWith('project:') &&
      visibleProjects.some((p) => `project:${p.name}` === activeSection)
    if (!activeBuiltIn && !activeProject) {
      if (visibleSections[0]) setActiveSection(visibleSections[0].id)
      else if (visibleProjects[0]) setActiveSection(`project:${visibleProjects[0].name}`)
    }
  }, [query, visibleSections, visibleProjects, activeSection])

  useEffect(() => {
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0
  }, [activeSection])

  if (!open) return null

  const applyAccentValue = (fullHex: string) => {
    setAccent(fullHex)
    if (selectedFavoriteSlot !== null && selectedFavoriteSlot >= 3) {
      setAccentFavorites(accentFavorites.map((color, index) => (index === selectedFavoriteSlot ? fullHex : color)))
    }
  }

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
    setActiveSection(`project:${nextName}`)
    toast.success(`Renamed project to ${nextName}`)
  }

  const handleDeleteProjectConfirmed = (_result: DeleteModResult) => {
    setDeleteTarget(null)
    setActiveSection('general')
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

  const resetToolbar = () => {
    setToolbarCustomization(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION)
    saveTranslateToolbarCustomization(DEFAULT_TRANSLATE_TOOLBAR_CUSTOMIZATION)
  }

  const activeProjectName = activeSection.startsWith('project:') ? activeSection.slice('project:'.length) : null
  const activeProject = activeProjectName ? projects.find((p) => p.name === activeProjectName) ?? null : null
  const activeMeta = activeProjectName ? null : SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0]!

  const headerTitle = activeProject ? activeProject.name : activeMeta!.title
  const headerSubtitle = activeProject
    ? 'Manage localization project metadata, progress, and workspace files.'
    : activeMeta!.subtitle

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
        <aside className="flex w-[248px] shrink-0 flex-col border-r border-[var(--poly-border,#1e1e23)] bg-[var(--poly-surface-sidebar,#111114)] select-none">
          <div className="p-3 pb-2">
            <div className="flex h-9 items-center gap-2 rounded-full border border-[var(--poly-border,#24242a)] bg-[var(--poly-surface,#1a1a1f)] px-3.5 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c46)]">
              <Search size={14} className="shrink-0 text-[#7c7d85]" />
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

          <OverlayScrollArea as="nav" className="space-y-5 px-2.5 py-2.5">
            {groups.map((group) => {
              const items = visibleSections.filter((section) => section.group === group)
              if (!items.length) return null
              return (
                <div key={group}>
                  <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#7c7d85]">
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
                          className={`flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors ${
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

            {/* Projects section */}
            {(!query || visibleProjects.length > 0) && (
              <div>
                <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#7c7d85]">
                  PROJECTS
                </div>
                <div className="space-y-0.5">
                  {projectsLoading && projects.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-xs text-[#6f7079]">Loading projects…</div>
                  ) : visibleProjects.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-xs text-[#6f7079]">No projects yet</div>
                  ) : (
                    visibleProjects.map((project) => {
                      const sectionId: ActiveSection = `project:${project.name}`
                      const active = activeSection === sectionId
                      const isCurrentSession =
                        session.phase === 'loaded' &&
                        session.modName.trim().toLowerCase() === project.name.trim().toLowerCase()
                      return (
                        <button
                          key={project.name}
                          type="button"
                          onClick={() => setActiveSection(sectionId)}
                          className={`flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors ${
                            active
                              ? 'bg-[var(--poly-surface-elevated,#25252b)] font-medium text-white'
                              : 'text-[#bcbdc5] hover:bg-[var(--poly-surface,#1b1b20)] hover:text-white'
                          }`}
                        >
                          <Folder size={15} strokeWidth={1.7} className={`shrink-0 ${active ? 'text-white' : 'text-[#9a9ba6]'}`} />
                          <span className="min-w-0 flex-1 truncate">{project.name}</span>
                          {isCurrentSession && (
                            <span
                              title="Currently open"
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: 'var(--poly-accent)' }}
                            />
                          )}
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </OverlayScrollArea>

          {/* Bottom-left Account Footer */}
          <div className="border-t border-[var(--poly-border,#1e1e23)] p-2.5">
            <button
              type="button"
              onClick={() => setActiveSection('cloud')}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors ${
                activeSection === 'cloud'
                  ? 'bg-[var(--poly-surface-elevated,#25252b)]'
                  : 'hover:bg-[var(--poly-surface,#1b1b20)]'
              }`}
            >
              {cloudAccount?.photoDataUrl ? (
                <img
                  src={cloudAccount.photoDataUrl}
                  alt=""
                  className="h-8 w-8 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--poly-accent) 18%, transparent)',
                    color: 'var(--poly-accent)'
                  }}
                >
                  {cloudAccount?.connected ? <UserRound size={15} /> : <Cloud size={15} />}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-neutral-100">
                  {cloudAccount?.connected ? cloudAccount.displayName || 'Google Account' : 'Google Drive'}
                </div>
                <div className="truncate text-[11px] text-[#7c7d85]">
                  {cloudAccount?.connected ? cloudAccount.emailAddress || 'Connected' : 'Not connected'}
                </div>
              </div>
            </button>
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
                <h2 className="truncate text-[20px] font-semibold tracking-[-0.015em] text-white">
                  {headerTitle}
                </h2>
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
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Translation Defaults</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <InlineTextSetting
                            label={t('fields.defaultAuthor')}
                            description="Author used for new translations."
                            configKey="author"
                            value={config['author'] ?? ''}
                            onSave={set}
                            placeholder={t('placeholders.author')}
                            saveLabel={t('buttons.save')}
                            savedLabel={t('buttons.saved')}
                            successMessage={t('settings.saved', { ns: 'toasts', label: t('fields.defaultAuthor') })}
                          />
                          <InlineTextSetting
                            label={t('fields.defaultSourceLanguage')}
                            description="Default language to translate from."
                            configKey="last_source_lang"
                            value={config['last_source_lang'] ?? ''}
                            onSave={set}
                            placeholder={t('placeholders.sourceLanguage')}
                            saveLabel={t('buttons.save')}
                            savedLabel={t('buttons.saved')}
                            successMessage={t('settings.saved', { ns: 'toasts', label: t('fields.defaultSourceLanguage') })}
                          />
                          <InlineTextSetting
                            label={t('fields.defaultTargetLanguage')}
                            description="Default language to translate into."
                            configKey="last_target_lang"
                            value={config['last_target_lang'] ?? ''}
                            onSave={set}
                            placeholder={t('placeholders.targetLanguage')}
                            saveLabel={t('buttons.save')}
                            savedLabel={t('buttons.saved')}
                            successMessage={t('settings.saved', { ns: 'toasts', label: t('fields.defaultTargetLanguage') })}
                          />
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
                            control={
                              <div
                                role="group"
                                aria-label="Theme mode"
                                className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[var(--poly-surface-deep,#0e0f13)] p-[3px]"
                              >
                                <AppTooltip label="System theme (coming soon)" focusable={false}>
                                  <button
                                    type="button"
                                    disabled
                                    aria-label="System theme (coming soon)"
                                    className="flex h-7 w-9 cursor-not-allowed items-center justify-center rounded-full text-[#5c5d66] opacity-60"
                                  >
                                    <Monitor size={14} strokeWidth={1.8} />
                                  </button>
                                </AppTooltip>
                                <AppTooltip label="Light theme (coming soon)" focusable={false}>
                                  <button
                                    type="button"
                                    disabled
                                    aria-label="Light theme (coming soon)"
                                    className="flex h-7 w-9 cursor-not-allowed items-center justify-center rounded-full text-[#5c5d66] opacity-60"
                                  >
                                    <Sun size={14} strokeWidth={1.8} />
                                  </button>
                                </AppTooltip>
                                <AppTooltip label="Dark theme" focusable={false}>
                                  <button
                                    type="button"
                                    aria-label="Dark theme"
                                    aria-pressed
                                    className="flex h-7 w-9 cursor-pointer items-center justify-center rounded-full border border-white/[0.15] bg-[var(--poly-surface-elevated,#252730)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_1px_2px_rgba(0,0,0,0.45)]"
                                  >
                                    <Moon size={14} strokeWidth={1.8} />
                                  </button>
                                </AppTooltip>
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

                      {/* Dark Theme Box — 1:1 Antigravity with all 13 presets */}
                      <div>
                        <h3 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Dark Theme</h3>
                        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                          <ModalSettingRow
                            label="Preset"
                            control={
                              <PillSelect
                                ariaLabel="Dark theme preset"
                                value={presetValue}
                                onChange={(value) => {
                                  const chosen = DARK_THEME_PRESETS.find((item) => item.id === value)
                                  if (!chosen) return
                                  setSelectedFavoriteSlot(null)
                                  applyDarkPreset(chosen)
                                }}
                                options={[
                                  ...DARK_THEME_PRESETS.map((item) => ({ value: item.id, label: item.label })),
                                  ...(presetValue === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])
                                ]}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Background"
                            control={
                              <ColorHexPill
                                ariaLabel="background color"
                                value={themeBackground}
                                onChange={setThemeBackground}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Foreground"
                            control={
                              <ColorHexPill
                                ariaLabel="foreground color"
                                value={themeForeground}
                                onChange={setThemeForeground}
                              />
                            }
                          />

                          <ModalSettingRow
                            label="Accent"
                            control={
                              <ColorHexPill
                                ariaLabel="accent color"
                                value={accent}
                                onChange={applyAccentValue}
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
                            label="Favorite accents"
                            control={
                              <div className="flex items-center gap-2" role="group" aria-label="Favorite accent colors">
                                {accentFavorites.map((color, index) => {
                                  const isHighlighted =
                                    color?.toUpperCase() === accent.toUpperCase() &&
                                    (selectedFavoriteSlot === null || selectedFavoriteSlot === index)
                                  return (
                                    <Fragment key={index}>
                                      {index === 3 && <span aria-hidden="true" className="mx-0.5 h-5 border-l border-[var(--poly-border,#26262e)]" />}
                                      <button
                                        type="button"
                                        aria-label={color ? `Favorite color ${index + 1}: ${color}` : `Save current color to slot ${index + 1}`}
                                        aria-pressed={isHighlighted}
                                        onContextMenu={(event) => {
                                          event.preventDefault()
                                          if (index < 3) return
                                          setAccentFavorites(accentFavorites.map((item, slot) => (slot === index ? null : item)))
                                          if (selectedFavoriteSlot === index) setSelectedFavoriteSlot(null)
                                        }}
                                        onClick={() => {
                                          setSelectedFavoriteSlot(index)
                                          if (color) setAccent(color)
                                          else setAccentFavorites(accentFavorites.map((item, slot) => (slot === index ? accent : item)))
                                        }}
                                        style={color ? { backgroundColor: color } : undefined}
                                        className={`flex h-6.5 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110 ${
                                          isHighlighted
                                            ? 'border-white ring-2 ring-white/40 ring-offset-2 ring-offset-[var(--poly-surface-deep,#09090b)]'
                                            : color
                                              ? 'border-white/20'
                                              : 'border-dashed border-[#444550] text-[#7c7d85] hover:border-neutral-300 hover:text-white'
                                        }`}
                                      >
                                        {!color && <Plus size={12} />}
                                      </button>
                                    </Fragment>
                                  )
                                })}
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
                                  style={{ backgroundColor: themeBackground, color: themeForeground }}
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
                                  <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5 text-[13px]">
                                    <span>Viteză de Mișcare: [1]/[2]</span>
                                    <button
                                      type="button"
                                      onClick={() => setPreviewClicks((count) => Math.min(count + 1, 10))}
                                      style={{ backgroundColor: accent, color: logoForeground }}
                                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition-opacity hover:opacity-90"
                                    >
                                      <Sparkles size={12} />
                                      Save
                                    </button>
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
                              className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] border border-white/15 shadow-lg"
                              style={{
                                backgroundColor:
                                  appIconStyle === 'accent-dragon'
                                    ? isMacOS && !prefersDark
                                      ? '#F4F1ED'
                                      : '#101010'
                                    : accent
                              }}
                            >
                              <svg aria-hidden="true" viewBox="0 0 1551 1814" className="h-8 w-8">
                                <path
                                  d={LOGO_PATH}
                                  fill={appIconStyle === 'accent-dragon' ? accent : logoForeground}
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
                                  { id: 'accent-background', label: 'Filled' },
                                  { id: 'accent-dragon', label: 'Logo' }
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

                          <ModalSettingRow
                            label="Symbol & button text"
                            description="Contrast color for accent buttons and the Filled app icon."
                            control={
                              <div
                                role="group"
                                aria-label="Button and icon symbol color"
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
                                        { id: 'narrow', label: 'Narrow' },
                                        { id: 'default', label: 'Default' },
                                        { id: 'wide', label: 'Wide' },
                                        { id: 'fill', label: 'Fill' }
                                      ] as Array<{ id: EditorWidthMode; label: string }>).map((opt) => {
                                        const active = editorWidth === opt.id
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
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
                              </div>
                            </div>

                            <div>
                              <h4 className="mb-3 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                                Accessibility
                              </h4>
                              <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                                <ModalSettingRow
                                  label="Reduced motion"
                                  description="Minimize UI animations, dock transitions, and seasonal effects."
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
                    <div className="space-y-6">
                      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] px-4 py-3.5">
                        <div>
                          <p className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">Customize controls</p>
                          <p className="mt-0.5 text-xs text-[#83858f]">
                            Drag to reorder. Click any control to show or hide it across Translate, Dialogues, and Game Data.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={resetToolbar}
                          className="shrink-0 cursor-pointer rounded-full border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#17171c)] px-3.5 py-1.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-white"
                        >
                          Reset
                        </button>
                      </div>
                      <div>
                        <h3 className="mb-2.5 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Search toolbar</h3>
                        <ToolbarPreferenceList
                          items={SEARCH_TOOLBAR_ITEMS}
                          preference={toolbarCustomization.search}
                          onChange={updateSearchToolbar}
                          kind="search"
                        />
                      </div>
                      <div>
                        <h3 className="mb-2.5 text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">Translation row controls</h3>
                        <ToolbarPreferenceList
                          items={ROW_TOOLBAR_ITEMS}
                          preference={toolbarCustomization.row}
                          onChange={updateRowToolbar}
                          kind="row"
                        />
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

                  {activeSection === 'workspace' && (
                    <WorkspacePage embedded />
                  )}

                  {activeSection === 'injection' && (
                    <InjectLocalizationPage embedded />
                  )}

                  {activeSection === 'mod-tools' && (
                    <ModsPage embedded />
                  )}

                  {activeSection === 'cloud' && (
                    <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                      <ModalSettingRow
                        label="Automatic workspace upload"
                        description="Periodically back up translation changes to Google Drive."
                        control={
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
                        }
                      />

                      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {cloudAccount?.photoDataUrl ? (
                            <img src={cloudAccount.photoDataUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-neutral-300">
                              {cloudAccount?.connected ? <UserRound size={18} /> : <Cloud size={18} />}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] font-medium text-neutral-100">
                              {cloudAccount?.connected ? cloudAccount.displayName || 'Google account' : 'Google Drive'}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#83858f]">
                              {cloudAccount?.connected && <Mail size={12} className="shrink-0" />}
                              <span className="truncate">
                                {cloudAccount?.connected ? cloudAccount.emailAddress || 'Account connected' : 'Connect to sync your workspace across devices.'}
                              </span>
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCloudAccount()}
                          disabled={cloudAccountBusy}
                          className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-wait disabled:opacity-60"
                        >
                          {cloudAccountBusy ? <LoaderCircle size={13} className="animate-spin" /> : cloudAccount?.connected ? <LogOut size={13} /> : <LogIn size={13} />}
                          {cloudAccountBusy ? 'Connecting…' : cloudAccount?.connected ? 'Disconnect' : 'Connect'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 text-xs text-[#83858f]">
                        <span className="flex items-center gap-2">
                          <CircleArrowUp size={15} style={{ color: 'var(--poly-accent)' }} />
                          Last upload: <span className="text-neutral-200">{formatSyncDate(lastCloudUpload)}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <CircleArrowDown size={15} style={{ color: 'var(--poly-accent)' }} />
                          Last download: <span className="text-neutral-200">{formatSyncDate(lastCloudDownload)}</span>
                        </span>
                      </div>
                    </div>
                  )}

                  {activeSection === 'updates' && (
                    <>
                    <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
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
                            <p className="text-[14px] font-medium text-neutral-100">Polyhedron</p>
                            <p className="mt-0.5 text-xs text-[#83858f]">
                              Installed version:{' '}
                              <span className="font-medium text-neutral-200">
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
                            <Sparkles size={13} />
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
                                    <span className="flex items-center gap-2"><Download size={13} /> Downloading…</span>
                                    <span className="tabular-nums">{percent}%</span>
                                  </span>
                                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5" style={{ clipPath: `inset(0 ${100 - percent}% 0 0)`, color: logoForeground }}>
                                    <span className="flex items-center gap-2"><Download size={13} /> Downloading…</span>
                                    <span className="tabular-nums">{percent}%</span>
                                  </span>
                                </>
                              )
                            })()}
                            {updateState?.status === 'downloaded' && <><RefreshCw size={13} /> Restart to update</>}
                            {updateState?.status === 'force-downloaded' && <><Download size={13} /> Install latest build</>}
                            {isMacOS && updateState?.status === 'available' && <><Download size={13} /> Open latest release</>}
                            {(!updateState || updateState.status === 'not-available' || updateState.status === 'error') && <><RefreshCw size={13} /> Check for updates</>}
                          </button>
                        </div>
                      </div>

                      {updateState && (
                        <div role="status" className="mt-4 border-t border-[#15151a] pt-3 text-xs">
                          {updateState.status === 'checking' && <AppMessage className="app-message-plain border-0 bg-transparent p-0 text-xs">Checking for updates…</AppMessage>}
                          {updateState.status === 'not-available' && <AppMessage tone="success" className="app-message-plain border-0 bg-transparent p-0 text-xs">You are up to date.</AppMessage>}
                          {updateState.status === 'available' && <AppMessage className="app-message-plain border-0 bg-transparent p-0 text-xs">Version {updateState.version} is available.</AppMessage>}
                          {updateState.status === 'downloading' && <AppMessage className="app-message-plain border-0 bg-transparent p-0 text-xs">Downloading… {Math.round(updateState.percent)}%</AppMessage>}
                          {updateState.status === 'downloaded' && <AppMessage tone="success" className="app-message-plain border-0 bg-transparent p-0 text-xs">Version {updateState.version} is ready to install.</AppMessage>}
                          {updateState.status === 'force-downloaded' && isAdministrator && <AppMessage tone="success" className="app-message-plain border-0 bg-transparent p-0 text-xs">The latest installer is ready. Run it to replace the current build.</AppMessage>}
                          {updateState.status === 'error' && <AppMessage tone="error" className="app-message-plain border-0 bg-transparent p-0 text-xs">{updateState.message}</AppMessage>}
                        </div>
                      )}
                    </div>

                    <div className="mt-6">
                      <div className="mb-3 px-0.5">
                        <h3 className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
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
                            if (tag === 'New') return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                            if (tag === 'Improved') return 'border-sky-500/25 bg-sky-500/10 text-sky-300'
                            return 'border-white/[0.1] bg-white/[0.05] text-[#b4b7c3]'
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
                                className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.02]"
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

                  {activeSection === 'debug' && (
                    <div className="rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)] p-5">
                      <div className="rounded-xl border border-[var(--poly-border,#1f1f27)] bg-[var(--poly-bg,#070708)] p-3 font-mono text-xs text-neutral-400 break-all">
                        {logPath}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void window.api.log.open().catch((err) => toast.error(getLocalizedErrorMessage(err, t)))}
                          className="inline-flex h-8.5 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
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
                          className="inline-flex h-8.5 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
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
                          className="inline-flex h-8.5 cursor-pointer items-center gap-2 rounded-full border border-red-500/25 bg-red-500/8 px-4 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/18"
                        >
                          <Trash2 size={13} />
                          {t('actions.clear', { ns: 'common' })}
                        </button>
                      </div>
                    </div>
                  )}

                  {activeProject && (
                    <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
                      {(() => {
                        const total = activeProject.totalStrings || 0
                        const translated = activeProject.translatedStrings || 0
                        const pct = total > 0 ? Math.min(100, Math.round((translated / total) * 100)) : 0
                        const isCurrentSession =
                          session.phase === 'loaded' &&
                          session.modName.trim().toLowerCase() === activeProject.name.trim().toLowerCase()
                        return (
                          <>
                            <div className="p-4">
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                  <span className="text-[14px] font-medium text-neutral-100">Translation progress</span>
                                  {isCurrentSession && (
                                    <span
                                      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                                      style={{
                                        backgroundColor: 'color-mix(in srgb, var(--poly-accent) 16%, transparent)',
                                        color: 'var(--poly-accent)'
                                      }}
                                    >
                                      Active
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-xs text-neutral-300 tabular-nums">
                                  {translated.toLocaleString()} / {total.toLocaleString()} ({pct}%)
                                </span>
                              </div>
                              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#1a1a20]">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{ width: `${pct}%`, backgroundColor: 'var(--poly-accent)' }}
                                />
                              </div>
                            </div>

                            {activeProject.lastFilePath && (
                              <div className="px-4 py-3.5">
                                <div className="text-xs font-medium text-[#83858f]">Source file</div>
                                <div className="mt-1 break-all font-mono text-xs text-neutral-300">
                                  {activeProject.lastFilePath}
                                </div>
                              </div>
                            )}

                            {activeProject.updatedAt && (
                              <ModalSettingRow
                                label="Last updated"
                                control={<span className="text-xs text-neutral-300">{formatSyncDate(activeProject.updatedAt)}</span>}
                              />
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => setRenameTarget(activeProject)}
                                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                              >
                                <Pencil size={13} />
                                Rename project
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(activeProject.name)}
                                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/8 px-4 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/18"
                              >
                                <Trash2 size={13} />
                                Delete project
                              </button>
                            </div>
                          </>
                        )
                      })()}
                    </div>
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
          className="app-modal-overlay fixed inset-0 z-[5000] flex items-center justify-center bg-black/55"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setForceUpdateConfirmOpen(false)
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="modal-force-update-title"
            className="app-modal-panel w-[360px] overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416]"
          >
            <div className="flex items-start justify-between border-b border-[#2b2e36] px-4 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-neutral-100">
                <Download size={17} style={{ color: 'var(--poly-accent)' }} />
                <span id="modal-force-update-title">{isMacOS ? 'Latest release' : 'Force update'}</span>
              </div>
              <button
                type="button"
                onClick={() => setForceUpdateConfirmOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4">
              <p className="m-0 text-[13px] text-neutral-400">
                {isMacOS ? 'Open the latest release on GitHub.' : 'Download the latest build from GitHub.'}
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForceUpdateConfirmOpen(false)
                    void handleForceUpdate()
                  }}
                  style={{ backgroundColor: 'var(--poly-accent)', color: logoForeground }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  <Download size={13} />
                  {isMacOS ? 'Open release' : 'Update now'}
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
