import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { ACCENT_FAVORITES_STORAGE_KEY, parseAccentFavorites } from '@/utils/accentFavorites'

export type ThemeId = 'liquid-glass'
export type ColorMode = 'system' | 'light' | 'dark'
export type ResolvedColorMode = 'light' | 'dark'
export type AppIconStyle = 'monochrome' | 'accent-background' | 'accent-dragon'
export type UiFontId = 'inter' | 'google-sans'
export type SourceFontId = 'cascadia-code' | 'system-mono' | 'google-sans' | 'inter'
export type ContrastMode = 'default' | 'strong'
export type EditorWidthMode = 'narrow' | 'default' | 'wide' | 'fill'

export interface DarkThemePreset {
  id: string
  label: string
  background: string
  foreground: string
  accent: string
  buttonForeground: 'white' | 'black'
}

export const DARK_THEME_PRESETS: DarkThemePreset[] = [
  { id: 'default-dark', label: 'Default Dark', background: '#070708', foreground: '#FFFFFF', accent: '#2F71E3', buttonForeground: 'white' },
  { id: 'polyhedron-green', label: 'Polyhedron Green', background: '#050505', foreground: '#F1F1F1', accent: '#A7F175', buttonForeground: 'black' },
  { id: 'legacy-dark', label: 'Legacy Dark', background: '#0F1114', foreground: '#E5E7EB', accent: '#8C52FF', buttonForeground: 'white' },
  { id: 'catppuccin', label: 'Catppuccin', background: '#1E1E2E', foreground: '#CDD6F4', accent: '#CBA6F7', buttonForeground: 'black' },
  { id: 'dracula', label: 'Dracula', background: '#282A36', foreground: '#F8F8F2', accent: '#BD93F9', buttonForeground: 'black' },
  { id: 'everforest', label: 'Everforest', background: '#2D353B', foreground: '#D3C6AA', accent: '#A7C080', buttonForeground: 'black' },
  { id: 'gruvbox-material', label: 'Gruvbox Material', background: '#282828', foreground: '#D4BE98', accent: '#E78A4E', buttonForeground: 'black' },
  { id: 'monokai', label: 'Monokai', background: '#272822', foreground: '#F8F8F2', accent: '#A6E22E', buttonForeground: 'black' },
  { id: 'nord', label: 'Nord', background: '#2E3440', foreground: '#ECEFF4', accent: '#88C0D0', buttonForeground: 'black' },
  { id: 'one-dark-pro', label: 'One Dark Pro', background: '#282C34', foreground: '#ABB2BF', accent: '#61AFEF', buttonForeground: 'black' },
  { id: 'tokyo-night', label: 'Tokyo Night', background: '#1A1B26', foreground: '#C0CAF5', accent: '#7AA2F7', buttonForeground: 'black' },
  { id: 'solarized-dark', label: 'Solarized Dark', background: '#002B36', foreground: '#93A1A1', accent: '#268BD2', buttonForeground: 'white' },
  { id: 'vesper', label: 'Vesper', background: '#101010', foreground: '#FFFFFF', accent: '#FFC799', buttonForeground: 'black' }
]

export const LIGHT_THEME_PRESETS: DarkThemePreset[] = [
  { id: 'default-light', label: 'Default Light', background: '#FFFFFF', foreground: '#111318', accent: '#2F71E3', buttonForeground: 'white' },
  { id: 'soft-paper', label: 'Soft Paper', background: '#FAFAFB', foreground: '#16181D', accent: '#2563EB', buttonForeground: 'white' },
  { id: 'catppuccin-latte', label: 'Catppuccin Latte', background: '#EFF1F5', foreground: '#4C4F69', accent: '#8839EF', buttonForeground: 'white' },
  { id: 'nord-light', label: 'Nord Light', background: '#ECEFF4', foreground: '#2E3440', accent: '#5E81AC', buttonForeground: 'white' },
  { id: 'solarized-light', label: 'Solarized Light', background: '#FDF6E3', foreground: '#586E75', accent: '#268BD2', buttonForeground: 'white' }
]

