import { useId, useMemo } from 'react'
import { useTheme } from '@/context/ThemeContext'

export function isWinterHolidaySeason(): boolean {
  const now = new Date()
  const month = now.getMonth() // 0 = Jan, 1 = Feb, 2 = Mar, 11 = Dec
  return month === 11 || month <= 2
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function drawIceFern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  depth: number,
  alpha: number,
  rand: () => number,
  strokeRgb: string
): void {
  if (depth <= 0 || length < 3.5 || alpha < 0.03) return
  const endX = x + Math.cos(angle) * length
  const endY = y + Math.sin(angle) * length

  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(endX, endY)
  ctx.strokeStyle = `rgba(${strokeRgb}, ${alpha.toFixed(3)})`
  ctx.lineWidth = Math.max(0.4, depth * 0.34)
  ctx.lineCap = 'round'
  ctx.stroke()

  const steps = depth >= 3 ? 4 : 3
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 0.35)
    const bx = x + (endX - x) * t
    const by = y + (endY - y) * t
    const spread = 0.85 + rand() * 0.28 // ~49°–65° crystalline ice angle
    const subLen = length * (0.48 - t * 0.16) * (0.8 + rand() * 0.35)
    drawIceFern(ctx, bx, by, angle + spread, subLen, depth - 1, alpha * 0.72, rand, strokeRgb)
    drawIceFern(ctx, bx, by, angle - spread, subLen, depth - 1, alpha * 0.72, rand, strokeRgb)
  }

  if (depth >= 2 && rand() > 0.3) {
    drawIceFern(
      ctx,
      endX,
      endY,
      angle + (rand() - 0.5) * 0.22,
      length * 0.56,
      depth - 1,
      alpha * 0.68,
      rand,
      strokeRgb
    )
  }
}

