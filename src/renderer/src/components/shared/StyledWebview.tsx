import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { useTheme, type ResolvedColorMode } from '@/context/ThemeContext'

const getWebviewScrollbarCss = (mode: ResolvedColorMode): string => {
  const thumb = mode === 'light' ? 'rgb(15 23 42 / 22%)' : '#2a2f37'
  const thumbHover = mode === 'light' ? 'rgb(15 23 42 / 38%)' : '#6b7280'
  return `
    html {
      scrollbar-width: thin;
      scrollbar-color: ${thumb} transparent;
    }
    *::-webkit-scrollbar {
      width: 12px;
      height: 12px;
    }
    *::-webkit-scrollbar-track {
      background: transparent;
    }
    *::-webkit-scrollbar-thumb {
      background: ${thumb};
      border: 3px solid transparent;
      border-radius: 6px;
      background-clip: content-box;
      transition: background-color 250ms ease;
    }
    *::-webkit-scrollbar-thumb:hover {
      background: ${thumbHover};
      border: 3px solid transparent;
      background-clip: content-box;
    }
    html.polyhedron-scrollbars-auto-hide *::-webkit-scrollbar-thumb {
      background-color: transparent;
      transition: background-color 450ms ease;
    }
    html.polyhedron-scrollbars-auto-hide .polyhedron-scrollbars-visible::-webkit-scrollbar-thumb {
      background-color: ${thumb};
    }
    *::-webkit-scrollbar-button,
    *::-webkit-scrollbar-button:single-button,
    *::-webkit-scrollbar-button:vertical:start:decrement,
    *::-webkit-scrollbar-button:vertical:end:increment,
    *::-webkit-scrollbar-button:horizontal:start:decrement,
    *::-webkit-scrollbar-button:horizontal:end:increment {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
      background: none !important;
      -webkit-appearance: none !important;
      appearance: none !important;
    }
  `
}

const WEBVIEW_SCROLLBAR_SCRIPT = `
  (() => {
    document.documentElement.classList.add('polyhedron-scrollbars-auto-hide')
    if (window.__polyScrollbarBound) return
    window.__polyScrollbarBound = true
    const timers = new WeakMap()
    const showScrollbar = (event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      target.classList.add('polyhedron-scrollbars-visible')
      const previousTimer = timers.get(target)
      if (previousTimer) clearTimeout(previousTimer)
      timers.set(target, setTimeout(() => target.classList.remove('polyhedron-scrollbars-visible'), 1500))
    }
    document.addEventListener('scroll', showScrollbar, true)
  })()
`

function buildDialogueThemeSyncScript(mode: ResolvedColorMode): string {
  const targetPhrase = mode === 'light' ? 'light mode' : 'dark mode'
  const oppositePhrase = mode === 'light' ? 'dark mode' : 'light mode'
  return `
    (() => {
      if (location.hostname !== 'bg3.game-script.com') return
      const want = ${JSON.stringify(targetPhrase)}
      const already = ${JSON.stringify(oppositePhrase)}
      const trySync = (attemptsLeft) => {
        const candidates = Array.from(document.querySelectorAll('button, [role="button"]'))
        const getLabel = (el) =>
          [el.getAttribute('title'), el.getAttribute('aria-label'), el.textContent]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
        const switchBtn = candidates.find((el) => getLabel(el).includes(want))
        if (switchBtn) {
          switchBtn.click()
          return
        }
        const alreadyBtn = candidates.find((el) => getLabel(el).includes(already))
        if (alreadyBtn) return
        if (attemptsLeft > 0) {
          setTimeout(() => trySync(attemptsLeft - 1), 150)
        }
      }
      trySync(12)
    })()
  `
}

type StyledWebviewProps = React.HTMLAttributes<HTMLElement> & {
  src?: string
  allowpopups?: boolean
}

type ElectronWebviewElement = HTMLElement & {
  insertCSS?: (css: string) => Promise<string>
  executeJavaScript?: (code: string) => Promise<unknown>
}

export const StyledWebview = forwardRef<HTMLElement, StyledWebviewProps>(function StyledWebview(
  { onLoad, ...props },
  forwardedRef
): React.JSX.Element {
  const { resolvedColorMode } = useTheme()
  const modeRef = useRef<ResolvedColorMode>(resolvedColorMode)
  modeRef.current = resolvedColorMode
  const readyRef = useRef(false)
  const webviewRef = useRef<HTMLElement | null>(null)
  useImperativeHandle(forwardedRef, () => webviewRef.current as HTMLElement, [])

  useEffect(() => {
    const webview = webviewRef.current as ElectronWebviewElement | null
    if (!webview) return

    const onStartLoading = () => {
      readyRef.current = false
    }

    const applyWebviewEnhancements = () => {
      readyRef.current = true
      const mode = modeRef.current
      const injectedCSS = webview.insertCSS?.(getWebviewScrollbarCss(mode))
      void injectedCSS
        ?.then(() => webview.executeJavaScript?.(WEBVIEW_SCROLLBAR_SCRIPT))
        .then(() => webview.executeJavaScript?.(buildDialogueThemeSyncScript(mode)))
        .catch(() => undefined)
    }

    webview.addEventListener('did-start-loading', onStartLoading)
    webview.addEventListener('did-finish-load', applyWebviewEnhancements)
    return () => {
      webview.removeEventListener('did-start-loading', onStartLoading)
      webview.removeEventListener('did-finish-load', applyWebviewEnhancements)
    }
  }, [])

  useEffect(() => {
    const webview = webviewRef.current as ElectronWebviewElement | null
    if (!webview || !readyRef.current) return
    void webview
      .insertCSS?.(getWebviewScrollbarCss(resolvedColorMode))
      .then(() => webview.executeJavaScript?.(buildDialogueThemeSyncScript(resolvedColorMode)))
      .catch(() => undefined)
  }, [resolvedColorMode])

  return <webview ref={webviewRef} {...props} onLoad={onLoad} />
})