export const UI_FONT_OPTIONS: Array<{ id: UiFontId; label: string; stack: string }> = [
  {
    id: 'inter',
    label: 'Inter',
    stack: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif"
  },
  {
    id: 'google-sans',
    label: 'Google Sans',
    stack: "'Google Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  }
]

export const SOURCE_FONT_OPTIONS: Array<{ id: SourceFontId; label: string; stack: string }> = [
  {
    id: 'cascadia-code',
    label: 'Cascadia Code',
    stack: "'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
  },
  {
    id: 'system-mono',
    label: 'System Mono',
    stack: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace"
  },
  {
    id: 'google-sans',
    label: 'Google Sans',
    stack: "'Google Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  },
  {
    id: 'inter',
    label: 'Inter',
    stack: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif"
  }
]

export const UI_FONT_SIZES = [12, 13, 14, 15, 16] as const

export const THEMES: Array<{ id: ThemeId; name: string; description: string; swatches: string[] }> =
  [
    {
      id: 'liquid-glass',
      name: 'Dark',
      description: 'Adaptive light & dark interface with a custom accent.',
      swatches: ['#8c52ff', '#0a0d12']
    }
  ]

interface ThemeContextValue {
  theme: ThemeId
  setTheme: (theme: ThemeId) => void
  colorMode: ColorMode
  setColorMode: (mode: ColorMode) => void
  resolvedColorMode: ResolvedColorMode
  accent: string
  setAccent: (accent: string) => void
  accentFavorites: Array<string | null>
  setAccentFavorites: (favorites: Array<string | null>) => void
  accentForeground: 'white' | 'black'
  setAccentForeground: (foreground: 'white' | 'black') => void
  appIconStyle: AppIconStyle
  setAppIconStyle: (style: AppIconStyle) => void
  themeBackground: string
  setThemeBackground: (hex: string) => void
  themeForeground: string
  setThemeForeground: (hex: string) => void
  lightThemeBackground: string
  setLightThemeBackground: (hex: string) => void
  lightThemeForeground: string
  setLightThemeForeground: (hex: string) => void
  larianTagColor: string
  setLarianTagColor: (hex: string) => void
  applyDarkPreset: (preset: DarkThemePreset) => void
  applyLightPreset: (preset: DarkThemePreset) => void
  contrast: ContrastMode
  setContrast: (mode: ContrastMode) => void
  seasonalTouches: boolean
  setSeasonalTouches: (enabled: boolean) => void
  editorWidth: EditorWidthMode
  setEditorWidth: (mode: EditorWidthMode) => void
  compactRows: boolean
  setCompactRows: (enabled: boolean) => void
  reducedMotion: boolean
  setReducedMotion: (enabled: boolean) => void
  uiFont: UiFontId
  setUiFont: (font: UiFontId) => void
  sourceFont: SourceFontId
  setSourceFont: (font: SourceFontId) => void
  uiFontSize: number
  setUiFontSize: (size: number) => void
  translateLayout: TranslateLayoutMode
  setTranslateLayout: (mode: TranslateLayoutMode) => void
}

export type TranslateLayoutMode = 'side' | 'stacked'

const ThemeContext = createContext<ThemeContextValue | null>(null)
const STORAGE_KEY = 'polyhedron-theme'
const COLOR_MODE_STORAGE_KEY = 'polyhedron-color-mode'
const ACCENT_STORAGE_KEY = 'polyhedron-accent'
const ACCENT_FOREGROUND_STORAGE_KEY = 'polyhedron-accent-foreground'
const APP_ICON_STYLE_STORAGE_KEY = 'polyhedron-app-icon-style'
const THEME_BG_STORAGE_KEY = 'polyhedron-theme-bg'
const THEME_FG_STORAGE_KEY = 'polyhedron-theme-fg'
const LIGHT_THEME_BG_STORAGE_KEY = 'polyhedron-light-theme-bg'
const LIGHT_THEME_FG_STORAGE_KEY = 'polyhedron-light-theme-fg'
const LARIAN_TAG_COLOR_STORAGE_KEY = 'polyhedron-larian-tag-color'
const CONTRAST_STORAGE_KEY = 'polyhedron-contrast'
const SEASONAL_STORAGE_KEY = 'polyhedron-seasonal-touches'
const EDITOR_WIDTH_STORAGE_KEY = 'polyhedron-editor-width'
const COMPACT_ROWS_STORAGE_KEY = 'polyhedron-compact-rows'
const REDUCED_MOTION_STORAGE_KEY = 'polyhedron-reduced-motion'
const UI_FONT_STORAGE_KEY = 'polyhedron-ui-font'
const SOURCE_FONT_STORAGE_KEY = 'polyhedron-source-font'
const UI_FONT_SIZE_STORAGE_KEY = 'polyhedron-ui-font-size'
const TRANSLATE_LAYOUT_STORAGE_KEY = 'polyhedron-translate-layout'
const LEGACY_ACCENT_STORAGE_KEY = 'icosa-accent'
const LEGACY_ACCENT_FOREGROUND_STORAGE_KEY = 'icosa-accent-foreground'
export const DEFAULT_ACCENT = '#8C52FF'
export const RED_ACCENT = '#ED1C24'
export const DEFAULT_THEME_BG = '#050505'
export const DEFAULT_THEME_FG = '#F1F1F1'
export const DEFAULT_LIGHT_THEME_BG = '#FFFFFF'
export const DEFAULT_LIGHT_THEME_FG = '#111318'
export const DEFAULT_LARIAN_TAG_COLOR = '#A855F7'

function normalizeHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toUpperCase() : fallback
}

function normalizeAccent(value: string): string {
  return normalizeHex(value, DEFAULT_ACCENT)
}

function mixHex(hex: string, target: string, amount: number): string {
  const source = hex.slice(1)
  const targetValue = target.slice(1)
  const channels = [0, 2, 4].map((offset) => {
    const value = Math.round(
      parseInt(source.slice(offset, offset + 2), 16) * (1 - amount) +
        parseInt(targetValue.slice(offset, offset + 2), 16) * amount
    )
    return value.toString(16).padStart(2, '0')
  })
  return `#${channels.join('')}`
}

function hexToRgb(hex: string): string {
  const value = hex.slice(1)
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)).join(' ')
}

