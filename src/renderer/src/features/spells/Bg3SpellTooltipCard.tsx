import { Fragment } from 'react'
import {
  AlertTriangle,
  Circle,
  Crosshair,
  Diamond,
  Flame,
  MoveDiagonal2,
  Shield,
  Sparkles,
  Square,
  Triangle
} from 'lucide-react'
import type { SpellCostBadge, SpellMetaSummary } from './spellMetadata'

/**
 * Renders BG3 localization text as it appears in-game:
 * - `<LSTag Tooltip="...">Keyword</LSTag>` -> warm gold underlined keyword
 * - `<i>...</i>` -> italic, `<b>...</b>` -> semibold
 * - `<br>` / `<br/>` -> real line break
 */
export function renderBg3InGameText(text: string): React.ReactNode {
  if (!text) return null
  const tokenRe =
    /<LSTag\b[^>]*?(?:Tooltip="([^"]*)")?[^>]*>([\s\S]*?)<\/LSTag>|<i>([\s\S]*?)<\/i>|<b>([\s\S]*?)<\/b>|<br\s*\/?>/gi
  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<Fragment key={`t${key++}`}>{text.slice(lastIndex, match.index)}</Fragment>)
    }
    const [full, tooltip, lsContent, italicContent, boldContent] = match
    if (lsContent !== undefined) {
      nodes.push(
        <span
          key={`ls${key++}`}
          title={tooltip || undefined}
          className="bg3-spell-card-keyword"
        >
          {lsContent}
        </span>
      )
    } else if (italicContent !== undefined) {
      nodes.push(<em key={`i${key++}`}>{italicContent}</em>)
    } else if (boldContent !== undefined) {
      nodes.push(
        <strong key={`b${key++}`} className="font-semibold">
          {boldContent}
        </strong>
      )
    } else if (/^<br/i.test(full)) {
      nodes.push(<br key={`br${key++}`} />)
    }
    lastIndex = match.index + full.length
  }

  if (lastIndex < text.length) {
    nodes.push(<Fragment key={`t${key++}`}>{text.slice(lastIndex)}</Fragment>)
  }

  return nodes.length > 0 ? nodes : text
}

export interface Bg3TooltipStatusChip {
  id: string
  name: string
  durationLabel?: string
  icon?: React.ReactNode
}

interface Bg3SpellTooltipCardProps {
  englishName: string
  translatedName: string
  englishDescription: string
  translatedDescription: string
  englishExtraDescription?: string
  translatedExtraDescription?: string
  damage?: string
  range?: string
  attackSave?: string
  isSave?: boolean
  appliedStatuses?: Bg3TooltipStatusChip[]
  meta: SpellMetaSummary
  icon: React.ReactNode
  renderText?: (value: string) => React.ReactNode
}

function CostBadgeIcon({ kind }: { kind: SpellCostBadge['kind'] }): React.JSX.Element {
  switch (kind) {
    case 'action':
      return <Circle size={9} className="fill-emerald-500 text-emerald-500" />
    case 'bonus':
      return <Triangle size={9} className="fill-orange-400 text-orange-400" />
    case 'reaction':
      return <Sparkles size={10} className="text-sky-400" />
    case 'spell-slot':
      return <Square size={9} className="fill-sky-400 text-sky-400" />
    case 'concentration':
      return <Diamond size={9.5} className="text-violet-300" />
    case 'ritual':
      return <Flame size={10} className="text-teal-300" />
    default:
      return <Shield size={10.5} className="fill-sky-400/25 text-sky-400" />
  }
}

