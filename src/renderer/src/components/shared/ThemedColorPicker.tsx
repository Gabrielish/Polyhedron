import { Check, Copy, Pipette } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface EyeDropperResult {
  sRGBHex: string
}

interface EyeDropperConstructor {
  new (): { open(): Promise<EyeDropperResult> }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [47, 113, 227]
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16)
  ]
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min

  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : (d / max) * 100
  const v = max * 100
  return [h, s, v]
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const sn = clamp(s, 0, 100) / 100
  const vn = clamp(v, 0, 100) / 100
  const c = vn * sn
  const hh = ((h % 360) + 360) % 360
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1))
  const m = vn - c

  let r1 = 0
  let g1 = 0
  let b1 = 0
  if (hh < 60) [r1, g1, b1] = [c, x, 0]
  else if (hh < 120) [r1, g1, b1] = [x, c, 0]
  else if (hh < 180) [r1, g1, b1] = [0, c, x]
  else if (hh < 240) [r1, g1, b1] = [0, x, c]
  else if (hh < 300) [r1, g1, b1] = [x, 0, c]
  else [r1, g1, b1] = [c, 0, x]

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255)
  ]
}

function hsvToHex(h: number, s: number, v: number): string {
  const [r, g, b] = hsvToRgb(h, s, v)
  return rgbToHex(r, g, b)
}

interface ThemedColorPickerPopoverProps {
  open: boolean
  value: string
  anchorRef: React.RefObject<HTMLElement | null>
  ariaLabel: string
  onChange: (hex: string) => void
  onClose: () => void
}