function readTheme(): ThemeId {
  return 'liquid-glass'
}

function readColorMode(): ColorMode {
  const raw = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)
  return raw === 'system' || raw === 'light' || raw === 'dark' ? raw : 'dark'
}

function getSystemColorMode(): ResolvedColorMode {
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function resolveColorMode(mode: ColorMode, systemMode: ResolvedColorMode): ResolvedColorMode {
  return mode === 'system' ? systemMode : mode
}

function readStorageValue(key: string, legacyKey: string): string | null {
  return window.localStorage.getItem(key) ?? window.localStorage.getItem(legacyKey)
}

function readUiFont(): UiFontId {
  return window.localStorage.getItem(UI_FONT_STORAGE_KEY) === 'google-sans' ? 'google-sans' : 'inter'
}

function readSourceFont(): SourceFontId {
  const saved = window.localStorage.getItem(SOURCE_FONT_STORAGE_KEY)
  return SOURCE_FONT_OPTIONS.some((item) => item.id === saved) ? (saved as SourceFontId) : 'cascadia-code'
}

function readUiFontSize(): number {
  const raw = Number(window.localStorage.getItem(UI_FONT_SIZE_STORAGE_KEY))
  return UI_FONT_SIZES.includes(raw as (typeof UI_FONT_SIZES)[number]) ? raw : 14
}

function readThemeBackground(): string {
  return normalizeHex(window.localStorage.getItem(THEME_BG_STORAGE_KEY) || '', DEFAULT_THEME_BG)
}

function readThemeForeground(): string {
  return normalizeHex(window.localStorage.getItem(THEME_FG_STORAGE_KEY) || '', DEFAULT_THEME_FG)
}

function readLightThemeBackground(): string {
  return normalizeHex(
    window.localStorage.getItem(LIGHT_THEME_BG_STORAGE_KEY) || '',
    DEFAULT_LIGHT_THEME_BG
  )
}

function readLightThemeForeground(): string {
  return normalizeHex(
    window.localStorage.getItem(LIGHT_THEME_FG_STORAGE_KEY) || '',
    DEFAULT_LIGHT_THEME_FG
  )
}

function readLarianTagColor(): string {
  return normalizeHex(window.localStorage.getItem(LARIAN_TAG_COLOR_STORAGE_KEY) || '', DEFAULT_LARIAN_TAG_COLOR)
}

function readContrast(): ContrastMode {
  return window.localStorage.getItem(CONTRAST_STORAGE_KEY) === 'strong' ? 'strong' : 'default'
}

function readSeasonalTouches(): boolean {
  const raw = window.localStorage.getItem(SEASONAL_STORAGE_KEY)
  return raw === null ? true : raw === 'true'
}

function readEditorWidth(): EditorWidthMode {
  const raw = window.localStorage.getItem(EDITOR_WIDTH_STORAGE_KEY)
  return raw === 'narrow' || raw === 'default' || raw === 'wide' || raw === 'fill' ? raw : 'default'
}

function readCompactRows(): boolean {
  return window.localStorage.getItem(COMPACT_ROWS_STORAGE_KEY) === 'true'
}

function readReducedMotion(): boolean {
  return window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === 'true'
}

export function applyTypography(font: UiFontId, sourceFont: SourceFontId, fontSize: number): void {
  const stack = UI_FONT_OPTIONS.find((item) => item.id === font)?.stack ?? UI_FONT_OPTIONS[0].stack
  const sourceStack = SOURCE_FONT_OPTIONS.find((item) => item.id === sourceFont)?.stack ?? SOURCE_FONT_OPTIONS[0].stack
  document.documentElement.style.setProperty('--poly-font-sans', stack)
  document.documentElement.style.setProperty('--font-sans', stack)
  document.documentElement.style.setProperty('--default-font-family', stack)
  document.documentElement.style.setProperty('--poly-source-font', sourceStack)
  document.documentElement.style.setProperty('--poly-ui-font-size', `${fontSize}px`)
  document.documentElement.style.fontSize = `${(fontSize / 14) * 16}px`
  window.localStorage.setItem(UI_FONT_STORAGE_KEY, font)
  window.localStorage.setItem(SOURCE_FONT_STORAGE_KEY, sourceFont)
  window.localStorage.setItem(UI_FONT_SIZE_STORAGE_KEY, String(fontSize))
}

export function applyDisplayPreferences(
  themeBackground: string,
  themeForeground: string,
  lightThemeBackground: string,
  lightThemeForeground: string,
  resolvedColorMode: ResolvedColorMode,
  larianTagColor: string,
  contrast: ContrastMode,
  seasonalTouches: boolean,
  editorWidth: EditorWidthMode,
  compactRows: boolean,
  reducedMotion: boolean
): void {
  const darkBg = normalizeHex(themeBackground, DEFAULT_THEME_BG)
  const darkFg = normalizeHex(themeForeground, DEFAULT_THEME_FG)
  const lightBg = normalizeHex(lightThemeBackground, DEFAULT_LIGHT_THEME_BG)
  const lightFg = normalizeHex(lightThemeForeground, DEFAULT_LIGHT_THEME_FG)
  const tagColor = normalizeHex(larianTagColor, DEFAULT_LARIAN_TAG_COLOR)
  const strong = contrast === 'strong'
  const root = document.documentElement

  root.dataset.colorMode = resolvedColorMode
  root.style.colorScheme = resolvedColorMode

  if (resolvedColorMode === 'light') {
    root.style.setProperty('--poly-bg', lightBg)
    root.style.setProperty('--poly-fg', lightFg)
    root.style.setProperty('--poly-fg-soft', mixHex(lightFg, lightBg, 0.22))
    root.style.setProperty('--poly-muted', mixHex(lightFg, lightBg, 0.42))
    root.style.setProperty('--poly-larian-tag-color', tagColor)
    root.style.setProperty(
      '--poly-larian-tag-bg',
      `rgb(${hexToRgb(tagColor)} / ${strong ? '16%' : '11%'})`
    )
    root.style.setProperty('--poly-larian-tag-fg', mixHex(tagColor, '#000000', 0.28))
    root.style.setProperty('--poly-surface-deep', mixHex(lightBg, '#0f172a', strong ? 0.04 : 0.025))
    root.style.setProperty('--poly-surface', mixHex(lightBg, '#0f172a', strong ? 0.065 : 0.045))
    root.style.setProperty('--poly-surface-sidebar', mixHex(lightBg, '#0f172a', strong ? 0.048 : 0.03))
    root.style.setProperty('--poly-surface-hover', mixHex(lightBg, '#0f172a', strong ? 0.09 : 0.06))
    root.style.setProperty('--poly-surface-elevated', mixHex(lightBg, '#0f172a', strong ? 0.115 : 0.08))
    root.style.setProperty('--poly-border', mixHex(lightBg, '#0f172a', strong ? 0.19 : 0.105))
    root.style.setProperty('--poly-border-strong', mixHex(lightBg, '#0f172a', strong ? 0.28 : 0.165))
  } else {
    root.style.setProperty('--poly-bg', darkBg)
    root.style.setProperty('--poly-fg', darkFg)
    root.style.setProperty('--poly-fg-soft', mixHex(darkFg, darkBg, 0.18))
    root.style.setProperty('--poly-muted', '#8f919c')
    root.style.setProperty('--poly-larian-tag-color', tagColor)
    root.style.setProperty(
      '--poly-larian-tag-bg',
      `rgb(${hexToRgb(tagColor)} / ${strong ? '22%' : '16%'})`
    )
    root.style.setProperty('--poly-larian-tag-fg', mixHex(tagColor, '#ffffff', 0.42))
    root.style.setProperty('--poly-surface-deep', mixHex(darkBg, '#ffffff', strong ? 0.04 : 0.025))
    root.style.setProperty('--poly-surface', mixHex(darkBg, '#ffffff', strong ? 0.075 : 0.055))
    root.style.setProperty('--poly-surface-sidebar', mixHex(darkBg, '#ffffff', strong ? 0.06 : 0.04))
    root.style.setProperty('--poly-surface-hover', mixHex(darkBg, '#ffffff', strong ? 0.1 : 0.075))
    root.style.setProperty('--poly-surface-elevated', mixHex(darkBg, '#ffffff', strong ? 0.12 : 0.09))
    root.style.setProperty('--poly-border', mixHex(darkBg, '#ffffff', strong ? 0.22 : 0.11))
    root.style.setProperty('--poly-border-strong', mixHex(darkBg, '#ffffff', strong ? 0.29 : 0.15))
  }

  root.dataset.contrast = contrast
  root.dataset.seasonal = seasonalTouches ? 'true' : 'false'
  root.dataset.editorWidth = editorWidth
  root.dataset.compactRows = compactRows ? 'true' : 'false'
  root.dataset.reducedMotion = reducedMotion ? 'true' : 'false'

  window.localStorage.setItem(THEME_BG_STORAGE_KEY, darkBg)
  window.localStorage.setItem(THEME_FG_STORAGE_KEY, darkFg)
  window.localStorage.setItem(LIGHT_THEME_BG_STORAGE_KEY, lightBg)
  window.localStorage.setItem(LIGHT_THEME_FG_STORAGE_KEY, lightFg)
  window.localStorage.setItem(LARIAN_TAG_COLOR_STORAGE_KEY, tagColor)
  window.localStorage.setItem(CONTRAST_STORAGE_KEY, contrast)
  window.localStorage.setItem(SEASONAL_STORAGE_KEY, String(seasonalTouches))
  window.localStorage.setItem(EDITOR_WIDTH_STORAGE_KEY, editorWidth)
  window.localStorage.setItem(COMPACT_ROWS_STORAGE_KEY, String(compactRows))
  window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(reducedMotion))
}