function renderCornerFrostTexture(side: 'left' | 'right', mode: 'light' | 'dark'): string {
  const width = side === 'right' ? 380 : 220
  const height = 100
  const dpr = 2
  const canvas = document.createElement('canvas')
  canvas.width = width * dpr
  canvas.height = height * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.scale(dpr, dpr)
  const rand = createPrng(side === 'right' ? 20261225 : 20260107)
  const isLight = mode === 'light'
  const fernRgb = isLight ? '78, 138, 214' : '226, 240, 255'
  const mistRgb1 = isLight ? '147, 197, 253' : '220, 236, 255'
  const mistRgb2 = isLight ? '176, 214, 254' : '202, 225, 250'
  const mistRgb3 = isLight ? '191, 219, 254' : '186, 214, 245'
  const dustRgb1 = isLight ? '84, 144, 218' : '232, 243, 255'
  const dustRgb2 = isLight ? '122, 174, 236' : '191, 219, 254'
  const alphaBoost = isLight ? 1.38 : 1

  if (side === 'right') {
    // Soft translucent frosted-glass mist concentrated at top-right & right edge
    const mistMain = ctx.createRadialGradient(width, 10, 4, width - 20, 30, 260)
    mistMain.addColorStop(0, `rgba(${mistRgb1}, ${isLight ? 0.34 : 0.24})`)
    mistMain.addColorStop(0.28, `rgba(${mistRgb2}, ${isLight ? 0.16 : 0.11})`)
    mistMain.addColorStop(0.62, `rgba(${mistRgb3}, ${isLight ? 0.05 : 0.035})`)
    mistMain.addColorStop(1, `rgba(${mistRgb3}, 0)`)
    ctx.fillStyle = mistMain
    ctx.fillRect(0, 0, width, height)

    const mistBottom = ctx.createRadialGradient(width, height, 2, width, height, 110)
    mistBottom.addColorStop(0, `rgba(${mistRgb1}, ${isLight ? 0.22 : 0.14})`)
    mistBottom.addColorStop(0.55, `rgba(${mistRgb2}, ${isLight ? 0.06 : 0.04})`)
    mistBottom.addColorStop(1, `rgba(${mistRgb2}, 0)`)
    ctx.fillStyle = mistBottom
    ctx.fillRect(0, 0, width, height)

    // Delicate branching ice ferns growing from top-right rim & right edge
    const origins: Array<[number, number, number, number, number]> = [
      [width - 2, 2, Math.PI * 0.78, 64, 0.42],
      [width - 14, 0, Math.PI * 0.68, 52, 0.36],
      [width - 36, 0, Math.PI * 0.62, 42, 0.3],
      [width - 62, 0, Math.PI * 0.56, 36, 0.24],
      [width - 96, 0, Math.PI * 0.53, 28, 0.18],
      [width - 134, 0, Math.PI * 0.52, 22, 0.12],
      [width, 20, Math.PI * 0.88, 56, 0.36],
      [width, 44, Math.PI * 0.96, 44, 0.28],
      [width, 72, Math.PI * 1.08, 38, 0.22],
      [width - 4, height - 2, Math.PI * 1.24, 34, 0.24]
    ]
    for (const [ox, oy, ang, len, alpha] of origins) {
      drawIceFern(ctx, ox, oy, ang, len, 3, Math.min(0.75, alpha * alphaBoost), rand, fernRgb)
    }

    // Fine crystalline frost-dust speckles with natural corner density falloff
    for (let i = 0; i < 950; i++) {
      const u = Math.pow(rand(), 1.95)
      const x = width - u * width
      const edgeBias = rand() < 0.62 ? Math.pow(rand(), 1.35) : rand()
      const y = edgeBias * height
      const distFromCorner = Math.hypot((width - x) / width, (y / height) * 0.7)
      const falloff = Math.max(0, 1 - distFromCorner * 1.05)
      if (falloff <= 0.02) continue

      const radius = 0.32 + Math.pow(rand(), 2.4) * 1.15
      const alpha = Math.min(0.75, falloff * (0.1 + rand() * 0.55) * alphaBoost)
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fillStyle =
        rand() > 0.25
          ? `rgba(${dustRgb1}, ${alpha.toFixed(3)})`
          : `rgba(${dustRgb2}, ${(alpha * 0.85).toFixed(3)})`
      ctx.fill()
    }
  } else {
    // Left corner: subtle icy mist & delicate needles tucked into bottom-left corner
    const mistLeft = ctx.createRadialGradient(0, height - 4, 2, 14, height - 10, 145)
    mistLeft.addColorStop(0, `rgba(${mistRgb1}, ${isLight ? 0.32 : 0.22})`)
    mistLeft.addColorStop(0.35, `rgba(${mistRgb2}, ${isLight ? 0.14 : 0.09})`)
    mistLeft.addColorStop(0.7, `rgba(${mistRgb3}, ${isLight ? 0.04 : 0.025})`)
    mistLeft.addColorStop(1, `rgba(${mistRgb3}, 0)`)
    ctx.fillStyle = mistLeft
    ctx.fillRect(0, 0, width, height)

    const origins: Array<[number, number, number, number, number]> = [
      [2, height - 2, -Math.PI * 0.22, 54, 0.38],
      [18, height, -Math.PI * 0.34, 40, 0.28],
      [44, height, -Math.PI * 0.42, 28, 0.18],
      [0, height - 22, -Math.PI * 0.1, 44, 0.3],
      [0, height - 48, Math.PI * 0.05, 28, 0.18]
    ]
    for (const [ox, oy, ang, len, alpha] of origins) {
      drawIceFern(ctx, ox, oy, ang, len, 3, Math.min(0.75, alpha * alphaBoost), rand, fernRgb)
    }

    for (let i = 0; i < 420; i++) {
      const u = Math.pow(rand(), 2.05)
      const x = u * width
      const v = Math.pow(rand(), 1.45)
      const y = height - v * height
      const distFromCorner = Math.hypot(x / width, ((height - y) / height) * 0.85)
      const falloff = Math.max(0, 1 - distFromCorner * 1.08)
      if (falloff <= 0.02) continue

      const radius = 0.32 + Math.pow(rand(), 2.4) * 1.05
      const alpha = Math.min(0.75, falloff * (0.1 + rand() * 0.5) * alphaBoost)
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${dustRgb1}, ${alpha.toFixed(3)})`
      ctx.fill()
    }
  }

  return canvas.toDataURL('image/png')
}

const cachedFrostTextures: Partial<Record<'light' | 'dark', { left: string; right: string }>> = {}

function getFrostTextures(mode: 'light' | 'dark'): { left: string; right: string } {
  if (!cachedFrostTextures[mode] && typeof document !== 'undefined') {
    cachedFrostTextures[mode] = {
      left: renderCornerFrostTexture('left', mode),
      right: renderCornerFrostTexture('right', mode)
    }
  }
  return cachedFrostTextures[mode] ?? { left: '', right: '' }
}

export function SeasonalSearchFrost({
  frostOnly = false,
  pillInset = false
}: {
  frostOnly?: boolean
  pillInset?: boolean
} = {}): React.JSX.Element | null {
  const { seasonalTouches, resolvedColorMode } = useTheme()
  const isLight = resolvedColorMode === 'light'
  const idPrefix = useId().replace(/:/g, '')
  const active = seasonalTouches && isWinterHolidaySeason()

  const textures = useMemo(
    () => (active ? getFrostTextures(resolvedColorMode) : { left: '', right: '' }),
    [active, resolvedColorMode]
  )

  if (!active) return null

  const snowId = `poly-snow-${idPrefix}`

  return (
    <>
      {/* Organic micro-rippled snow ridge resting tightly along the top of the bar */}
      {!frostOnly && (
        <svg
          aria-hidden="true"
          viewBox={pillInset ? '0 0 240 10' : '0 0 800 12'}
          preserveAspectRatio="none"
          className={`pointer-events-none absolute z-20 ${
            isLight
              ? 'drop-shadow-[0_1px_1px_rgba(147,197,253,0.35)]'
              : 'drop-shadow-[0_-1px_2px_rgba(191,219,254,0.22)]'
          } ${
            pillInset
              ? '-top-[4.5px] left-5 right-5 h-[5.5px] w-[calc(100%-2.5rem)]'
              : '-top-[5.5px] left-3 right-3 h-[6.5px] w-[calc(100%-1.5rem)]'
          }`}
        >
          <defs>
            <linearGradient id={snowId} x1="0" y1="0" x2="0" y2="1">
              {isLight ? (
                <>
                  <stop offset="0%" stopColor="#e6f2ff" stopOpacity="0.98" />
                  <stop offset="55%" stopColor="#c8e1fd" stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#a7ccf8" stopOpacity="0.92" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#f4f9ff" stopOpacity="0.96" />
                  <stop offset="55%" stopColor="#dceafa" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#b9d1ee" stopOpacity="0.92" />
                </>
              )}
            </linearGradient>
          </defs>
          <path
            fill={`url(#${snowId})`}
            d={
              pillInset
                ? 'M0,10 C12,4 28,2.5 46,4 C64,5.5 78,2 102,3 C124,4 140,5.5 162,3.2 C182,1.5 202,4.2 218,4.6 C228,4.8 235,7 240,10 Z'
                : 'M0,12 C6,7 14,5 22,5.5 C30,6 37,3.5 48,4 C58,4.5 65,6.5 76,5.2 C86,4 94,3 106,4.6 C118,6 126,3.2 138,3.6 C150,4 159,6 171,5 C182,4 191,2.6 204,4.2 C216,5.8 227,4.2 238,3.2 C249,2.2 260,5 273,4.8 C286,4.5 296,2.8 308,3.5 C320,4.2 330,6 343,4.8 C355,3.6 365,2.4 378,3.8 C391,5.2 401,4 414,3.2 C426,2.4 437,5.2 450,4.6 C462,4 473,2.5 486,3.4 C498,4.3 509,6 522,4.5 C534,3 546,2.8 558,4.4 C570,6 581,4 594,3.4 C606,2.8 618,5 631,4.6 C644,4.2 655,2.6 668,3.8 C680,5 692,4.4 704,3.2 C716,2 728,4.2 741,4.6 C754,5 764,3.6 776,4.8 C786,5.8 794,8 800,12 Z'
            }
          />
        </svg>
      )}

      {/* HiDPI procedural crystalline frost & ice-dust mist tucked into the corners */}
      <div
        aria-hidden="true"
        className="poly-seasonal-frost-overlay pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]"
      >
        {textures.left && (
          <img
            src={textures.left}
            alt=""
            style={{
              WebkitMaskImage: 'linear-gradient(to right, black 0%, black 42%, transparent 100%)',
              maskImage: 'linear-gradient(to right, black 0%, black 42%, transparent 100%)'
            }}
            className={`pointer-events-none absolute bottom-0 left-0 h-full w-auto object-cover object-left-bottom select-none ${
              pillInset ? 'max-w-[38%] opacity-75' : 'max-w-[42%] opacity-90'
            }`}
          />
        )}
        {textures.right && (
          <img
            src={textures.right}
            alt=""
            style={{
              WebkitMaskImage: 'linear-gradient(to left, black 0%, black 42%, transparent 100%)',
              maskImage: 'linear-gradient(to left, black 0%, black 42%, transparent 100%)'
            }}
            className={`pointer-events-none absolute right-0 top-0 h-full w-auto object-cover object-right-top select-none ${
              pillInset ? 'max-w-[46%] opacity-75' : 'max-w-[55%] opacity-90'
            }`}
          />
        )}
      </div>
    </>
  )
}