export function ThemedColorPickerPopover({
  open,
  value,
  anchorRef,
  ariaLabel,
  onChange,
  onClose
}: ThemedColorPickerPopoverProps): React.JSX.Element | null {
  const popoverRef = useRef<HTMLDivElement>(null)
  const svAreaRef = useRef<HTMLDivElement>(null)
  const hueBarRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 })

  const [hsv, setHsv] = useState<[number, number, number]>(() => {
    const [r, g, b] = hexToRgb(value)
    return rgbToHsv(r, g, b)
  })
  const [hexDraft, setHexDraft] = useState(() => value.replace(/^#/, '').toUpperCase())
  const [copied, setCopied] = useState(false)

  // Keep internal HSV synced when external value changes (e.g. typing hex or clicking a favorite),
  // without clobbering hue when saturation/value is 0 during dragging.
  useEffect(() => {
    const normalized = value.toUpperCase()
    setHexDraft(normalized.replace(/^#/, ''))
    if (hsvToHex(hsv[0], hsv[1], hsv[2]) !== normalized) {
      const [r, g, b] = hexToRgb(normalized)
      const [nextH, nextS, nextV] = rgbToHsv(r, g, b)
      setHsv((prev) => [nextS === 0 ? prev[0] : nextH, nextS, nextV])
    }
  }, [value])

  const commitHsv = useCallback(
    (next: [number, number, number]) => {
      setHsv(next)
      const nextHex = hsvToHex(next[0], next[1], next[2])
      setHexDraft(nextHex.replace(/^#/, ''))
      onChange(nextHex)
    },
    [onChange]
  )

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const updatePosition = () => {
      if (!anchorRef.current) return
      const rect = anchorRef.current.getBoundingClientRect()
      const popWidth = 252
      const popHeight = 300
      const spaceBelow = window.innerHeight - rect.bottom
      const top =
        spaceBelow >= popHeight + 10
          ? rect.bottom + 8
          : Math.max(12, rect.top - popHeight - 8)
      const left = clamp(rect.right - popWidth, 12, window.innerWidth - popWidth - 12)
      setPos({ top, left })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, anchorRef])

  useEffect(() => {
    if (!open) return
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, anchorRef, onClose])

  if (!open) return null

  const [hue, sat, val] = hsv
  const [r, g, b] = hsvToRgb(hue, sat, val)
  const currentHex = rgbToHex(r, g, b)
  const pureHueHex = hsvToHex(hue, 100, 100)
  const eyeDropperCtor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const rect = svAreaRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return
    const nextSat = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100)
    const nextVal = clamp(100 - ((clientY - rect.top) / rect.height) * 100, 0, 100)
    commitHsv([hue, nextSat, nextVal])
  }

  const handleSvMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    updateSvFromPointer(event.clientX, event.clientY)
    const onMove = (moveEvent: MouseEvent) => {
      updateSvFromPointer(moveEvent.clientX, moveEvent.clientY)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const updateHueFromPointer = (clientX: number) => {
    const rect = hueBarRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const nextHue = clamp(((clientX - rect.left) / rect.width) * 360, 0, 359.9)
    commitHsv([nextHue, sat, val])
  }

  const handleHueMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    updateHueFromPointer(event.clientX)
    const onMove = (moveEvent: MouseEvent) => {
      updateHueFromPointer(moveEvent.clientX)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleRgbChange = (channel: 0 | 1 | 2, raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    const nextVal = Number.isNaN(parsed) ? 0 : clamp(parsed, 0, 255)
    const nextRgb: [number, number, number] = [r, g, b]
    nextRgb[channel] = nextVal
    const nextHsv = rgbToHsv(nextRgb[0], nextRgb[1], nextRgb[2])
    const nextHex = rgbToHex(nextRgb[0], nextRgb[1], nextRgb[2])
    setHsv([nextHsv[1] === 0 ? hue : nextHsv[0], nextHsv[1], nextHsv[2]])
    setHexDraft(nextHex.replace(/^#/, ''))
    onChange(nextHex)
  }

  const handleHexInput = (raw: string) => {
    const clean = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, 6)
    setHexDraft(clean)
    if (clean.length === 6) {
      const full = `#${clean}`
      const [nr, ng, nb] = hexToRgb(full)
      const nextHsv = rgbToHsv(nr, ng, nb)
      setHsv([nextHsv[1] === 0 ? hue : nextHsv[0], nextHsv[1], nextHsv[2]])
      onChange(full)
    }
  }

  const handleCopyHex = () => {
    void navigator.clipboard.writeText(currentHex).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    })
  }

  const handleEyeDropper = async () => {
    if (!eyeDropperCtor) return
    try {
      const picker = new eyeDropperCtor()
      const result = await picker.open()
      if (result?.sRGBHex) {
        const clean = result.sRGBHex.toUpperCase()
        const [nr, ng, nb] = hexToRgb(clean)
        setHsv(rgbToHsv(nr, ng, nb))
        onChange(clean)
      }
    } catch {
      // User dismissed eyedropper
    }
  }

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Choose ${ariaLabel}`}
      style={{ top: pos.top, left: pos.left, width: 252 }}
      className="poly-dropdown-in origin-top fixed z-[10060] overflow-hidden rounded-2xl border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#141418)] p-3 text-[var(--poly-fg,#f1f1f1)] shadow-[0_20px_56px_rgba(0,0,0,0.45)] select-none"
    >
      {/* 2D Saturation / Brightness square */}
      <div
        ref={svAreaRef}
        onMouseDown={handleSvMouseDown}
        style={{ backgroundColor: pureHueHex }}
        className="relative h-[142px] w-full cursor-crosshair overflow-hidden rounded-xl border border-black/15"
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))' }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(to top, #000000, rgba(0,0,0,0))' }}
        />
        <div
          style={{
            left: `${sat}%`,
            top: `${100 - val}%`,
            backgroundColor: currentHex
          }}
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45),0_2px_6px_rgba(0,0,0,0.4)]"
        />
      </div>

      {/* Eyedropper + Swatch + Hue slider */}
      <div className="mt-3 flex items-center gap-2.5">
        {eyeDropperCtor && (
          <button
            type="button"
            onClick={() => void handleEyeDropper()}
            title="Pick color from screen"
            aria-label="Pick color from screen"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
          >
            <Pipette size={13} />
          </button>
        )}

        <span
          className="h-6 w-6 shrink-0 rounded-full border border-black/15 shadow-inner"
          style={{ backgroundColor: currentHex }}
        />

        <div
          ref={hueBarRef}
          onMouseDown={handleHueMouseDown}
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)'
          }}
          className="relative h-3 flex-1 cursor-pointer rounded-full border border-black/15"
        >
          <div
            style={{ left: `${(hue / 360) * 100}%`, backgroundColor: pureHueHex }}
            className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_1px_4px_rgba(0,0,0,0.4)]"
          />
        </div>
      </div>

      {/* HEX + RGB fields */}
      <div className="mt-3 space-y-2 border-t border-[var(--poly-border,#1e1e26)] pt-3">
        <div className="flex w-full min-w-0 items-center gap-1.5">
          <div className="flex h-7.5 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] px-2.5 transition-colors focus-within:border-[var(--poly-fg,#f1f1f1)]/35">
            <span className="shrink-0 font-mono text-[11.5px] text-[#7c7d85] select-none">#</span>
            <input
              type="text"
              aria-label={`${ariaLabel} hex code`}
              value={hexDraft}
              maxLength={6}
              onChange={(event) => handleHexInput(event.target.value)}
              onBlur={() => setHexDraft(currentHex.replace(/^#/, ''))}
              className="w-0 min-w-0 flex-1 bg-transparent font-mono text-[12px] uppercase text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
            />
            <span className="shrink-0 text-[10px] font-medium text-[#7c7d85] select-none">HEX</span>
          </div>
          <button
            type="button"
            onClick={handleCopyHex}
            title={copied ? 'Copied' : 'Copy hex'}
            aria-label="Copy hex color"
            className="inline-flex h-7.5 w-7.5 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['R', r, 0],
              ['G', g, 1],
              ['B', b, 2]
            ] as const
          ).map(([label, channelVal, idx]) => (
            <label
              key={label}
              className="flex h-7.5 min-w-0 items-center gap-1 rounded-lg border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] px-2 transition-colors focus-within:border-[var(--poly-fg,#f1f1f1)]/35"
            >
              <span className="shrink-0 text-[10px] font-semibold text-[#7c7d85] select-none">
                {label}
              </span>
              <input
                type="number"
                min={0}
                max={255}
                aria-label={`${ariaLabel} ${label}`}
                value={channelVal}
                onChange={(event) => handleRgbChange(idx, event.target.value)}
                className="w-0 min-w-0 flex-1 bg-transparent text-right font-mono text-[12px] text-[var(--poly-fg,#f1f1f1)] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </label>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