export function Bg3SpellTooltipCard({
  englishName,
  translatedName,
  englishDescription,
  translatedDescription,
  englishExtraDescription,
  translatedExtraDescription,
  damage,
  range,
  attackSave,
  isSave: isSaveProp,
  appliedStatuses = [],
  meta,
  icon,
  renderText = renderBg3InGameText
}: Bg3SpellTooltipCardProps): React.JSX.Element {
  const displayTitle = translatedName.trim() || englishName
  const hasTranslatedDescription = Boolean(translatedDescription.trim())
  const bodyText = hasTranslatedDescription ? translatedDescription : englishDescription
  const extraText = (translatedExtraDescription ?? '').trim() || (englishExtraDescription ?? '').trim()
  const isSave =
    isSaveProp ?? Boolean(attackSave && /save|salvare/i.test(attackSave))

  return (
    <div className="relative pt-4 pr-4">
      <div className="bg3-spell-card relative overflow-visible rounded-[12px] border">
        {/* Top-right floating borderless spell icon breaking cleanly over the corner border, just like BG3 */}
        <div
          aria-hidden="true"
          className="bg3-spell-card-glow pointer-events-none absolute -right-5 -top-5 z-20 h-32 w-32 rounded-full blur-2xl"
        />
        <div className="bg3-spell-card-icon pointer-events-none absolute -right-4 -top-5 z-30 h-[106px] w-[106px] select-none">
          {icon}
        </div>

        {/* Inner clipped background for gradient & bottom resource strip */}
        <div className="bg3-spell-card-inner relative overflow-hidden rounded-[11px]">
          {/* Main BG3 tooltip content */}
          <div className="relative z-10 px-5 pt-4.5 pb-4 pr-[102px]">
            <h3 className="bg3-spell-card-title break-words text-[22px] font-normal leading-[1.2] tracking-[0.005em] [overflow-wrap:anywhere]">
              {displayTitle}
            </h3>
            <div className="bg3-spell-card-subtitle mt-0.5 text-[13px] font-normal">
              {meta.subtitle}
            </div>

            {damage && (
              <div className="bg3-spell-card-damage mt-3 text-[17px] font-normal leading-snug tracking-[-0.005em]">
                {damage}
              </div>
            )}

            <div
              className={`bg3-spell-card-body break-words text-[13.5px] leading-[1.58] [overflow-wrap:anywhere] ${
                damage ? 'mt-2.5' : 'mt-3'
              } ${hasTranslatedDescription ? '' : 'italic opacity-75'}`}
            >
              {bodyText ? renderText(bodyText) : 'No description available.'}
            </div>

            {/* Status / duration lines (matches BG3 "[icon] 1 turn") */}
            {appliedStatuses.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {appliedStatuses.slice(0, 3).map((status) => (
                  <div
                    key={status.id}
                    className="bg3-spell-card-meta flex items-center gap-2 text-[12.5px]"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/35">
                      {status.icon ?? <Sparkles size={11} className="opacity-80" />}
                    </span>
                    <span className="truncate font-normal">
                      {status.name}
                      {status.durationLabel ? ` · ${status.durationLabel}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Extra Description warning line (matches BG3 "⚠ Fără efect asupra...") */}
            {extraText && (
              <div className="bg3-spell-card-extra mt-2.5 flex items-start gap-2 text-[12.5px] leading-snug">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 opacity-75" />
                <span className="break-words [overflow-wrap:anywhere]">{renderText(extraText)}</span>
              </div>
            )}

            {/* Range & Attack/Save row (matches BG3 "⤢ 18m   🛡 WIS Save") */}
            {(range || attackSave) && (
              <div className="bg3-spell-card-meta mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
                {range && (
                  <span className="inline-flex items-center gap-1.5">
                    <MoveDiagonal2 size={13} className="opacity-75" />
                    <span>{range}</span>
                  </span>
                )}
                {attackSave && (
                  <span className="inline-flex items-center gap-1.5">
                    {isSave ? (
                      <Shield size={13} className="opacity-75" />
                    ) : (
                      <Crosshair size={13} className="opacity-75" />
                    )}
                    <span>{attackSave}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Bottom BG3 deep-plum resource strip */}
          {meta.costs.length > 0 && (
            <div className="bg3-spell-card-footer relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-2.5 text-[12.5px] font-normal">
              {meta.costs.map((cost) => (
                <span key={`${cost.kind}-${cost.label}`} className="inline-flex items-center gap-1.5">
                  <CostBadgeIcon kind={cost.kind} />
                  <span>{cost.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