export function applyTheme(
  theme: ThemeId,
  accent: string,
  accentForeground: 'white' | 'black',
  resolvedColorMode: ResolvedColorMode = 'dark'
): void {
  document.documentElement.dataset.theme = theme
  window.localStorage.setItem(STORAGE_KEY, theme)
  document.documentElement.style.setProperty('--poly-accent', accent)
  document.documentElement.style.setProperty(
    '--poly-accent-foreground',
    accentForeground === 'black' ? '#101010' : '#ffffff'
  )
  document.documentElement.style.setProperty('--poly-accent-rgb', hexToRgb(accent))
  if (resolvedColorMode === 'light') {
    document.documentElement.style.setProperty('--color-amber-300', mixHex(accent, '#000000', 0.16))
    document.documentElement.style.setProperty('--color-amber-400', mixHex(accent, '#000000', 0.08))
    document.documentElement.style.setProperty('--color-amber-500', accent)
    document.documentElement.style.setProperty('--color-amber-600', mixHex(accent, '#000000', 0.22))
    document.documentElement.style.setProperty('--color-amber-700', mixHex(accent, '#000000', 0.36))
    document.documentElement.style.setProperty('--color-amber-800', mixHex(accent, '#000000', 0.5))
    document.documentElement.style.setProperty('--color-amber-900', mixHex(accent, '#000000', 0.64))
  } else {
    document.documentElement.style.setProperty('--color-amber-300', mixHex(accent, '#ffffff', 0.55))
    document.documentElement.style.setProperty('--color-amber-400', mixHex(accent, '#ffffff', 0.3))
    document.documentElement.style.setProperty('--color-amber-500', accent)
    document.documentElement.style.setProperty('--color-amber-600', mixHex(accent, '#000000', 0.18))
    document.documentElement.style.setProperty('--color-amber-700', mixHex(accent, '#000000', 0.38))
    document.documentElement.style.setProperty('--color-amber-800', mixHex(accent, '#000000', 0.55))
    document.documentElement.style.setProperty('--color-amber-900', mixHex(accent, '#000000', 0.68))
  }
  window.localStorage.setItem(ACCENT_STORAGE_KEY, accent)
  window.localStorage.setItem(ACCENT_FOREGROUND_STORAGE_KEY, accentForeground)
}

