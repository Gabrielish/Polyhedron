import { Calendar, ChevronLeft, ChevronRight, Clock, Pencil, Save } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ModalShell } from '@/components/shared/ModalShell'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { MetricsService, MetricsUsage } from '@/types'

interface UsageEditDialogProps {
  open: boolean
  service: MetricsService
  usage: MetricsUsage
  onSave: (data: { charLimit: number; consumedChars: number; renewalAt: string }) => void
  onClose: () => void
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

function formatQuotaServiceName(service: string): string {
  if (service === 'deepl') return 'DeepL'
  if (service === 'google') return 'Google'
  return service.charAt(0).toUpperCase() + service.slice(1)
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDisplayDateTime(date: Date): string {
  return `${pad2(date.getDate())} ${MONTHS[date.getMonth()].slice(0, 3)} ${date.getFullYear()}, ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function buildMonthGrid(year: number, month: number): Array<{ date: Date; inMonth: boolean }> {
  const firstOfMonth = new Date(year, month, 1)
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7
  const startDate = new Date(year, month, 1 - startOffset)
  const cells: Array<{ date: Date; inMonth: boolean }> = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
    cells.push({ date: d, inMonth: d.getMonth() === month })
  }
  return cells
}

function ThemedDateTimePicker({
  id,
  value,
  onChange
}: {
  id: string
  value: Date
  onChange: (next: Date) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(value.getFullYear())
  const [viewMonth, setViewMonth] = useState(value.getMonth())
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 300
  })

  const today = useMemo(() => new Date(), [])
  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  useEffect(() => {
    if (open) {
      setViewYear(value.getFullYear())
      setViewMonth(value.getMonth())
    }
  }, [open, value])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const updatePosition = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      const popWidth = 300
      const popHeight = 356
      const spaceBelow = window.innerHeight - rect.bottom
      const top =
        spaceBelow >= popHeight + 12
          ? rect.bottom + 8
          : Math.max(12, rect.top - popHeight - 8)
      const left = Math.min(
        Math.max(12, rect.left),
        window.innerWidth - popWidth - 12
      )
      setPos({ top, left, width: popWidth })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  const pickDay = (day: Date) => {
    const next = new Date(value)
    next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate())
    onChange(next)
    setViewYear(day.getFullYear())
    setViewMonth(day.getMonth())
  }

  const setHour = (raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    const clamped = Math.min(23, Math.max(0, parsed))
    const next = new Date(value)
    next.setHours(clamped)
    onChange(next)
  }

  const setMinute = (raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    const clamped = Math.min(59, Math.max(0, parsed))
    const next = new Date(value)
    next.setMinutes(clamped)
    onChange(next)
  }

  const setPlusOneMonth = () => {
    const base = new Date()
    base.setMonth(base.getMonth() + 1)
    base.setHours(value.getHours(), value.getMinutes(), 0, 0)
    onChange(base)
    setViewYear(base.getFullYear())
    setViewMonth(base.getMonth())
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-9.5 w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 text-[13px] transition-colors ${
          open
            ? 'border-[var(--poly-fg,#f1f1f1)]/35 bg-[var(--poly-surface,#121216)] text-[var(--poly-fg,#f1f1f1)]'
            : 'border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#121216)] text-[var(--poly-fg,#f1f1f1)] hover:border-[var(--poly-fg,#f1f1f1)]/30'
        }`}
      >
        <span className="tabular-nums">{formatDisplayDateTime(value)}</span>
        <Calendar size={14} className="shrink-0 text-[#8b8d98]" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose renewal date and time"
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className="poly-dropdown-in origin-top fixed z-[10050] overflow-hidden rounded-2xl border border-[var(--poly-border-strong,#2a2a33)] bg-[var(--poly-surface,#141418)] p-3.5 text-[var(--poly-fg,#f1f1f1)] shadow-[0_20px_56px_rgba(0,0,0,0.55)] select-none"
          >
            {/* Month header */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="pl-1 text-[13px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0e0e12)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#22222a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--poly-border,#24242c)] bg-[var(--poly-surface-deep,#0e0e12)] text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#22222a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>

            {/* Weekdays */}
            <div className="mb-1 grid grid-cols-7 text-center text-[10.5px] font-medium text-[#7c7d85]">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-y-0.5">
              {cells.map(({ date, inMonth }) => {
                const selected = isSameDay(date, value)
                const isToday = isSameDay(date, today)
                return (
                  <button
                    key={date.toISOString()}
                    type="button"
                    onClick={() => pickDay(date)}
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--poly-accent, #2F71E3)',
                            color: 'var(--poly-accent-contrast, #ffffff)'
                          }
                        : undefined
                    }
                    className={`mx-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[12px] tabular-nums transition-colors ${
                      selected
                        ? 'font-semibold shadow-sm'
                        : isToday
                          ? 'border border-[var(--poly-border-strong,#3c3c48)] font-medium text-[var(--poly-fg,#f1f1f1)] hover:bg-[var(--poly-surface-elevated,#23232b)]'
                          : inMonth
                            ? 'text-[var(--poly-fg,#e5e5e8)] hover:bg-[var(--poly-surface-elevated,#23232b)]'
                            : 'text-[#656772]/60 hover:bg-[var(--poly-surface-elevated,#23232b)] hover:text-[#9b9da7]'
                    }`}
                  >
                    {date.getDate()}
                  </button>
                )
              })}
            </div>

