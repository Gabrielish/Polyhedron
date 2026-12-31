import {
  type KeyboardEventHandler,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { cn } from '@/lib/utils'
import { renderPromptHighlight } from '@/utils/renderPrompt'

interface PromptEditorProps {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
  error?: boolean
  minHeightClassName?: string
  textareaRef?: RefObject<HTMLTextAreaElement | null>
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>
}

// Overlay-highlight prompt editor: a transparent textarea sits above a synced highlight
// layer that paints {VARS} and markdown. Both layers share identical box geometry and
// scrollbar gutter width so wrapped lines and scrolled positions never drift apart.
export function PromptEditor({
  value,
  onChange,
  readOnly = false,
  error = false,
  minHeightClassName = 'min-h-[240px]',
  textareaRef: externalTextareaRef,
  onKeyDown
}: PromptEditorProps): React.JSX.Element {
  const highlightRef = useRef<HTMLPreElement>(null)
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null)
  const textareaRef = externalTextareaRef ?? internalTextareaRef
  const [focused, setFocused] = useState(false)

  const syncScroll = useCallback((): void => {
    const highlight = highlightRef.current
    const textarea = textareaRef.current
    if (!highlight || !textarea) return
    highlight.scrollTop = textarea.scrollTop
    highlight.scrollLeft = textarea.scrollLeft
  }, [textareaRef])

  useLayoutEffect(() => {
    syncScroll()
  }, [value, syncScroll])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => syncScroll())
    observer.observe(textarea)
    return () => observer.disconnect()
  }, [textareaRef, syncScroll])

  const borderState = error
    ? 'border-red-500/60 shadow-[0_0_0_3px_rgba(239,68,68,0.22)]'
    : focused
      ? 'border-[var(--poly-border-strong,#3c3c48)]'
      : 'border-[var(--poly-border,#22222a)]'

  return (
    <div
      className={cn(
        'prompt-editor-shell relative overflow-hidden rounded-xl border bg-[var(--poly-surface,#111115)] transition-[border-color,box-shadow]',
        borderState,
        readOnly && 'opacity-90'
      )}
    >
      <pre
        ref={highlightRef}
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 z-0 m-0 box-border overflow-x-hidden overflow-y-auto px-3.5 py-3 font-mono text-xs leading-[1.65] break-words whitespace-pre-wrap text-[var(--poly-fg,#e5e5e8)]',
          '[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-transparent'
        )}
      >
        {renderPromptHighlight(value)}
      </pre>
      <textarea
        ref={textareaRef}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onScroll={syncScroll}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          color: 'transparent',
          WebkitTextFillColor: 'transparent',
          caretColor: 'var(--poly-fg, #f1f1f1)',
          background: 'transparent',
          borderColor: 'transparent'
        }}
        className={cn(
          'relative z-10 block box-border w-full resize-y overflow-x-hidden overflow-y-auto border-0 !bg-transparent px-3.5 py-3 font-mono text-xs leading-[1.65] break-words whitespace-pre-wrap !text-transparent focus:outline-none',
          '[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--poly-border-strong,#2b2b34)]',
          minHeightClassName
        )}
      />
    </div>
  )
}