// Resolve the durable profile before mounting React. A stale renderer cache
// must not briefly paint a different accent, including the title-bar icon.
export async function initializeTheme(): Promise<void> {
  try {
    const config = await window.api.config.getAll()
    const rawStyle = config.theme_app_icon_style
    window.localStorage.setItem(
      APP_ICON_STYLE_STORAGE_KEY,
      rawStyle === 'accent-dragon' || rawStyle === 'accent-background' || rawStyle === 'monochrome'
        ? rawStyle
        : 'monochrome'
    )
    if (config.theme_accent) {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, normalizeAccent(config.theme_accent))
    }
    if (config.theme_accent_favorites) {
      window.localStorage.setItem(
        ACCENT_FAVORITES_STORAGE_KEY,
        JSON.stringify(parseAccentFavorites(config.theme_accent_favorites))
      )
    }
    if (config.theme_accent_foreground === 'black' || config.theme_accent_foreground === 'white') {
      window.localStorage.setItem(ACCENT_FOREGROUND_STORAGE_KEY, config.theme_accent_foreground)
    }
  } catch {
    // Keep the cached appearance when the config service is unavailable.
  }
  const resolved = resolveColorMode(readColorMode(), getSystemColorMode())
  applyTheme(
    readTheme(),
    normalizeAccent(readStorageValue(ACCENT_STORAGE_KEY, LEGACY_ACCENT_STORAGE_KEY) || DEFAULT_ACCENT),
    readStorageValue(ACCENT_FOREGROUND_STORAGE_KEY, LEGACY_ACCENT_FOREGROUND_STORAGE_KEY) === 'black'
      ? 'black'
      : 'white',
    resolved
  )
  applyTypography(readUiFont(), readSourceFont(), readUiFontSize())
  applyDisplayPreferences(
    readThemeBackground(),
    readThemeForeground(),
    readLightThemeBackground(),
    readLightThemeForeground(),
    resolved,
    readLarianTagColor(),
    readContrast(),
    readSeasonalTouches(),
    readEditorWidth(),
    readCompactRows(),
    readReducedMotion()
  )
}