            {/* Time + quick actions */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--poly-border,#1e1e26)] pt-3">
              <div className="flex items-center gap-1.5">
                <Clock size={12.5} className="text-[#7c7d85]" />
                <input
                  type="number"
                  min={0}
                  max={23}
                  aria-label="Hour"
                  value={pad2(value.getHours())}
                  onChange={(e) => setHour(e.target.value)}
                  className="h-7 w-11 rounded-lg border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] text-center font-mono text-[12px] text-[var(--poly-fg,#f1f1f1)] tabular-nums focus:border-[var(--poly-fg,#f1f1f1)]/35 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="font-mono text-xs text-[#7c7d85]">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  aria-label="Minute"
                  value={pad2(value.getMinutes())}
                  onChange={(e) => setMinute(e.target.value)}
                  className="h-7 w-11 rounded-lg border border-[var(--poly-border-strong,#2b2b34)] bg-[var(--poly-surface-deep,#0e0e12)] text-center font-mono text-[12px] text-[var(--poly-fg,#f1f1f1)] tabular-nums focus:border-[var(--poly-fg,#f1f1f1)]/35 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => pickDay(today)}
                  className="inline-flex h-7 cursor-pointer items-center rounded-full border border-[var(--poly-border,#25252e)] bg-[var(--poly-surface-deep,#0e0e12)] px-2.5 text-[11px] font-medium text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={setPlusOneMonth}
                  className="inline-flex h-7 cursor-pointer items-center rounded-full border border-[var(--poly-border,#25252e)] bg-[var(--poly-surface-deep,#0e0e12)] px-2.5 text-[11px] font-medium text-[#9b9da7] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  +1 mo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export function UsageEditDialog({
  open,
  service,
  usage,
  onSave,
  onClose
}: UsageEditDialogProps): React.JSX.Element | null {
  const { t } = useAppTranslation('metrics')
  const serviceName = formatQuotaServiceName(service)

  const [limitDraft, setLimitDraft] = useState(String(usage.charLimit))
  const [consumedDraft, setConsumedDraft] = useState(String(usage.consumedChars))
  const [renewalDate, setRenewalDate] = useState<Date>(() => {
    const parsed = new Date(usage.renewalAt)
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed
  })
  const [errors, setErrors] = useState<{ limit?: string; consumed?: string; renewal?: string }>({})

  const validate = (): boolean => {
    const next: typeof errors = {}
    const limit = Number(limitDraft)
    const consumed = Number(consumedDraft)

    if (!limitDraft || Number.isNaN(limit) || limit <= 0) {
      next.limit = t('usage.editDialog.invalidNumber')
    }
    if (consumedDraft === '' || Number.isNaN(consumed) || consumed < 0) {
      next.consumed = t('usage.editDialog.invalidNumber')
    }
    if (Number.isNaN(renewalDate.getTime())) {
      next.renewal = t('usage.editDialog.invalidDate')
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    onSave({
      charLimit: Number(limitDraft),
      consumedChars: Number(consumedDraft),
      renewalAt: renewalDate.toISOString()
    })
  }

  const footer = (
    <button
      type="button"
      onClick={handleSave}
      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
    >
      <Save size={12} aria-hidden="true" />
      {t('usage.editDialog.save')}
    </button>
  )

  return (
    <ModalShell
      open={open}
      title={t('usage.editDialog.title', { service: serviceName })}
      icon={<Pencil size={15} />}
      sizeClassName="max-w-md"
      onClose={onClose}
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="edit-char-limit"
            className="text-[12px] font-medium text-[var(--poly-fg,#e5e5e8)]"
          >
            {t('usage.editDialog.limitLabel')}
          </label>
          <input
            id="edit-char-limit"
            type="number"
            min={1}
            value={limitDraft}
            onChange={(e) => {
              setLimitDraft(e.target.value)
              setErrors((prev) => ({ ...prev, limit: undefined }))
            }}
            className="h-9.5 rounded-xl border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#121216)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] transition-colors focus:border-[var(--poly-fg,#f1f1f1)]/35 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          {errors.limit && <p className="text-xs text-red-400">{errors.limit}</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="edit-consumed-chars"
            className="text-[12px] font-medium text-[var(--poly-fg,#e5e5e8)]"
          >
            {t('usage.editDialog.consumedLabel')}
          </label>
          <input
            id="edit-consumed-chars"
            type="number"
            min={0}
            value={consumedDraft}
            onChange={(e) => {
              setConsumedDraft(e.target.value)
              setErrors((prev) => ({ ...prev, consumed: undefined }))
            }}
            className="h-9.5 rounded-xl border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#121216)] px-3.5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] transition-colors focus:border-[var(--poly-fg,#f1f1f1)]/35 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          {errors.consumed && <p className="text-xs text-red-400">{errors.consumed}</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="edit-renewal-at"
            className="text-[12px] font-medium text-[var(--poly-fg,#e5e5e8)]"
          >
            {t('usage.editDialog.renewalLabel')}
          </label>
          <ThemedDateTimePicker
            id="edit-renewal-at"
            value={renewalDate}
            onChange={(next) => {
              setRenewalDate(next)
              setErrors((prev) => ({ ...prev, renewal: undefined }))
            }}
          />
          {errors.renewal && <p className="text-xs text-red-400">{errors.renewal}</p>}
        </div>
      </div>
    </ModalShell>
  )
}