export function ThemeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [appIconStyle, setAppIconStyleState] = useState<AppIconStyle>(() => {
    const raw = window.localStorage.getItem(APP_ICON_STYLE_STORAGE_KEY)
    return raw === 'accent-dragon' || raw === 'accent-background' || raw === 'monochrome'
      ? raw
      : 'monochrome'
  })
  const [colorMode, setColorModeState] = useState<ColorMode>(readColorMode)
  const [systemColorMode, setSystemColorMode] = useState<ResolvedColorMode>(getSystemColorMode)
  const resolvedColorMode = resolveColorMode(colorMode, systemColorMode)

  const [uiFont, setUiFontState] = useState<UiFontId>(readUiFont)
  const [sourceFont, setSourceFontState] = useState<SourceFontId>(readSourceFont)
  const [uiFontSize, setUiFontSizeState] = useState<number>(readUiFontSize)
  const [translateLayout, setTranslateLayoutState] = useState<TranslateLayoutMode>(() =>
    window.localStorage.getItem(TRANSLATE_LAYOUT_STORAGE_KEY) === 'stacked' ? 'stacked' : 'side'
  )
  const [themeBackground, setThemeBackgroundState] = useState<string>(readThemeBackground)
  const [themeForeground, setThemeForegroundState] = useState<string>(readThemeForeground)
  const [lightThemeBackground, setLightThemeBackgroundState] = useState<string>(readLightThemeBackground)
  const [lightThemeForeground, setLightThemeForegroundState] = useState<string>(readLightThemeForeground)
  const [larianTagColor, setLarianTagColorState] = useState<string>(readLarianTagColor)
  const [contrast, setContrastState] = useState<ContrastMode>(readContrast)
  const [seasonalTouches, setSeasonalTouchesState] = useState<boolean>(readSeasonalTouches)
  const [editorWidth, setEditorWidthState] = useState<EditorWidthMode>(readEditorWidth)
  const [compactRows, setCompactRowsState] = useState<boolean>(readCompactRows)
  const [reducedMotion, setReducedMotionState] = useState<boolean>(readReducedMotion)
  const [theme, setThemeState] = useState<ThemeId>(readTheme)
  const [accent, setAccentState] = useState(() =>
    normalizeAccent(
      readStorageValue(ACCENT_STORAGE_KEY, LEGACY_ACCENT_STORAGE_KEY) || DEFAULT_ACCENT
    )
  )
  const [accentForeground, setAccentForegroundState] = useState<'white' | 'black'>(() =>
    readStorageValue(ACCENT_FOREGROUND_STORAGE_KEY, LEGACY_ACCENT_FOREGROUND_STORAGE_KEY) === 'black'
      ? 'black'
      : 'white'
  )
  const [accentFavorites, setAccentFavoritesState] = useState(() =>
    parseAccentFavorites(window.localStorage.getItem(ACCENT_FAVORITES_STORAGE_KEY))
  )

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const onChange = (event: MediaQueryListEvent) => {
      setSystemColorMode(event.matches ? 'dark' : 'light')
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, colorMode)
  }, [colorMode])

  useEffect(() => {
    window.localStorage.setItem(ACCENT_FAVORITES_STORAGE_KEY, JSON.stringify(accentFavorites))
  }, [accentFavorites])

  useLayoutEffect(() => {
    applyTheme(theme, accent, accentForeground, resolvedColorMode)
  }, [accent, accentForeground, theme, resolvedColorMode])

  useLayoutEffect(() => {
    applyTypography(uiFont, sourceFont, uiFontSize)
  }, [sourceFont, uiFont, uiFontSize])

  useLayoutEffect(() => {
    applyDisplayPreferences(
      themeBackground,
      themeForeground,
      lightThemeBackground,
      lightThemeForeground,
      resolvedColorMode,
      larianTagColor,
      contrast,
      seasonalTouches,
      editorWidth,
      compactRows,
      reducedMotion
    )
  }, [
    themeBackground,
    themeForeground,
    lightThemeBackground,
    lightThemeForeground,
    resolvedColorMode,
    larianTagColor,
    contrast,
    seasonalTouches,
    editorWidth,
    compactRows,
    reducedMotion
  ])

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme: (nextTheme) => {
        setThemeState(nextTheme)
        void window.api.config.set({ key: 'theme_id', value: nextTheme })
      },
      colorMode,
      setColorMode: (nextMode) => {
        setColorModeState(nextMode)
        window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, nextMode)
      },
      resolvedColorMode,
      accent,
      accentFavorites,
      setAccentFavorites: (favorites) => {
        const normalized = parseAccentFavorites(JSON.stringify(favorites))
        setAccentFavoritesState(normalized)
        void window.api.config.set({ key: 'theme_accent_favorites', value: JSON.stringify(normalized) })
      },
      setAccent: (nextAccent) => {
        const normalized = normalizeAccent(nextAccent)
        setAccentState(normalized)
        void window.api.config.set({ key: 'theme_accent', value: normalized })
      },
      accentForeground,
      appIconStyle,
      setAppIconStyle: (style) => {
        setAppIconStyleState(style)
        window.localStorage.setItem(APP_ICON_STYLE_STORAGE_KEY, style)
        void window.api.config.set({ key: 'theme_app_icon_style', value: style })
      },
      setAccentForeground: (nextForeground) => {
        setAccentForegroundState(nextForeground)
        void window.api.config.set({ key: 'theme_accent_foreground', value: nextForeground })
      },
      themeBackground,
      setThemeBackground: (hex) => {
        const normalized = normalizeHex(hex, DEFAULT_THEME_BG)
        setThemeBackgroundState(normalized)
      },
      themeForeground,
      setThemeForeground: (hex) => {
        const normalized = normalizeHex(hex, DEFAULT_THEME_FG)
        setThemeForegroundState(normalized)
      },
      lightThemeBackground,
      setLightThemeBackground: (hex) => {
        const normalized = normalizeHex(hex, DEFAULT_LIGHT_THEME_BG)
        setLightThemeBackgroundState(normalized)
      },
      lightThemeForeground,
      setLightThemeForeground: (hex) => {
        const normalized = normalizeHex(hex, DEFAULT_LIGHT_THEME_FG)
        setLightThemeForegroundState(normalized)
      },
      larianTagColor,
      setLarianTagColor: (hex) => {
        const normalized = normalizeHex(hex, DEFAULT_LARIAN_TAG_COLOR)
        setLarianTagColorState(normalized)
      },
      applyDarkPreset: (preset) => {
        setThemeBackgroundState(preset.background)
        setThemeForegroundState(preset.foreground)
        setAccentState(preset.accent)
        setAccentForegroundState(preset.buttonForeground)
        void window.api.config.set({ key: 'theme_accent', value: preset.accent })
        void window.api.config.set({ key: 'theme_accent_foreground', value: preset.buttonForeground })
      },
      applyLightPreset: (preset) => {
        setLightThemeBackgroundState(preset.background)
        setLightThemeForegroundState(preset.foreground)
        setAccentState(preset.accent)
        setAccentForegroundState(preset.buttonForeground)
        void window.api.config.set({ key: 'theme_accent', value: preset.accent })
        void window.api.config.set({ key: 'theme_accent_foreground', value: preset.buttonForeground })
      },
      contrast,
      setContrast: setContrastState,
      seasonalTouches,
      setSeasonalTouches: setSeasonalTouchesState,
      editorWidth,
      setEditorWidth: setEditorWidthState,
      compactRows,
      setCompactRows: setCompactRowsState,
      reducedMotion,
      setReducedMotion: setReducedMotionState,
      uiFont,
      setUiFont: (nextFont) => {
        setUiFontState(nextFont)
        window.localStorage.setItem(UI_FONT_STORAGE_KEY, nextFont)
      },
      sourceFont,
      setSourceFont: (nextSourceFont) => {
        setSourceFontState(nextSourceFont)
        window.localStorage.setItem(SOURCE_FONT_STORAGE_KEY, nextSourceFont)
      },
      uiFontSize,
      setUiFontSize: (nextSize) => {
        const clamped = UI_FONT_SIZES.includes(nextSize as (typeof UI_FONT_SIZES)[number]) ? nextSize : 14
        setUiFontSizeState(clamped)
        window.localStorage.setItem(UI_FONT_SIZE_STORAGE_KEY, String(clamped))
      },
      translateLayout,
      setTranslateLayout: (nextLayout) => {
        setTranslateLayoutState(nextLayout)
        window.localStorage.setItem(TRANSLATE_LAYOUT_STORAGE_KEY, nextLayout)
      }
    }),
    [
      accent,
      accentFavorites,
      accentForeground,
      appIconStyle,
      colorMode,
      compactRows,
      contrast,
      editorWidth,
      larianTagColor,
      lightThemeBackground,
      lightThemeForeground,
      reducedMotion,
      resolvedColorMode,
      seasonalTouches,
      sourceFont,
      theme,
      themeBackground,
      themeForeground,
      translateLayout,
      uiFont,
      uiFontSize
    ]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
